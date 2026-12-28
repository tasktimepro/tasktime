import { createHash, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import type { AgentPermissionScope } from '@/agent/types';
import { AgentCommandError } from '@/agent/types';

const DEFAULT_PAIRING_TTL_MS = 5 * 60 * 1000;
const DEFAULT_PAIRING_CODE_LENGTH = 6;
const DEFAULT_MAX_PAIRING_ATTEMPTS = 5;

function constantTimeCodeEquals(left: string, right: string): boolean {
    const leftDigest = createHash('sha256').update(left).digest();
    const rightDigest = createHash('sha256').update(right).digest();
    return timingSafeEqual(leftDigest, rightDigest);
}

export interface BridgePairingChallenge {
    id: string;
    code: string;
    endpoint: string;
    scopes: AgentPermissionScope[];
    createdAt: number;
    expiresAt: number;
    agentId?: string;
    agentLabel?: string;
}

export interface CreateBridgePairingChallengeOptions {
    endpoint: string;
    scopes: AgentPermissionScope[];
    now?: () => number;
    ttlMs?: number;
    codeLength?: number;
    idFactory?: () => string;
    codeFactory?: (length: number) => string;
    agentId?: string;
    agentLabel?: string;
}

function createPairingCode(length: number): string {
    let code = '';

    for (let index = 0; index < length; index += 1) {
        code += String(randomInt(0, 10));
    }

    return code;
}

export function createBridgePairingChallenge(options: CreateBridgePairingChallengeOptions): BridgePairingChallenge {
    const now = options.now ? options.now() : Date.now();
    const ttlMs = options.ttlMs ?? DEFAULT_PAIRING_TTL_MS;
    const codeLength = options.codeLength ?? DEFAULT_PAIRING_CODE_LENGTH;

    return {
        id: options.idFactory ? options.idFactory() : randomUUID(),
        code: options.codeFactory ? options.codeFactory(codeLength) : createPairingCode(codeLength),
        endpoint: options.endpoint,
        scopes: [...options.scopes],
        createdAt: now,
        expiresAt: now + ttlMs,
        agentId: options.agentId,
        agentLabel: options.agentLabel,
    };
}

export function isBridgePairingChallengeExpired(challenge: BridgePairingChallenge, now: number = Date.now()): boolean {
    return now >= challenge.expiresAt;
}

export class BridgePairingStore {

    private readonly challenges = new Map<string, BridgePairingChallenge>();
    private readonly failedAttempts = new Map<string, number>();
    private readonly maxAttempts: number;

    constructor(options: { maxAttempts?: number } = {}) {
        this.maxAttempts = options.maxAttempts ?? DEFAULT_MAX_PAIRING_ATTEMPTS;
    }

    private pruneExpired(now: number): void {
        for (const [id, challenge] of this.challenges) {
            if (isBridgePairingChallengeExpired(challenge, now)) {
                this.challenges.delete(id);
                this.failedAttempts.delete(id);
            }
        }
    }

    create(options: CreateBridgePairingChallengeOptions): BridgePairingChallenge {
        const now = options.now ? options.now() : Date.now();
        this.pruneExpired(now);
        const challenge = createBridgePairingChallenge(options);
        this.challenges.set(challenge.id, challenge);
        this.failedAttempts.delete(challenge.id);
        return challenge;
    }

    get(id: string): BridgePairingChallenge | null {
        return this.challenges.get(id) || null;
    }

    consume(id: string, code: string, now: number = Date.now()): BridgePairingChallenge {
        const challenge = this.challenges.get(id);

        if (!challenge) {
            this.pruneExpired(now);
            throw new AgentCommandError('NOT_FOUND', 'Pairing challenge not found.', { id });
        }

        if (isBridgePairingChallengeExpired(challenge, now)) {
            this.challenges.delete(id);
            this.failedAttempts.delete(id);
            this.pruneExpired(now);
            throw new AgentCommandError('PERMISSION_DENIED', 'Pairing challenge expired.', { id });
        }

        if (!constantTimeCodeEquals(challenge.code, code)) {
            const attempts = (this.failedAttempts.get(id) ?? 0) + 1;

            if (attempts >= this.maxAttempts) {
                this.challenges.delete(id);
                this.failedAttempts.delete(id);
                this.pruneExpired(now);
                throw new AgentCommandError('PERMISSION_DENIED', 'Pairing challenge locked after too many invalid attempts.', { id });
            }

            this.failedAttempts.set(id, attempts);
            this.pruneExpired(now);
            throw new AgentCommandError('PERMISSION_DENIED', 'Pairing code is invalid.', { id });
        }

        this.challenges.delete(id);
        this.failedAttempts.delete(id);
        this.pruneExpired(now);
        return challenge;
    }

    delete(id: string): void {
        this.challenges.delete(id);
        this.failedAttempts.delete(id);
    }
}
