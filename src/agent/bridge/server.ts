import { Buffer } from 'node:buffer';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { createAgentBridgeSession, isAgentBridgeSessionExpired, type AgentBridgeSession } from '@/agent/session';
import {
    AGENT_APP_SESSION_PROTOCOL_VERSION,
    createAgentBridgeReconnectSignatureInput,
    isAgentBridgeReconnectForgetMessage,
    isAgentBridgeReconnectProofMessage,
    isAgentBridgeReconnectRegisterMessage,
    isAgentAppSessionApprovalGrantMessage,
    isAgentAppSessionApprovalGrantRevocationMessage,
    isAgentAppSessionControlMessage,
    type AgentAppSessionApprovalGrantMessage,
    type AgentAppSessionApprovalGrantPayload,
    type AgentAppSessionApprovalGrantRevocationMessage,
    type AgentAppSessionApprovalToken,
    type AgentAppSessionControlMessage,
    type AgentAppSessionPairingMessage,
    type AgentAppSessionRequest,
    type AgentAppSessionResponse,
    type AgentBridgeReconnectChallengeMessage,
    type AgentBridgeReconnectForgetMessage,
    type AgentBridgeReconnectProofMessage,
    type AgentBridgeReconnectRegisterMessage,
} from '@/agent/transport/protocol';
import { AgentCommandError, type AgentPermissionScope } from '@/agent/types';
import { BridgeAuditLog, type BridgeAuditEvent } from './auditLog';
import { assertAllowedTaskTimeOrigin, assertLoopbackHost, DEFAULT_ALLOWED_TASKTIME_ORIGINS } from './originPolicy';
import type { BridgePairingChallenge, BridgePairingStore } from './pairing';

const WEBSOCKET_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const DEFAULT_APP_SESSION_PATH = '/tasktime-agent';
const DEFAULT_APP_SESSION_REQUEST_TIMEOUT_MS = 120_000;
const DEFAULT_RECONNECT_CHALLENGE_TTL_MS = 30_000;
export const MAX_WEBSOCKET_PAYLOAD_BYTES = 16 * 1024 * 1024;
const MAX_WEBSOCKET_CONTROL_PAYLOAD_BYTES = 125;

function constantTimeTokenEquals(left: string, right: string): boolean {
    const leftDigest = createHash('sha256').update(left).digest();
    const rightDigest = createHash('sha256').update(right).digest();
    return timingSafeEqual(leftDigest, rightDigest);
}

export function encodeWebSocketControlFrame(opcode: number, payload: Buffer = Buffer.alloc(0)): Buffer {
    const bounded = payload.length > MAX_WEBSOCKET_CONTROL_PAYLOAD_BYTES
        ? payload.subarray(0, MAX_WEBSOCKET_CONTROL_PAYLOAD_BYTES)
        : payload;
    return Buffer.concat([Buffer.from([0x80 | (opcode & 0x0f), bounded.length]), bounded]);
}

export function encodeWebSocketCloseFrame(code: number = 1000): Buffer {
    const payload = Buffer.alloc(2);
    payload.writeUInt16BE(code, 0);
    return encodeWebSocketControlFrame(0x8, payload);
}

export type WebSocketParserEvent =
    | { type: 'text'; message: string }
    | { type: 'ping'; payload: Buffer }
    | { type: 'pong'; payload: Buffer }
    | { type: 'close'; payload: Buffer }
    | { type: 'error'; code: number; reason: string };

export class WebSocketFrameParser {
    private pendingChunks: Buffer[] = [];
    private pendingLength = 0;
    private fragmentedOpcode: number | null = null;
    private fragmentChunks: Buffer[] = [];
    private fragmentBytes = 0;
    private readonly maxPayloadBytes: number;
    private readonly requireMasked: boolean;

    constructor(options: { maxPayloadBytes?: number; requireMasked?: boolean } = {}) {
        this.maxPayloadBytes = options.maxPayloadBytes ?? MAX_WEBSOCKET_PAYLOAD_BYTES;
        this.requireMasked = options.requireMasked ?? true;
    }

    private materializeBuffer(): Buffer {
        if (this.pendingChunks.length === 0) {
            return Buffer.alloc(0);
        }
        if (this.pendingChunks.length === 1) {
            return this.pendingChunks[0];
        }
        const combined = Buffer.concat(this.pendingChunks, this.pendingLength);
        this.pendingChunks = [combined];
        return combined;
    }

    push(chunk: Buffer): WebSocketParserEvent[] {
        if (chunk.length > 0) {
            this.pendingChunks.push(Buffer.from(chunk));
            this.pendingLength += chunk.length;
        }

        const events: WebSocketParserEvent[] = [];
        if (this.pendingLength < 2) {
            return events;
        }

        let buffer = this.materializeBuffer();
        let offset = 0;

        while (offset + 2 <= buffer.length) {
            const firstByte = buffer[offset];
            const secondByte = buffer[offset + 1];
            const fin = (firstByte & 0x80) === 0x80;
            const rsv = firstByte & 0x70;
            const opcode = firstByte & 0x0f;
            const isMasked = (secondByte & 0x80) === 0x80;
            let payloadLength = secondByte & 0x7f;
            let headerEnd = offset + 2;

            if (rsv !== 0) {
                this.reset();
                events.push({ type: 'error', code: 1002, reason: 'Unsupported WebSocket RSV bits.' });
                return events;
            }

            if (this.requireMasked && !isMasked) {
                this.reset();
                events.push({ type: 'error', code: 1002, reason: 'Client WebSocket frames must be masked.' });
                return events;
            }

            const isValidOpcode = opcode === 0x0 || opcode === 0x1 || opcode === 0x2
                || opcode === 0x8 || opcode === 0x9 || opcode === 0x0a;
            if (!isValidOpcode) {
                this.reset();
                events.push({ type: 'error', code: 1002, reason: `Unsupported WebSocket opcode ${opcode}.` });
                return events;
            }

            if (opcode === 0x0 && this.fragmentedOpcode === null) {
                this.reset();
                events.push({ type: 'error', code: 1002, reason: 'Unexpected WebSocket continuation frame.' });
                return events;
            }

            if ((opcode === 0x1 || opcode === 0x2) && this.fragmentedOpcode !== null) {
                this.reset();
                events.push({ type: 'error', code: 1002, reason: 'Unexpected data frame during fragmented message.' });
                return events;
            }

            if (payloadLength === 126) {
                if (headerEnd + 2 > buffer.length) break;
                payloadLength = buffer.readUInt16BE(headerEnd);
                headerEnd += 2;
            } else if (payloadLength === 127) {
                if (headerEnd + 8 > buffer.length) break;
                const longLength = buffer.readBigUInt64BE(headerEnd);
                if (longLength > BigInt(this.maxPayloadBytes)) {
                    this.reset();
                    events.push({ type: 'error', code: 1009, reason: 'WebSocket payload exceeds maximum size.' });
                    return events;
                }
                payloadLength = Number(longLength);
                headerEnd += 8;
            }

            if (payloadLength > this.maxPayloadBytes) {
                this.reset();
                events.push({ type: 'error', code: 1009, reason: 'WebSocket payload exceeds maximum size.' });
                return events;
            }

            if (opcode === 0x0 && this.fragmentBytes + payloadLength > this.maxPayloadBytes) {
                this.reset();
                events.push({ type: 'error', code: 1009, reason: 'Fragmented WebSocket message exceeds maximum size.' });
                return events;
            }

            const isControlFrame = (opcode & 0x08) === 0x08;
            if (isControlFrame && (!fin || payloadLength > MAX_WEBSOCKET_CONTROL_PAYLOAD_BYTES)) {
                this.reset();
                events.push({ type: 'error', code: 1002, reason: 'Invalid WebSocket control frame.' });
                return events;
            }

            const maskLength = isMasked ? 4 : 0;
            const frameEnd = headerEnd + maskLength + payloadLength;
            if (frameEnd > buffer.length) {
                break;
            }

            const mask = isMasked ? buffer.subarray(headerEnd, headerEnd + 4) : null;
            const payload = Buffer.from(buffer.subarray(headerEnd + maskLength, frameEnd));
            offset = frameEnd;

            if (mask) {
                for (let index = 0; index < payload.length; index += 1) {
                    payload[index] ^= mask[index % 4];
                }
            }

            if (opcode === 0x8) {
                events.push({ type: 'close', payload });
                continue;
            }

            if (opcode === 0x9) {
                events.push({ type: 'ping', payload });
                continue;
            }

            if (opcode === 0x0a) {
                events.push({ type: 'pong', payload });
                continue;
            }

            if (opcode === 0x1 || opcode === 0x2) {
                if (fin) {
                    if (opcode === 0x1) {
                        events.push({ type: 'text', message: payload.toString('utf8') });
                    }
                } else {
                    this.fragmentedOpcode = opcode;
                    this.fragmentChunks = [payload];
                    this.fragmentBytes = payload.length;
                }
                continue;
            }

            if (opcode === 0x0) {
                this.fragmentBytes += payload.length;
                this.fragmentChunks.push(payload);
                if (fin) {
                    const combined = Buffer.concat(this.fragmentChunks, this.fragmentBytes);
                    const completedOpcode = this.fragmentedOpcode;
                    this.fragmentedOpcode = null;
                    this.fragmentChunks = [];
                    this.fragmentBytes = 0;
                    if (completedOpcode === 0x1) {
                        events.push({ type: 'text', message: combined.toString('utf8') });
                    }
                }
                continue;
            }
        }

        if (offset >= buffer.length) {
            this.pendingChunks = [];
            this.pendingLength = 0;
        } else if (offset > 0) {
            const remainder = Buffer.from(buffer.subarray(offset));
            this.pendingChunks = [remainder];
            this.pendingLength = remainder.length;
        }
        return events;
    }

    reset(): void {
        this.pendingChunks = [];
        this.pendingLength = 0;
        this.fragmentedOpcode = null;
        this.fragmentChunks = [];
        this.fragmentBytes = 0;
    }
}

export interface BridgeWebSocketServerOptions {
    host: string;
    port: number;
    path?: string;
    allowedOrigins?: Iterable<string>;
    pairing?: BridgeAppSessionPairingOptions;
    auditLog?: BridgeAuditLog;
    onMessage?: (message: unknown, client: BridgeWebSocketClient) => void | Promise<void>;
    onClientConnected?: (client: BridgeWebSocketClient) => void;
    onClientDisconnected?: (client: BridgeWebSocketClient) => void;
    onSessionCreated?: (session: AgentBridgeSession, client: BridgeWebSocketClient, challenge: BridgePairingChallenge) => void;
    onApprovalGrantReceived?: (grant: AgentAppSessionApprovalGrantPayload, client: BridgeWebSocketClient) => void;
    onApprovalGrantRevoked?: (grantId: string, revokedAt: number, client: BridgeWebSocketClient) => void;
    onAudit?: (event: BridgeAuditEvent) => void;
}

interface PendingAppSessionResponse {
    client: BridgeWebSocketClient;
    timeoutId: ReturnType<typeof setTimeout>;
    resolve: (response: AgentAppSessionResponse) => void;
    reject: (error: Error) => void;
}

export interface BridgeAppSessionRequestOptions {
    client?: BridgeWebSocketClient;
    timeoutMs?: number;
    approval?: AgentAppSessionApprovalToken;
}

export interface BridgeAppSessionPairingOptions {
    store: BridgePairingStore;
    required?: boolean;
    now?: () => number;
    sessionTtlMs?: number;
    tokenBytes?: number;
    tokenFactory?: (byteLength?: number) => string;
}

interface SessionConnectionResult {
    challenge?: BridgePairingChallenge;
    reconnectAuthorization?: BridgeReconnectAuthorization;
    resumed: boolean;
    session: AgentBridgeSession | null;
}

interface BridgeReconnectAuthorization {
    keyId: string;
    publicKey: CryptoKey;
    origin: string;
    scopes: Set<AgentPermissionScope>;
    createdAt: number;
    expiresAt: number;
    agentId?: string;
    agentLabel?: string;
}

interface BridgeReconnectChallenge {
    clientId: string;
    message: AgentBridgeReconnectChallengeMessage;
}

export class BridgeWebSocketClient {

    readonly id: string;
    readonly origin: string;
    session: AgentBridgeSession | null;
    reconnectPending: boolean;
    private readonly socket: Duplex;

    constructor(
        socket: Duplex,
        id: string,
        origin: string,
        session: AgentBridgeSession | null = null,
        reconnectPending: boolean = false
    ) {
        this.id = id;
        this.origin = origin;
        this.session = session;
        this.reconnectPending = reconnectPending;
        this.socket = socket;
    }

    sendJson(value: unknown): void {
        if (this.socket.destroyed) {
            return;
        }

        this.socket.write(encodeWebSocketTextFrame(JSON.stringify(value)));
    }

    close(): void {
        this.socket.destroy();
    }
}

export function createWebSocketAccept(key: string): string {
    return createHash('sha1')
        .update(`${key}${WEBSOCKET_GUID}`)
        .digest('base64');
}

export function encodeWebSocketTextFrame(message: string): Buffer {
    const payload = Buffer.from(message);
    const payloadLength = payload.length;

    if (payloadLength < 126) {
        return Buffer.concat([
            Buffer.from([0x81, payloadLength]),
            payload,
        ]);
    }

    if (payloadLength <= 0xffff) {
        const header = Buffer.alloc(4);
        header[0] = 0x81;
        header[1] = 126;
        header.writeUInt16BE(payloadLength, 2);
        return Buffer.concat([header, payload]);
    }

    const header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(payloadLength), 2);
    return Buffer.concat([header, payload]);
}

export function decodeWebSocketTextFrames(buffer: Buffer): string[] {
    const parser = new WebSocketFrameParser({ requireMasked: false });
    return parser.push(buffer)
        .filter((event): event is Extract<WebSocketParserEvent, { type: 'text' }> => event.type === 'text')
        .map((event) => event.message);
}

function getRequestUrl(request: IncomingMessage): URL {
    const host = request.headers.host || '127.0.0.1';
    return new URL(request.url || '/', `http://${host}`);
}

function isAgentAppSessionResponse(value: unknown): value is AgentAppSessionResponse {
    if (!value || typeof value !== 'object') {
        return false;
    }

    const candidate = value as Partial<AgentAppSessionResponse>;
    const response = candidate.response as Partial<AgentAppSessionResponse['response']> | undefined;

    return candidate.protocolVersion === AGENT_APP_SESSION_PROTOCOL_VERSION
        && typeof candidate.requestId === 'string'
        && !!response
        && typeof response === 'object'
        && typeof response.command === 'string'
        && typeof response.ok === 'boolean';
}

export class BridgeAppSessionServer {

    private readonly options: BridgeWebSocketServerOptions;
    private readonly auditLog: BridgeAuditLog;
    private readonly clients = new Set<BridgeWebSocketClient>();
    private readonly pendingResponses = new Map<string, PendingAppSessionResponse>();
    private readonly sessions = new Map<string, AgentBridgeSession>();
    private readonly reconnectAuthorizations = new Map<string, BridgeReconnectAuthorization>();
    private readonly reconnectChallenges = new Map<string, BridgeReconnectChallenge>();
    private readonly sessionReconnectKeyIds = new Map<string, string>();
    private readonly bridgeInstanceId = randomUUID();
    private server: Server | null = null;
    private nextClientId = 0;
    private authoritativeClientId: string | null = null;

    constructor(options: BridgeWebSocketServerOptions) {
        assertLoopbackHost(options.host);
        this.options = options;
        this.auditLog = options.auditLog ?? new BridgeAuditLog();
    }

    async start(): Promise<void> {
        if (this.server) {
            return;
        }

        const server = createServer();
        this.server = server;

        server.on('upgrade', (request, socket) => {
            void this.handleUpgrade(request, socket);
        });

        await new Promise<void>((resolve) => {
            server.listen(this.options.port, this.options.host, resolve);
        });
    }

    async stop(): Promise<void> {
        const server = this.server;
        this.server = null;

        this.rejectPendingResponses(new AgentCommandError('UNAVAILABLE', 'Agent bridge server stopped.'));

        for (const client of this.clients) {
            client.close();
        }

        this.clients.clear();
        this.sessions.clear();
        this.reconnectAuthorizations.clear();
        this.reconnectChallenges.clear();
        this.sessionReconnectKeyIds.clear();
        this.authoritativeClientId = null;

        if (!server) {
            return;
        }

        await new Promise<void>((resolve) => {
            server.close(() => resolve());
        });
    }

    getClientCount(): number {
        return this.clients.size;
    }

    getSessionCount(): number {
        return this.sessions.size;
    }

    getBridgeInstanceId(): string {
        return this.bridgeInstanceId;
    }

    getAuthoritativeClientId(): string | null {
        return this.authoritativeClientId;
    }

    getAuditEvents(): BridgeAuditEvent[] {
        return this.auditLog.list();
    }

    getAddress(): AddressInfo | string | null {
        return this.server?.address() ?? null;
    }

    broadcastJson(value: unknown): void {
        for (const client of this.clients) {
            client.sendJson(value);
        }
    }

    disconnectClient(clientId: string): boolean {
        const client = Array.from(this.clients).find((item) => item.id === clientId);

        if (!client) {
            return false;
        }

        client.close();
        return true;
    }

    revokeAllSessions(revokedByClientId?: string): void {
        this.audit({
            action: 'access_revoked',
            clientId: revokedByClientId,
        });
        this.rejectPendingResponses(new AgentCommandError('PERMISSION_DENIED', 'TaskTime Pro agent bridge access was revoked.'));
        this.sessions.clear();
        this.reconnectAuthorizations.clear();
        this.reconnectChallenges.clear();
        this.sessionReconnectKeyIds.clear();

        for (const client of this.clients) {
            client.close();
        }
    }

    createSessionRequest(
        client: BridgeWebSocketClient,
        requestId: string,
        command: string,
        input?: unknown,
        approval?: AgentAppSessionApprovalToken
    ): AgentAppSessionRequest {
        if (!client.session) {
            throw new AgentCommandError('PERMISSION_DENIED', 'TaskTime Pro app session is not paired.');
        }

        const request: AgentAppSessionRequest = {
            protocolVersion: AGENT_APP_SESSION_PROTOCOL_VERSION,
            requestId,
            sessionToken: client.session.sessionToken,
            command,
            input,
        };

        if (approval) {
            request.approval = approval;
        }

        return request;
    }

    sendPairedAppSessionCommand(
        requestId: string,
        command: string,
        input?: unknown,
        options: Omit<BridgeAppSessionRequestOptions, 'client'> = {}
    ): Promise<AgentAppSessionResponse> {
        const client = this.getAuthoritativeClient();
        const request = this.createSessionRequest(client, requestId, command, input, options.approval);

        return this.sendAppSessionRequest(request, {
            ...options,
            client,
        });
    }

    sendAppSessionRequest(
        request: AgentAppSessionRequest,
        options: BridgeAppSessionRequestOptions = {}
    ): Promise<AgentAppSessionResponse> {
        const client = options.client || this.getAuthoritativeClient();

        if (this.pendingResponses.has(request.requestId)) {
            throw new AgentCommandError('CONFLICT', 'Agent app-session request ID is already pending.', {
                requestId: request.requestId,
            });
        }

        return new Promise((resolve, reject) => {
            const timeoutId = setTimeout(() => {
                this.pendingResponses.delete(request.requestId);
                this.audit({
                    action: 'command_failed',
                    clientId: client.id,
                    requestId: request.requestId,
                    command: request.command,
                    ok: false,
                    errorCode: 'UNAVAILABLE',
                    details: {
                        reason: 'timeout',
                    },
                });
                reject(new AgentCommandError('UNAVAILABLE', 'Agent app-session request timed out.', {
                    requestId: request.requestId,
                }));
            }, options.timeoutMs ?? DEFAULT_APP_SESSION_REQUEST_TIMEOUT_MS);

            this.pendingResponses.set(request.requestId, {
                client,
                timeoutId,
                resolve,
                reject,
            });

            client.sendJson(request);
            this.audit({
                action: 'command_dispatched',
                clientId: client.id,
                requestId: request.requestId,
                command: request.command,
            });
        });
    }

    private getAuthoritativeClient(): BridgeWebSocketClient {
        if (this.clients.size === 0) {
            throw new AgentCommandError('UNAVAILABLE', 'No TaskTime Pro app session is connected.');
        }

        const client = Array.from(this.clients).find((item) => item.id === this.authoritativeClientId);

        if (!client) {
            throw new AgentCommandError('UNAVAILABLE', 'No authoritative TaskTime Pro app session is available.');
        }

        return client;
    }

    private electAuthoritativeClient(): void {
        this.authoritativeClientId = Array.from(this.clients).find((client) => !client.reconnectPending)?.id ?? null;
    }

    private resolvePendingResponse(response: AgentAppSessionResponse, client: BridgeWebSocketClient): boolean {
        const requestId = response.requestId;

        if (!requestId) {
            return false;
        }

        const pending = this.pendingResponses.get(requestId);

        if (!pending || pending.client !== client) {
            return false;
        }

        clearTimeout(pending.timeoutId);
        this.pendingResponses.delete(requestId);
        pending.resolve(response);
        const errorCode = 'error' in response.response ? response.response.error.code : undefined;
        this.audit({
            action: response.response.ok ? 'command_completed' : 'command_failed',
            clientId: client.id,
            requestId,
            command: response.response.command,
            ok: response.response.ok,
            errorCode,
        });
        return true;
    }

    private handleControlMessage(message: AgentAppSessionControlMessage, client: BridgeWebSocketClient): boolean {
        if (!client.session || !constantTimeTokenEquals(message.sessionToken, client.session.sessionToken)) {
            client.close();
            return true;
        }

        if (message.action === 'revoke') {
            this.revokeAllSessions(client.id);
            return true;
        }

        return false;
    }

    private handleApprovalGrantMessage(message: AgentAppSessionApprovalGrantMessage, client: BridgeWebSocketClient): boolean {
        if (!client.session || !constantTimeTokenEquals(message.sessionToken, client.session.sessionToken)) {
            client.close();
            return true;
        }

        this.audit({
            action: 'approval_grant_received',
            clientId: client.id,
            details: {
                grantId: message.grant.id,
                grantClientId: message.grant.clientId,
                scopes: message.grant.scopes,
                expiresAt: message.grant.expiresAt ?? null,
            },
        });
        this.options.onApprovalGrantReceived?.(message.grant, client);

        return true;
    }

    private handleApprovalGrantRevocationMessage(message: AgentAppSessionApprovalGrantRevocationMessage, client: BridgeWebSocketClient): boolean {
        if (!client.session || !constantTimeTokenEquals(message.sessionToken, client.session.sessionToken)) {
            client.close();
            return true;
        }

        this.audit({
            action: 'approval_grant_revoked',
            clientId: client.id,
            details: {
                grantId: message.grantId,
                revokedAt: message.revokedAt,
            },
        });
        this.options.onApprovalGrantRevoked?.(message.grantId, message.revokedAt, client);

        return true;
    }

    private rejectPendingResponses(error: Error, client?: BridgeWebSocketClient): void {
        for (const [requestId, pending] of this.pendingResponses) {
            if (client && pending.client !== client) {
                continue;
            }

            clearTimeout(pending.timeoutId);
            this.pendingResponses.delete(requestId);
            pending.reject(error);
        }
    }

    private async importReconnectPublicKey(publicKeyJwk: JsonWebKey): Promise<CryptoKey | null> {
        if (
            publicKeyJwk.kty !== 'EC'
            || publicKeyJwk.crv !== 'P-256'
            || typeof publicKeyJwk.x !== 'string'
            || !publicKeyJwk.x
            || typeof publicKeyJwk.y !== 'string'
            || !publicKeyJwk.y
            || publicKeyJwk.d !== undefined
            || (publicKeyJwk.use !== undefined && publicKeyJwk.use !== 'sig')
            || (publicKeyJwk.key_ops !== undefined
                && (publicKeyJwk.key_ops.length !== 1 || publicKeyJwk.key_ops[0] !== 'verify'))
        ) {
            return null;
        }

        try {
            return await globalThis.crypto.subtle.importKey(
                'jwk',
                publicKeyJwk,
                { name: 'ECDSA', namedCurve: 'P-256' },
                false,
                ['verify']
            );
        } catch {
            return null;
        }
    }

    private async handleReconnectRegisterMessage(
        message: AgentBridgeReconnectRegisterMessage,
        client: BridgeWebSocketClient
    ): Promise<void> {
        const session = client.session;
        const now = this.options.pairing?.now ? this.options.pairing.now() : Date.now();

        if (
            !session
            || !constantTimeTokenEquals(message.sessionToken, session.sessionToken)
            || isAgentBridgeSessionExpired(session, now)
            || client.origin.length === 0
        ) {
            client.close();
            return;
        }

        const publicKey = await this.importReconnectPublicKey(message.publicKeyJwk);

        if (!publicKey) {
            client.close();
            return;
        }

        const keyId = randomUUID();
        const authorization: BridgeReconnectAuthorization = {
            keyId,
            publicKey,
            origin: client.origin,
            scopes: new Set(session.scopes),
            createdAt: now,
            expiresAt: session.expiresAt,
            agentId: session.agentId,
            agentLabel: session.agentLabel,
        };

        this.reconnectAuthorizations.set(keyId, authorization);
        client.sendJson({
            type: 'agent_bridge_reconnect_registered',
            protocolVersion: AGENT_APP_SESSION_PROTOCOL_VERSION,
            keyId,
            bridgeInstanceId: this.bridgeInstanceId,
            expiresAt: authorization.expiresAt,
        });
    }

    private createReconnectChallenge(
        client: BridgeWebSocketClient,
        authorization: BridgeReconnectAuthorization,
        now: number
    ): AgentBridgeReconnectChallengeMessage {
        const challengeId = randomUUID();
        const message: AgentBridgeReconnectChallengeMessage = {
            type: 'agent_bridge_reconnect_challenge',
            protocolVersion: AGENT_APP_SESSION_PROTOCOL_VERSION,
            bridgeInstanceId: this.bridgeInstanceId,
            keyId: authorization.keyId,
            challengeId,
            nonce: randomBytes(32).toString('base64url'),
            origin: authorization.origin,
            expiresAt: Math.min(now + DEFAULT_RECONNECT_CHALLENGE_TTL_MS, authorization.expiresAt),
        };

        this.reconnectChallenges.set(challengeId, {
            clientId: client.id,
            message,
        });

        return message;
    }

    private async handleReconnectProofMessage(
        message: AgentBridgeReconnectProofMessage,
        client: BridgeWebSocketClient
    ): Promise<void> {
        const challenge = this.reconnectChallenges.get(message.challengeId);
        this.reconnectChallenges.delete(message.challengeId);

        if (!challenge) {
            client.close();
            return;
        }

        const authorization = this.reconnectAuthorizations.get(message.keyId);
        const now = this.options.pairing?.now ? this.options.pairing.now() : Date.now();

        if (
            !authorization
            || challenge.clientId !== client.id
            || challenge.message.keyId !== message.keyId
            || challenge.message.bridgeInstanceId !== this.bridgeInstanceId
            || challenge.message.origin !== client.origin
            || challenge.message.expiresAt <= now
            || authorization.expiresAt <= now
            || authorization.origin !== client.origin
        ) {
            client.close();
            return;
        }

        let verified = false;

        try {
            verified = await globalThis.crypto.subtle.verify(
                { name: 'ECDSA', hash: 'SHA-256' },
                authorization.publicKey,
                new Uint8Array(Buffer.from(message.signature, 'base64url')),
                new TextEncoder().encode(createAgentBridgeReconnectSignatureInput(challenge.message))
            );
        } catch {
            verified = false;
        }

        if (!verified) {
            client.close();
            return;
        }

        const pairing = this.options.pairing;
        const session = createAgentBridgeSession({
            scopes: authorization.scopes,
            now: () => now,
            ttlMs: authorization.expiresAt - now,
            tokenBytes: pairing?.tokenBytes,
            tokenFactory: pairing?.tokenFactory,
            agentId: authorization.agentId,
            agentLabel: authorization.agentLabel,
        });

        this.sessions.set(session.sessionToken, session);
        this.sessionReconnectKeyIds.set(session.sessionToken, authorization.keyId);
        client.session = session;
        client.reconnectPending = false;
        if (!this.authoritativeClientId) {
            this.authoritativeClientId = client.id;
        }
        client.sendJson(this.createPairingMessage(session));
        this.audit({
            action: 'session_connected',
            clientId: client.id,
            details: {
                paired: false,
                resumed: false,
                browserReconnected: true,
                authoritative: this.authoritativeClientId === client.id,
            },
        });
    }

    private handleReconnectForgetMessage(
        message: AgentBridgeReconnectForgetMessage,
        client: BridgeWebSocketClient
    ): boolean {
        if (!client.session || !constantTimeTokenEquals(message.sessionToken, client.session.sessionToken)) {
            client.close();
            return true;
        }

        this.reconnectAuthorizations.delete(message.keyId);

        for (const [challengeId, challenge] of this.reconnectChallenges) {
            if (challenge.message.keyId === message.keyId) {
                this.reconnectChallenges.delete(challengeId);
            }
        }

        const forgottenSessionTokens = new Set<string>();

        for (const [sessionToken, keyId] of this.sessionReconnectKeyIds) {
            if (keyId !== message.keyId) {
                continue;
            }

            forgottenSessionTokens.add(sessionToken);
            this.sessionReconnectKeyIds.delete(sessionToken);
            this.sessions.delete(sessionToken);
        }

        for (const connectedClient of this.clients) {
            if (
                connectedClient === client
                || (connectedClient.session
                    && forgottenSessionTokens.has(connectedClient.session.sessionToken))
            ) {
                connectedClient.close();
            }
        }

        return true;
    }

    private findSessionByToken(sessionToken: string): { key: string; session: AgentBridgeSession } | null {
        let matched: { key: string; session: AgentBridgeSession } | null = null;
        for (const [key, session] of this.sessions) {
            if (constantTimeTokenEquals(key, sessionToken)) {
                matched = { key, session };
            }
        }
        return matched;
    }

    private createSessionConnection(requestUrl: URL, authorizationHeader?: string): SessionConnectionResult | null {
        const pairing = this.options.pairing;
        const now = pairing?.now ? pairing.now() : Date.now();
        const reconnectKeyId = requestUrl.searchParams.get('reconnectKeyId')?.trim();

        if (reconnectKeyId) {
            const reconnectAuthorization = this.reconnectAuthorizations.get(reconnectKeyId);

            if (!reconnectAuthorization || reconnectAuthorization.expiresAt <= now) {
                if (reconnectAuthorization) {
                    this.reconnectAuthorizations.delete(reconnectKeyId);
                }

                throw new AgentCommandError('PERMISSION_DENIED', 'Browser reconnect authorization expired or not found.');
            }

            return {
                reconnectAuthorization,
                resumed: false,
                session: null,
            };
        }

        const bearerMatch = typeof authorizationHeader === 'string'
            ? authorizationHeader.match(/^Bearer\s+(\S+)$/i)
            : null;
        const sessionToken = bearerMatch?.[1]?.trim() || requestUrl.searchParams.get('sessionToken')?.trim();

        if (sessionToken) {
            const found = this.findSessionByToken(sessionToken);

            if (!found || isAgentBridgeSessionExpired(found.session, now)) {
                if (found) {
                    this.sessions.delete(found.key);
                }

                throw new AgentCommandError('PERMISSION_DENIED', 'Agent bridge session expired or not found.');
            }

            return {
                resumed: true,
                session: found.session,
            };
        }

        if (!pairing) {
            return null;
        }

        const pairingId = requestUrl.searchParams.get('pairingId');
        const pairingCode = requestUrl.searchParams.get('pairingCode');

        if (!pairingId || !pairingCode) {
            if (pairing.required === false) {
                return null;
            }

            throw new AgentCommandError('PERMISSION_DENIED', 'Pairing credentials are required for the TaskTime Pro agent bridge.');
        }

        const challenge = pairing.store.consume(pairingId, pairingCode, now);
        const session = createAgentBridgeSession({
            scopes: challenge.scopes,
            now: () => now,
            ttlMs: pairing.sessionTtlMs,
            tokenBytes: pairing.tokenBytes,
            tokenFactory: pairing.tokenFactory,
            agentId: challenge.agentId,
            agentLabel: challenge.agentLabel,
        });
        this.sessions.set(session.sessionToken, session);

        return { challenge, resumed: false, session };
    }

    private createPairingMessage(session: AgentBridgeSession): AgentAppSessionPairingMessage {
        const message: AgentAppSessionPairingMessage = {
            type: 'agent_bridge_session',
            protocolVersion: AGENT_APP_SESSION_PROTOCOL_VERSION,
            sessionToken: session.sessionToken,
            scopes: Array.from(session.scopes),
            expiresAt: session.expiresAt,
        };

        if (session.agentId) {
            message.agentId = session.agentId;
        }

        if (session.agentLabel) {
            message.agentLabel = session.agentLabel;
        }

        return message;
    }

    private audit(input: Parameters<BridgeAuditLog['append']>[0]): void {
        const event = this.auditLog.append(input);
        this.options.onAudit?.(event);
    }

    private async handleUpgrade(request: IncomingMessage, socket: Duplex): Promise<void> {
        try {
            assertAllowedTaskTimeOrigin(request.headers.origin, this.options.allowedOrigins || DEFAULT_ALLOWED_TASKTIME_ORIGINS);
            const requestOrigin = new URL(String(request.headers.origin)).origin;

            const requestUrl = getRequestUrl(request);

            if (requestUrl.pathname !== (this.options.path || DEFAULT_APP_SESSION_PATH)) {
                throw new Error('Invalid agent bridge WebSocket path.');
            }

            const key = request.headers['sec-websocket-key'];
            if (typeof key !== 'string' || !key.trim()) {
                throw new Error('Missing WebSocket key.');
            }

            const sessionResult = this.createSessionConnection(
                requestUrl,
                typeof request.headers.authorization === 'string' ? request.headers.authorization : undefined
            );

            socket.write([
                'HTTP/1.1 101 Switching Protocols',
                'Upgrade: websocket',
                'Connection: Upgrade',
                `Sec-WebSocket-Accept: ${createWebSocketAccept(key)}`,
                '',
                '',
            ].join('\r\n'));

            const client = new BridgeWebSocketClient(
                socket,
                `client-${this.nextClientId++}`,
                requestOrigin,
                sessionResult?.session ?? null,
                Boolean(sessionResult?.reconnectAuthorization)
            );
            this.clients.add(client);

            if (!this.authoritativeClientId && !client.reconnectPending) {
                this.authoritativeClientId = client.id;
            }

            this.audit({
                action: 'session_connected',
                clientId: client.id,
                details: {
                    paired: Boolean(sessionResult?.challenge),
                    resumed: Boolean(sessionResult?.resumed),
                    browserReconnectPending: Boolean(sessionResult?.reconnectAuthorization),
                    authoritative: this.authoritativeClientId === client.id,
                },
            });

            if (sessionResult?.session) {
                client.sendJson(this.createPairingMessage(sessionResult.session));

                if (sessionResult.challenge) {
                    this.audit({
                        action: 'pairing_succeeded',
                        clientId: client.id,
                        details: {
                            pairingId: sessionResult.challenge.id,
                            scopes: sessionResult.challenge.scopes,
                            expiresAt: sessionResult.session.expiresAt,
                        },
                    });
                    this.options.onSessionCreated?.(sessionResult.session, client, sessionResult.challenge);
                }
            }

            if (sessionResult?.reconnectAuthorization) {
                client.sendJson(this.createReconnectChallenge(
                    client,
                    sessionResult.reconnectAuthorization,
                    this.options.pairing?.now ? this.options.pairing.now() : Date.now()
                ));
            }

            this.options.onClientConnected?.(client);

            const frameParser = new WebSocketFrameParser({ requireMasked: true });

            socket.on('data', (chunk: Buffer) => {
                for (const event of frameParser.push(chunk)) {
                    if (event.type === 'ping') {
                        if (!socket.destroyed) {
                            socket.write(encodeWebSocketControlFrame(0x0a, event.payload));
                        }
                        continue;
                    }

                    if (event.type === 'pong') {
                        continue;
                    }

                    if (event.type === 'close') {
                        if (!socket.destroyed) {
                            const closeBody = event.payload.length >= 2
                                ? event.payload.subarray(0, 2)
                                : Buffer.alloc(0);
                            socket.end(encodeWebSocketControlFrame(0x8, closeBody));
                        }
                        return;
                    }

                    if (event.type === 'error') {
                        if (!socket.destroyed) {
                            socket.end(encodeWebSocketCloseFrame(event.code));
                        }
                        return;
                    }

                    const message = event.message;
                    let parsed: unknown;

                    try {
                        parsed = JSON.parse(message);
                    } catch {
                        parsed = message;
                    }

                    if (isAgentAppSessionResponse(parsed) && this.resolvePendingResponse(parsed, client)) {
                        continue;
                    }

                    if (isAgentAppSessionControlMessage(parsed) && this.handleControlMessage(parsed, client)) {
                        continue;
                    }

                    if (isAgentBridgeReconnectRegisterMessage(parsed)) {
                        void this.handleReconnectRegisterMessage(parsed, client);
                        continue;
                    }

                    if (isAgentBridgeReconnectProofMessage(parsed)) {
                        void this.handleReconnectProofMessage(parsed, client);
                        continue;
                    }

                    if (isAgentBridgeReconnectForgetMessage(parsed) && this.handleReconnectForgetMessage(parsed, client)) {
                        continue;
                    }

                    if (isAgentAppSessionApprovalGrantMessage(parsed) && this.handleApprovalGrantMessage(parsed, client)) {
                        continue;
                    }

                    if (isAgentAppSessionApprovalGrantRevocationMessage(parsed) && this.handleApprovalGrantRevocationMessage(parsed, client)) {
                        continue;
                    }

                    void this.options.onMessage?.(parsed, client);
                }
            });

            socket.on('end', () => {
                socket.destroy();
            });

            socket.on('close', () => {
                const wasAuthoritative = this.authoritativeClientId === client.id;
                this.clients.delete(client);
                for (const [challengeId, challenge] of this.reconnectChallenges) {
                    if (challenge.clientId === client.id) {
                        this.reconnectChallenges.delete(challengeId);
                    }
                }
                if (wasAuthoritative) {
                    this.electAuthoritativeClient();
                }
                this.rejectPendingResponses(new AgentCommandError('UNAVAILABLE', 'TaskTime Pro app session disconnected.'), client);
                this.audit({
                    action: 'session_disconnected',
                    clientId: client.id,
                    details: {
                        wasAuthoritative,
                        nextAuthoritativeClientId: this.authoritativeClientId,
                    },
                });
                this.options.onClientDisconnected?.(client);
            });
        } catch {
            socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
            socket.destroy();
        }
    }
}
