#!/usr/bin/env node
import { realpathSync as pn, unlinkSync as Hi, mkdirSync as Xi, writeFileSync as Yi, chmodSync as fn, renameSync as Qi } from "node:fs";
import { resolve as eo, dirname as to } from "node:path";
import { fileURLToPath as no, pathToFileURL as ro } from "node:url";
import { randomUUID as Te, randomBytes as Tr, createHmac as io, createHash as Pe, timingSafeEqual as Sr, randomInt as oo } from "node:crypto";
import { Buffer as q } from "node:buffer";
import { createServer as so } from "node:http";
class N extends Error {
  constructor(t, n, r) {
    super(n), this.name = "AgentCommandError", this.code = t, this.details = r;
  }
}
const ao = 500;
function co(e) {
  return e.startsWith("export_") || e === "create_cloud_backup" || e === "create_drive_backup" || e === "download_cloud_backup_json" || e === "download_drive_backup_json" ? "export" : e.startsWith("open_") || e.startsWith("focus_") ? "navigation" : e.includes("invoice") || e.includes("billed") || e.includes("billing") ? e.includes("email") ? "email" : "billing" : e.startsWith("list_") || e.startsWith("get_") || e.startsWith("find_") || e.startsWith("preview_") ? "read" : e.startsWith("create_") || e.startsWith("update_") || e.startsWith("complete_") || e.startsWith("archive_") || e.startsWith("unarchive_") || e.startsWith("start_") || e.startsWith("pause_") || e.startsWith("stop_") || e.startsWith("add_") || e.startsWith("mark_") || e.startsWith("finalize_") || e.startsWith("restore_") || e.startsWith("delete_") ? "write" : "unknown";
}
class Ar {
  constructor(t = {}) {
    this.events = [], this.nextId = 0, this.maxEvents = t.maxEvents ?? ao, this.now = t.now ?? Date.now, this.idFactory = t.idFactory ?? (() => `bridge-audit-${this.nextId++}`);
  }
  append(t) {
    const n = {
      id: this.idFactory(),
      timestamp: this.now(),
      action: t.action
    }, r = t.commandCategory ?? (t.command ? co(t.command) : void 0);
    for (t.clientId && (n.clientId = t.clientId), t.requestId && (n.requestId = t.requestId), t.command && (n.command = t.command), r && (n.commandCategory = r), typeof t.ok == "boolean" && (n.ok = t.ok), t.errorCode && (n.errorCode = t.errorCode), t.details && (n.details = t.details), this.events.push(n); this.events.length > this.maxEvents; )
      this.events.shift();
    return n;
  }
  list() {
    return this.events.map((t) => ({
      ...t,
      details: t.details ? { ...t.details } : void 0
    }));
  }
  clear() {
    this.events.length = 0;
  }
}
const uo = "tasktime-hmac-sha256-v1", lo = 6e4;
function Pr(e) {
  return [...new Set(e)].sort();
}
function It(e) {
  return e === void 0 || typeof e == "function" || typeof e == "symbol" ? null : e === null || typeof e == "string" || typeof e == "number" || typeof e == "boolean" ? e : Array.isArray(e) ? e.map((t) => It(t)) : typeof e == "object" ? Object.fromEntries(
    Object.entries(e).filter(([, t]) => t !== void 0 && typeof t != "function" && typeof t != "symbol").sort(([t], [n]) => t.localeCompare(n)).map(([t, n]) => [t, It(n)])
  ) : null;
}
function po(e) {
  return JSON.stringify(It({
    ...e,
    scopes: Pr(e.scopes)
  }));
}
function fo(e) {
  const t = e.replace(/-/g, "+").replace(/_/g, "/"), n = t.padEnd(Math.ceil(t.length / 4) * 4, "=");
  return Buffer.from(n, "base64");
}
function mo(e, t) {
  return io("sha256", fo(t)).update(po(e)).digest("base64url");
}
function ho(e) {
  const t = e.now ? e.now() : Date.now(), n = t + (e.ttlMs ?? lo), r = e.nonce ?? (typeof Te == "function" ? Te() : Tr(16).toString("base64url")), i = {
    format: uo,
    grantId: e.grant.id,
    command: e.command,
    inputHash: e.inputHash,
    category: e.category,
    scopes: Pr(e.scopes),
    nonce: r,
    issuedAt: t,
    expiresAt: n
  };
  return {
    format: i.format,
    grantId: i.grantId,
    token: mo(i, e.grant.secretKeyBase64Url),
    issuedAt: i.issuedAt,
    expiresAt: i.expiresAt,
    nonce: i.nonce,
    command: i.command,
    inputHash: i.inputHash,
    scopes: i.scopes,
    category: i.category
  };
}
const go = 300 * 1e3, yo = 6, bo = 5;
function _o(e, t) {
  const n = Pe("sha256").update(e).digest(), r = Pe("sha256").update(t).digest();
  return Sr(n, r);
}
function vo(e) {
  let t = "";
  for (let n = 0; n < e; n += 1)
    t += String(oo(0, 10));
  return t;
}
function Io(e) {
  const t = e.now ? e.now() : Date.now(), n = e.ttlMs ?? go, r = e.codeLength ?? yo;
  return {
    id: e.idFactory ? e.idFactory() : Te(),
    code: e.codeFactory ? e.codeFactory(r) : vo(r),
    endpoint: e.endpoint,
    scopes: [...e.scopes],
    createdAt: t,
    expiresAt: t + n,
    agentId: e.agentId,
    agentLabel: e.agentLabel
  };
}
function mn(e, t = Date.now()) {
  return t >= e.expiresAt;
}
class wo {
  constructor(t = {}) {
    this.challenges = /* @__PURE__ */ new Map(), this.failedAttempts = /* @__PURE__ */ new Map(), this.maxAttempts = t.maxAttempts ?? bo;
  }
  pruneExpired(t) {
    for (const [n, r] of this.challenges)
      mn(r, t) && (this.challenges.delete(n), this.failedAttempts.delete(n));
  }
  create(t) {
    const n = t.now ? t.now() : Date.now();
    this.pruneExpired(n);
    const r = Io(t);
    return this.challenges.set(r.id, r), this.failedAttempts.delete(r.id), r;
  }
  get(t) {
    return this.challenges.get(t) || null;
  }
  consume(t, n, r = Date.now()) {
    const i = this.challenges.get(t);
    if (!i)
      throw this.pruneExpired(r), new N("NOT_FOUND", "Pairing challenge not found.", { id: t });
    if (mn(i, r))
      throw this.challenges.delete(t), this.failedAttempts.delete(t), this.pruneExpired(r), new N("PERMISSION_DENIED", "Pairing challenge expired.", { id: t });
    if (!_o(i.code, n)) {
      const o = (this.failedAttempts.get(t) ?? 0) + 1;
      throw o >= this.maxAttempts ? (this.challenges.delete(t), this.failedAttempts.delete(t), this.pruneExpired(r), new N("PERMISSION_DENIED", "Pairing challenge locked after too many invalid attempts.", { id: t })) : (this.failedAttempts.set(t, o), this.pruneExpired(r), new N("PERMISSION_DENIED", "Pairing code is invalid.", { id: t }));
    }
    return this.challenges.delete(t), this.failedAttempts.delete(t), this.pruneExpired(r), i;
  }
  delete(t) {
    this.challenges.delete(t), this.failedAttempts.delete(t);
  }
}
const ko = 1440 * 60 * 1e3, To = 32;
function So() {
  if (!globalThis.crypto?.getRandomValues)
    throw new Error("Secure random token generation is unavailable.");
  return globalThis.crypto;
}
function Ao(e = To) {
  const t = new Uint8Array(e);
  return So().getRandomValues(t), Array.from(t).map((n) => n.toString(16).padStart(2, "0")).join("");
}
function hn(e) {
  const t = e.now ? e.now() : Date.now(), n = e.ttlMs ?? ko;
  return {
    sessionToken: e.tokenFactory ? e.tokenFactory(e.tokenBytes) : Ao(e.tokenBytes),
    scopes: new Set(e.scopes),
    createdAt: t,
    expiresAt: t + n,
    agentId: e.agentId,
    agentLabel: e.agentLabel
  };
}
function gn(e, t = Date.now()) {
  return t >= e.expiresAt;
}
function wt(e) {
  const t = Object.values(e).filter((r) => typeof r == "number");
  return Object.entries(e).filter(([r, i]) => t.indexOf(+r) === -1).map(([r, i]) => i);
}
function yn(e, t = "|") {
  return e.map((n) => Nr(n)).join(t);
}
function kt(e, t) {
  return typeof t == "bigint" ? t.toString() : t;
}
class Po {
  constructor(t) {
    this._getter = t, this._value = void 0;
  }
  get value() {
    const t = this._getter;
    return t !== void 0 && (this._value = t(), this._getter = void 0), this._value;
  }
}
function Gt(e) {
  return new Po(e);
}
function Eo(e) {
  return e == null;
}
function Kt(e) {
  const t = e.startsWith("^") ? 1 : 0, n = e.endsWith("$") ? e.length - 1 : e.length;
  return e.slice(t, n);
}
function xo(e, t) {
  const n = e / t, r = Math.round(n), i = 4 * Number.EPSILON * Math.max(Math.abs(n), 1);
  return Math.abs(n - r) < i ? 0 : n - r;
}
const bn = /* @__PURE__ */ Symbol("evaluating");
function Oo(e, t, n) {
  let r;
  Object.defineProperty(e, t, {
    get() {
      if (r !== bn)
        return r === void 0 && (r = bn, r = n()), r;
    },
    set(i) {
      Object.defineProperty(e, t, {
        value: i
        // configurable: true,
      });
    },
    configurable: !0
  });
}
function he(e, t, n) {
  Object.defineProperty(e, t, {
    value: n,
    writable: !0,
    enumerable: !0,
    configurable: !0
  });
}
function Er(e) {
  const t = Object.getOwnPropertyDescriptor(e, "shape");
  return t?.get ? t.get.raw : t?.value;
}
function ae(e) {
  return Er(e._zod.def) ?? e._zod.def.shape;
}
function xr(e, t, n) {
  Object.defineProperty(e, t, {
    get() {
      const r = n();
      return he(this, t, r), r;
    },
    enumerable: !0,
    configurable: !0
  });
}
function Or(e, t, n) {
  t in e ? he(e, t, n) : e[t] = n;
}
function _e(e, t, n, r) {
  const i = ae(t);
  for (const o of n) {
    const s = Object.getOwnPropertyDescriptor(i, o);
    s.enumerable && (s.get ? xr(e, o, () => {
      const a = t._zod.def.shape[o];
      return r ? r(a, o) : a;
    }) : Or(e, o, r ? r(s.value, o) : s.value));
  }
}
function jo(e, t) {
  for (const n of Reflect.ownKeys(t)) {
    const r = Object.getOwnPropertyDescriptor(t, n);
    r.enumerable && (r.get ? xr(e, n, () => t[n]) : Or(e, n, r.value));
  }
}
function H(...e) {
  const t = {};
  for (const n of e) {
    const r = Object.getOwnPropertyDescriptors(n);
    Object.assign(t, r);
  }
  return Object.defineProperties({}, t);
}
function Do(e) {
  return JSON.stringify(e);
}
function No(e) {
  return e.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
}
const jr = "captureStackTrace" in Error ? Error.captureStackTrace : (...e) => {
};
function Ke(e) {
  return typeof e == "object" && e !== null && !Array.isArray(e);
}
const Ro = /* @__PURE__ */ Gt(() => {
  if (re.jitless || typeof navigator < "u" && navigator?.userAgent?.includes("Cloudflare"))
    return !1;
  try {
    const e = Function;
    return new e(""), !0;
  } catch {
    return !1;
  }
});
function Ee(e) {
  if (Ke(e) === !1)
    return !1;
  const t = e.constructor;
  if (t === void 0 || typeof t != "function")
    return !0;
  const n = t.prototype;
  return !(Ke(n) === !1 || Object.prototype.hasOwnProperty.call(n, "isPrototypeOf") === !1);
}
function Dr(e) {
  return Ee(e) ? { ...e } : Array.isArray(e) ? [...e] : e instanceof Map ? new Map(e) : e instanceof Set ? new Set(e) : e;
}
const zo = /* @__PURE__ */ new Set(["string", "number", "symbol"]);
function xe(e) {
  return e.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function ge(e, t, n) {
  const r = new e._zod.constr(t ?? e._zod.def);
  return (!t || n?.parent) && (r._zod.parent = e), r;
}
function w(e) {
  const t = e;
  if (!t)
    return {};
  if (typeof t == "string")
    return { error: () => t };
  if (t?.message !== void 0) {
    if (t?.error !== void 0)
      throw new Error("Cannot specify both `message` and `error` params");
    t.error = t.message;
  }
  return delete t.message, typeof t.error == "string" ? { ...t, error: () => t.error } : t;
}
function Nr(e) {
  return typeof e == "bigint" ? e.toString() + "n" : typeof e == "string" ? `"${e}"` : `${e}`;
}
function Co(e) {
  return Object.keys(e).filter((t) => e[t]._zod.optin !== void 0 && e[t]._zod.optout === "optional");
}
const Rr = {
  safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  int32: [-2147483648, 2147483647],
  uint32: [0, 4294967295],
  float32: [-34028234663852886e22, 34028234663852886e22],
  float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
}, $o = {
  int64: [/* @__PURE__ */ BigInt("-9223372036854775808"), /* @__PURE__ */ BigInt("9223372036854775807")],
  uint64: [/* @__PURE__ */ BigInt(0), /* @__PURE__ */ BigInt("18446744073709551615")]
};
function Lo(e, t) {
  const n = e._zod.def, r = n.checks;
  if (r && r.length > 0)
    throw new Error(".pick() cannot be used on object schemas containing refinements");
  const o = {};
  return _e(o, e, ot(e, t)), ge(e, H(n, { shape: o, checks: [] }));
}
function ot(e, t) {
  const n = ae(e), r = [];
  for (const i of Reflect.ownKeys(t)) {
    if (!Object.getOwnPropertyDescriptor(n, i)?.enumerable)
      throw new Error(`Unrecognized key: "${String(i)}"`);
    t[i] && r.push(i);
  }
  return r;
}
function Mo(e, t) {
  const n = e._zod.def, r = n.checks;
  if (r && r.length > 0)
    throw new Error(".omit() cannot be used on object schemas containing refinements");
  const o = new Set(ot(e, t)), s = {};
  return _e(s, e, Reflect.ownKeys(ae(e)).filter((a) => !o.has(a))), ge(e, H(n, { shape: s, checks: [] }));
}
function Bo(e, t) {
  if (!Ee(t))
    throw new Error("Invalid input to extend: expected a plain object");
  const n = e._zod.def.checks;
  if (n && n.length > 0) {
    const i = ae(e);
    for (const o of Reflect.ownKeys(t))
      if (Object.getOwnPropertyDescriptor(i, o) !== void 0)
        throw new Error("Cannot overwrite keys on object schemas containing refinements. Use `.safeExtend()` instead.");
  }
  return ge(e, H(e._zod.def, { shape: zr(e, t) }));
}
function zr(e, t) {
  const n = {};
  return _e(n, e, Reflect.ownKeys(ae(e))), jo(n, t), n;
}
function Uo(e, t) {
  if (!Ee(t))
    throw new Error("Invalid input to safeExtend: expected a plain object");
  return ge(e, H(e._zod.def, { shape: zr(e, t) }));
}
function Zo(e, t) {
  if (!t?._zod?.def)
    throw new Error("Invalid input to merge: expected an object schema. To merge a plain shape, use `.extend()`.");
  if (e._zod.def.checks?.length)
    throw new Error(".merge() cannot be used on object schemas containing refinements. Use .safeExtend() instead.");
  const n = {};
  _e(n, e, Reflect.ownKeys(ae(e))), _e(n, t, Reflect.ownKeys(ae(t)));
  const r = H(e._zod.def, {
    shape: n,
    get catchall() {
      return t._zod.def.catchall;
    },
    checks: t._zod.def.checks ?? []
  });
  return ge(e, r);
}
function _n(e, t, n, r = "partial") {
  const o = t._zod.def.checks;
  if (o && o.length > 0)
    throw new Error(`.${r}() cannot be used on object schemas containing refinements`);
  const a = n ? new Set(ot(t, n)) : void 0, l = {};
  return _e(l, t, Reflect.ownKeys(ae(t)), e && ((u, d) => a && !a.has(d) ? u : new e({ type: "optional", innerType: u }))), ge(t, H(t._zod.def, { shape: l, checks: [] }));
}
function qo(e, t, n) {
  const r = n ? new Set(ot(t, n)) : void 0, i = {};
  return _e(i, t, Reflect.ownKeys(ae(t)), (o, s) => (
    // overwrite with non-optional
    r && !r.has(s) ? o : new e({ type: "nonoptional", innerType: o })
  )), ge(t, H(t._zod.def, { shape: i }));
}
function se(e, t = 0) {
  if (e.aborted === !0)
    return !0;
  for (let n = t; n < e.issues.length; n++)
    if (e.issues[n]?.continue !== !0)
      return !0;
  return !1;
}
function Fo(e, t = 0) {
  if (e.aborted === !0)
    return !0;
  for (let n = t; n < e.issues.length; n++)
    if (e.issues[n]?.continue === !1)
      return !0;
  return !1;
}
function ke(e, t) {
  return t.map((n) => {
    var r;
    return (r = n).path ?? (r.path = []), n.path.unshift(e), n;
  });
}
function Ne(e) {
  return typeof e == "string" ? e : e?.message;
}
function vn(e) {
  const t = [];
  for (const n of e ?? []) {
    const r = n._zod.def;
    if (!/_(length|size)$|_equals$/.test(r.check))
      break;
    const i = r.maximum ?? r.length ?? r.size;
    i >= 0 && t.push([i, n]);
  }
  return t;
}
function Tt(e, t, n) {
  var r;
  for (let i = t; i < e.length; i++)
    (r = e[i]).schema ?? (r.schema = n);
}
function ue(e, t, n) {
  var r;
  const i = e.inst?._zod?.traits;
  i?.has("$ZodType") && (i.has("$ZodCheck") ? (r = e).schema ?? (r.schema = e.inst) : e.schema = e.inst);
  const o = e.schema !== e.inst ? e.schema?._zod.def?.error : void 0, s = e.message ? e.message : Ne(e.inst?._zod.def?.error?.(e)) ?? Ne(o?.(e)) ?? Ne(t?.error?.(e)) ?? Ne(n.customError?.(e)) ?? Ne(n.localeError?.(e)) ?? "Invalid input", a = {};
  for (const l of Object.keys(e))
    l === "inst" || l === "schema" || l === "continue" || l === "input" || l === "__proto__" || (a[l] = e[l]);
  return a.path ?? (a.path = []), a.message = s, t?.reportInput && (a.input = e.input), a;
}
const Go = /[\uD800-\uDBFF]/;
function Vt(e) {
  const t = e.length;
  if (!Go.test(e))
    return t;
  let n = t;
  for (let r = 0; r < t - 1; r++)
    (e.charCodeAt(r) & 64512) === 55296 && (e.charCodeAt(r + 1) & 64512) === 56320 && (n--, r++);
  return n;
}
function Wt(e) {
  return Array.isArray(e) ? "array" : typeof e == "string" ? "string" : "unknown";
}
function Ko(e) {
  const t = typeof e;
  switch (t) {
    case "number":
      return Number.isNaN(e) ? "nan" : "number";
    case "object": {
      if (e === null)
        return "null";
      if (Array.isArray(e))
        return "array";
      const n = e;
      if (n && Object.getPrototypeOf(n) !== Object.prototype && "constructor" in n && n.constructor)
        return n.constructor.name;
    }
  }
  return t;
}
function Le(...e) {
  const [t, n, r] = e;
  return typeof t == "string" ? {
    message: t,
    code: "custom",
    input: n,
    inst: r
  } : { ...t };
}
function Vo(e, t) {
  for (const n in t) {
    const r = Object.getOwnPropertyDescriptor(t, n);
    r.get ? Object.defineProperty(e, n, { ...r, enumerable: !1 }) : Wo(e, n, r.value);
  }
}
function le(e, t, n, r = !0) {
  return Object.defineProperty(e, t, { configurable: !0, writable: !0, enumerable: r, value: n }), n;
}
function Cr(e, t, n) {
  return le(e, t, n, !1);
}
function $r(e, t) {
  for (const n in e) {
    const r = e[n];
    Object.defineProperty(t, n, {
      configurable: !0,
      enumerable: !0,
      get() {
        return le(this, n, r(this));
      },
      set(i) {
        le(this, n, i);
      }
    });
  }
  return t;
}
function Wo(e, t, n) {
  Object.defineProperty(e, t, {
    configurable: !0,
    get() {
      return this == null ? n : le(this, t, n.bind(this));
    },
    set(r) {
      le(this, t, r);
    }
  });
}
function Jo(e, t) {
  const n = Object.getPrototypeOf(e);
  return t in n ? void 0 : n;
}
let pt, ce = !1;
const Ho = {
  configurable: !0,
  get() {
    ce = !0;
  }
};
function O(e, t, n) {
  const r = Object.getPrototypeOf(e._zod);
  if (t in r && pt !== e._zod) {
    pt = void 0;
    return;
  }
  pt = e._zod, Object.defineProperty(r, t, {
    configurable: !0,
    get() {
      Object.defineProperty(this, t, Ho);
      const i = ce;
      ce = !1;
      try {
        const o = n(this);
        return ce ? delete this[t] : Object.defineProperty(this, t, { configurable: !0, writable: !0, value: o }), ce = ce || i, o;
      } catch (o) {
        throw delete this[t], ce = ce || i, o;
      }
    },
    set(i) {
      Object.defineProperty(this, t, { configurable: !0, writable: !0, value: i });
    }
  });
}
function Xo(e, t, n, r) {
  const i = Jo(e, t);
  i && Object.defineProperty(i, t, {
    configurable: !0,
    get() {
      const o = { configurable: !0, writable: !0, enumerable: r, value: void 0 };
      return Object.defineProperty(this, t, o), o.value = n(this), Object.defineProperty(this, t, o), o.value;
    },
    set(o) {
      Object.defineProperty(this, t, { configurable: !0, writable: !0, enumerable: r, value: o });
    }
  });
}
const Yo = "~constantCatch";
function Qo(e) {
  const t = () => e;
  return t[Yo] = !0, t;
}
var In;
const ft = { value: void 0, enumerable: !1 };
let wn = "captureStackTrace" in Error ? Error : null;
function es(e) {
  const t = wn;
  if (t) {
    const n = t.stackTraceLimit;
    if (typeof n == "number") {
      try {
        t.stackTraceLimit = 0;
      } catch {
        return wn = null, new e();
      }
      try {
        return new e();
      } finally {
        t.stackTraceLimit = n;
      }
    }
  }
  return new e();
}
function f(e, t, n, r) {
  const i = {};
  function o(p) {
    this.def = p, this.constr = m, this.traits = /* @__PURE__ */ new Set();
  }
  o.prototype = i;
  const s = n, a = s && /* @__PURE__ */ new WeakSet();
  function l(p, b) {
    if (p._zod) {
      if (p._zod.traits.has(e))
        return;
    } else {
      ft.value = new o(b);
      try {
        Object.defineProperty(p, "_zod", ft);
      } finally {
        ft.value = void 0;
      }
    }
    if (p._zod.traits.add(e), t(p, b), a) {
      const k = Object.getPrototypeOf(p), T = p._zod.constr.prototype;
      let S = k;
      for (; S && S !== T; )
        S = Object.getPrototypeOf(S);
      const j = S ?? k;
      a.has(j) || (a.add(j), Vo(j, s));
    }
    const _ = m.prototype;
    for (const k in _)
      Object.prototype.hasOwnProperty.call(_, k) && (k in p || (p[k] = _[k].bind(p)));
  }
  const u = r?.Parent ?? Object;
  class d extends u {
  }
  Object.defineProperty(d, "name", { value: e });
  function m(p) {
    const b = r?.Parent ? es(d) : this;
    l(b, p);
    const _ = b._zod.deferred;
    if (_) {
      for (const T of _)
        T();
      b._zod.deferred = void 0;
    }
    const k = globalThis.__zod_globalConfig?.postProcessor;
    return k && k(b), b;
  }
  return Object.defineProperty(m, "init", { value: l }), Object.defineProperty(m, Symbol.hasInstance, {
    value: (p) => r?.Parent && p instanceof r.Parent ? !0 : p?._zod?.traits?.has(e)
  }), Object.defineProperty(m, "name", { value: e }), m;
}
class be extends Error {
  constructor() {
    super("Encountered Promise during synchronous parse. Use .parseAsync() instead.");
  }
}
class Lr extends Error {
  constructor(t) {
    super(`Encountered unidirectional transform during encode: ${t}`), this.name = "ZodEncodeError";
  }
}
(In = globalThis).__zod_globalConfig ?? (In.__zod_globalConfig = {});
const re = globalThis.__zod_globalConfig;
function ie(e) {
  return e && Object.assign(re, e), re;
}
function ts() {
  const e = this._zod;
  return e.message ?? (e.message = JSON.stringify(e.def, kt, 2)), e.message;
}
function ns(e) {
  this._zod.message = e;
}
const rs = {
  get: ts,
  set: ns,
  enumerable: !0,
  configurable: !0
}, mt = { value: void 0, enumerable: !1 }, kn = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]), is = (e, t) => {
  e.name = "$ZodError", mt.value = t, Object.defineProperty(e, "issues", mt), mt.value = void 0, Object.defineProperty(e, "message", rs);
  const n = Object.getPrototypeOf(e);
  kn.has(n) || (kn.add(n), Object.defineProperty(n, "toString", {
    configurable: !0,
    enumerable: !1,
    get() {
      const r = () => this.message;
      return Object.defineProperty(this, "toString", { value: r, configurable: !0, writable: !0 }), r;
    },
    set(r) {
      Object.defineProperty(this, "toString", { value: r, configurable: !0, writable: !0 });
    }
  }));
}, os = f("$ZodError", is);
function ss(e, t, n) {
  return Object.prototype.hasOwnProperty.call(e, t) || (t === "__proto__" ? Object.defineProperty(e, t, { value: n(), writable: !0, enumerable: !0, configurable: !0 }) : e[t] = n()), e[t];
}
function as(e, t = (n) => n.message) {
  const n = {}, r = [];
  for (const i of e.issues)
    i.path.length > 0 ? ss(n, i.path[0], () => []).push(t(i)) : r.push(t(i));
  return { formErrors: r, fieldErrors: n };
}
function cs(e, t = (n) => n.message) {
  const n = { _errors: [] }, r = (i, o = []) => {
    for (const s of i.issues)
      if (s.code === "invalid_union" && s.errors.length)
        s.errors.map((a) => r({ issues: a }, [...o, ...s.path]));
      else if (s.code === "invalid_key")
        r({ issues: s.issues }, [...o, ...s.path]);
      else if (s.code === "invalid_element")
        r({ issues: s.issues }, [...o, ...s.path]);
      else {
        const a = [...o, ...s.path];
        if (a.length === 0)
          n._errors.push(t(s));
        else {
          let l = n, u = 0;
          for (; u < a.length; ) {
            const d = a[u], m = u === a.length - 1;
            if (d === "_errors") {
              m && l._errors.push(t(s)), u++;
              continue;
            }
            Object.prototype.hasOwnProperty.call(l, d) || Object.defineProperty(l, d, {
              value: { _errors: [] },
              enumerable: !0,
              writable: !0,
              configurable: !0
            });
            const p = l[d];
            m && p._errors.push(t(s)), l = p, u++;
          }
        }
      }
  };
  return r(e), n;
}
function st(e, t) {
  return { callee: t?.callee ?? e, Err: t?.Err };
}
const Jt = (e) => {
  const t = (n, r, i, o) => {
    const s = i ? { ...i, async: !1 } : { async: !1 }, a = n._zod.run({ value: r, issues: [] }, s);
    if (a instanceof Promise)
      throw new be();
    if (a.issues.length) {
      const l = new (o?.Err ?? e)(a.issues.map((u) => ue(u, s, ie())));
      throw jr(l, o?.callee ?? t), l;
    }
    return a.value;
  };
  return t;
}, Ht = (e) => {
  const t = async (n, r, i, o) => {
    const s = i ? { ...i, async: !0 } : { async: !0 };
    let a = n._zod.run({ value: r, issues: [] }, s);
    if (a instanceof Promise && (a = await a), a.issues.length) {
      const l = new (o?.Err ?? e)(a.issues.map((u) => ue(u, s, ie())));
      throw jr(l, o?.callee ?? t), l;
    }
    return a.value;
  };
  return t;
}, Xt = (e) => (t, n, r) => {
  const i = r ? { ...r, async: !1 } : { async: !1 }, o = t._zod.run({ value: n, issues: [] }, i);
  if (o instanceof Promise)
    throw new be();
  return o.issues.length ? Mr(e, o.issues, i) : { success: !0, data: o.value };
};
function Mr(e, t, n) {
  let r;
  return {
    success: !1,
    get error() {
      return r || (r = new e(t.map((i) => ue(i, n, ie()))), t = void 0, n = void 0), r;
    },
    set error(i) {
      r = i, t = void 0, n = void 0;
    }
  };
}
const Yt = (e) => async (t, n, r) => {
  const i = r ? { ...r, async: !0 } : { async: !0 };
  let o = t._zod.run({ value: n, issues: [] }, i);
  return o instanceof Promise && (o = await o), o.issues.length ? Mr(e, o.issues, i) : { success: !0, data: o.value };
}, us = /* @__PURE__ */ Symbol.for("zod.compile.invalid"), ls = /* @__PURE__ */ Symbol.for("zod.compile.fallback"), ds = ((e, t, n) => {
  const r = e._zod.bag.validator;
  if (r !== void 0) {
    if (r(t) !== us)
      return !0;
    if (r.definite === !0 && n === void 0)
      return !1;
  }
  return ps(e, t, n);
});
function ps(e, t, n) {
  const r = n ? { ...n, async: !1, abortEarly: !0 } : { async: !1, abortEarly: !0 }, i = e._zod.bag.fallbackRun;
  let o;
  if (i ? (r[ls] = !0, o = i({ value: t, issues: [] }, r)) : o = e._zod.run({ value: t, issues: [] }, r), o instanceof Promise)
    throw new be();
  return o.issues.length === 0;
}
const fs = async (e, t, n) => {
  const r = n ? { ...n, async: !0, abortEarly: !0 } : { async: !0, abortEarly: !0 };
  let i = e._zod.run({ value: t, issues: [] }, r);
  return i instanceof Promise && (i = await i), i.issues.length === 0;
}, ms = (e) => {
  const t = Jt(e), n = (r, i, o, s) => {
    const a = o ? { ...o, direction: "backward" } : { direction: "backward" };
    return t(r, i, a, st(n, s));
  };
  return n;
}, hs = (e) => {
  const t = Jt(e), n = (r, i, o, s) => t(r, i, o, st(n, s));
  return n;
}, gs = (e) => {
  const t = Ht(e), n = async (r, i, o, s) => {
    const a = o ? { ...o, direction: "backward" } : { direction: "backward" };
    return await t(r, i, a, st(n, s));
  };
  return n;
}, ys = (e) => {
  const t = Ht(e), n = async (r, i, o, s) => await t(r, i, o, st(n, s));
  return n;
}, bs = (e) => (t, n, r) => {
  const i = r ? { ...r, direction: "backward" } : { direction: "backward" };
  return Xt(e)(t, n, i);
}, _s = (e) => (t, n, r) => Xt(e)(t, n, r), vs = (e) => async (t, n, r) => {
  const i = r ? { ...r, direction: "backward" } : { direction: "backward" };
  return Yt(e)(t, n, i);
}, Is = (e) => async (t, n, r) => Yt(e)(t, n, r), ws = /^[cC][0-9a-z]{6,}$/, ks = /^[0-9a-z]+$/, Ts = /^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$/, Ss = /^[0-9a-vA-V]{20}$/, As = /^[A-Za-z0-9]{27}$/, Ps = /^[a-zA-Z0-9_-]{21}$/;
function Es(e) {
  return new RegExp(`^[a-zA-Z0-9_-]{${e}}$`);
}
const xs = /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/, Os = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/, Tn = (e) => e ? new RegExp(`^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-${e}[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$`) : /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/, js = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/, Ds = "^(?=[\\s\\S]*[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\u20E3])[\\p{Extended_Pictographic}\\p{Emoji_Component}]+$";
function Ns() {
  return new RegExp(Ds, "u");
}
const Rs = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/, zs = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/, Cs = /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/, $s = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/, Ls = /^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$/, Ms = /^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2,3})?$/, Bs = /^https?$/, Us = /^\+[1-9]\d{6,14}$/, Br = "(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))";
function Zs(e) {
  return new RegExp(`^${e}$`);
}
const qs = /* @__PURE__ */ Zs(Br);
function St(e) {
  const t = "(?:[01]\\d|2[0-3]):[0-5]\\d";
  return typeof e.precision == "number" ? e.precision === -1 ? `${t}` : e.precision === 0 ? `${t}:[0-5]\\d` : `${t}:[0-5]\\d\\.\\d{${e.precision}}` : e.seconds ? `${t}:[0-5]\\d(?:\\.\\d+)?` : `${t}(?::[0-5]\\d(?:\\.\\d+)?)?`;
}
function Fs(e) {
  return new RegExp(`^${St(e)}$`);
}
function Gs(e) {
  const t = ["Z"];
  e.offset && t.push("([+-](?:[01]\\d|2[0-3]):[0-5]\\d)");
  const n = `${St({ precision: e.precision, seconds: !0 })}(?:${t.join("|")})`, r = e.local ? `${n}|${St({ precision: e.precision })}` : n;
  return new RegExp(`^${Br}T(?:${r})$`);
}
const Ks = /^[\s\S]{0,}$/, Vs = /^-?\d+$/, Qt = /^-?\d+(?:\.\d+)?$/, Ws = /^(?:true|false)$/i, Js = /^null$/i, Hs = /^[^A-Z]*$/, Xs = /^[^a-z]*$/, J = /* @__PURE__ */ f("$ZodCheck", (e, t) => {
  var n;
  e._zod ?? (e._zod = {}), e._zod.def = t, (n = e._zod).onattach ?? (n.onattach = []);
}), en = (e) => {
  const t = e.value;
  return !Eo(t) && t.length !== void 0;
}, Ve = {
  number: "number",
  bigint: "bigint",
  object: "date"
}, Ur = /* @__PURE__ */ f("$ZodCheckLessThan", (e, t) => {
  J.init(e, t);
  const n = Ve[typeof t.value];
  e._zod.check = (r) => {
    (t.inclusive ? r.value <= t.value : r.value < t.value) || r.issues.push({
      origin: Ve[typeof r.value] ?? n,
      code: "too_big",
      maximum: typeof t.value == "object" ? t.value.getTime() : t.value,
      input: r.value,
      inclusive: t.inclusive,
      inst: e,
      continue: !t.abort
    });
  };
}), Zr = /* @__PURE__ */ f("$ZodCheckGreaterThan", (e, t) => {
  J.init(e, t);
  const n = Ve[typeof t.value];
  e._zod.check = (r) => {
    (t.inclusive ? r.value >= t.value : r.value > t.value) || r.issues.push({
      origin: Ve[typeof r.value] ?? n,
      code: "too_small",
      minimum: typeof t.value == "object" ? t.value.getTime() : t.value,
      input: r.value,
      inclusive: t.inclusive,
      inst: e,
      continue: !t.abort
    });
  };
}), Ys = /* @__PURE__ */ f("$ZodCheckMultipleOf", (e, t) => {
  J.init(e, t), e._zod.check = (n) => {
    if (typeof n.value != typeof t.value)
      throw new Error("Cannot mix number and bigint in multiple_of check.");
    (typeof n.value == "bigint" ? (
      // `value % 0n` throws, and nothing is a multiple of zero — the number branch already fails this way via NaN
      t.value !== BigInt(0) && n.value % t.value === BigInt(0)
    ) : xo(n.value, t.value) === 0) || n.issues.push({
      origin: typeof n.value,
      code: "not_multiple_of",
      divisor: t.value,
      input: n.value,
      inst: e,
      continue: !t.abort
    });
  };
}), Qs = /* @__PURE__ */ f("$ZodCheckNumberFormat", (e, t) => {
  J.init(e, t), t.format = t.format || "float64";
  const n = t.format?.includes("int"), r = n ? "int" : "number", [i, o] = Rr[t.format];
  e._zod.check = (s) => {
    const a = s.value;
    if (n) {
      if (!Number.isInteger(a)) {
        s.issues.push({
          expected: r,
          format: t.format,
          code: "invalid_type",
          continue: !1,
          input: a,
          inst: e
        });
        return;
      }
      if (!Number.isSafeInteger(a)) {
        a > 0 ? s.issues.push({
          input: a,
          code: "too_big",
          maximum: Number.MAX_SAFE_INTEGER,
          note: "Integers must be within the safe integer range.",
          inst: e,
          origin: r,
          inclusive: !0,
          continue: !t.abort
        }) : s.issues.push({
          input: a,
          code: "too_small",
          minimum: Number.MIN_SAFE_INTEGER,
          note: "Integers must be within the safe integer range.",
          inst: e,
          origin: r,
          inclusive: !0,
          continue: !t.abort
        });
        return;
      }
    }
    a < i && s.issues.push({
      origin: "number",
      input: a,
      code: "too_small",
      minimum: i,
      inclusive: !0,
      inst: e,
      continue: !t.abort
    }), a > o && s.issues.push({
      origin: "number",
      input: a,
      code: "too_big",
      maximum: o,
      inclusive: !0,
      inst: e,
      continue: !t.abort
    });
  };
}), ea = /* @__PURE__ */ f("$ZodCheckMaxLength", (e, t) => {
  var n;
  J.init(e, t), (n = e._zod.def).when ?? (n.when = en), e._zod.check = (r) => {
    const i = r.value, o = i.length;
    if ((typeof i == "string" && o > t.maximum ? Vt(i) : o) <= t.maximum)
      return;
    const a = Wt(i);
    r.issues.push({
      origin: a,
      code: "too_big",
      maximum: t.maximum,
      inclusive: !0,
      input: i,
      inst: e,
      continue: !t.abort
    });
  };
}), ta = /* @__PURE__ */ f("$ZodCheckMinLength", (e, t) => {
  var n;
  J.init(e, t), (n = e._zod.def).when ?? (n.when = en), e._zod.check = (r) => {
    const i = r.value, o = i.length;
    if ((typeof i == "string" && o >= t.minimum && o < t.minimum * 2 ? Vt(i) : o) >= t.minimum)
      return;
    const a = Wt(i);
    r.issues.push({
      origin: a,
      code: "too_small",
      minimum: t.minimum,
      inclusive: !0,
      input: i,
      inst: e,
      continue: !t.abort
    });
  };
}), na = /* @__PURE__ */ f("$ZodCheckLengthEquals", (e, t) => {
  var n;
  J.init(e, t), (n = e._zod.def).when ?? (n.when = en), e._zod.check = (r) => {
    const i = r.value, o = i.length, s = typeof i == "string" && o >= t.length && o <= t.length * 2 ? Vt(i) : o;
    if (s === t.length)
      return;
    const a = Wt(i), l = s > t.length;
    r.issues.push({
      origin: a,
      ...l ? { code: "too_big", maximum: t.length } : { code: "too_small", minimum: t.length },
      inclusive: !0,
      exact: !0,
      input: r.value,
      inst: e,
      continue: !t.abort
    });
  };
}), at = /* @__PURE__ */ f("$ZodCheckStringFormat", (e, t) => {
  var n, r;
  J.init(e, t), t.pattern ? (n = e._zod).check ?? (n.check = (i) => {
    t.pattern.lastIndex = 0, !t.pattern.test(i.value) && i.issues.push({
      origin: "string",
      code: "invalid_format",
      format: t.format,
      input: i.value,
      ...t.pattern ? { pattern: t.pattern.toString() } : {},
      inst: e,
      continue: !t.abort
    });
  }) : (r = e._zod).check ?? (r.check = () => {
  });
}), ra = /* @__PURE__ */ f("$ZodCheckRegex", (e, t) => {
  at.init(e, t), e._zod.check = (n) => {
    t.pattern.lastIndex = 0, !t.pattern.test(n.value) && n.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "regex",
      input: n.value,
      pattern: t.pattern.toString(),
      inst: e,
      continue: !t.abort
    });
  };
}), ia = /* @__PURE__ */ f("$ZodCheckLowerCase", (e, t) => {
  t.pattern ?? (t.pattern = Hs), at.init(e, t);
}), oa = /* @__PURE__ */ f("$ZodCheckUpperCase", (e, t) => {
  t.pattern ?? (t.pattern = Xs), at.init(e, t);
}), sa = /* @__PURE__ */ f("$ZodCheckIncludes", (e, t) => {
  J.init(e, t);
  const n = xe(t.includes), r = new RegExp(typeof t.position == "number" ? `^.{${t.position},}${n}` : n);
  t.pattern = r, e._zod.check = (i) => {
    i.value.includes(t.includes, t.position) || i.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "includes",
      includes: t.includes,
      input: i.value,
      inst: e,
      continue: !t.abort
    });
  };
}), aa = /* @__PURE__ */ f("$ZodCheckStartsWith", (e, t) => {
  J.init(e, t);
  const n = new RegExp(`^${xe(t.prefix)}.*`);
  t.pattern ?? (t.pattern = n), e._zod.check = (r) => {
    r.value.startsWith(t.prefix) || r.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "starts_with",
      prefix: t.prefix,
      input: r.value,
      inst: e,
      continue: !t.abort
    });
  };
}), ca = /* @__PURE__ */ f("$ZodCheckEndsWith", (e, t) => {
  J.init(e, t);
  const n = new RegExp(`.*${xe(t.suffix)}$`);
  t.pattern ?? (t.pattern = n), e._zod.check = (r) => {
    r.value.endsWith(t.suffix) || r.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "ends_with",
      suffix: t.suffix,
      input: r.value,
      inst: e,
      continue: !t.abort
    });
  };
}), ua = /* @__PURE__ */ f("$ZodCheckOverwrite", (e, t) => {
  J.init(e, t), e._zod.check = (n) => {
    n.value = t.tx(n.value);
  };
});
class la {
  constructor(t = [], n = {}) {
    this.content = [], this.indent = 0, this.args = t, this.closed = n;
  }
  // the compiler catches a child's throw and keeps writing into this doc, so the indent has to unwind with it
  indented(t) {
    this.indent += 1;
    try {
      t(this);
    } finally {
      this.indent -= 1;
    }
  }
  write(t) {
    if (typeof t == "function") {
      t(this, { execution: "sync" }), t(this, { execution: "async" });
      return;
    }
    const r = t.split(`
`).filter((s) => s), i = Math.min(...r.map((s) => s.length - s.trimStart().length)), o = r.map((s) => s.slice(i)).map((s) => " ".repeat(this.indent * 2) + s);
    for (const s of o)
      this.content.push(s);
  }
  compile() {
    const t = Function, n = this?.content ?? [""];
    return new t(...Object.keys(this.closed), `return function (${this.args.join(", ")}) {
${n.join(`
`)}
};`)(...Object.values(this.closed));
  }
}
const da = {
  major: 4,
  minor: 6,
  patch: 7
}, R = /* @__PURE__ */ f("$ZodType", (e, t) => {
  var n;
  e ?? (e = {}), e._zod.def = t, e._zod.bag = e._zod.bag || {}, e._zod.version = da;
  const r = e._zod.def.checks, i = e._zod.traits.has("$ZodCheck") ? [e, ...r ?? []] : r?.length ? [...r] : [];
  for (const o of i)
    for (const s of o._zod.onattach)
      s(e);
  if (i.length === 0)
    (n = e._zod).deferred ?? (n.deferred = []), e._zod.deferred?.push(() => {
      e._zod.run = e._zod.parse;
    });
  else {
    const o = (a, l, u) => {
      if (a.memo)
        return a;
      let d = se(a), m;
      for (const p of l) {
        if (p._zod.def.when) {
          if (Fo(a) || !p._zod.def.when(a))
            continue;
        } else if (d)
          continue;
        const b = a.issues.length, _ = p._zod.check(a);
        if (_ instanceof Promise && u?.async === !1)
          throw new be();
        if (m || _ instanceof Promise)
          m = (m ?? Promise.resolve()).then(async () => {
            await _, a.issues.length !== b && (Tt(a.issues, b, e), d || (d = se(a, b)));
          });
        else {
          if (a.issues.length === b)
            continue;
          Tt(a.issues, b, e), d || (d = se(a, b));
        }
      }
      return m ? m.then(() => a) : a;
    }, s = (a, l, u) => {
      if (se(a))
        return a.aborted = !0, a;
      const d = o(l, i, u);
      if (d instanceof Promise) {
        if (u.async === !1)
          throw new be();
        return d.then((m) => e._zod.parse(m, u));
      }
      return e._zod.parse(d, u);
    };
    e._zod.run = (a, l) => {
      if (l.skipChecks)
        return e._zod.parse(a, l);
      if (l.direction === "backward") {
        const d = e._zod.parse({ value: a.value, issues: [] }, { ...l, skipChecks: !0 });
        return d instanceof Promise ? d.then((m) => s(m, a, l)) : s(d, a, l);
      }
      const u = e._zod.parse(a, l);
      if (u instanceof Promise) {
        if (l.async === !1)
          throw new be();
        return u.then((d) => o(d, i, l));
      }
      return o(u, i, l);
    };
  }
}, {
  // Wrappers extend this by installing a richer factory over it; reading it eagerly would defeat the laziness.
  get "~standard"() {
    return Cr(this, "~standard", Fr(this));
  },
  set "~standard"(e) {
    le(this, "~standard", e);
  }
}), qr = (e, t) => e.issues.length ? { issues: e.issues.map((n) => ue(n, t, ie())) } : { value: e.value };
async function pa(e, t) {
  const n = { async: !0 };
  return qr(await e._zod.run({ value: t, issues: [] }, n), n);
}
function Fr(e) {
  return {
    validate: (t) => {
      const n = { async: !1 };
      try {
        const r = e._zod.run({ value: t, issues: [] }, n);
        if (!(r instanceof Promise))
          return qr(r, n);
      } catch {
      }
      return pa(e, t);
    },
    vendor: "zod",
    version: 1
  };
}
const tn = /* @__PURE__ */ f("$ZodString", (e, t) => {
  R.init(e, t), e._zod.pattern = t.pattern ?? Ks, e._zod.parse = (n, r) => {
    if (t.coerce)
      try {
        n.value = String(n.value);
      } catch {
      }
    return typeof n.value == "string" || n.issues.push({
      expected: "string",
      code: "invalid_type",
      input: n.value,
      inst: e
    }), n;
  };
}), C = /* @__PURE__ */ f("$ZodStringFormat", (e, t) => {
  at.init(e, t), tn.init(e, t);
}), fa = /* @__PURE__ */ f("$ZodGUID", (e, t) => {
  t.pattern ?? (t.pattern = Os), C.init(e, t);
}), ma = /* @__PURE__ */ f("$ZodUUID", (e, t) => {
  if (t.version) {
    const r = {
      v1: 1,
      v2: 2,
      v3: 3,
      v4: 4,
      v5: 5,
      v6: 6,
      v7: 7,
      v8: 8
    }[t.version];
    if (r === void 0)
      throw new Error(`Invalid UUID version: "${t.version}"`);
    t.pattern ?? (t.pattern = Tn(r));
  } else
    t.pattern ?? (t.pattern = Tn());
  C.init(e, t);
}), ha = /* @__PURE__ */ f("$ZodEmail", (e, t) => {
  t.pattern ?? (t.pattern = js), C.init(e, t);
}), Gr = 1, We = 2;
function Kr(e) {
  try {
    return typeof URL < "u" && typeof URL.canParse == "function" ? URL.canParse(e) : (new URL(e), !0);
  } catch {
    return !1;
  }
}
function ga(e, t) {
  return !("normalize" in t) && !("hostname" in t) && !("protocol" in t) ? Kr(e) || We : ya(e, t);
}
function ya(e, t) {
  if (!t.normalize && t.protocol?.source === Bs.source && !/^https?:\/\//i.test(e))
    return Gr;
  try {
    if (typeof URL < "u") {
      const n = URL;
      if (typeof n.parse == "function")
        return n.parse(e) ?? We;
    }
    return new URL(e);
  } catch {
    return We;
  }
}
const ba = /[\t\n\r]/g;
function Sn(e) {
  return e.replace(ba, "");
}
function _a(e, t) {
  return t.lastIndex = 0, t.test(e.hostname);
}
function va(e, t) {
  return t.lastIndex = 0, t.test(e.protocol.endsWith(":") ? e.protocol.slice(0, -1) : e.protocol);
}
const Ia = /* @__PURE__ */ f("$ZodURL", (e, t) => {
  C.init(e, t), e._zod.check = (n) => {
    try {
      const r = n.value.trim(), i = ga(r, t);
      if (i === Gr) {
        n.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid URL format",
          input: n.value,
          inst: e,
          continue: !t.abort
        });
        return;
      }
      if (i === We) {
        n.issues.push({
          code: "invalid_format",
          format: "url",
          input: n.value,
          inst: e,
          continue: !t.abort
        });
        return;
      }
      if (i === !0) {
        n.value = Sn(r);
        return;
      }
      t.hostname && !_a(i, t.hostname) && n.issues.push({
        code: "invalid_format",
        format: "url",
        note: "Invalid hostname",
        pattern: t.hostname.source,
        input: n.value,
        inst: e,
        continue: !t.abort
      }), t.protocol && !va(i, t.protocol) && n.issues.push({
        code: "invalid_format",
        format: "url",
        note: "Invalid protocol",
        pattern: t.protocol.source,
        input: n.value,
        inst: e,
        continue: !t.abort
      }), n.value = t.normalize ? i.href : Sn(r);
      return;
    } catch {
      n.issues.push({
        code: "invalid_format",
        format: "url",
        input: n.value,
        inst: e,
        continue: !t.abort
      });
    }
  };
}), wa = /* @__PURE__ */ f("$ZodEmoji", (e, t) => {
  t.pattern ?? (t.pattern = Ns()), C.init(e, t);
}), ka = /* @__PURE__ */ f("$ZodNanoID", (e, t) => {
  if (t.length !== void 0 && (!Number.isInteger(t.length) || t.length < 1))
    throw new Error(`Invalid nanoid length: ${t.length}`);
  t.pattern ?? (t.pattern = t.length === void 0 ? Ps : Es(t.length)), C.init(e, t);
}), Ta = /* @__PURE__ */ f("$ZodCUID", (e, t) => {
  t.pattern ?? (t.pattern = ws), C.init(e, t);
}), Sa = /* @__PURE__ */ f("$ZodCUID2", (e, t) => {
  t.pattern ?? (t.pattern = ks), C.init(e, t);
}), Aa = /* @__PURE__ */ f("$ZodULID", (e, t) => {
  t.pattern ?? (t.pattern = Ts), C.init(e, t);
}), Pa = /* @__PURE__ */ f("$ZodXID", (e, t) => {
  t.pattern ?? (t.pattern = Ss), C.init(e, t);
}), Ea = /* @__PURE__ */ f("$ZodKSUID", (e, t) => {
  t.pattern ?? (t.pattern = As), C.init(e, t);
}), xa = /* @__PURE__ */ f("$ZodISODateTime", (e, t) => {
  t.pattern ?? (t.pattern = Gs(t)), C.init(e, t);
}), Oa = /* @__PURE__ */ f("$ZodISODate", (e, t) => {
  t.pattern ?? (t.pattern = qs), C.init(e, t);
}), ja = /* @__PURE__ */ f("$ZodISOTime", (e, t) => {
  t.pattern ?? (t.pattern = Fs(t)), C.init(e, t);
}), Da = /* @__PURE__ */ f("$ZodISODuration", (e, t) => {
  t.pattern ?? (t.pattern = xs), C.init(e, t);
}), Na = /* @__PURE__ */ f("$ZodIPv4", (e, t) => {
  t.pattern ?? (t.pattern = Rs), C.init(e, t);
}), Ra = /^[0-9a-fA-F:.]+$/;
function Vr(e) {
  return Ra.test(e) ? Kr(`http://[${e}]`) : !1;
}
const za = /* @__PURE__ */ f("$ZodIPv6", (e, t) => {
  t.pattern ?? (t.pattern = zs), C.init(e, t), e._zod.check = (n) => {
    Vr(n.value) || n.issues.push({
      code: "invalid_format",
      format: "ipv6",
      input: n.value,
      inst: e,
      continue: !t.abort
    });
  };
}), Ca = /* @__PURE__ */ f("$ZodCIDRv4", (e, t) => {
  t.pattern ?? (t.pattern = Cs), C.init(e, t);
});
function $a(e) {
  const t = e.split("/");
  if (t.length !== 2)
    return !1;
  const [n, r] = t;
  if (!r)
    return !1;
  const i = Number(r);
  return `${i}` !== r || i < 0 || i > 128 ? !1 : Vr(n);
}
const La = /* @__PURE__ */ f("$ZodCIDRv6", (e, t) => {
  t.pattern ?? (t.pattern = $s), C.init(e, t), e._zod.check = (n) => {
    $a(n.value) || n.issues.push({
      code: "invalid_format",
      format: "cidrv6",
      input: n.value,
      inst: e,
      continue: !t.abort
    });
  };
});
function Wr(e) {
  if (e === "")
    return !0;
  if (/\s/.test(e) || e.length % 4 !== 0)
    return !1;
  try {
    return atob(e), !0;
  } catch {
    return !1;
  }
}
const Jr = /^[0-9a-zA-Z+/]*={0,2}$/, Ma = /* @__PURE__ */ f("$ZodBase64", (e, t) => {
  t.pattern ?? (t.pattern = Jr), C.init(e, t), e._zod.check = (n) => {
    Wr(n.value) || n.issues.push({
      code: "invalid_format",
      format: "base64",
      input: n.value,
      inst: e,
      continue: !t.abort
    });
  };
}), nn = /^[A-Za-z0-9_-]*$/;
function Ba(e) {
  if (!nn.test(e))
    return !1;
  const t = e.replace(/[-_]/g, (r) => r === "-" ? "+" : "/"), n = t.padEnd(Math.ceil(t.length / 4) * 4, "=");
  return Wr(n);
}
const Ua = /* @__PURE__ */ f("$ZodBase64URL", (e, t) => {
  t.pattern ?? (t.pattern = nn), C.init(e, t), e._zod.check = (n) => {
    Ba(n.value) || n.issues.push({
      code: "invalid_format",
      format: "base64url",
      input: n.value,
      inst: e,
      continue: !t.abort
    });
  };
}), Za = /* @__PURE__ */ f("$ZodE164", (e, t) => {
  t.pattern ?? (t.pattern = Us), C.init(e, t);
});
function qa(e, t = null) {
  try {
    const n = e.split(".");
    if (n.length !== 3)
      return !1;
    const [r] = n;
    if (!r)
      return !1;
    const i = JSON.parse(atob(r));
    return !("typ" in i && i?.typ !== "JWT" || !i.alg || t && (!("alg" in i) || i.alg !== t));
  } catch {
    return !1;
  }
}
const Fa = /* @__PURE__ */ f("$ZodJWT", (e, t) => {
  C.init(e, t), e._zod.check = (n) => {
    qa(n.value, t.alg) || n.issues.push({
      code: "invalid_format",
      format: "jwt",
      input: n.value,
      inst: e,
      continue: !t.abort
    });
  };
}), Hr = /* @__PURE__ */ f("$ZodNumber", (e, t) => {
  R.init(e, t), e._zod.pattern = Qt, e._zod.parse = (n, r) => {
    if (t.coerce)
      try {
        n.value = Number(n.value);
      } catch {
      }
    const i = n.value;
    if (typeof i == "number" && !Number.isNaN(i) && Number.isFinite(i))
      return n;
    const o = typeof i == "number" ? Number.isNaN(i) ? "NaN" : Number.isFinite(i) ? void 0 : String(i) : void 0;
    return n.issues.push({
      expected: "number",
      code: "invalid_type",
      input: i,
      inst: e,
      ...o ? { received: o } : {}
    }), n;
  };
}), Ga = /* @__PURE__ */ f("$ZodNumberFormat", (e, t) => {
  Qs.init(e, t), Hr.init(e, t);
}), Ka = /* @__PURE__ */ f("$ZodBoolean", (e, t) => {
  R.init(e, t), e._zod.pattern = Ws, e._zod.parse = (n, r) => {
    if (t.coerce)
      try {
        n.value = !!n.value;
      } catch {
      }
    const i = n.value;
    return typeof i == "boolean" || n.issues.push({
      expected: "boolean",
      code: "invalid_type",
      input: i,
      inst: e
    }), n;
  };
}), Va = /* @__PURE__ */ f("$ZodNull", (e, t) => {
  R.init(e, t), e._zod.pattern = Js, e._zod.values = /* @__PURE__ */ new Set([null]), e._zod.parse = (n, r) => {
    const i = n.value;
    return i === null || n.issues.push({
      expected: "null",
      code: "invalid_type",
      input: i,
      inst: e
    }), n;
  };
}), Wa = /* @__PURE__ */ f("$ZodUnknown", (e, t) => {
  R.init(e, t), e._zod.parse = (n) => n;
}), Ja = /* @__PURE__ */ f("$ZodNever", (e, t) => {
  R.init(e, t), e._zod.parse = (n, r) => (n.issues.push({
    expected: "never",
    code: "invalid_type",
    input: n.value,
    inst: e
  }), n);
});
function Ha(e, t) {
  const n = vn(e._zod.def.checks);
  if (!n.length)
    return;
  const r = Math.min(...n.map((o) => o[0])), i = e._zod.parse;
  e._zod.parse = (o, s) => {
    const a = t(o.value);
    if (a > r && !s?.skipChecks && s?.direction !== "backward") {
      for (const [l, u] of vn(e._zod.def.checks))
        if (a > l && u._zod.def.when(o)) {
          const d = o.issues.length;
          return u._zod.check(o), o.issues[d].continue = !1, Tt(o.issues, d, e), o;
        }
    }
    return i(o, s);
  };
}
const Xa = (e) => Array.isArray(e) ? e.length : -1;
function An(e, t, n) {
  e.issues.length && t.issues.push(...ke(n, e.issues)), t.value[n] = e.value;
}
const Ya = /* @__PURE__ */ f("$ZodArray", (e, t) => {
  R.init(e, t);
  const n = re.memoizer;
  n?.attach(e), e._zod.parse = (r, i) => {
    const o = r.value;
    if (!Array.isArray(o))
      return r.issues.push({
        expected: "array",
        code: "invalid_type",
        input: o,
        inst: e
      }), r;
    r.value = n ? n.alloc(e, r, Array(o.length), i) : Array(o.length);
    const s = [], a = i?.abortEarly;
    for (let l = 0; l < o.length; l++) {
      const u = o[l], d = t.element._zod.run({
        value: u,
        issues: []
      }, i);
      if (d instanceof Promise)
        s.push(d.then((m) => An(m, r, l)));
      else if (An(d, r, l), a && d.issues.length !== 0 && se(d))
        break;
    }
    return s.length ? Promise.all(s).then(() => r) : r;
  }, Ha(e, Xa);
});
function Je(e, t, n, r, i, o) {
  const s = n in r, a = o === "optional";
  if (!(!s && a && i === "optional")) {
    if (e.issues.length) {
      if (i !== void 0 && a && !s)
        return;
      t.issues.push(...ke(n, e.issues));
    }
    if (!s && i === void 0) {
      e.issues.length || t.issues.push({
        code: "invalid_type",
        expected: "nonoptional",
        input: void 0,
        path: [n]
      });
      return;
    }
    e.value === void 0 ? (s || i === "defaulted" && !a) && (t.value[n] = void 0) : t.value[n] = e.value;
  }
}
const Qa = [];
function Xr(e) {
  const t = Object.keys(e.shape), n = Object.getOwnPropertySymbols(e.shape), r = n.length ? n : Qa, i = r.length ? [...t, ...r] : t;
  for (const s of i)
    if (!e.shape?.[s]?._zod?.traits?.has("$ZodType"))
      throw new Error(`Invalid element at key "${String(s)}": expected a Zod schema`);
  const o = Co(e.shape);
  return {
    ...e,
    allKeys: i,
    symbolKeys: r,
    // string-only: handleCatchall matches it against `for...in`, which never yields a symbol
    keySet: new Set(t),
    numKeys: t.length,
    optionalKeys: new Set(o)
  };
}
function Yr(e, t, n, r, i, o, s) {
  const a = [], l = i.keySet, u = i.catchall._zod, d = u.def.type, m = u.optin, p = u.optout;
  let b = 0;
  for (const _ in t) {
    if (s && n.issues.length !== b) {
      if (se(n, b))
        break;
      b = n.issues.length;
    }
    if (l.has(_))
      continue;
    if (_ === "__proto__") {
      d === "never" && a.push(_);
      continue;
    }
    if (d === "never") {
      a.push(_);
      continue;
    }
    const k = u.run({ value: t[_], issues: [] }, r);
    k instanceof Promise ? e.push(k.then((T) => Je(T, n, _, t, m, p))) : Je(k, n, _, t, m, p);
  }
  return a.length && n.issues.push({
    code: "unrecognized_keys",
    keys: a,
    input: t,
    inst: o,
    // Describes the shape of the input, not the validity of the parsed value, so it never aborts. The parse still fails; the schema's own checks just get to run first, and an enclosing intersection can reconcile the key against a sibling operand.
    continue: !0
  }), e.length ? Promise.all(e).then(() => n) : n;
}
const ec = /* @__PURE__ */ f("$ZodObject", (e, t) => {
  R.init(e, t);
  const n = Object.getOwnPropertyDescriptor(t, "shape"), r = n?.get ? n.get.raw : t.shape ?? {};
  if (r) {
    const u = () => {
      const d = { ...r };
      return Object.defineProperty(t, "shape", { value: d }), u.raw = d, d;
    };
    u.raw = r, Object.defineProperty(t, "shape", { get: u });
  }
  const i = Gt(() => Xr(t));
  O(e, "propValues", (u) => {
    const d = u.def.shape, m = {};
    for (const p in d) {
      const b = d[p]._zod;
      if (b.values) {
        Object.prototype.hasOwnProperty.call(m, p) || he(m, p, /* @__PURE__ */ new Set());
        for (const _ of b.values)
          m[p].add(_);
        b.optin !== void 0 && m[p].add(void 0);
      }
    }
    return m;
  });
  const o = Ke, s = t.catchall;
  let a;
  const l = re.memoizer;
  l?.attach(e), e._zod.parse = (u, d) => {
    a ?? (a = i.value);
    const m = u.value;
    if (!o(m))
      return u.issues.push({
        expected: "object",
        code: "invalid_type",
        input: m,
        inst: e
      }), u;
    u.value = l ? l.alloc(e, u, {}, d) : {};
    const p = [], b = a.shape, _ = d?.abortEarly;
    let k = u.issues.length;
    for (const T of a.allKeys) {
      if (_ && u.issues.length !== k) {
        if (se(u, k))
          break;
        k = u.issues.length;
      }
      if (T === "__proto__")
        continue;
      const S = b[T], j = S._zod.optin, K = S._zod.optout, ye = S._zod.run({ value: m[T], issues: [] }, d);
      ye instanceof Promise ? p.push(ye.then((U) => Je(U, u, T, m, j, K))) : Je(ye, u, T, m, j, K);
    }
    return s ? Yr(p, m, u, d, i.value, e, _ === !0) : p.length ? Promise.all(p).then(() => u) : u;
  };
}), tc = /* @__PURE__ */ f("$ZodObjectJIT", (e, t) => {
  ec.init(e, t);
  const n = e._zod.parse, r = Gt(() => Xr(t)), i = re.memoizer, o = (b) => {
    const _ = r.value, k = _.symbolKeys, T = new la(["payload", "ctx"], { shape: b, inst: e, memo: i, syms: k }), S = (U) => `shape[${U}]._zod.run({ value: input[${U}], issues: [] }, ctx)`, j = (U, D) => `
          let ${U}_ab = false;
          for (let i = 0; i < ${U}.issues.length; i++) {
            const iss = ${U}.issues[i];
            iss.path = iss.path ? [${D}, ...iss.path] : [${D}];
            payload.issues.push(iss);
            if (iss.continue !== true) ${U}_ab = true;
          }
          if (${U}_ab && ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }`;
    T.write("const input = payload.value;");
    const K = /* @__PURE__ */ Object.create(null);
    let ye = 0;
    for (const U of _.allKeys)
      K[U] = `key_${ye++}`;
    T.write(i ? "const newResult = memo.alloc(inst, payload, {}, ctx);" : "const newResult = {};");
    for (const U of _.allKeys) {
      if (U === "__proto__")
        continue;
      const D = K[U], oe = typeof U == "symbol" ? `syms[${k.indexOf(U)}]` : Do(U), lt = `${oe} in input`, ln = b[U], dt = ln?._zod?.optin, dn = dt !== void 0, Wi = ln?._zod?.optout === "optional";
      if (T.write(`const ${D} = ${S(oe)};`), dn && Wi) {
        const Ji = dt === "optional" ? `${D}_present` : `${D}.value !== undefined || ${D}_present`;
        T.write(`
        const ${D}_present = ${lt};
        if (!${D}.issues.length || ${D}_present) {
          if (${D}.issues.length) {${j(D, oe)}
          }

          if (${Ji}) {
            newResult[${oe}] = ${D}.value;
          }
        }

      `);
      } else dn ? (T.write(`
        if (${D}.issues.length) {${j(D, oe)}
        }
      `), dt === "defaulted" ? T.write(`newResult[${oe}] = ${D}.value;`) : T.write(`
        if (${D}.value !== undefined || ${lt}) {
          newResult[${oe}] = ${D}.value;
        }
      `)) : T.write(`
        const ${D}_present = ${lt};
        if (${D}.issues.length) {${j(D, oe)}
        }
        if (!${D}_present && !${D}.issues.length) {
          payload.issues.push({
            code: "invalid_type",
            expected: "nonoptional",
            input: undefined,
            path: [${oe}]
          });
          if (ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }
        }

        if (${D}_present) {
          newResult[${oe}] = ${D}.value;
        }

      `);
    }
    return T.write("payload.value = newResult;"), T.write("return payload;"), T.compile();
  };
  let s;
  const a = Ke, l = !re.jitless, d = l && Ro.value, m = t.catchall;
  let p;
  e._zod.parse = (b, _) => {
    p ?? (p = r.value);
    const k = b.value;
    return a(k) ? l && d && _?.async === !1 && _.jitless !== !0 ? (s || (s = o(t.shape)), b = s(b, _), m ? Yr([], k, b, _, p, e, _?.abortEarly === !0) : b) : n(b, _) : (b.issues.push({
      expected: "object",
      code: "invalid_type",
      input: k,
      inst: e
    }), b);
  };
});
function Pn(e, t, n, r) {
  for (const o of e)
    if (o.issues.length === 0)
      return t.value = o.value, t;
  const i = e.filter((o) => !se(o));
  return i.length === 1 ? (t.value = i[0].value, i[0]) : (t.issues.push({
    code: "invalid_union",
    input: t.value,
    inst: n,
    errors: e.map((o) => o.issues.map((s) => ue(s, r, ie())))
  }), t);
}
const nc = /* @__PURE__ */ f("$ZodUnion", (e, t) => {
  R.init(e, t), O(e, "optin", (r) => r.def.options.some((i) => i._zod.optin === "defaulted") ? "defaulted" : r.def.options.some((i) => i._zod.optin !== void 0) ? "optional" : void 0), O(e, "optout", (r) => r.def.options.some((i) => i._zod.optout === "optional") ? "optional" : void 0), O(e, "values", (r) => {
    if (r.def.options.every((i) => i._zod.values))
      return new Set(r.def.options.flatMap((i) => Array.from(i._zod.values)));
  }), O(e, "pattern", (r) => {
    if (r.def.options.every((i) => i._zod.pattern)) {
      const i = r.def.options.map((o) => o._zod.pattern);
      return new RegExp(`^(${i.map((o) => Kt(o.source)).join("|")})$`);
    }
  });
  const n = t.options.length === 1 ? t.options[0]._zod.run : null;
  e._zod.parse = (r, i) => {
    if (n)
      return n(r, i);
    let o = !1;
    const s = [];
    for (const a of t.options) {
      const l = a._zod.run({
        value: r.value,
        issues: []
      }, i);
      if (l instanceof Promise)
        s.push(l), o = !0;
      else {
        if (l.issues.length === 0)
          return l;
        s.push(l);
      }
    }
    return o ? Promise.all(s).then((a) => Pn(a, r, e, i)) : Pn(s, r, e, i);
  };
}), rc = /* @__PURE__ */ f("$ZodIntersection", (e, t) => {
  R.init(e, t), e._zod.parse = (n, r) => {
    const i = n.value, o = t.left._zod.run({ value: i, issues: [] }, r), s = t.right._zod.run({ value: i, issues: [] }, r);
    return o instanceof Promise || s instanceof Promise ? Promise.all([o, s]).then(([l, u]) => En(n, l, u)) : En(n, o, s);
  };
});
function At(e, t) {
  if (e === t)
    return { valid: !0, data: e };
  if (e instanceof Date && t instanceof Date && +e == +t)
    return { valid: !0, data: e };
  if (Ee(e) && Ee(t)) {
    const n = Object.keys(t), r = Object.keys(e).filter((o) => n.indexOf(o) !== -1), i = { ...e, ...t };
    Object.prototype.hasOwnProperty.call(i, "__proto__") && delete i.__proto__;
    for (const o of r) {
      if (o === "__proto__")
        continue;
      const s = At(e[o], t[o]);
      if (!s.valid)
        return {
          valid: !1,
          mergeErrorPath: [o, ...s.mergeErrorPath]
        };
      i[o] = s.data;
    }
    return { valid: !0, data: i };
  }
  if (Array.isArray(e) && Array.isArray(t)) {
    if (e.length !== t.length)
      return { valid: !1, mergeErrorPath: [] };
    const n = [];
    for (let r = 0; r < e.length; r++) {
      const i = e[r], o = t[r], s = At(i, o);
      if (!s.valid)
        return {
          valid: !1,
          mergeErrorPath: [r, ...s.mergeErrorPath]
        };
      n.push(s.data);
    }
    return { valid: !0, data: n };
  }
  return { valid: !1, mergeErrorPath: [] };
}
function En(e, t, n) {
  const r = /* @__PURE__ */ new Map();
  let i;
  const o = /* @__PURE__ */ new Map(), s = (u, d) => {
    let m;
    if (u.code === "unrecognized_keys" && !u.path?.length)
      i ?? (i = u), m = u.keys;
    else if (u.code === "invalid_key" && u.origin === "record" && u.path?.length === 1) {
      const p = String(u.path[0]);
      o.has(p) || o.set(p, u), m = [p];
    } else
      return !1;
    for (const p of m)
      r.has(p) || r.set(p, {}), r.get(p)[d] = !0;
    return !0;
  };
  for (const u of t.issues)
    s(u, "l") || e.issues.push(u);
  for (const u of n.issues)
    s(u, "r") || e.issues.push(u);
  const a = [...r].filter(([, u]) => u.l && u.r).map(([u]) => u);
  if (a.length) {
    const u = i ? a.filter((d) => i.keys.includes(d)) : [];
    u.length && e.issues.push({ ...i, keys: u });
    for (const d of a)
      !u.includes(d) && o.has(d) && e.issues.push(o.get(d));
  }
  const l = At(t.value, n.value);
  if (!l.valid) {
    if (se(e))
      return e;
    throw new Error(`Unmergable intersection. Error path: ${JSON.stringify(l.mergeErrorPath)}`);
  }
  return e.value = l.data, e;
}
const ic = /* @__PURE__ */ f("$ZodRecord", (e, t) => {
  R.init(e, t);
  const n = re.memoizer;
  n?.attach(e), e._zod.parse = (r, i) => {
    const o = r.value;
    if (!Ee(o))
      return r.issues.push({
        expected: "record",
        code: "invalid_type",
        input: o,
        inst: e
      }), r;
    const s = [], a = t.keyType._zod.values;
    if (a && !t.partial) {
      r.value = n ? n.alloc(e, r, {}, i) : {};
      const l = /* @__PURE__ */ new Set();
      for (const d of a)
        if (typeof d == "string" || typeof d == "number" || typeof d == "symbol") {
          if (l.add(typeof d == "number" ? d.toString() : d), d === "__proto__")
            continue;
          const m = t.keyType._zod.run({ value: d, issues: [] }, i);
          if (m instanceof Promise)
            throw new Error("Async schemas not supported in object keys currently");
          if (m.issues.length) {
            r.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: m.issues.map((_) => ue(_, i, ie())),
              input: d,
              path: [d],
              inst: e
            });
            continue;
          }
          const p = m.value;
          if (p === "__proto__")
            continue;
          const b = t.valueType._zod.run({ value: o[d], issues: [] }, i);
          b instanceof Promise ? s.push(b.then((_) => {
            _.issues.length && r.issues.push(...ke(d, _.issues)), r.value[p] = _.value;
          })) : (b.issues.length && r.issues.push(...ke(d, b.issues)), r.value[p] = b.value);
        }
      let u;
      for (const d in o)
        if (!l.has(d))
          if (t.mode === "loose") {
            if (d === "__proto__")
              continue;
            r.value[d] = o[d];
          } else
            u = u ?? [], u.push(d);
      u && u.length > 0 && r.issues.push({
        code: "unrecognized_keys",
        input: o,
        inst: e,
        keys: u,
        continue: !0
      });
    } else {
      r.value = n ? n.alloc(e, r, {}, i) : {};
      let l;
      for (const u of Reflect.ownKeys(o)) {
        if (u === "__proto__" || !Object.prototype.propertyIsEnumerable.call(o, u))
          continue;
        let d = t.keyType._zod.run({ value: u, issues: [] }, i);
        if (d instanceof Promise)
          throw new Error("Async schemas not supported in object keys currently");
        if (typeof u == "string" && Qt.test(u) && d.issues.length) {
          const _ = t.keyType._zod.run({ value: Number(u), issues: [] }, i);
          if (_ instanceof Promise)
            throw new Error("Async schemas not supported in object keys currently");
          _.issues.length === 0 && (d = _);
        }
        if (d.issues.length) {
          t.mode === "loose" ? r.value[u] = o[u] : a ? (l = l ?? [], l.push(u)) : r.issues.push({
            code: "invalid_key",
            origin: "record",
            issues: d.issues.map((_) => ue(_, i, ie())),
            input: u,
            path: [u],
            inst: e
          });
          continue;
        }
        const p = d.value;
        if (p === "__proto__")
          continue;
        const b = t.valueType._zod.run({ value: o[u], issues: [] }, i);
        b instanceof Promise ? s.push(b.then((_) => {
          _.issues.length && r.issues.push(...ke(u, _.issues)), r.value[p] = _.value;
        })) : (b.issues.length && r.issues.push(...ke(u, b.issues)), r.value[p] = b.value);
      }
      l && l.length > 0 && r.issues.push({
        code: "unrecognized_keys",
        input: o,
        inst: e,
        keys: l,
        continue: !0
      });
    }
    return s.length ? Promise.all(s).then(() => r) : r;
  };
}), oc = /* @__PURE__ */ f("$ZodEnum", (e, t) => {
  R.init(e, t);
  const n = wt(t.entries), r = new Set(n);
  e._zod.values = r, O(e, "pattern", (i) => {
    const o = wt(i.def.entries).filter((s) => zo.has(typeof s));
    return new RegExp(o.length ? `^(${o.map((s) => xe(s.toString())).join("|")})$` : "^[^\\s\\S]$");
  }), e._zod.parse = (i, o) => {
    const s = i.value;
    return r.has(s) || i.issues.push({
      code: "invalid_value",
      values: n,
      input: s,
      inst: e
    }), i;
  };
}), sc = /* @__PURE__ */ f("$ZodLiteral", (e, t) => {
  R.init(e, t);
  const n = new Set(t.values);
  e._zod.values = n, O(e, "pattern", (r) => {
    const i = r.def.values;
    return new RegExp(i.length ? `^(${i.map((o) => typeof o == "string" ? xe(o) : o ? xe(o.toString()) : String(o)).join("|")})$` : "^[^\\s\\S]$");
  }), e._zod.parse = (r, i) => {
    const o = r.value;
    return n.has(o) || r.issues.push({
      code: "invalid_value",
      values: t.values,
      input: o,
      inst: e
    }), r;
  };
}), ac = /* @__PURE__ */ f("$ZodTransform", (e, t) => {
  R.init(e, t), e._zod.optin = "optional", re.memoizer?.guard(e), e._zod.parse = (n, r) => {
    if (r.direction === "backward")
      throw new Lr(e.constructor.name);
    const i = t.transform(n.value, n);
    if (r.async)
      return (i instanceof Promise ? i : Promise.resolve(i)).then((s) => (n.value = s, n));
    if (i instanceof Promise)
      throw new be();
    return n.value = i, n;
  };
});
function xn(e, t) {
  return e.value = t.issues.length ? void 0 : t.value, e;
}
const Qr = /* @__PURE__ */ f("$ZodOptional", (e, t) => {
  R.init(e, t), O(e, "optin", (n) => n.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional"), e._zod.optout = "optional", O(e, "values", (n) => {
    const r = n.def.innerType._zod.values;
    return r ? /* @__PURE__ */ new Set([...r, void 0]) : void 0;
  }), O(e, "pattern", (n) => {
    const r = n.def.innerType._zod.pattern;
    return r ? new RegExp(`^(${Kt(r.source)})?$`) : void 0;
  }), e._zod.parse = (n, r) => {
    if (n.value === void 0) {
      if (t.innerType._zod.optin !== "defaulted")
        return n;
      const i = t.innerType._zod.run({ value: n.value, issues: [] }, r);
      return i instanceof Promise ? i.then((o) => xn(n, o)) : xn(n, i);
    }
    return t.innerType._zod.run(n, r);
  };
}), cc = /* @__PURE__ */ f("$ZodExactOptional", (e, t) => {
  Qr.init(e, t), O(e, "values", (n) => n.def.innerType._zod.values), O(e, "pattern", (n) => n.def.innerType._zod.pattern), e._zod.parse = (n, r) => t.innerType._zod.run(n, r);
}), uc = /* @__PURE__ */ f("$ZodNullable", (e, t) => {
  R.init(e, t), O(e, "optin", (n) => n.def.innerType._zod.optin), O(e, "optout", (n) => n.def.innerType._zod.optout), O(e, "pattern", (n) => {
    const r = n.def.innerType._zod.pattern;
    return r ? new RegExp(`^(${Kt(r.source)}|null)$`) : void 0;
  }), O(e, "values", (n) => n.def.innerType._zod.values ? /* @__PURE__ */ new Set([...n.def.innerType._zod.values, null]) : void 0), e._zod.parse = (n, r) => n.value === null ? n : t.innerType._zod.run(n, r);
}), lc = /* @__PURE__ */ f("$ZodDefault", (e, t) => {
  R.init(e, t), e._zod.optin = "defaulted", O(e, "values", (n) => n.def.innerType._zod.values), e._zod.parse = (n, r) => {
    if (r.direction === "backward")
      return t.innerType._zod.run(n, r);
    if (n.value === void 0)
      return n.value = t.defaultValue, n;
    const i = t.innerType._zod.run(n, r);
    return i instanceof Promise ? i.then((o) => On(o, t)) : On(i, t);
  };
});
function On(e, t) {
  return e.value === void 0 && (e.value = t.defaultValue), e;
}
const dc = /* @__PURE__ */ f("$ZodPrefault", (e, t) => {
  R.init(e, t), e._zod.optin = "defaulted", O(e, "values", (n) => n.def.innerType._zod.values), e._zod.parse = (n, r) => (r.direction === "backward" || n.value === void 0 && (n.value = t.defaultValue), t.innerType._zod.run(n, r));
}), pc = /* @__PURE__ */ f("$ZodNonOptional", (e, t) => {
  R.init(e, t), O(e, "values", (n) => {
    const r = n.def.innerType._zod.values;
    return r ? new Set([...r].filter((i) => i !== void 0)) : void 0;
  }), e._zod.parse = (n, r) => {
    const i = t.innerType._zod.run(n, r);
    return i instanceof Promise ? i.then((o) => jn(o, e)) : jn(i, e);
  };
});
function jn(e, t) {
  return !e.issues.length && e.value === void 0 && e.issues.push({
    code: "invalid_type",
    expected: "nonoptional",
    input: e.value,
    inst: t
  }), e;
}
function Dn(e, t, n, r) {
  return t.issues.length ? (e.value = n.catchValue({
    ...t,
    value: e.value,
    error: {
      issues: t.issues.map((i) => ue(i, r, ie()))
    },
    input: e.value
  }), e) : (e.value = t.value, t.memo && (e.memo = !0), e);
}
const fc = /* @__PURE__ */ f("$ZodCatch", (e, t) => {
  R.init(e, t), O(e, "optin", (n) => n.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional"), O(e, "optout", (n) => n.def.innerType._zod.optout), O(e, "values", (n) => n.def.innerType._zod.values), e._zod.parse = (n, r) => {
    if (r.direction === "backward")
      return t.innerType._zod.run(n, r);
    const i = t.innerType._zod.run({ value: n.value, issues: [] }, r);
    return i instanceof Promise ? i.then((o) => Dn(n, o, t, r)) : Dn(n, i, t, r);
  };
}), ei = /* @__PURE__ */ f("$ZodPipe", (e, t) => {
  R.init(e, t), O(e, "values", (n) => n.def.in._zod.values), O(e, "optin", (n) => n.def.in._zod.optin), O(e, "optout", (n) => n.def.out._zod.optout), O(e, "propValues", (n) => n.def.in._zod.propValues), e._zod.parse = (n, r) => {
    if (r.direction === "backward") {
      const o = t.out._zod.run(n, r);
      return o instanceof Promise ? o.then((s) => Me(s, t.in, r)) : Me(o, t.in, r);
    }
    const i = t.in._zod.run(n, r);
    return i instanceof Promise ? i.then((o) => Me(o, t.out, r)) : Me(i, t.out, r);
  };
});
function Me(e, t, n) {
  return e.issues.some((r) => r.code !== "unrecognized_keys") ? (e.aborted = !0, e) : t._zod.run({ value: e.value, issues: e.issues }, n);
}
const mc = /* @__PURE__ */ f("$ZodPreprocess", (e, t) => {
  ei.init(e, t);
}), hc = /* @__PURE__ */ f("$ZodReadonly", (e, t) => {
  R.init(e, t), O(e, "propValues", (n) => n.def.innerType._zod.propValues), O(e, "values", (n) => n.def.innerType._zod.values), O(e, "optin", (n) => n.def.innerType?._zod?.optin), O(e, "optout", (n) => n.def.innerType?._zod?.optout), e._zod.parse = (n, r) => {
    if (r.direction === "backward")
      return t.innerType._zod.run(n, r);
    const i = t.innerType._zod.run(n, r);
    return i instanceof Promise ? i.then(Nn) : Nn(i);
  };
});
function Nn(e) {
  return e.memo || (e.value = Object.freeze(e.value)), e;
}
const gc = /* @__PURE__ */ f("$ZodLazy", (e, t) => {
  R.init(e, t), Oo(e._zod, "innerType", () => {
    const n = t;
    return n._cachedInner || (n._cachedInner = t.getter()), n._cachedInner;
  }), O(e, "pattern", (n) => n.innerType?._zod?.pattern), O(e, "propValues", (n) => n.innerType?._zod?.propValues), O(e, "optin", (n) => n.innerType?._zod?.optin ?? void 0), O(e, "optout", (n) => n.innerType?._zod?.optout ?? void 0), e._zod.parse = (n, r) => e._zod.innerType._zod.run(n, r);
}), yc = /* @__PURE__ */ f("$ZodCustom", (e, t) => {
  J.init(e, t), R.init(e, t), e._zod.parse = (n, r) => n, e._zod.check = (n) => {
    const r = n.value, i = t.fn(r);
    if (i instanceof Promise)
      return i.then((o) => Rn(o, n, r, e));
    Rn(i, n, r, e);
  };
});
function Rn(e, t, n, r) {
  if (!e) {
    const i = {
      code: "custom",
      input: n,
      inst: r,
      // incorporates params.error into issue reporting
      path: [...r._zod.def.path ?? []],
      // incorporates params.error into issue reporting
      continue: !r._zod.def.abort
      // params: inst._zod.def.params,
    };
    r._zod.def.params && (i.params = r._zod.def.params), t.issues.push(Le(i));
  }
}
class bc extends Error {
  constructor() {
    super("Cannot parse a reference cycle that closes through a transform"), this.name = "ZodCyclicError";
  }
}
const Pt = "~memo", zn = [];
function ti(e) {
  return e !== null && typeof e == "object";
}
function ht(e) {
  return e.map((t) => t.path ? { ...t, path: t.path.slice() } : { ...t });
}
const ni = /* @__PURE__ */ new WeakMap(), Re = 0, Fe = 1, Ce = 2;
function Ge(e, t, n) {
  const r = ni.get(e);
  if (r !== void 0)
    return r ? Ce : Re;
  if (t.has(e))
    return Ce;
  t.add(e);
  let i = Re;
  const o = (d) => {
    if (i !== Ce && d?._zod) {
      const m = Ge(d, t);
      m > i && (i = m);
    }
  }, s = (d, m) => {
    let p = Re;
    for (const b of Reflect.ownKeys(d)) {
      const _ = Object.getOwnPropertyDescriptor(d, b);
      if (!_.enumerable)
        continue;
      const k = _.get ? Fe : _.value?._zod ? Ge(_.value, t) : Re;
      k > p && (p = k);
    }
    return p;
  }, a = (d) => {
    d > i && (i = d);
  }, l = e._zod.def;
  switch (l.type) {
    case "object": {
      const d = Er(l);
      a(d ? s(d) : Fe), o(l.catchall);
      break;
    }
    case "array":
      o(l.element);
      break;
    case "tuple":
      for (const d of l.items)
        o(d);
      o(l.rest);
      break;
    case "record":
    case "map":
      o(l.keyType), o(l.valueType);
      break;
    case "set":
      o(l.valueType);
      break;
    case "union":
      for (const d of l.options)
        o(d);
      break;
    case "intersection":
      o(l.left), o(l.right);
      break;
    case "optional":
    case "nullable":
    case "default":
    case "prefault":
    case "catch":
    case "readonly":
    case "nonoptional":
    case "promise":
    case "success":
      o(l.innerType);
      break;
    case "pipe":
      o(l.in), o(l.out);
      break;
    case "function":
      o(l.input), o(l.output);
      break;
    // `$ZodLazy` caches its inner on the def, so a resolved edge is followed exactly
    case "lazy": {
      const d = l._cachedInner ?? void 0;
      a(d ? Ge(d, t) : Fe);
      break;
    }
    // a leaf by choice: `parts` are regex fragments, not data positions
    case "template_literal":
    // leaves
    case "string":
    case "number":
    case "int":
    case "boolean":
    case "bigint":
    case "symbol":
    case "undefined":
    case "null":
    case "void":
    case "never":
    case "any":
    case "unknown":
    case "date":
    case "nan":
    case "enum":
    case "literal":
    case "file":
    case "transform":
    case "custom":
      break;
    default:
      for (const d in l) {
        const m = Object.getOwnPropertyDescriptor(l, d);
        if (!m || m.get)
          continue;
        const p = m.value;
        if (!(!p || typeof p != "object")) {
          if (p._zod)
            o(p);
          else if (Array.isArray(p))
            for (const b of p)
              o(b);
        }
      }
  }
  return t.delete(e), _c(e, i);
}
function _c(e, t) {
  return t !== Fe && ni.set(e, t === Ce), t;
}
function vc(e, t) {
  let n = e.buckets.get(t);
  return n || (n = /* @__PURE__ */ new WeakMap(), e.buckets.set(t, n)), n;
}
let Be;
const Ue = [], Ic = {
  alloc(e, t, n) {
    const r = Be;
    if (!r)
      return n;
    Be = void 0;
    const i = { value: n, issues: null };
    return r.set(t.value, i), Ue.push(i), n;
  },
  guard(e) {
    var t;
    (t = e._zod).deferred ?? (t.deferred = []), e._zod.deferred.push(() => {
      const n = e._zod.parse, r = (i, o) => {
        if (o.direction !== "backward" && kc(o, i.value))
          throw new bc();
        return n(i, o);
      };
      e._zod.parse = r, e._zod.run === n && (e._zod.run = r);
    });
  },
  attach(e) {
    var t;
    let n, r = !1, i, o;
    (t = e._zod).deferred ?? (t.deferred = []), e._zod.deferred.push(() => {
      const s = e._zod.parse, a = (l, u) => {
        if (n === void 0) {
          const S = Ge(e, /* @__PURE__ */ new Set());
          if (S === Re)
            return e._zod.parse = s, e._zod.run === a && (e._zod.run = s), s(l, u);
          S === Ce || r ? n = !0 : r = !0;
        }
        const d = l.value;
        if (!ti(d))
          return s(l, u);
        let m = u[Pt];
        m || (m = { buckets: /* @__PURE__ */ new WeakMap(), backEdges: void 0 }, u[Pt] = m);
        let p;
        i === u ? p = o : (p = vc(m, e), i = u, o = p);
        const b = p.get(d);
        if (b)
          return l.value = b.value, b.issues ? b.issues.length && l.issues.push(...ht(b.issues)) : (l.memo = !0, m.backEdges ?? (m.backEdges = /* @__PURE__ */ new WeakSet()), m.backEdges.add(b.value)), l;
        Be = p;
        const _ = Ue.length, k = s(l, u);
        Be = void 0;
        const T = Ue.length > _ ? Ue.pop() : void 0;
        return k instanceof Promise ? k.then((S) => (T && (T.issues = S.issues.length ? ht(S.issues) : zn), S)) : (T && (T.issues = k.issues.length ? ht(k.issues) : zn), k);
      };
      e._zod.parse = a, e._zod.run === s && (e._zod.run = a);
    });
  }
};
function wc() {
  return Ic;
}
function kc(e, t) {
  const n = e[Pt]?.backEdges;
  return n !== void 0 && ti(t) && n.has(t);
}
const Tc = () => {
  const e = {
    string: { unit: "characters", verb: "to have" },
    file: { unit: "bytes", verb: "to have" },
    array: { unit: "items", verb: "to have" },
    set: { unit: "items", verb: "to have" },
    map: { unit: "entries", verb: "to have" }
  };
  function t(o) {
    return e[o] ?? null;
  }
  const n = {
    regex: "input",
    email: "email address",
    url: "URL",
    emoji: "emoji",
    uuid: "UUID",
    uuidv4: "UUIDv4",
    uuidv6: "UUIDv6",
    nanoid: "nanoid",
    guid: "GUID",
    cuid: "cuid",
    cuid2: "cuid2",
    ulid: "ULID",
    xid: "XID",
    ksuid: "KSUID",
    datetime: "ISO datetime",
    date: "ISO date",
    time: "ISO time",
    duration: "ISO duration",
    ipv4: "IPv4 address",
    ipv6: "IPv6 address",
    mac: "MAC address",
    cidrv4: "IPv4 range",
    cidrv6: "IPv6 range",
    base64: "base64-encoded string",
    base64url: "base64url-encoded string",
    json_string: "JSON string",
    e164: "E.164 number",
    currency_code: "currency code",
    credit_card: "credit card number",
    iban: "IBAN",
    jwt: "JWT",
    template_literal: "input"
  }, r = {
    // Compatibility: "nan" -> "NaN" for display
    nan: "NaN"
    // All other type names omitted - they fall back to raw values via ?? operator
  };
  function i(o, s) {
    return o === "number" && typeof s == "number" && !Number.isFinite(s) ? String(s) : r[o] ?? o;
  }
  return (o) => {
    switch (o.code) {
      case "invalid_type": {
        const s = i(o.expected), a = Ko(o.input), l = i(a, o.input);
        return `Invalid input: expected ${s}, received ${l}`;
      }
      case "invalid_value":
        return o.values.length === 1 ? `Invalid input: expected ${Nr(o.values[0])}` : `Invalid option: expected one of ${yn(o.values, "|")}`;
      case "too_big": {
        const s = o.exact ? "exactly " : o.inclusive ? "<=" : "<", a = t(o.origin);
        return a ? `Too big: expected ${o.origin ?? "value"} to have ${s}${o.maximum.toString()} ${a.unit ?? "elements"}` : `Too big: expected ${o.origin ?? "value"} to be ${s}${o.maximum.toString()}`;
      }
      case "too_small": {
        const s = o.exact ? "exactly " : o.inclusive ? ">=" : ">", a = t(o.origin);
        return a ? `Too small: expected ${o.origin} to have ${s}${o.minimum.toString()} ${a.unit}` : `Too small: expected ${o.origin} to be ${s}${o.minimum.toString()}`;
      }
      case "invalid_format": {
        const s = o;
        return s.format === "starts_with" ? `Invalid string: must start with "${s.prefix}"` : s.format === "ends_with" ? `Invalid string: must end with "${s.suffix}"` : s.format === "includes" ? `Invalid string: must include "${s.includes}"` : s.format === "regex" ? `Invalid string: must match pattern ${s.pattern}` : `Invalid ${n[s.format] ?? o.format}`;
      }
      case "not_multiple_of":
        return `Invalid number: must be a multiple of ${o.divisor}`;
      case "unrecognized_keys":
        return `Unrecognized key${o.keys.length > 1 ? "s" : ""}: ${yn(o.keys, ", ")}`;
      case "invalid_key":
        return `Invalid key in ${o.origin}`;
      case "invalid_union":
        return o.options && Array.isArray(o.options) && o.options.length > 0 ? `Invalid discriminator value. Expected ${o.options.map((a) => `'${a}'`).join(" | ")}` : o.inclusive === !1 ? "Invalid input: more than one option matched" : "Invalid input";
      case "invalid_element":
        return `Invalid value in ${o.origin}`;
      default:
        return "Invalid input";
    }
  };
};
function Sc() {
  return {
    localeError: Tc()
  };
}
var Cn;
class Ac {
  constructor() {
    this._map = /* @__PURE__ */ new WeakMap(), this._idmap = /* @__PURE__ */ new Map();
  }
  add(t, ...n) {
    const r = n[0];
    return this._map.set(t, r), r && typeof r == "object" && "id" in r && this._idmap.set(r.id, t), this;
  }
  clear() {
    return this._map = /* @__PURE__ */ new WeakMap(), this._idmap = /* @__PURE__ */ new Map(), this;
  }
  remove(t) {
    const n = this._map.get(t);
    return n && typeof n == "object" && "id" in n && this._idmap.delete(n.id), this._map.delete(t), this;
  }
  get(t) {
    const n = t._zod.parent;
    if (n) {
      const r = { ...this.get(n) ?? {} };
      delete r.id;
      const i = { ...r, ...this._map.get(t) };
      return Object.keys(i).length ? i : void 0;
    }
    return this._map.get(t);
  }
  has(t) {
    return this._map.has(t);
  }
}
function Pc() {
  return new Ac();
}
(Cn = globalThis).__zod_globalRegistry ?? (Cn.__zod_globalRegistry = Pc());
const ze = globalThis.__zod_globalRegistry;
function ri(e) {
  return e.checks && (e.checks = [...e.checks]), e;
}
// @__NO_SIDE_EFFECTS__
function Ec(e, t) {
  return new e(ri({ type: "string", ...w(t) }));
}
// @__NO_SIDE_EFFECTS__
function xc(e, t) {
  return new e({
    type: "string",
    format: "email",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Oc(e, t) {
  return new e({
    type: "string",
    format: "guid",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function jc(e, t) {
  return new e({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Dc(e, t) {
  return new e({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: !1,
    version: "v4",
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Nc(e, t) {
  return new e({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: !1,
    version: "v6",
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Rc(e, t) {
  return new e({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: !1,
    version: "v7",
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function zc(e, t) {
  return new e({
    type: "string",
    format: "url",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Cc(e, t) {
  return new e({
    type: "string",
    format: "emoji",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function $c(e, t) {
  return new e({
    type: "string",
    format: "nanoid",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Lc(e, t) {
  return new e({
    type: "string",
    format: "cuid",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Mc(e, t) {
  return new e({
    type: "string",
    format: "cuid2",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Bc(e, t) {
  return new e({
    type: "string",
    format: "ulid",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Uc(e, t) {
  return new e({
    type: "string",
    format: "xid",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Zc(e, t) {
  return new e({
    type: "string",
    format: "ksuid",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function qc(e, t) {
  return new e({
    type: "string",
    format: "ipv4",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Fc(e, t) {
  return new e({
    type: "string",
    format: "ipv6",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Gc(e, t) {
  return new e({
    type: "string",
    format: "cidrv4",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Kc(e, t) {
  return new e({
    type: "string",
    format: "cidrv6",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Vc(e, t) {
  return new e({
    type: "string",
    format: "base64",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Wc(e, t) {
  return new e({
    type: "string",
    format: "base64url",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Jc(e, t) {
  return new e({
    type: "string",
    format: "e164",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Hc(e, t) {
  return new e({
    type: "string",
    format: "jwt",
    check: "string_format",
    abort: !1,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Xc(e, t) {
  return new e({
    type: "string",
    format: "datetime",
    check: "string_format",
    offset: !1,
    local: !1,
    precision: null,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Yc(e, t) {
  return new e({
    type: "string",
    format: "date",
    check: "string_format",
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function Qc(e, t) {
  return new e({
    type: "string",
    format: "time",
    check: "string_format",
    precision: null,
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function eu(e, t) {
  return new e({
    type: "string",
    format: "duration",
    check: "string_format",
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function tu(e, t) {
  return new e(ri({ type: "number", checks: [], ...w(t) }));
}
// @__NO_SIDE_EFFECTS__
function nu(e, t) {
  return new e({
    type: "number",
    check: "number_format",
    abort: !1,
    format: "safeint",
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function ru(e, t) {
  return new e({
    type: "boolean",
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function iu(e, t) {
  return new e({
    type: "null",
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function ou(e) {
  return new e({
    type: "unknown"
  });
}
// @__NO_SIDE_EFFECTS__
function su(e, t) {
  return new e({
    type: "never",
    ...w(t)
  });
}
// @__NO_SIDE_EFFECTS__
function $n(e, t) {
  return new Ur({
    check: "less_than",
    ...w(t),
    value: e,
    inclusive: !1
  });
}
// @__NO_SIDE_EFFECTS__
function gt(e, t) {
  return new Ur({
    check: "less_than",
    ...w(t),
    value: e,
    inclusive: !0
  });
}
// @__NO_SIDE_EFFECTS__
function Ln(e, t) {
  return new Zr({
    check: "greater_than",
    ...w(t),
    value: e,
    inclusive: !1
  });
}
// @__NO_SIDE_EFFECTS__
function yt(e, t) {
  return new Zr({
    check: "greater_than",
    ...w(t),
    value: e,
    inclusive: !0
  });
}
// @__NO_SIDE_EFFECTS__
function Mn(e, t) {
  return new Ys({
    check: "multiple_of",
    ...w(t),
    value: e
  });
}
// @__NO_SIDE_EFFECTS__
function ii(e, t) {
  return new ea({
    check: "max_length",
    ...w(t),
    maximum: e
  });
}
// @__NO_SIDE_EFFECTS__
function He(e, t) {
  return new ta({
    check: "min_length",
    ...w(t),
    minimum: e
  });
}
// @__NO_SIDE_EFFECTS__
function oi(e, t) {
  return new na({
    check: "length_equals",
    ...w(t),
    length: e
  });
}
// @__NO_SIDE_EFFECTS__
function au(e, t) {
  return new ra({
    check: "string_format",
    format: "regex",
    ...w(t),
    pattern: e
  });
}
// @__NO_SIDE_EFFECTS__
function cu(e) {
  return new ia({
    check: "string_format",
    format: "lowercase",
    ...w(e)
  });
}
// @__NO_SIDE_EFFECTS__
function uu(e) {
  return new oa({
    check: "string_format",
    format: "uppercase",
    ...w(e)
  });
}
// @__NO_SIDE_EFFECTS__
function lu(e, t) {
  return new sa({
    check: "string_format",
    format: "includes",
    ...w(t),
    includes: e
  });
}
// @__NO_SIDE_EFFECTS__
function du(e, t) {
  return new aa({
    check: "string_format",
    format: "starts_with",
    ...w(t),
    prefix: e
  });
}
// @__NO_SIDE_EFFECTS__
function pu(e, t) {
  return new ca({
    check: "string_format",
    format: "ends_with",
    ...w(t),
    suffix: e
  });
}
// @__NO_SIDE_EFFECTS__
function De(e) {
  return new ua({
    check: "overwrite",
    tx: e
  });
}
// @__NO_SIDE_EFFECTS__
function fu(e) {
  return /* @__PURE__ */ De((t) => t.normalize(e));
}
// @__NO_SIDE_EFFECTS__
function mu() {
  return /* @__PURE__ */ De((e) => e.trim());
}
// @__NO_SIDE_EFFECTS__
function hu() {
  return /* @__PURE__ */ De((e) => e.toLowerCase());
}
// @__NO_SIDE_EFFECTS__
function gu() {
  return /* @__PURE__ */ De((e) => e.toUpperCase());
}
// @__NO_SIDE_EFFECTS__
function yu() {
  return /* @__PURE__ */ De((e) => No(e));
}
// @__NO_SIDE_EFFECTS__
function bu(e, t, n) {
  return new e({
    type: "array",
    element: t,
    // get element() {
    //   return element;
    // },
    ...w(n)
  });
}
// @__NO_SIDE_EFFECTS__
function _u(e, t, n) {
  return new e({
    type: "custom",
    check: "custom",
    fn: t,
    ...w(n)
  });
}
// @__NO_SIDE_EFFECTS__
function vu(e, t) {
  const n = /* @__PURE__ */ Iu((r) => (r.addIssue = (i) => {
    if (typeof i == "string")
      r.issues.push(Le(i, r.value, n._zod.def));
    else {
      const o = i;
      o.fatal && (o.continue = !1), o.code ?? (o.code = "custom"), "input" in o || (o.input = r.value), o.inst ?? (o.inst = n), o.continue ?? (o.continue = !n._zod.def.abort), r.issues.push(Le(o));
    }
  }, e(r.value, r)), t);
  return n;
}
// @__NO_SIDE_EFFECTS__
function Iu(e, t) {
  const n = new J({
    check: "custom",
    ...w(t)
  });
  return n._zod.check = e, n;
}
function $e(e, ...t) {
  for (const n of t)
    for (const r of Reflect.ownKeys(n))
      Object.prototype.propertyIsEnumerable.call(n, r) && he(e, r, n[r]);
  return e;
}
function si(e) {
  let t = e?.target ?? "draft-2020-12";
  return t === "draft-4" && (t = "draft-04"), t === "draft-7" && (t = "draft-07"), {
    processors: e.processors ?? {},
    metadataRegistry: e?.metadata ?? ze,
    target: t,
    unrepresentable: e?.unrepresentable ?? "throw",
    override: e?.override ?? (() => {
    }),
    io: e?.io ?? "output",
    counter: 0,
    seen: /* @__PURE__ */ new Map(),
    sharedDefsExtractedFor: void 0,
    sharedEmitDoneFor: void 0,
    cycles: e?.cycles ?? "ref",
    reused: e?.reused ?? "inline",
    intersections: [],
    deferred: [],
    external: e?.external ?? void 0
  };
}
function de(e, t, n, r, i) {
  const o = typeof t.unrepresentable == "function" ? t.unrepresentable({ zodSchema: e, path: r.path, message: i }) : t.unrepresentable;
  if (o === "any")
    return !1;
  if (o === void 0 || o === "throw")
    throw new Error(i);
  return Object.assign(n, o), !0;
}
function B(e, t, n = { path: [], schemaPath: [] }) {
  var r;
  const i = e._zod.def, o = t.seen.get(e);
  if (o)
    return o.count++, n.schemaPath.includes(e) && (o.cycle = n.path), o.schema;
  const s = { schema: {}, count: 1, cycle: void 0, path: n.path };
  t.seen.set(e, s), t.sharedDefsExtractedFor = void 0, t.sharedEmitDoneFor = void 0;
  const a = e._zod.toJSONSchema?.();
  if (a)
    s.schema = a;
  else {
    const d = {
      ...n,
      schemaPath: [...n.schemaPath, e],
      path: n.path
    };
    if (e._zod.processJSONSchema)
      e._zod.processJSONSchema(t, s.schema, d);
    else {
      const p = s.schema, b = t.processors[i.type];
      if (!b)
        throw new Error(`[toJSONSchema]: Non-representable type encountered: ${i.type}`);
      b(e, t, p, d);
    }
    const m = e._zod.parent;
    m && (s.ref || (s.ref = m), B(m, t, d), t.seen.get(m).isParent = !0);
  }
  const l = t.metadataRegistry.get(e);
  return l && $e(s.schema, l), t.io === "input" && W(e) && (delete s.schema.examples, delete s.schema.default), t.io === "input" && "_prefault" in s.schema && ((r = s.schema).default ?? (r.default = s.schema._prefault)), delete s.schema._prefault, t.seen.get(e).schema;
}
function Bn(e) {
  return e.replace(/~/g, "~0").replace(/\//g, "~1");
}
function ai(e, t) {
  const n = e.seen.get(t);
  if (!n)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  if (e.external && e.sharedDefsExtractedFor === e.external)
    return;
  const r = /* @__PURE__ */ new Map();
  for (const s of e.seen.entries()) {
    const a = e.metadataRegistry.get(s[0])?.id;
    if (a) {
      const l = r.get(a);
      if (l && l !== s[0])
        throw new Error(`Duplicate schema id "${a}" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.`);
      r.set(a, s[0]);
    }
  }
  const i = (s) => {
    const a = e.target === "draft-2020-12" ? "$defs" : "definitions";
    if (e.external) {
      const m = e.external.registry.get(s[0])?.id, p = e.external.uri ?? ((_) => _);
      if (m)
        return { ref: p(m) };
      const b = s[1].defId ?? s[1].schema.id ?? `schema${e.counter++}`;
      return s[1].defId = b, { defId: b, ref: `${p("__shared")}#/${a}/${Bn(b)}` };
    }
    const l = "#", u = `${l}/${a}/`;
    if (s[1] === n && !s[1].schema.id)
      return { ref: l };
    const d = s[1].schema.id ?? `__schema${e.counter++}`;
    return { defId: d, ref: u + Bn(d) };
  }, o = (s) => {
    if (s[1].schema.$ref)
      return;
    const a = s[1], { ref: l, defId: u } = i(s);
    a.def = { ...a.schema }, u && (a.defId = u);
    const d = a.schema;
    for (const m in d)
      delete d[m];
    d.$ref = l;
  };
  if (e.cycles === "throw")
    for (const s of e.seen.entries()) {
      const a = s[1];
      if (a.cycle)
        throw new Error(`Cycle detected: #/${a.cycle?.join("/")}/<root>

Set the \`cycles\` parameter to \`"ref"\` to resolve cyclical schemas with defs.`);
    }
  for (const s of e.seen.entries()) {
    const a = s[1];
    if (t === s[0]) {
      o(s);
      continue;
    }
    if (e.external) {
      const u = e.external.registry.get(s[0])?.id;
      if (t !== s[0] && u) {
        o(s);
        continue;
      }
    }
    if (e.metadataRegistry.get(s[0])?.id) {
      o(s);
      continue;
    }
    if (a.cycle) {
      o(s);
      continue;
    }
    a.count > 1 && e.reused === "ref" && o(s);
  }
  e.external && (e.sharedDefsExtractedFor = e.external);
}
function ci(e) {
  const t = e.anyOf;
  if (!Array.isArray(t) || t.length === 0 || e.type !== void 0)
    return;
  const n = [];
  for (const r of t) {
    if (!r || typeof r != "object")
      return;
    ci(r);
    const i = Object.keys(r);
    if (i.length !== 1 || i[0] !== "type")
      return;
    const o = r.type;
    for (const s of Array.isArray(o) ? o : [o]) {
      if (typeof s != "string")
        return;
      n.includes(s) || n.push(s);
    }
  }
  delete e.anyOf, e.type = n.length === 1 ? n[0] : n;
}
const ui = /* @__PURE__ */ new Set(["type", "properties", "required", "additionalProperties"]), Un = ["oneOf", "anyOf"];
function Zn(e) {
  const t = e.additionalProperties;
  return t === void 0 || t === !1 || typeof t != "object" || t === null ? null : Object.keys(t).length ? t : null;
}
function Et(e) {
  const t = [];
  for (const o of e) {
    if (typeof o != "object" || o.type !== "object")
      return null;
    for (const s in o)
      if (!ui.has(s))
        return null;
    t.push(o);
  }
  const n = {}, r = /* @__PURE__ */ new Set();
  for (const o of t) {
    for (const s in o.properties) {
      if (Object.prototype.hasOwnProperty.call(n, s))
        continue;
      const a = [];
      for (const u of t) {
        const d = u.properties?.[s] ?? Zn(u);
        d != null && (a.some((m) => JSON.stringify(m) === JSON.stringify(d)) || a.push(d));
      }
      const l = a.length === 1 ? a[0] : Et(a) ?? { allOf: a };
      he(n, s, l);
    }
    for (const s of o.required ?? [])
      r.add(s);
  }
  const i = { type: "object", properties: n };
  if (r.size && (i.required = [...r]), t.every((o) => o.additionalProperties === !1))
    i.additionalProperties = !1;
  else {
    const o = [];
    for (const s of t) {
      const a = Zn(s);
      a && !o.some((l) => JSON.stringify(l) === JSON.stringify(a)) && o.push(a);
    }
    o.length === 1 ? i.additionalProperties = o[0] : o.length > 1 && (i.additionalProperties = { allOf: o });
  }
  return i;
}
function wu(e) {
  const t = e.allOf;
  if (!Array.isArray(t) || t.length < 2)
    return;
  for (const i of ui)
    if (i in e)
      return;
  const n = t.filter((i) => Un.some((o) => Array.isArray(i[o])));
  let r = null;
  if (!n.length)
    r = Et(t);
  else {
    const i = n[0], o = Un.find((l) => Array.isArray(i[l]));
    if (Object.keys(i).length !== 1)
      return;
    const s = t.filter((l) => l !== i), a = i[o].map((l) => Et([...s, l]));
    if (a.some((l) => !l))
      return;
    r = { [o]: a };
  }
  r && (delete e.allOf, $e(e, r));
}
function li(e, t) {
  const n = e.seen.get(t);
  if (!n)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  const r = (a) => {
    const l = e.seen.get(a);
    if (l.ref === null)
      return;
    const u = l.def ?? l.schema, d = { ...u }, m = l.ref;
    if (l.ref = null, m) {
      r(m);
      const b = e.seen.get(m), _ = b.schema;
      if (_.$ref && (e.target === "draft-07" || e.target === "draft-04" || e.target === "openapi-3.0") ? (u.allOf = u.allOf ?? [], u.allOf.push(_)) : $e(u, _), $e(u, d), a._zod.parent === m)
        for (const T in u)
          T === "$ref" || T === "allOf" || T in d || delete u[T];
      if (_.$ref && b.def)
        for (const T in u)
          T === "$ref" || T === "allOf" || T in b.def && JSON.stringify(u[T]) === JSON.stringify(b.def[T]) && delete u[T];
    }
    const p = a._zod.parent;
    if (p && p !== m) {
      r(p);
      const b = e.seen.get(p);
      if (b?.schema.$ref && (u.$ref = b.schema.$ref, b.def))
        for (const _ in u)
          _ === "$ref" || _ === "allOf" || _ in b.def && JSON.stringify(u[_]) === JSON.stringify(b.def[_]) && delete u[_];
    }
    e.override({
      zodSchema: a,
      jsonSchema: u,
      path: l.path ?? []
    });
  };
  if (!e.external || e.sharedEmitDoneFor !== e.external) {
    for (const a of [...e.seen.entries()].reverse())
      r(a[0]);
    if (e.target !== "openapi-3.0")
      for (const a of e.seen.entries())
        ci(a[1].def ?? a[1].schema);
    for (const a of e.deferred)
      a();
    if (e.intersections.length) {
      const a = /* @__PURE__ */ new Map();
      for (const l of e.seen.values())
        for (const u of [l.schema, l.def]) {
          const d = u?.allOf;
          if (!Array.isArray(d))
            continue;
          const m = a.get(d);
          m ? m.push(u) : a.set(d, [u]);
        }
      for (const l of e.intersections)
        for (const u of a.get(l) ?? [])
          wu(u);
    }
  }
  const i = {};
  if (e.target === "draft-2020-12" ? i.$schema = "https://json-schema.org/draft/2020-12/schema" : e.target === "draft-07" ? i.$schema = "http://json-schema.org/draft-07/schema#" : e.target === "draft-04" ? i.$schema = "http://json-schema.org/draft-04/schema#" : e.target, e.external?.uri) {
    const a = e.external.registry.get(t)?.id;
    if (!a)
      throw new Error("Schema is missing an `id` property");
    i.$id = e.external.uri(a);
  }
  $e(i, n.defId ? n.schema : n.def ?? n.schema);
  const o = e.metadataRegistry.get(t)?.id;
  o !== void 0 && i.id === o && delete i.id;
  const s = e.external?.defs ?? {};
  if (!e.external || e.sharedEmitDoneFor !== e.external)
    for (const a of e.seen.entries()) {
      const l = a[1];
      l.def && l.defId && (l.def.id === l.defId && delete l.def.id, he(s, l.defId, l.def));
    }
  e.external && (e.sharedEmitDoneFor = e.external), e.external || Object.keys(s).length > 0 && (e.target === "draft-2020-12" ? i.$defs = s : i.definitions = s);
  try {
    const a = JSON.parse(JSON.stringify(i));
    return Object.defineProperty(a, "~standard", {
      value: {
        ...t["~standard"],
        jsonSchema: {
          input: Xe(t, "input", e.processors),
          output: Xe(t, "output", e.processors)
        }
      },
      enumerable: !1,
      writable: !1
    }), a;
  } catch {
    throw new Error("Error converting schema to JSON.");
  }
}
function W(e, t) {
  const n = t ?? { seen: /* @__PURE__ */ new Set() };
  if (n.seen.has(e))
    return !1;
  n.seen.add(e);
  const r = e._zod.def;
  if (r.type === "transform")
    return !0;
  if (r.type === "array")
    return W(r.element, n);
  if (r.type === "set")
    return W(r.valueType, n);
  if (r.type === "lazy")
    return W(r.getter(), n);
  if (r.type === "promise" || r.type === "optional" || r.type === "nonoptional" || r.type === "nullable" || r.type === "readonly" || r.type === "default" || r.type === "prefault" || r.type === "catch")
    return W(r.innerType, n);
  if (r.type === "intersection")
    return W(r.left, n) || W(r.right, n);
  if (r.type === "record" || r.type === "map")
    return W(r.keyType, n) || W(r.valueType, n);
  if (r.type === "pipe")
    return e._zod.traits.has("$ZodCodec") ? !0 : W(r.in, n) || W(r.out, n);
  if (r.type === "object") {
    for (const i in r.shape)
      if (W(r.shape[i], n))
        return !0;
    return !1;
  }
  if (r.type === "union") {
    for (const i of r.options)
      if (W(i, n))
        return !0;
    return !1;
  }
  if (r.type === "tuple") {
    for (const i of r.items)
      if (W(i, n))
        return !0;
    return !!(r.rest && W(r.rest, n));
  }
  return !1;
}
const ku = (e, t = {}) => (n) => {
  const r = si({ ...n, processors: t });
  return B(e, r), ai(r, e), li(r, e);
}, Xe = (e, t, n = {}) => (r) => {
  const { libraryOptions: i, target: o } = r ?? {}, s = si({ ...i ?? {}, target: o, io: t, processors: n });
  return B(e, s), ai(s, e), li(s, e);
}, Oe = (e, t, n) => {
  (e[t] === void 0 || n > e[t]) && (e[t] = n);
}, je = (e, t, n) => {
  (e[t] === void 0 || n < e[t]) && (e[t] = n);
}, qn = (e, t) => {
  Oe(e, "minimum", t), je(e, "maximum", t);
}, di = (e, t) => {
  e.multipleOf ?? (e.multipleOf = []), e.multipleOf.includes(t) || e.multipleOf.push(t);
}, pi = (e, t) => {
  e.patterns ?? (e.patterns = /* @__PURE__ */ new Set()), e.patterns.add(t);
}, fi = (e, t) => {
  e.mime = e.mime ? e.mime.filter((n) => t.includes(n)) : [...t];
}, mi = (e, t) => {
  e.format = t, t.includes("int") && (e.isInt = !0);
}, Fn = (e, t) => Oe(e, "minimum", t.minimum), Gn = (e, t) => je(e, "maximum", t.maximum), Kn = (e) => (t, n) => {
  mi(t, n.format);
  const [r, i] = e[n.format];
  Oe(t, "minimum", r), je(t, "maximum", i);
}, Tu = {
  greater_than: (e, t) => Oe(e, t.inclusive ? "minimum" : "exclusiveMinimum", t.value),
  less_than: (e, t) => je(e, t.inclusive ? "maximum" : "exclusiveMaximum", t.value),
  multiple_of: (e, t) => di(e, t.value),
  number_format: Kn(Rr),
  bigint_format: Kn($o),
  min_length: Fn,
  max_length: Gn,
  length_equals: (e, t) => qn(e, t.length),
  min_size: Fn,
  max_size: Gn,
  size_equals: (e, t) => qn(e, t.size),
  string_format: (e, t) => {
    mi(e, t.format), t.pattern && pi(e, t.pattern), (t.format === "base64" || t.format === "base64url") && (e.contentEncoding = t.format), (t.local || t.precision === -1) && (e.laxFormat = !0);
  },
  mime_type: (e, t) => fi(e, t.mime)
};
function ne(e) {
  const t = {}, n = e._zod.def, r = e._zod.traits.has("$ZodCheck") ? [e, ...n.checks ?? []] : n.checks ?? [];
  for (const o of r)
    Tu[o._zod.def.check]?.(t, o._zod.def);
  const i = e._zod.bag;
  i.minimum !== void 0 && Oe(t, "minimum", i.minimum), i.exclusiveMinimum !== void 0 && Oe(t, "exclusiveMinimum", i.exclusiveMinimum), i.maximum !== void 0 && je(t, "maximum", i.maximum), i.exclusiveMaximum !== void 0 && je(t, "exclusiveMaximum", i.exclusiveMaximum), i.multipleOf !== void 0 && di(t, i.multipleOf), i.format !== void 0 && (t.format ?? (t.format = i.format), i.format.includes("int") && (t.isInt = !0)), i.mime && fi(t, i.mime);
  for (const o of i.patterns ?? [])
    pi(t, o);
  return t;
}
const Su = {
  guid: "uuid",
  url: "uri",
  datetime: "date-time",
  json_string: "json-string",
  regex: ""
  // do not set
}, Au = /* @__PURE__ */ new Map([
  [Jr, Ls],
  [nn, Ms]
]), hi = (e) => Au.get(e) ?? e, Pu = (e, t, n, r) => {
  const i = n;
  i.type = "string";
  const { minimum: o, maximum: s, format: a, patterns: l, contentEncoding: u, laxFormat: d } = ne(e);
  if (typeof o == "number" && (i.minLength = o), typeof s == "number" && (i.maxLength = s), a && (i.format = Su[a] ?? a, i.format === "" && delete i.format, (a === "time" || d) && delete i.format), u && (i.contentEncoding = u), l && l.size > 0) {
    const m = [...l].map(hi);
    m.length === 1 ? i.pattern = m[0].source : m.length > 1 && (i.allOf = [
      ...m.map((p) => ({
        ...t.target === "draft-07" || t.target === "draft-04" || t.target === "openapi-3.0" ? { type: "string" } : {},
        pattern: p.source
      }))
    ]);
  }
}, Eu = (e, t, n, r) => {
  const i = n, { minimum: o, maximum: s, multipleOf: a, exclusiveMaximum: l, exclusiveMinimum: u, isInt: d } = ne(e);
  i.type = d ? "integer" : "number";
  const m = typeof u == "number" && u >= (o ?? Number.NEGATIVE_INFINITY), p = typeof l == "number" && l <= (s ?? Number.POSITIVE_INFINITY), b = t.target === "draft-04" || t.target === "openapi-3.0";
  if (m ? b ? (i.minimum = u, i.exclusiveMinimum = !0) : i.exclusiveMinimum = u : typeof o == "number" && (i.minimum = o), p ? b ? (i.maximum = l, i.exclusiveMaximum = !0) : i.exclusiveMaximum = l : typeof s == "number" && (i.maximum = s), a) {
    const _ = /* @__PURE__ */ new Set();
    for (const S of a)
      Number.isFinite(S) && S !== 0 ? _.add(Math.abs(S)) : de(e, t, i, r, `A multipleOf divisor of ${S} cannot be represented in JSON Schema`);
    const [k, ...T] = _;
    k !== void 0 && (i.multipleOf = k), T.length && (i.allOf = [...i.allOf ?? [], ...T.map((S) => ({ multipleOf: S }))]);
  }
}, xu = (e, t, n, r) => {
  n.type = "boolean";
}, Ou = (e, t, n, r) => {
  t.target === "openapi-3.0" ? (n.type = "string", n.nullable = !0, n.enum = [null]) : n.type = "null";
}, ju = (e, t, n, r) => {
  n.not = {};
}, Du = (e, t, n, r) => {
}, Nu = (e, t, n, r) => {
  const i = e._zod.def, o = wt(i.entries);
  if (o.length === 0) {
    n.not = {};
    return;
  }
  o.every((s) => typeof s == "number") && (n.type = "number"), o.every((s) => typeof s == "string") && (n.type = "string"), n.enum = o;
}, Ru = (e, t, n, r) => {
  const i = e._zod.def;
  if (i.values.length === 0) {
    n.not = {};
    return;
  }
  const o = [];
  for (const s of i.values)
    if (s === void 0) {
      if (de(e, t, n, r, "Literal `undefined` cannot be represented in JSON Schema"))
        return;
    } else if (typeof s == "bigint") {
      if (de(e, t, n, r, "BigInt literals cannot be represented in JSON Schema"))
        return;
      o.push(Number(s));
    } else
      o.push(s);
  if (o.length !== 0) if (o.length === 1) {
    const s = o[0];
    n.type = s === null ? "null" : typeof s, t.target === "draft-04" || t.target === "openapi-3.0" ? n.enum = [s] : n.const = s;
  } else
    o.every((s) => typeof s == "number") && (n.type = "number"), o.every((s) => typeof s == "string") && (n.type = "string"), o.every((s) => typeof s == "boolean") && (n.type = "boolean"), o.every((s) => s === null) && (n.type = "null"), n.enum = o;
}, zu = (e, t, n, r) => {
  de(e, t, n, r, "Custom types cannot be represented in JSON Schema");
}, Cu = (e, t, n, r) => {
  de(e, t, n, r, "Transforms cannot be represented in JSON Schema");
}, $u = (e, t, n, r) => {
  const i = n, o = e._zod.def, { minimum: s, maximum: a } = ne(e);
  typeof s == "number" && (i.minItems = s), typeof a == "number" && (i.maxItems = a), i.type = "array", i.items = B(o.element, t, {
    ...r,
    path: [...r.path, "items"]
  });
};
function Ye(e) {
  const t = e._zod.def;
  return t.type === "pipe" && t.in._zod.traits.has("$ZodTransform") ? Ye(t.out) : t.type === "catch" ? Ye(t.innerType) : e._zod.optin;
}
const Lu = (e, t, n, r) => {
  const i = n, o = e._zod.def, s = o.shape;
  if (Object.getOwnPropertySymbols(s).length && de(e, t, i, r, "Symbol keys cannot be represented in JSON Schema"))
    return;
  i.type = "object", i.properties = {};
  for (const u in s)
    he(i.properties, u, B(s[u], t, {
      ...r,
      path: [...r.path, "properties", u]
    }));
  const l = [];
  for (const u of Object.keys(s)) {
    const d = o.shape[u];
    (t.io === "input" ? Ye(d) === void 0 : d._zod.optout === void 0) && l.push(u);
  }
  l.length > 0 && (i.required = l), o.catchall?._zod.def.type === "never" ? i.additionalProperties = !1 : o.catchall ? o.catchall && (i.additionalProperties = B(o.catchall, t, {
    ...r,
    path: [...r.path, "additionalProperties"]
  })) : t.io === "output" && (i.additionalProperties = !1);
}, Mu = (e, t, n, r) => {
  const i = e._zod.def, o = i.inclusive === !1, s = i.options.map((a, l) => B(a, t, {
    ...r,
    path: [...r.path, o ? "oneOf" : "anyOf", l]
  }));
  o ? n.oneOf = s : n.anyOf = s;
}, Bu = (e, t, n, r) => {
  const i = e._zod.def, o = B(i.left, t, {
    ...r,
    path: [...r.path, "allOf", 0]
  }), s = B(i.right, t, {
    ...r,
    path: [...r.path, "allOf", 1]
  }), a = (u) => "allOf" in u && Object.keys(u).length === 1, l = [
    ...a(o) ? o.allOf : [o],
    ...a(s) ? s.allOf : [s]
  ];
  n.allOf = l, t.intersections.push(l);
};
function xt(e, t, n) {
  if (t.$ref) {
    if (n.has(t))
      return t;
    n.add(t);
    const _ = e.get(t)?.def;
    if (!_)
      return t;
    const k = xt(e, _, n);
    return k === _ ? t : k;
  }
  for (const _ of ["anyOf", "oneOf"]) {
    const k = t[_];
    if (!Array.isArray(k))
      continue;
    const T = k.map((S) => xt(e, S, n));
    T.some((S, j) => S !== k[j]) && (t = { ...t, [_]: T });
  }
  const r = Array.isArray(t.type) ? t.type : [t.type], i = !r.includes("string") && r.some((_) => _ === "number" || _ === "integer"), o = t.enum ?? (t.const !== void 0 ? [t.const] : void 0);
  if (!i && !o?.some((_) => typeof _ == "number"))
    return t;
  const { minimum: s, maximum: a, exclusiveMinimum: l, exclusiveMaximum: u, multipleOf: d, format: m, id: p, ...b } = t;
  return b.enum ? b.enum = b.enum.map((_) => typeof _ == "number" ? String(_) : _) : typeof b.const == "number" && (b.const = String(b.const)), i && (b.type = "string", o || (b.pattern = (r.includes("number") ? Qt : Vs).source)), b;
}
const Ot = /* @__PURE__ */ new WeakMap();
function Uu(e) {
  const t = /* @__PURE__ */ new Map();
  for (const r of e.seen.values())
    r.def && !t.has(r.schema) && t.set(r.schema, r);
  const n = /* @__PURE__ */ new Map();
  for (const r of Ot.get(e) ?? []) {
    const i = e.seen.get(r), o = (i?.def ?? i?.schema)?.propertyNames;
    if (!o || o === !0 || n.has(o))
      continue;
    const s = xt(t, o, /* @__PURE__ */ new Set());
    s !== o && n.set(o, s);
  }
  if (n.size)
    for (const r of e.seen.values())
      for (const i of [r.schema, r.def]) {
        const o = i && n.get(i.propertyNames);
        o && (i.propertyNames = o);
      }
}
const Zu = (e, t, n, r) => {
  const i = n, o = e._zod.def;
  i.type = "object";
  const s = o.keyType, a = ne(s).patterns;
  if (o.mode === "loose" && a && a.size > 0) {
    const d = B(o.valueType, t, {
      ...r,
      path: [...r.path, "patternProperties", "*"]
    });
    i.patternProperties = {};
    for (const m of a)
      he(i.patternProperties, hi(m).source, d);
  } else {
    if (t.target === "draft-07" || t.target === "draft-2020-12") {
      i.propertyNames = B(o.keyType, t, {
        ...r,
        path: [...r.path, "propertyNames"]
      });
      let d = Ot.get(t);
      d || (d = [], Ot.set(t, d), t.deferred.push(() => Uu(t))), d.push(e);
    }
    i.additionalProperties = B(o.valueType, t, {
      ...r,
      path: [...r.path, "additionalProperties"]
    });
  }
  const l = s._zod.values, u = t.io === "input" && Ye(o.valueType) !== void 0;
  if (l && !o.partial && !u) {
    const d = [...l].filter((m) => typeof m == "string" || typeof m == "number");
    d.length > 0 && (i.required = d.map(String));
  }
}, qu = (e, t, n, r) => {
  const i = e._zod.def, o = B(i.innerType, t, r), s = t.seen.get(e);
  t.target === "openapi-3.0" ? (s.ref = i.innerType, n.nullable = !0) : n.anyOf = [o, { type: "null" }];
}, Fu = (e, t, n, r) => {
  const i = e._zod.def;
  B(i.innerType, t, r);
  const o = t.seen.get(e);
  o.ref = i.innerType;
}, rn = /* @__PURE__ */ Symbol();
function gi(e, t, n, r, i) {
  let o = !1;
  const s = JSON.stringify(e, (a, l) => typeof l != "bigint" ? l : (o = !0, null));
  return o ? (de(t, n, r, i, "BigInt defaults cannot be represented in JSON Schema"), rn) : JSON.parse(s);
}
const Gu = (e, t, n, r) => {
  const i = e._zod.def;
  B(i.innerType, t, r);
  const o = t.seen.get(e);
  o.ref = i.innerType;
  const s = gi(i.defaultValue, e, t, n, r);
  s !== rn && (n.default = s);
}, Ku = (e, t, n, r) => {
  const i = e._zod.def;
  B(i.innerType, t, r);
  const o = t.seen.get(e);
  if (o.ref = i.innerType, t.io !== "input")
    return;
  const s = gi(i.defaultValue, e, t, n, r);
  s !== rn && (n._prefault = s);
}, Vu = (e, t, n, r) => {
  const i = e._zod.def;
  B(i.innerType, t, r);
  const o = t.seen.get(e);
  o.ref = i.innerType;
  let s;
  try {
    s = i.catchValue(void 0);
  } catch {
    de(e, t, n, r, "Dynamic catch values are not supported in JSON Schema");
    return;
  }
  n.default = s;
}, Wu = (e, t, n, r) => {
  const i = e._zod.def, o = i.in._zod.traits.has("$ZodTransform"), s = t.io === "input" ? o ? i.out : i.in : i.out;
  B(s, t, r);
  const a = t.seen.get(e);
  a.ref = s;
}, Ju = (e, t, n, r) => {
  const i = e._zod.def;
  B(i.innerType, t, r);
  const o = t.seen.get(e);
  o.ref = i.innerType, n.readOnly = !0;
}, yi = (e, t, n, r) => {
  const i = e._zod.def;
  B(i.innerType, t, r);
  const o = t.seen.get(e);
  o.ref = i.innerType;
}, Hu = (e, t, n, r) => {
  const i = e._zod.innerType;
  B(i, t, r);
  const o = t.seen.get(e);
  o.ref = i;
}, Vn = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
function Ze(e, t, n) {
  Object.defineProperty(e, t, {
    configurable: !0,
    enumerable: !1,
    get() {
      const r = n(this);
      return Object.defineProperty(this, t, { value: r, configurable: !0, writable: !0 }), r;
    },
    set(r) {
      Object.defineProperty(this, t, { value: r, configurable: !0, writable: !0 });
    }
  });
}
const Xu = (e, t) => {
  os.init(e, t), e.name = "ZodError";
  const n = Object.getPrototypeOf(e);
  Vn.has(n) || (Vn.add(n), Ze(n, "format", (r) => (i) => cs(r, i)), Ze(n, "flatten", (r) => (i) => as(r, i)), Ze(n, "addIssue", (r) => (i) => {
    r.issues.push(i), r.message = JSON.stringify(r.issues, kt, 2);
  }), Ze(n, "addIssues", (r) => (i) => {
    r.issues.push(...i), r.message = JSON.stringify(r.issues, kt, 2);
  }), Object.defineProperty(n, "isEmpty", {
    configurable: !0,
    enumerable: !1,
    get() {
      return this.issues.length === 0;
    }
  }));
}, ee = /* @__PURE__ */ f("ZodError", Xu, void 0, {
  Parent: Error
}), Yu = /* @__PURE__ */ Jt(ee), Qu = /* @__PURE__ */ Ht(ee), el = /* @__PURE__ */ Xt(ee), tl = /* @__PURE__ */ Yt(ee), nl = /* @__PURE__ */ ms(ee), rl = /* @__PURE__ */ hs(ee), il = /* @__PURE__ */ gs(ee), ol = /* @__PURE__ */ ys(ee), sl = /* @__PURE__ */ bs(ee), al = /* @__PURE__ */ _s(ee), cl = /* @__PURE__ */ vs(ee), ul = /* @__PURE__ */ Is(ee);
function ll() {
  re.localeError || ie(Sc());
}
function ct() {
  re.memoizer || ie({ memoizer: wc() });
}
const z = /* @__PURE__ */ f("ZodType", (e, t) => (ll(), R.init(e, t), e.def = t, e.type = t.type, e), {
  check(...e) {
    const t = this.def;
    return this.clone(H(t, {
      checks: [
        ...t.checks ?? [],
        ...e.map((n) => typeof n == "function" ? { _zod: { check: n, def: { check: "custom" }, onattach: [] } } : n)
      ]
    }), { parent: !0 });
  },
  with(...e) {
    return this.check(...e);
  },
  clone(e, t) {
    return ge(this, e, t);
  },
  brand() {
    return this;
  },
  register(e, t) {
    return e.add(this, t), this;
  },
  refine(e, t) {
    return this.check(cd(e, t));
  },
  superRefine(e, t) {
    return this.check(ud(e, t));
  },
  overwrite(e) {
    return this.check(/* @__PURE__ */ De(e));
  },
  optional() {
    return Hn(this);
  },
  exactOptional() {
    return Wl(this);
  },
  nullable() {
    return Xn(this);
  },
  nullish() {
    return Hn(Xn(this));
  },
  nonoptional(e) {
    return ed(this, e);
  },
  array() {
    return F(this);
  },
  or(e) {
    return on([this, e]);
  },
  and(e) {
    return Gl(this, e);
  },
  transform(e) {
    return Yn(this, vi(e));
  },
  default(e) {
    return Xl(this, e);
  },
  prefault(e) {
    return Ql(this, e);
  },
  catch(e) {
    return nd(this, e);
  },
  pipe(e) {
    return Yn(this, e);
  },
  readonly() {
    return od(this);
  },
  describe(e) {
    const t = this.clone();
    return ze.add(t, { description: e }), t;
  },
  meta(...e) {
    if (e.length === 0)
      return ze.get(this);
    const t = this.clone();
    return ze.add(t, e[0]), t;
  },
  isOptional() {
    return this.safeParse(void 0).success;
  },
  isNullable() {
    return this.safeParse(null).success;
  },
  apply(e, ...t) {
    return t.length === 0 ? e(this) : e(this, ...t);
  },
  // Overrides core's `~standard` to add `jsonSchema`. Must stay a prototype entry: redefining it per instance demotes instances to dictionary mode.
  get "~standard"() {
    return Cr(this, "~standard", {
      ...Fr(this),
      jsonSchema: {
        input: Xe(this, "input"),
        output: Xe(this, "output")
      }
    });
  },
  set "~standard"(e) {
    le(this, "~standard", e);
  },
  parse: function e(t, n) {
    return Yu(this, t, n, { callee: e });
  },
  parseAsync: async function e(t, n) {
    return await Qu(this, t, n, { callee: e });
  },
  safeParse(e, t) {
    return el(this, e, t);
  },
  async safeParseAsync(e, t) {
    return tl(this, e, t);
  },
  // `spa` is an alias: same function object as `safeParseAsync`, as before.
  get spa() {
    return this?.safeParseAsync;
  },
  set spa(e) {
    le(this, "spa", e);
  },
  validate(e, t) {
    return ds(this, e, t);
  },
  validateAsync(e, t) {
    return fs(this, e, t);
  },
  encode: function e(t, n) {
    return nl(this, t, n, { callee: e });
  },
  decode: function e(t, n) {
    return rl(this, t, n, { callee: e });
  },
  encodeAsync: async function e(t, n) {
    return await il(this, t, n, { callee: e });
  },
  decodeAsync: async function e(t, n) {
    return await ol(this, t, n, { callee: e });
  },
  safeEncode(e, t) {
    return sl(this, e, t);
  },
  safeDecode(e, t) {
    return al(this, e, t);
  },
  async safeEncodeAsync(e, t) {
    return cl(this, e, t);
  },
  async safeDecodeAsync(e, t) {
    return ul(this, e, t);
  },
  toJSONSchema(e) {
    return ku(this, {})(e);
  },
  // Reads through to the registry on every access, so it must not cache.
  get description() {
    return ze.get(this)?.description;
  },
  // No setter: `schema._def = x` throws, as it did when `_def` was a non-writable own property.
  get _def() {
    return this._zod.def;
  }
}), bi = /* @__PURE__ */ f(
  "_ZodString",
  (e, t) => {
    tn.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Pu(e, n, r);
  },
  /* @__PURE__ */ $r({
    format: (e) => ne(e).format ?? null,
    minLength: (e) => ne(e).minimum ?? null,
    maxLength: (e) => ne(e).maximum ?? null
  }, {
    regex(...e) {
      return this.check(/* @__PURE__ */ au(...e));
    },
    includes(...e) {
      return this.check(/* @__PURE__ */ lu(...e));
    },
    startsWith(...e) {
      return this.check(/* @__PURE__ */ du(...e));
    },
    endsWith(...e) {
      return this.check(/* @__PURE__ */ pu(...e));
    },
    min(...e) {
      return this.check(/* @__PURE__ */ He(...e));
    },
    max(...e) {
      return this.check(/* @__PURE__ */ ii(...e));
    },
    length(...e) {
      return this.check(/* @__PURE__ */ oi(...e));
    },
    nonempty(...e) {
      return this.check(/* @__PURE__ */ He(1, ...e));
    },
    lowercase(e) {
      return this.check(/* @__PURE__ */ cu(e));
    },
    uppercase(e) {
      return this.check(/* @__PURE__ */ uu(e));
    },
    trim() {
      return this.check(/* @__PURE__ */ mu());
    },
    normalize(...e) {
      return this.check(/* @__PURE__ */ fu(...e));
    },
    toLowerCase() {
      return this.check(/* @__PURE__ */ hu());
    },
    toUpperCase() {
      return this.check(/* @__PURE__ */ gu());
    },
    slugify() {
      return this.check(/* @__PURE__ */ yu());
    }
  })
), dl = /* @__PURE__ */ f("ZodString", (e, t) => {
  tn.init(e, t), bi.init(e, t);
}, {
  email(e) {
    return this.check(/* @__PURE__ */ xc(gl, e));
  },
  url(e) {
    return this.check(/* @__PURE__ */ zc(bl, e));
  },
  jwt(e) {
    return this.check(/* @__PURE__ */ Hc(Nl, e));
  },
  emoji(e) {
    return this.check(/* @__PURE__ */ Cc(_l, e));
  },
  guid(e) {
    return this.check(/* @__PURE__ */ Oc(yl, e));
  },
  uuid(e) {
    return this.check(/* @__PURE__ */ jc(qe, e));
  },
  uuidv4(e) {
    return this.check(/* @__PURE__ */ Dc(qe, e));
  },
  uuidv6(e) {
    return this.check(/* @__PURE__ */ Nc(qe, e));
  },
  uuidv7(e) {
    return this.check(/* @__PURE__ */ Rc(qe, e));
  },
  nanoid(e) {
    return this.check(/* @__PURE__ */ $c(vl, e));
  },
  cuid(e) {
    return this.check(/* @__PURE__ */ Lc(Il, e));
  },
  cuid2(e) {
    return this.check(/* @__PURE__ */ Mc(wl, e));
  },
  ulid(e) {
    return this.check(/* @__PURE__ */ Bc(kl, e));
  },
  base64(e) {
    return this.check(/* @__PURE__ */ Vc(Ol, e));
  },
  base64url(e) {
    return this.check(/* @__PURE__ */ Wc(jl, e));
  },
  xid(e) {
    return this.check(/* @__PURE__ */ Uc(Tl, e));
  },
  ksuid(e) {
    return this.check(/* @__PURE__ */ Zc(Sl, e));
  },
  ipv4(e) {
    return this.check(/* @__PURE__ */ qc(Al, e));
  },
  ipv6(e) {
    return this.check(/* @__PURE__ */ Fc(Pl, e));
  },
  cidrv4(e) {
    return this.check(/* @__PURE__ */ Gc(El, e));
  },
  cidrv6(e) {
    return this.check(/* @__PURE__ */ Kc(xl, e));
  },
  e164(e) {
    return this.check(/* @__PURE__ */ Jc(Dl, e));
  },
  datetime(e) {
    return this.check(/* @__PURE__ */ Xc(pl, e));
  },
  date(e) {
    return this.check(/* @__PURE__ */ Yc(fl, e));
  },
  time(e) {
    return this.check(/* @__PURE__ */ Qc(ml, e));
  },
  duration(e) {
    return this.check(/* @__PURE__ */ eu(hl, e));
  }
});
function h(e) {
  return /* @__PURE__ */ Ec(dl, e);
}
const $ = /* @__PURE__ */ f("ZodStringFormat", (e, t) => {
  C.init(e, t), bi.init(e, t);
}), pl = /* @__PURE__ */ f("ZodISODateTime", (e, t) => {
  xa.init(e, t), $.init(e, t);
}), fl = /* @__PURE__ */ f("ZodISODate", (e, t) => {
  Oa.init(e, t), $.init(e, t);
}), ml = /* @__PURE__ */ f("ZodISOTime", (e, t) => {
  ja.init(e, t), $.init(e, t);
}), hl = /* @__PURE__ */ f("ZodISODuration", (e, t) => {
  Da.init(e, t), $.init(e, t);
}), gl = /* @__PURE__ */ f("ZodEmail", (e, t) => {
  ha.init(e, t), $.init(e, t);
}), yl = /* @__PURE__ */ f("ZodGUID", (e, t) => {
  fa.init(e, t), $.init(e, t);
}), qe = /* @__PURE__ */ f("ZodUUID", (e, t) => {
  ma.init(e, t), $.init(e, t);
}), bl = /* @__PURE__ */ f("ZodURL", (e, t) => {
  Ia.init(e, t), $.init(e, t);
}), _l = /* @__PURE__ */ f("ZodEmoji", (e, t) => {
  wa.init(e, t), $.init(e, t);
}), vl = /* @__PURE__ */ f("ZodNanoID", (e, t) => {
  ka.init(e, t), $.init(e, t);
}), Il = /* @__PURE__ */ f("ZodCUID", (e, t) => {
  Ta.init(e, t), $.init(e, t);
}), wl = /* @__PURE__ */ f("ZodCUID2", (e, t) => {
  Sa.init(e, t), $.init(e, t);
}), kl = /* @__PURE__ */ f("ZodULID", (e, t) => {
  Aa.init(e, t), $.init(e, t);
}), Tl = /* @__PURE__ */ f("ZodXID", (e, t) => {
  Pa.init(e, t), $.init(e, t);
}), Sl = /* @__PURE__ */ f("ZodKSUID", (e, t) => {
  Ea.init(e, t), $.init(e, t);
}), Al = /* @__PURE__ */ f("ZodIPv4", (e, t) => {
  Na.init(e, t), $.init(e, t);
}), Pl = /* @__PURE__ */ f("ZodIPv6", (e, t) => {
  za.init(e, t), $.init(e, t);
}), El = /* @__PURE__ */ f("ZodCIDRv4", (e, t) => {
  Ca.init(e, t), $.init(e, t);
}), xl = /* @__PURE__ */ f("ZodCIDRv6", (e, t) => {
  La.init(e, t), $.init(e, t);
}), Ol = /* @__PURE__ */ f("ZodBase64", (e, t) => {
  Ma.init(e, t), $.init(e, t);
}), jl = /* @__PURE__ */ f("ZodBase64URL", (e, t) => {
  Ua.init(e, t), $.init(e, t);
}), Dl = /* @__PURE__ */ f("ZodE164", (e, t) => {
  Za.init(e, t), $.init(e, t);
}), Nl = /* @__PURE__ */ f("ZodJWT", (e, t) => {
  Fa.init(e, t), $.init(e, t);
}), _i = /* @__PURE__ */ f(
  "ZodNumber",
  (e, t) => {
    Hr.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Eu(e, n, r, i), e.isFinite = !0;
  },
  /* @__PURE__ */ $r({
    minValue: (e) => {
      const { minimum: t, exclusiveMinimum: n } = ne(e);
      return Math.max(t ?? Number.NEGATIVE_INFINITY, n ?? Number.NEGATIVE_INFINITY);
    },
    maxValue: (e) => {
      const { maximum: t, exclusiveMaximum: n } = ne(e);
      return Math.min(t ?? Number.POSITIVE_INFINITY, n ?? Number.POSITIVE_INFINITY);
    },
    isInt: (e) => {
      const { isInt: t, multipleOf: n } = ne(e);
      return !!t || !!n?.some(Number.isSafeInteger);
    },
    format: (e) => ne(e).format ?? null
  }, {
    gt(e, t) {
      return this.check(/* @__PURE__ */ Ln(e, t));
    },
    gte(e, t) {
      return this.check(/* @__PURE__ */ yt(e, t));
    },
    min(e, t) {
      return this.check(/* @__PURE__ */ yt(e, t));
    },
    lt(e, t) {
      return this.check(/* @__PURE__ */ $n(e, t));
    },
    lte(e, t) {
      return this.check(/* @__PURE__ */ gt(e, t));
    },
    max(e, t) {
      return this.check(/* @__PURE__ */ gt(e, t));
    },
    int(e) {
      return this.check(Wn(e));
    },
    safe(e) {
      return this.check(Wn(e));
    },
    positive(e) {
      return this.check(/* @__PURE__ */ Ln(0, e));
    },
    nonnegative(e) {
      return this.check(/* @__PURE__ */ yt(0, e));
    },
    negative(e) {
      return this.check(/* @__PURE__ */ $n(0, e));
    },
    nonpositive(e) {
      return this.check(/* @__PURE__ */ gt(0, e));
    },
    multipleOf(e, t) {
      return this.check(/* @__PURE__ */ Mn(e, t));
    },
    step(e, t) {
      return this.check(/* @__PURE__ */ Mn(e, t));
    },
    finite() {
      return this;
    }
  })
);
function pe(e) {
  return /* @__PURE__ */ tu(_i, e);
}
const Rl = /* @__PURE__ */ f("ZodNumberFormat", (e, t) => {
  Ga.init(e, t), _i.init(e, t);
});
function Wn(e) {
  return /* @__PURE__ */ nu(Rl, e);
}
const zl = /* @__PURE__ */ f("ZodBoolean", (e, t) => {
  Ka.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => xu(e, n, r);
});
function P(e) {
  return /* @__PURE__ */ ru(zl, e);
}
const Cl = /* @__PURE__ */ f("ZodNull", (e, t) => {
  Va.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Ou(e, n, r);
});
function $l(e) {
  return /* @__PURE__ */ iu(Cl, e);
}
const Ll = /* @__PURE__ */ f("ZodUnknown", (e, t) => {
  Wa.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Du();
});
function Qe() {
  return /* @__PURE__ */ ou(Ll);
}
const Ml = /* @__PURE__ */ f("ZodNever", (e, t) => {
  Ja.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => ju(e, n, r);
});
function Bl(e) {
  return /* @__PURE__ */ su(Ml, e);
}
const Ul = /* @__PURE__ */ f("ZodArray", (e, t) => {
  ct(), Ya.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => $u(e, n, r, i), e.element = t.element;
}, {
  min(e, t) {
    return this.check(/* @__PURE__ */ He(e, t));
  },
  nonempty(e) {
    return this.check(/* @__PURE__ */ He(1, e));
  },
  max(e, t) {
    return this.check(/* @__PURE__ */ ii(e, t));
  },
  length(e, t) {
    return this.check(/* @__PURE__ */ oi(e, t));
  },
  unwrap() {
    return this.element;
  }
});
function F(e, t) {
  return /* @__PURE__ */ bu(Ul, e, t);
}
const Zl = /* @__PURE__ */ f("ZodObject", (e, t) => {
  ct(), tc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Lu(e, n, r, i), Xo(e, "shape", (n) => n._zod.def.shape, !1);
}, {
  keyof() {
    return x(Object.keys(this._zod.def.shape));
  },
  catchall(e) {
    return this.clone(H(this._zod.def, { catchall: e }));
  },
  passthrough() {
    return this.clone(H(this._zod.def, { catchall: Qe() }));
  },
  loose() {
    return this.clone(H(this._zod.def, { catchall: Qe() }));
  },
  strict() {
    return this.clone(H(this._zod.def, { catchall: Bl() }));
  },
  strip() {
    return this.clone(H(this._zod.def, { catchall: void 0 }));
  },
  extend(e) {
    return Bo(this, e);
  },
  safeExtend(e) {
    return Uo(this, e);
  },
  merge(e) {
    return Zo(this, e);
  },
  pick(e) {
    return Lo(this, e);
  },
  omit(e) {
    return Mo(this, e);
  },
  partial(...e) {
    return _n(Ii, this, e[0]);
  },
  exactPartial(...e) {
    return _n(wi, this, e[0], "exactPartial");
  },
  required(...e) {
    return qo(ki, this, e[0]);
  }
});
function E(e, t) {
  const n = {
    type: "object",
    shape: e ?? {},
    ...w(t)
  };
  return new Zl(n);
}
const ql = /* @__PURE__ */ f("ZodUnion", (e, t) => {
  nc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Mu(e, n, r, i), e.options = t.options;
});
function on(e, t) {
  return new ql({
    type: "union",
    options: e,
    ...w(t)
  });
}
const Fl = /* @__PURE__ */ f("ZodIntersection", (e, t) => {
  rc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Bu(e, n, r, i);
});
function Gl(e, t) {
  return new Fl({
    type: "intersection",
    left: e,
    right: t
  });
}
const Jn = /* @__PURE__ */ f("ZodRecord", (e, t) => {
  ct(), ic.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Zu(e, n, r, i), e.keyType = t.keyType, e.valueType = t.valueType;
});
function fe(e, t, n) {
  return !t || !t._zod ? new Jn({
    type: "record",
    keyType: h(),
    valueType: e,
    ...w(t)
  }) : new Jn({
    type: "record",
    keyType: e,
    valueType: t,
    ...w(n)
  });
}
const jt = /* @__PURE__ */ f("ZodEnum", (e, t) => {
  oc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (r, i, o) => Nu(e, r, i), e.enum = t.entries, e.options = [...e._zod.values];
  const n = new Set(Object.keys(t.entries));
  e.extract = (r, i) => {
    const o = {};
    for (const s of r)
      if (n.has(s))
        o[s] = t.entries[s];
      else
        throw new Error(`Key ${s} not found in enum`);
    return new jt({
      ...t,
      checks: [],
      ...w(i),
      entries: o
    });
  }, e.exclude = (r, i) => {
    const o = { ...t.entries };
    for (const s of r)
      if (n.has(s))
        delete o[s];
      else
        throw new Error(`Key ${s} not found in enum`);
    return new jt({
      ...t,
      checks: [],
      ...w(i),
      entries: o
    });
  };
});
function x(e, t) {
  const n = Array.isArray(e) ? Object.fromEntries(e.map((r) => [r, r])) : e;
  return new jt({
    type: "enum",
    entries: n,
    ...w(t)
  });
}
const Kl = /* @__PURE__ */ f("ZodLiteral", (e, t) => {
  sc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Ru(e, n, r, i), e.values = new Set(t.values), Object.defineProperty(e, "value", {
    get() {
      if (t.values.length > 1)
        throw new Error("This schema contains multiple valid literal values. Use `.values` instead.");
      return t.values[0];
    }
  });
});
function X(e, t) {
  return new Kl({
    type: "literal",
    values: Array.isArray(e) ? e : [e],
    ...w(t)
  });
}
const Vl = /* @__PURE__ */ f("ZodTransform", (e, t) => {
  ct(), ac.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Cu(e, n, r, i), e._zod.parse = (n, r) => {
    if (r.direction === "backward")
      throw new Lr(e.constructor.name);
    n.addIssue = (o) => {
      if (typeof o == "string")
        n.issues.push(Le(o, n.value, t));
      else {
        const s = o;
        s.fatal && (s.continue = !1), s.code ?? (s.code = "custom"), "input" in s || (s.input = n.value), s.inst ?? (s.inst = e), n.issues.push(Le(s));
      }
    };
    const i = t.transform(n.value, n);
    return i instanceof Promise ? i.then((o) => (n.value = o, n)) : (n.value = i, n);
  };
});
function vi(e) {
  return new Vl({
    type: "transform",
    transform: e
  });
}
const Ii = /* @__PURE__ */ f("ZodOptional", (e, t) => {
  Qr.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => yi(e, n, r, i), e.unwrap = () => e._zod.def.innerType;
});
function Hn(e) {
  return new Ii({
    type: "optional",
    innerType: e
  });
}
const wi = /* @__PURE__ */ f("ZodExactOptional", (e, t) => {
  cc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => yi(e, n, r, i), e.unwrap = () => e._zod.def.innerType;
});
function Wl(e) {
  return new wi({
    type: "optional",
    innerType: e
  });
}
const Jl = /* @__PURE__ */ f("ZodNullable", (e, t) => {
  uc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => qu(e, n, r, i), e.unwrap = () => e._zod.def.innerType;
});
function Xn(e) {
  return new Jl({
    type: "nullable",
    innerType: e
  });
}
const Hl = /* @__PURE__ */ f("ZodDefault", (e, t) => {
  lc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Gu(e, n, r, i), e.unwrap = () => e._zod.def.innerType, e.removeDefault = e.unwrap;
});
function Xl(e, t) {
  return new Hl({
    type: "default",
    innerType: e,
    get defaultValue() {
      return typeof t == "function" ? t() : Dr(t);
    }
  });
}
const Yl = /* @__PURE__ */ f("ZodPrefault", (e, t) => {
  dc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Ku(e, n, r, i), e.unwrap = () => e._zod.def.innerType;
});
function Ql(e, t) {
  return new Yl({
    type: "prefault",
    innerType: e,
    get defaultValue() {
      return typeof t == "function" ? t() : Dr(t);
    }
  });
}
const ki = /* @__PURE__ */ f("ZodNonOptional", (e, t) => {
  pc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Fu(e, n, r, i), e.unwrap = () => e._zod.def.innerType;
});
function ed(e, t) {
  return new ki({
    type: "nonoptional",
    innerType: e,
    ...w(t)
  });
}
const td = /* @__PURE__ */ f("ZodCatch", (e, t) => {
  fc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Vu(e, n, r, i), e.unwrap = () => e._zod.def.innerType, e.removeCatch = e.unwrap;
});
function nd(e, t) {
  return new td({
    type: "catch",
    innerType: e,
    catchValue: typeof t == "function" ? t : Qo(t)
  });
}
const Ti = /* @__PURE__ */ f("ZodPipe", (e, t) => {
  ei.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Wu(e, n, r, i), e.in = t.in, e.out = t.out;
});
function Yn(e, t) {
  return new Ti({
    type: "pipe",
    in: e,
    out: t
    // ...util.normalizeParams(params),
  });
}
const rd = /* @__PURE__ */ f("ZodPreprocess", (e, t) => {
  Ti.init(e, t), mc.init(e, t);
}), id = /* @__PURE__ */ f("ZodReadonly", (e, t) => {
  hc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Ju(e, n, r, i), e.unwrap = () => e._zod.def.innerType;
});
function od(e) {
  return new id({
    type: "readonly",
    innerType: e
  });
}
const sd = /* @__PURE__ */ f("ZodLazy", (e, t) => {
  gc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => Hu(e, n, r, i), e.unwrap = () => e._zod.def.getter();
});
function Si(e) {
  return new sd({
    type: "lazy",
    getter: e
  });
}
const ad = /* @__PURE__ */ f("ZodCustom", (e, t) => {
  yc.init(e, t), z.init(e, t), e._zod.processJSONSchema = (n, r, i) => zu(e, n, r, i);
});
function cd(e, t = {}) {
  return /* @__PURE__ */ _u(ad, e, t);
}
function ud(e, t) {
  return /* @__PURE__ */ vu(e, t);
}
function sn(e, t) {
  return new rd({
    type: "pipe",
    in: vi(e),
    out: t
  });
}
const me = {
  custom: "custom"
};
ie({ jitless: !0 });
const Ai = /^\d{4}-\d{2}-\d{2}$/, ld = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, dd = /^data:image\/(svg\+xml|png|jpeg|webp)(;charset=[^;,\s"'<>]+)?(;base64)?,[^\s"'<>]+$/i, pd = (e) => {
  if (!Ai.test(e)) return !1;
  const [t, n, r] = e.split("-").map(Number), i = new Date(t, n - 1, r);
  return i.getFullYear() === t && i.getMonth() === n - 1 && i.getDate() === r;
}, M = h().regex(Ai).refine(pd, {
  message: "Invalid calendar date"
}), fd = sn(
  (e) => e === "" ? null : e,
  M.nullable().optional()
), y = pe().finite(), Q = pe().int(), Se = pe().finite().min(0), I = h().trim().min(1), md = h().trim().min(1).nullable(), L = h().trim().min(1).nullable().optional(), hd = sn(
  (e) => e === void 0 ? null : e,
  md
), Pi = h().regex(ld), gd = h().regex(dd), Ei = x(["image/svg+xml", "image/png", "image/jpeg", "image/webp"]), xi = x([
  "classic",
  "neutral"
]), Oi = x([
  "invoice-left-logo-right",
  "invoice-center-logo-center",
  "invoice-right-logo-left"
]), et = Si(() => on([
  h(),
  y,
  P(),
  $l(),
  F(et),
  fe(h(), et)
])), ji = Si(() => E({
  type: I,
  attrs: fe(h(), et).nullable().optional(),
  content: F(ji).optional(),
  marks: F(E({
    type: I,
    attrs: fe(h(), et).nullable().optional()
  }).passthrough()).optional(),
  text: h().optional()
}).passthrough()), Qn = E({
  version: X(1),
  type: X("tiptap-json"),
  content: ji,
  plainTextPreview: h().optional(),
  updatedAt: y
}).passthrough(), yd = sn((e) => {
  if (e == null)
    return e;
  const t = Qn.safeParse(e);
  if (t.success)
    return t.data;
}, Qn.nullable().optional()), bd = E({
  paused: P().optional(),
  resumeFrom: M.optional(),
  type: x(["weekly", "monthly", "yearly"]),
  weeklyDays: F(pe().int().min(0).max(6)).optional(),
  monthlyType: x(["first", "last", "specific"]).optional(),
  monthlyDay: pe().int().min(1).max(31).optional(),
  yearlyDate: M.optional()
}).passthrough();
E({
  id: I,
  title: I,
  createdAt: y.optional(),
  updatedAt: y.optional(),
  description: h().optional(),
  notes: yd,
  hourlyRate: y.nullable().optional(),
  flatRate: P().optional(),
  preferredClientId: L,
  isPersonal: P().optional(),
  archived: P().optional(),
  archivedOnDate: M.nullable().optional(),
  lastBilledAt: y.nullable().optional(),
  color: h().nullable().optional(),
  invoiceIds: F(I).optional(),
  billableTimeIncrementMinutes: pe().int().positive().nullable().optional(),
  taskView: x(["list", "kanban"]).optional(),
  taskSort: x(["createdAt", "lastActive", "name", "manual"]).optional(),
  statusMode: x(["active", "quote"]).optional(),
  deadline: M.nullable().optional(),
  deadlineResolvedAt: y.nullable().optional(),
  budgetAmount: Se.nullable().optional()
}).passthrough();
E({
  id: I,
  projectId: L,
  parentTaskId: L,
  title: I,
  note: h().nullable().optional(),
  completed: P().optional(),
  archived: P().optional(),
  archivedOnDate: M.nullable().optional(),
  billable: P().optional(),
  billableSetByUser: P().optional(),
  sortOrder: y.nullable().optional(),
  sortOrderUpdatedAt: y.nullable().optional(),
  lastActive: y.optional(),
  createdAt: y.optional(),
  lastBilledAt: y.nullable().optional(),
  startDate: M.nullable().optional(),
  recurring: bd.nullable().optional(),
  promptTimeEntry: P().optional(),
  skipUntilNextRecurring: P().optional(),
  skippedOccurrenceDate: M.nullable().optional(),
  completedDatesByYear: fe(h(), fe(h(), F(pe().int().min(1).max(31)))).optional(),
  completedOnDate: M.nullable().optional(),
  estimatedHours: Se.nullable().optional(),
  estimatedFlatAmount: Se.nullable().optional(),
  quotedAmountBilling: E({
    invoiceId: I,
    billedAt: y,
    total: Se
  }).nullable().optional()
}).passthrough();
E({
  id: I,
  taskId: I,
  start: y,
  end: y,
  createdAt: y.optional(),
  updatedAt: y.optional(),
  note: h().optional(),
  source: h().optional(),
  billedHourlyRate: y.nullable().optional(),
  billedAt: y.nullable().optional(),
  billedInvoiceId: L,
  billedDurationMs: Se.nullable().optional(),
  billingIncrementMinutes: pe().int().positive().nullable().optional(),
  _stoppedTimerKey: I.optional(),
  _stoppedTimerInstanceId: I.optional()
}).superRefine((e, t) => {
  e.end < e.start && t.addIssue({
    code: me.custom,
    path: ["end"],
    message: "end must be greater than or equal to start"
  });
}).passthrough();
E({
  id: I,
  title: I,
  createdAt: y.optional(),
  updatedAt: y.optional(),
  clientName: h().optional(),
  contactPerson: h().optional(),
  email: h().optional(),
  phone: h().optional(),
  address: h().optional(),
  city: h().optional(),
  state: h().optional(),
  zip: h().optional(),
  country: h().optional(),
  registrationNumber: h().optional(),
  vat: h().optional(),
  taxNumber: h().optional(),
  notes: h().optional(),
  custom: F(E({ label: h(), value: h() })).optional(),
  disableTax: P().optional(),
  defaultHourlyRate: y.nullable().optional(),
  hourlyRate: y.nullable().optional(),
  flatRate: P().optional(),
  defaultCurrency: h().optional(),
  archived: P().optional(),
  archivedOnDate: M.nullable().optional(),
  color: h().nullable().optional()
}).passthrough();
E({
  id: I,
  title: h().trim().min(1).optional(),
  name: h().trim().min(1).optional(),
  businessName: h().trim().min(1).optional(),
  email: h().optional(),
  phone: h().optional(),
  address: h().optional(),
  city: h().optional(),
  state: h().optional(),
  zip: h().optional(),
  country: h().optional(),
  registrationNumber: h().optional(),
  vat: h().optional(),
  taxNumber: h().optional(),
  custom: F(E({ label: h(), value: h() })).optional(),
  taxId: h().optional(),
  logo: h().optional(),
  isDefault: P().optional(),
  taxEnabled: P().optional(),
  taxLabel: h().optional(),
  taxRate: y.optional(),
  branding: E({
    primaryColor: Pi.nullable().optional(),
    logoAssetId: L
  }).passthrough().optional()
}).superRefine((e, t) => {
  !e.title && !e.name && t.addIssue({
    code: me.custom,
    path: ["title"],
    message: "title or name is required"
  }), !e.businessName && !e.name && t.addIssue({
    code: me.custom,
    path: ["businessName"],
    message: "businessName or name is required"
  });
}).passthrough();
E({
  id: I,
  businessInfoId: I,
  kind: X("logo"),
  dataUrl: gd,
  mimeType: Ei,
  fileName: h().nullable().optional(),
  width: Q.positive(),
  height: Q.positive(),
  byteSize: Q.positive(),
  contentHash: I,
  createdAt: y,
  updatedAt: y.nullable().optional(),
  archivedAt: y.nullable().optional()
}).passthrough();
const _d = E({
  description: h(),
  quantity: y,
  rate: y,
  amount: y,
  projectId: h().optional(),
  taskId: h().optional(),
  expenseId: h().optional(),
  supplierName: h().nullable().optional(),
  originalAmount: y.optional(),
  originalCurrency: h().optional(),
  exchangeRate: y.optional(),
  lineType: x(["project", "project-subtotal", "task", "expense", "custom"]).optional(),
  rateLabel: h().optional(),
  quantityLabel: h().optional(),
  pricingMode: x(["hourly", "flat", "mixed"]).optional()
}).passthrough(), Di = E({
  capturedAt: y,
  sourceCurrency: I,
  sourceAmount: y,
  preferredCurrencyAtPayment: I,
  preferredCurrencyAmount: y
}).passthrough(), vd = E({
  projectId: I,
  projectTitle: I,
  clientId: I,
  pricingMode: x(["hourly", "flat", "mixed"]),
  tasks: F(fe(h(), Qe())).optional(),
  expenseItems: F(fe(h(), Qe())).optional(),
  totalHours: y,
  subtotal: y,
  allocatedDiscount: y.optional(),
  allocatedShipping: y.optional(),
  allocatedTax: y.optional(),
  allocatedTotal: y.optional()
}).passthrough(), Id = E({
  version: X(1),
  capturedAt: y,
  taskLastBilledAt: fe(h(), y.nullable())
}).passthrough(), wd = E({
  version: X(1),
  capturedAt: y,
  invoiceCurrency: I,
  entries: F(E({
    entryId: I,
    taskId: I,
    start: y,
    end: y,
    actualDurationMs: y.nonnegative(),
    billableDurationMs: y.nonnegative(),
    billedHourlyRate: y.nullable()
  }).refine((e) => e.end >= e.start, {
    message: "end must be greater than or equal to start",
    path: ["end"]
  })),
  tasks: F(E({
    taskId: I,
    title: I,
    pricingMode: x(["hourly", "flat"]),
    quantity: y.nonnegative(),
    rate: y,
    amount: y,
    quotedAmount: y.nullable()
  })),
  expenses: F(E({
    expenseId: I,
    title: I,
    sourceAmount: y,
    sourceCurrency: I,
    invoiceAmount: y,
    invoiceCurrency: I,
    exchangeRate: y.positive()
  }))
}).passthrough();
E({
  id: I,
  projectId: hd,
  projectIds: F(I).optional(),
  projectBreakdowns: F(vd).optional(),
  clientId: I,
  createdAt: y.optional(),
  updatedAt: y.optional(),
  businessInfoId: L,
  invoiceNumber: I,
  date: M,
  dueDate: M.nullable().optional(),
  status: x(["draft", "sent", "paid", "overdue", "canceled"]),
  items: F(_d),
  subtotal: y,
  tax: y.optional(),
  taxRate: y.optional(),
  total: y,
  notes: h().optional(),
  paymentMethodId: L,
  billingPeriodPreset: x(["last-month", "month", "all-time", "custom"]).optional(),
  billingPeriodStart: M.nullable().optional(),
  billingPeriodEnd: M.nullable().optional(),
  currency: h().optional(),
  paidAt: y.nullable().optional(),
  paymentCurrencySnapshot: Di.nullable().optional(),
  sentAt: y.nullable().optional(),
  sentToEmail: h().nullable().optional(),
  canceledAt: y.positive().nullable().optional(),
  cancellationReason: h().trim().min(1).max(500).nullable().optional(),
  billingStateSnapshot: Id.nullable().optional(),
  billingSelectionSnapshot: wd.nullable().optional(),
  draftNumberMode: x(["automatic", "manual"]).optional(),
  brandingSnapshot: E({
    businessInfoId: L,
    templateId: L,
    layoutStyle: xi.optional(),
    logoPlacement: Oi,
    showBusinessLogo: P(),
    useBusinessPrimaryColor: P(),
    primaryColor: Pi.nullable().optional(),
    logoAssetId: L,
    logoAssetMeta: E({
      mimeType: Ei,
      width: Q.positive(),
      height: Q.positive(),
      byteSize: Q.positive(),
      contentHash: I
    }).nullable().optional()
  }).passthrough().nullable().optional()
}).passthrough().superRefine((e, t) => {
  e.status === "canceled" && (typeof e.canceledAt != "number" && t.addIssue({
    code: me.custom,
    path: ["canceledAt"],
    message: "canceledAt is required for canceled invoices"
  }), (typeof e.cancellationReason != "string" || !e.cancellationReason.trim()) && t.addIssue({
    code: me.custom,
    path: ["cancellationReason"],
    message: "cancellationReason is required for canceled invoices"
  }));
});
E({
  id: I,
  name: I,
  prefix: h().optional(),
  useSequentialNumbers: P().optional(),
  currentSequentialNumber: Q.optional(),
  defaultNotes: h().optional(),
  defaultTaxRate: y.optional(),
  defaultDueDays: Q.optional(),
  isDefault: P().optional(),
  brandingOptions: E({
    showBusinessLogo: P().optional(),
    useBusinessPrimaryColor: P().optional()
  }).passthrough().optional(),
  layoutStyle: xi.optional(),
  logoPlacement: Oi.optional(),
  showBillingPeriod: P().optional(),
  showProjectTitle: P().optional()
}).passthrough();
E({
  id: I,
  name: I,
  type: x(["invoice", "quote"]),
  fromName: h().max(200).optional(),
  replyTo: h().email().max(320).optional(),
  subject: h().max(500),
  sendBody: h().max(5e3),
  reminderBody: h().max(5e3),
  attachmentTitle: h().max(200),
  isDefault: P().optional(),
  createdAt: y.optional(),
  updatedAt: y.optional()
}).passthrough();
E({
  id: I,
  title: I,
  fullName: h().optional(),
  bank: h().optional(),
  iban: h().optional(),
  swift: h().optional(),
  bankAddress: h().optional(),
  paypal: h().optional(),
  custom: F(E({ label: h(), value: h() })).default([]),
  instructions: h().optional(),
  isDefault: P().optional(),
  createdAt: y.optional(),
  updatedAt: y.optional(),
  name: h().optional()
}).passthrough();
E({
  id: I,
  title: I,
  note: h().nullable().optional(),
  date: M,
  supplierName: h().nullable().optional(),
  receiptNumber: h().nullable().optional(),
  currency: I,
  amount: y,
  paidOn: fd,
  paidBy: h().nullable().optional(),
  paymentStatus: x(["unpaid", "paid"]),
  paymentMode: x(["manual", "auto"]).optional().default("manual"),
  clientId: L,
  projectId: L,
  businessId: L,
  categoryId: L,
  isPersonal: P(),
  billable: P(),
  billingStatus: x(["unbilled", "billed"]).default("unbilled"),
  invoiceId: L,
  billedAt: y.nullable().optional(),
  isRecurring: P().default(!1),
  recurrenceId: L,
  amountType: x(["fixed", "variable"]).nullable().optional(),
  taxNumber: h().nullable().optional(),
  isTaxExempt: P().default(!1),
  amountExcludingTax: y.nullable().optional(),
  taxLabel: h().nullable().optional(),
  taxRate: y.nullable().optional(),
  taxClaimStatus: x(["unclaimed", "claimed", "excluded"]).nullable().optional(),
  taxClaimPeriodId: L,
  taxClaimedAt: y.nullable().optional(),
  paymentCurrencySnapshot: Di.nullable().optional().catch(null),
  isPreview: P().optional(),
  createdAt: y.optional(),
  updatedAt: y.optional()
}).passthrough();
E({
  id: I,
  title: I,
  note: h().nullable().optional(),
  supplierName: h().nullable().optional(),
  paidBy: h().nullable().optional(),
  currency: I,
  amount: y,
  amountType: x(["fixed", "variable"]),
  paymentMode: x(["manual", "auto"]).optional(),
  repeat: x(["monthly", "yearly"]),
  monthlyType: x(["first", "last", "specific"]).optional(),
  monthlyDay: Q.min(1).max(31).optional(),
  startDate: M,
  endDate: M.nullable().optional(),
  clientId: L,
  projectId: L,
  businessId: L,
  categoryId: L,
  isPersonal: P(),
  billable: P(),
  taxNumber: h().nullable().optional(),
  isTaxExempt: P(),
  amountExcludingTax: y.nullable().optional(),
  taxLabel: h().nullable().optional(),
  taxRate: y.nullable().optional(),
  lastGeneratedDate: M.nullable().optional(),
  active: P(),
  createdAt: y.optional(),
  updatedAt: y.optional()
}).passthrough();
E({
  color: h().nullable().optional(),
  id: I,
  name: I,
  group: h().nullable().optional(),
  isDefault: P().default(!1),
  archived: P().default(!1),
  createdAt: y.optional(),
  updatedAt: y.optional()
}).passthrough();
E({
  id: I,
  title: I,
  type: x(["vat", "income-tax", "sales-tax", "other"]),
  startDate: M,
  endDate: M,
  businessInfoId: L,
  status: x(["draft", "filed", "paid"]).default("draft"),
  filedAt: y.nullable().optional(),
  paidAt: y.nullable().optional(),
  notes: h().nullable().optional(),
  createdAt: y.optional(),
  updatedAt: y.optional()
}).superRefine((e, t) => {
  e.endDate < e.startDate && t.addIssue({
    code: me.custom,
    path: ["endDate"],
    message: "endDate must be greater than or equal to startDate"
  });
}).passthrough();
E({
  id: I,
  type: x(["client", "project", "task"]),
  referenceId: I,
  mode: x(["static", "date", "weekday"]),
  date: M.nullable().optional(),
  weekday: Q.min(0).max(6).nullable().optional(),
  sortOrder: y,
  createdAt: y,
  estimatedHours: y.nullable().optional()
}).superRefine((e, t) => {
  e.mode === "date" && !e.date && t.addIssue({
    code: me.custom,
    path: ["date"],
    message: "date is required when mode is date"
  }), e.mode === "weekday" && (e.weekday === void 0 || e.weekday === null) && t.addIssue({
    code: me.custom,
    path: ["weekday"],
    message: "weekday is required when mode is weekday"
  });
}).passthrough();
E({
  id: I,
  weekday: Q.min(0).max(6),
  targetHours: y.nullable().optional(),
  targetEarnings: y.nullable().optional(),
  createdAt: y,
  updatedAt: y.nullable().optional()
}).passthrough();
E({
  currency: h().optional(),
  dateFormat: h().optional(),
  timeFormat: h().optional(),
  theme: x(["light", "dark", "system"]).optional(),
  defaultView: h().optional(),
  weekStartsOn: on([
    X(0),
    X(1),
    X(2),
    X(3),
    X(4),
    X(5),
    X(6)
  ]).optional(),
  autoHideTotalsOnRevisit: P().optional(),
  showCompletedTasks: P().optional(),
  defaultBillable: P().optional(),
  projectSort: x(["createdAt", "lastActive", "name"]).optional(),
  clientSort: x(["createdAt", "lastActive", "name"]).optional(),
  autoSyncEnabled: P().optional(),
  autoSyncMode: x(["backup", "sync"]).optional(),
  weeklyGoalTargetHours: y.nullable().optional(),
  weeklyGoalTargetEarnings: y.nullable().optional(),
  systemNotificationsEnabled: P().optional(),
  systemNotificationTime: h().regex(/^\d{2}:\d{2}$/).optional(),
  themeColor: h().max(32).optional(),
  backupEnabled: P().optional(),
  backupFrequencyHours: Q.min(1).optional()
}).passthrough();
E({
  projectId: I,
  taskId: I,
  timerInstanceId: I.optional(),
  startTime: y,
  paused: P().optional(),
  pausedElapsedTime: Se.optional(),
  note: h().optional(),
  lastActive: y.optional()
}).passthrough();
const kd = "1.5";
Array.from(/* @__PURE__ */ new Set(["1.0", "1.1", "1.3", "1.4", kd]));
const Td = [
  { value: "last-month", label: "Last Month" },
  { value: "month", label: "This Month" },
  { value: "all-time", label: "All Time" },
  { value: "custom", label: "Custom Range" }
];
new Set(
  Td.map((e) => e.value)
);
const Dt = (e, t) => t.some((n) => e instanceof n);
let er, tr;
function Sd() {
  return er || (er = [
    IDBDatabase,
    IDBObjectStore,
    IDBIndex,
    IDBCursor,
    IDBTransaction
  ]);
}
function Ad() {
  return tr || (tr = [
    IDBCursor.prototype.advance,
    IDBCursor.prototype.continue,
    IDBCursor.prototype.continuePrimaryKey
  ]);
}
const Nt = /* @__PURE__ */ new WeakMap(), bt = /* @__PURE__ */ new WeakMap(), ut = /* @__PURE__ */ new WeakMap();
function Pd(e) {
  const t = new Promise((n, r) => {
    const i = () => {
      e.removeEventListener("success", o), e.removeEventListener("error", s);
    }, o = () => {
      n(tt(e.result)), i();
    }, s = () => {
      r(e.error), i();
    };
    e.addEventListener("success", o), e.addEventListener("error", s);
  });
  return ut.set(t, e), t;
}
function Ed(e) {
  if (Nt.has(e))
    return;
  const t = new Promise((n, r) => {
    const i = () => {
      e.removeEventListener("complete", o), e.removeEventListener("error", s), e.removeEventListener("abort", s);
    }, o = () => {
      n(), i();
    }, s = () => {
      r(e.error || new DOMException("AbortError", "AbortError")), i();
    };
    e.addEventListener("complete", o), e.addEventListener("error", s), e.addEventListener("abort", s);
  });
  Nt.set(e, t);
}
let Rt = {
  get(e, t, n) {
    if (e instanceof IDBTransaction) {
      if (t === "done")
        return Nt.get(e);
      if (t === "store")
        return n.objectStoreNames[1] ? void 0 : n.objectStore(n.objectStoreNames[0]);
    }
    return tt(e[t]);
  },
  set(e, t, n) {
    return e[t] = n, !0;
  },
  has(e, t) {
    return e instanceof IDBTransaction && (t === "done" || t === "store") ? !0 : t in e;
  }
};
function Ni(e) {
  Rt = e(Rt);
}
function xd(e) {
  return Ad().includes(e) ? function(...t) {
    return e.apply(zt(this), t), tt(this.request);
  } : function(...t) {
    return tt(e.apply(zt(this), t));
  };
}
function Od(e) {
  return typeof e == "function" ? xd(e) : (e instanceof IDBTransaction && Ed(e), Dt(e, Sd()) ? new Proxy(e, Rt) : e);
}
function tt(e) {
  if (e instanceof IDBRequest)
    return Pd(e);
  if (bt.has(e))
    return bt.get(e);
  const t = Od(e);
  return t !== e && (bt.set(e, t), ut.set(t, e)), t;
}
const zt = (e) => ut.get(e), jd = ["get", "getKey", "getAll", "getAllKeys", "count"], Dd = ["put", "add", "delete", "clear"], _t = /* @__PURE__ */ new Map();
function nr(e, t) {
  if (!(e instanceof IDBDatabase && !(t in e) && typeof t == "string"))
    return;
  if (_t.get(t))
    return _t.get(t);
  const n = t.replace(/FromIndex$/, ""), r = t !== n, i = Dd.includes(n);
  if (
    // Bail if the target doesn't exist on the target. Eg, getAll isn't in Edge.
    !(n in (r ? IDBIndex : IDBObjectStore).prototype) || !(i || jd.includes(n))
  )
    return;
  const o = async function(s, ...a) {
    const l = this.transaction(s, i ? "readwrite" : "readonly");
    let u = l.store;
    return r && (u = u.index(a.shift())), (await Promise.all([
      u[n](...a),
      i && l.done
    ]))[0];
  };
  return _t.set(t, o), o;
}
Ni((e) => ({
  ...e,
  get: (t, n, r) => nr(t, n) || e.get(t, n, r),
  has: (t, n) => !!nr(t, n) || e.has(t, n)
}));
const Nd = ["continue", "continuePrimaryKey", "advance"], rr = {}, Ct = /* @__PURE__ */ new WeakMap(), Ri = /* @__PURE__ */ new WeakMap(), Rd = {
  get(e, t) {
    if (!Nd.includes(t))
      return e[t];
    let n = rr[t];
    return n || (n = rr[t] = function(...r) {
      Ct.set(this, Ri.get(this)[t](...r));
    }), n;
  }
};
async function* zd(...e) {
  let t = this;
  if (t instanceof IDBCursor || (t = await t.openCursor(...e)), !t)
    return;
  t = t;
  const n = new Proxy(t, Rd);
  for (Ri.set(n, t), ut.set(n, zt(t)); t; )
    yield n, t = await (Ct.get(n) || t.continue()), Ct.delete(n);
}
function ir(e, t) {
  return t === Symbol.asyncIterator && Dt(e, [IDBIndex, IDBObjectStore, IDBCursor]) || t === "iterate" && Dt(e, [IDBIndex, IDBObjectStore]);
}
Ni((e) => ({
  ...e,
  get(t, n, r) {
    return ir(t, n) ? zd : e.get(t, n, r);
  },
  has(t, n) {
    return ir(t, n) || e.has(t, n);
  }
}));
Promise.resolve(void 0);
function Ie(e) {
  return e === "true";
}
function zi(e) {
  return e === "localhost" || e === "127.0.0.1" || e === "::1" || e === "[::1]";
}
function Cd(e) {
  return e.isDevelopment && zi(e.hostname) && Ie(e.sandboxValue);
}
function $d(e) {
  const t = Cd({
    isDevelopment: e.isDevelopment,
    hostname: e.hostname,
    sandboxValue: e.values.VITE_BILLING_SANDBOX_MODE
  }), n = t || Ie(e.values.VITE_BILLING_UI_ENABLED), r = !t && Ie(e.values.VITE_BILLING_CANARY_UI_ENABLED);
  return {
    sandbox: t,
    localCatalogFallback: e.isDevelopment && zi(e.hostname) && !t,
    ui: n,
    canaryUi: r,
    status: n,
    trialActivation: t || r,
    checkout: t || r,
    clientLimitEnforcement: t || Ie(e.values.VITE_ACTIVE_CLIENT_LIMIT_ENFORCEMENT),
    advancedReportsEnforcement: t || Ie(e.values.VITE_REPORTS_ENTITLEMENT_ENFORCEMENT),
    emailEntitlementEnforcement: t || Ie(e.values.VITE_EMAIL_ENTITLEMENT_ENFORCEMENT)
  };
}
Object.freeze($d({
  isDevelopment: !1,
  hostname: typeof window > "u" ? "" : window.location.hostname,
  values: {
    VITE_BILLING_SANDBOX_MODE: void 0,
    VITE_BILLING_UI_ENABLED: void 0,
    VITE_BILLING_CANARY_UI_ENABLED: void 0,
    VITE_ACTIVE_CLIENT_LIMIT_ENFORCEMENT: void 0,
    VITE_REPORTS_ENTITLEMENT_ENFORCEMENT: void 0,
    VITE_EMAIL_ENTITLEMENT_ENFORCEMENT: void 0
  }
}));
const Ld = [
  "Needs review",
  "Not due",
  "1-30 days",
  "31-60 days",
  "61-90 days",
  "90+ days"
];
Ld.reduce((e, t, n) => (e.set(t, n), e), /* @__PURE__ */ new Map());
const Y = 1, Md = "tasktime.agent.browser-reconnect", Bd = /* @__PURE__ */ new Set([
  "delete_all_account_data",
  "restore_backup_json",
  "restore_cloud_backup",
  "restore_drive_backup",
  "delete_task",
  "cascade_delete_task",
  "delete_project",
  "cascade_delete_project",
  "delete_client",
  "cascade_delete_client"
]);
function Ud(e) {
  return !Bd.has(e);
}
function Zd(e) {
  if (!e || typeof e != "object")
    return !1;
  const t = e;
  return t.type === "agent_bridge_control" && t.protocolVersion === Y && typeof t.sessionToken == "string" && t.sessionToken.trim().length > 0 && t.action === "revoke";
}
function Ae(e) {
  return typeof e == "string" && e.trim().length > 0;
}
function qd(e) {
  if (!e || typeof e != "object")
    return !1;
  const t = e;
  return t.type === "agent_bridge_reconnect_register" && t.protocolVersion === Y && Ae(t.sessionToken) && !!t.publicKeyJwk && typeof t.publicKeyJwk == "object";
}
function Fd(e) {
  if (!e || typeof e != "object")
    return !1;
  const t = e;
  return t.type === "agent_bridge_reconnect_proof" && t.protocolVersion === Y && Ae(t.keyId) && Ae(t.challengeId) && Ae(t.signature);
}
function Gd(e) {
  if (!e || typeof e != "object")
    return !1;
  const t = e;
  return t.type === "agent_bridge_reconnect_forget" && t.protocolVersion === Y && Ae(t.sessionToken) && Ae(t.keyId);
}
function Kd(e) {
  const t = {
    domain: Md,
    protocolVersion: Y,
    bridgeInstanceId: e.bridgeInstanceId,
    keyId: e.keyId,
    challengeId: e.challengeId,
    nonce: e.nonce,
    origin: e.origin,
    expiresAt: e.expiresAt
  };
  return JSON.stringify(t);
}
function Vd(e) {
  if (!e || typeof e != "object")
    return !1;
  const t = e, n = t.grant;
  return t.type === "agent_bridge_approval_grant" && t.protocolVersion === Y && typeof t.sessionToken == "string" && t.sessionToken.trim().length > 0 && !!n && typeof n == "object" && typeof n.id == "string" && n.id.trim().length > 0 && typeof n.clientId == "string" && n.clientId.trim().length > 0 && (n.label === void 0 || typeof n.label == "string") && Array.isArray(n.scopes) && n.scopes.every((r) => typeof r == "string") && typeof n.secretKeyBase64Url == "string" && n.secretKeyBase64Url.trim().length > 0 && typeof n.createdAt == "number" && Number.isFinite(n.createdAt) && (n.expiresAt === void 0 || n.expiresAt === null || typeof n.expiresAt == "number" && Number.isFinite(n.expiresAt));
}
function Wd(e) {
  if (!e || typeof e != "object")
    return !1;
  const t = e;
  return t.type === "agent_bridge_approval_grant_revoke" && t.protocolVersion === Y && typeof t.sessionToken == "string" && t.sessionToken.trim().length > 0 && typeof t.grantId == "string" && t.grantId.trim().length > 0 && typeof t.revokedAt == "number" && Number.isFinite(t.revokedAt);
}
const Ci = "https://tasktime.pro", $i = "https://app.tasktime.pro", Jd = /* @__PURE__ */ new Set(["localhost", "127.0.0.1", "[::1]"]);
class or extends Error {
  constructor(t) {
    super(t), this.name = "TaskTimeOriginConfigurationError";
  }
}
function Hd(e) {
  if (Jd.has(e))
    return !0;
  const t = e.split(".");
  return t.length === 4 && t[0] === "127" && t.every((n) => /^\d+$/u.test(n) && Number(n) <= 255);
}
function an(e, t) {
  let n;
  try {
    n = new URL(e);
  } catch {
    throw new or(`Invalid ${t} origin configuration.`);
  }
  const r = n.protocol === "https:", i = n.protocol === "http:" && Hd(n.hostname);
  if (e.includes("*") || e !== n.origin || n.username !== "" || n.password !== "" || !r && !i)
    throw new or(`Invalid ${t} origin configuration.`);
  return n.origin;
}
function Xd(e = Ci) {
  return e = an(e, "agent documentation"), {
    llmsTxt: `${e}/llms.txt`,
    agentDocs: `${e}/agents/`,
    quickstart: `${e}/agents/quickstart/`,
    security: `${e}/agents/security/`,
    tools: `${e}/agents/tools/`,
    mcpToolsJson: `${e}/agents/mcp-tools.json`,
    skill: `${e}/agents/skill.md`,
    claude: `${e}/agents/claude/`,
    openClaw: `${e}/agents/openclaw/`,
    debugging: `${e}/agents/debugging/`
  };
}
const Yd = Xd(), Li = [
  Ci,
  "https://www.tasktime.pro",
  $i
], Qd = [
  "http://localhost:3101",
  "http://127.0.0.1:3101",
  "http://localhost:5173",
  "http://127.0.0.1:5173"
], Mi = [
  ...Li,
  ...Qd
], ep = /* @__PURE__ */ new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "[::1]"
]);
function tp(e) {
  return e.trim().toLowerCase();
}
function np(e) {
  const t = tp(e);
  if (ep.has(t))
    return !0;
  const n = t.split(".");
  return n.length !== 4 || n[0] !== "127" ? !1 : n.every((r) => {
    if (!/^\d+$/.test(r))
      return !1;
    const i = Number(r);
    return i >= 0 && i <= 255;
  });
}
function rp(e) {
  if (!np(e))
    throw new N("INVALID_INPUT", "Agent bridge server must bind to a loopback host.", { host: e });
}
function sr(e) {
  try {
    return an(e, "agent bridge");
  } catch {
    return null;
  }
}
function ip(e, t = Mi) {
  if (!e)
    return !1;
  const n = sr(e);
  return n ? new Set(Array.from(t).map((r) => sr(r)).filter(Boolean)).has(n) : !1;
}
function op(e, t) {
  if (!ip(e, t))
    throw new N("PERMISSION_DENIED", "Origin is not allowed to connect to the TaskTime Pro agent bridge.", {
      origin: e || null
    });
}
const sp = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11", ap = "/tasktime-agent", cp = 12e4, up = 3e4, lp = 16 * 1024 * 1024, $t = 125;
function ve(e, t) {
  const n = Pe("sha256").update(e).digest(), r = Pe("sha256").update(t).digest();
  return Sr(n, r);
}
function Lt(e, t = q.alloc(0)) {
  const n = t.length > $t ? t.subarray(0, $t) : t;
  return q.concat([q.from([128 | e & 15, n.length]), n]);
}
function dp(e = 1e3) {
  const t = q.alloc(2);
  return t.writeUInt16BE(e, 0), Lt(8, t);
}
class pp {
  constructor(t = {}) {
    this.pendingChunks = [], this.pendingLength = 0, this.fragmentedOpcode = null, this.fragmentChunks = [], this.fragmentBytes = 0, this.maxPayloadBytes = t.maxPayloadBytes ?? lp, this.requireMasked = t.requireMasked ?? !0;
  }
  materializeBuffer() {
    if (this.pendingChunks.length === 0)
      return q.alloc(0);
    if (this.pendingChunks.length === 1)
      return this.pendingChunks[0];
    const t = q.concat(this.pendingChunks, this.pendingLength);
    return this.pendingChunks = [t], t;
  }
  push(t) {
    t.length > 0 && (this.pendingChunks.push(q.from(t)), this.pendingLength += t.length);
    const n = [];
    if (this.pendingLength < 2)
      return n;
    let r = this.materializeBuffer(), i = 0;
    for (; i + 2 <= r.length; ) {
      const o = r[i], s = r[i + 1], a = (o & 128) === 128, l = o & 112, u = o & 15, d = (s & 128) === 128;
      let m = s & 127, p = i + 2;
      if (l !== 0)
        return this.reset(), n.push({ type: "error", code: 1002, reason: "Unsupported WebSocket RSV bits." }), n;
      if (this.requireMasked && !d)
        return this.reset(), n.push({ type: "error", code: 1002, reason: "Client WebSocket frames must be masked." }), n;
      if (!(u === 0 || u === 1 || u === 2 || u === 8 || u === 9 || u === 10))
        return this.reset(), n.push({ type: "error", code: 1002, reason: `Unsupported WebSocket opcode ${u}.` }), n;
      if (u === 0 && this.fragmentedOpcode === null)
        return this.reset(), n.push({ type: "error", code: 1002, reason: "Unexpected WebSocket continuation frame." }), n;
      if ((u === 1 || u === 2) && this.fragmentedOpcode !== null)
        return this.reset(), n.push({ type: "error", code: 1002, reason: "Unexpected data frame during fragmented message." }), n;
      if (m === 126) {
        if (p + 2 > r.length) break;
        m = r.readUInt16BE(p), p += 2;
      } else if (m === 127) {
        if (p + 8 > r.length) break;
        const K = r.readBigUInt64BE(p);
        if (K > BigInt(this.maxPayloadBytes))
          return this.reset(), n.push({ type: "error", code: 1009, reason: "WebSocket payload exceeds maximum size." }), n;
        m = Number(K), p += 8;
      }
      if (m > this.maxPayloadBytes)
        return this.reset(), n.push({ type: "error", code: 1009, reason: "WebSocket payload exceeds maximum size." }), n;
      if (u === 0 && this.fragmentBytes + m > this.maxPayloadBytes)
        return this.reset(), n.push({ type: "error", code: 1009, reason: "Fragmented WebSocket message exceeds maximum size." }), n;
      if ((u & 8) === 8 && (!a || m > $t))
        return this.reset(), n.push({ type: "error", code: 1002, reason: "Invalid WebSocket control frame." }), n;
      const k = d ? 4 : 0, T = p + k + m;
      if (T > r.length)
        break;
      const S = d ? r.subarray(p, p + 4) : null, j = q.from(r.subarray(p + k, T));
      if (i = T, S)
        for (let K = 0; K < j.length; K += 1)
          j[K] ^= S[K % 4];
      if (u === 8) {
        n.push({ type: "close", payload: j });
        continue;
      }
      if (u === 9) {
        n.push({ type: "ping", payload: j });
        continue;
      }
      if (u === 10) {
        n.push({ type: "pong", payload: j });
        continue;
      }
      if (u === 1 || u === 2) {
        a ? u === 1 && n.push({ type: "text", message: j.toString("utf8") }) : (this.fragmentedOpcode = u, this.fragmentChunks = [j], this.fragmentBytes = j.length);
        continue;
      }
      if (u === 0) {
        if (this.fragmentBytes += j.length, this.fragmentChunks.push(j), a) {
          const K = q.concat(this.fragmentChunks, this.fragmentBytes), ye = this.fragmentedOpcode;
          this.fragmentedOpcode = null, this.fragmentChunks = [], this.fragmentBytes = 0, ye === 1 && n.push({ type: "text", message: K.toString("utf8") });
        }
        continue;
      }
    }
    if (i >= r.length)
      this.pendingChunks = [], this.pendingLength = 0;
    else if (i > 0) {
      const o = q.from(r.subarray(i));
      this.pendingChunks = [o], this.pendingLength = o.length;
    }
    return n;
  }
  reset() {
    this.pendingChunks = [], this.pendingLength = 0, this.fragmentedOpcode = null, this.fragmentChunks = [], this.fragmentBytes = 0;
  }
}
class fp {
  constructor(t, n, r, i = null, o = !1) {
    this.id = n, this.origin = r, this.session = i, this.reconnectPending = o, this.socket = t;
  }
  sendJson(t) {
    this.socket.destroyed || this.socket.write(hp(JSON.stringify(t)));
  }
  close() {
    this.socket.destroy();
  }
}
function mp(e) {
  return Pe("sha1").update(`${e}${sp}`).digest("base64");
}
function hp(e) {
  const t = q.from(e), n = t.length;
  if (n < 126)
    return q.concat([
      q.from([129, n]),
      t
    ]);
  if (n <= 65535) {
    const i = q.alloc(4);
    return i[0] = 129, i[1] = 126, i.writeUInt16BE(n, 2), q.concat([i, t]);
  }
  const r = q.alloc(10);
  return r[0] = 129, r[1] = 127, r.writeBigUInt64BE(BigInt(n), 2), q.concat([r, t]);
}
function gp(e) {
  const t = e.headers.host || "127.0.0.1";
  return new URL(e.url || "/", `http://${t}`);
}
function yp(e) {
  if (!e || typeof e != "object")
    return !1;
  const t = e, n = t.response;
  return t.protocolVersion === Y && typeof t.requestId == "string" && !!n && typeof n == "object" && typeof n.command == "string" && typeof n.ok == "boolean";
}
class bp {
  constructor(t) {
    this.clients = /* @__PURE__ */ new Set(), this.pendingResponses = /* @__PURE__ */ new Map(), this.sessions = /* @__PURE__ */ new Map(), this.reconnectAuthorizations = /* @__PURE__ */ new Map(), this.reconnectChallenges = /* @__PURE__ */ new Map(), this.sessionReconnectKeyIds = /* @__PURE__ */ new Map(), this.bridgeInstanceId = Te(), this.server = null, this.nextClientId = 0, this.authoritativeClientId = null, rp(t.host), this.options = t, this.auditLog = t.auditLog ?? new Ar();
  }
  async start() {
    if (this.server)
      return;
    const t = so();
    this.server = t, t.on("upgrade", (n, r) => {
      this.handleUpgrade(n, r);
    }), await new Promise((n) => {
      t.listen(this.options.port, this.options.host, n);
    });
  }
  async stop() {
    const t = this.server;
    this.server = null, this.rejectPendingResponses(new N("UNAVAILABLE", "Agent bridge server stopped."));
    for (const n of this.clients)
      n.close();
    this.clients.clear(), this.sessions.clear(), this.reconnectAuthorizations.clear(), this.reconnectChallenges.clear(), this.sessionReconnectKeyIds.clear(), this.authoritativeClientId = null, t && await new Promise((n) => {
      t.close(() => n());
    });
  }
  getClientCount() {
    return this.clients.size;
  }
  getSessionCount() {
    return this.sessions.size;
  }
  getBridgeInstanceId() {
    return this.bridgeInstanceId;
  }
  getAuthoritativeClientId() {
    return this.authoritativeClientId;
  }
  getAuditEvents() {
    return this.auditLog.list();
  }
  getAddress() {
    return this.server?.address() ?? null;
  }
  broadcastJson(t) {
    for (const n of this.clients)
      n.sendJson(t);
  }
  disconnectClient(t) {
    const n = Array.from(this.clients).find((r) => r.id === t);
    return n ? (n.close(), !0) : !1;
  }
  revokeAllSessions(t) {
    this.audit({
      action: "access_revoked",
      clientId: t
    }), this.rejectPendingResponses(new N("PERMISSION_DENIED", "TaskTime Pro agent bridge access was revoked.")), this.sessions.clear(), this.reconnectAuthorizations.clear(), this.reconnectChallenges.clear(), this.sessionReconnectKeyIds.clear();
    for (const n of this.clients)
      n.close();
  }
  createSessionRequest(t, n, r, i, o) {
    if (!t.session)
      throw new N("PERMISSION_DENIED", "TaskTime Pro app session is not paired.");
    const s = {
      protocolVersion: Y,
      requestId: n,
      sessionToken: t.session.sessionToken,
      command: r,
      input: i
    };
    return o && (s.approval = o), s;
  }
  sendPairedAppSessionCommand(t, n, r, i = {}) {
    const o = this.getAuthoritativeClient(), s = this.createSessionRequest(o, t, n, r, i.approval);
    return this.sendAppSessionRequest(s, {
      ...i,
      client: o
    });
  }
  sendAppSessionRequest(t, n = {}) {
    const r = n.client || this.getAuthoritativeClient();
    if (this.pendingResponses.has(t.requestId))
      throw new N("CONFLICT", "Agent app-session request ID is already pending.", {
        requestId: t.requestId
      });
    return new Promise((i, o) => {
      const s = setTimeout(() => {
        this.pendingResponses.delete(t.requestId), this.audit({
          action: "command_failed",
          clientId: r.id,
          requestId: t.requestId,
          command: t.command,
          ok: !1,
          errorCode: "UNAVAILABLE",
          details: {
            reason: "timeout"
          }
        }), o(new N("UNAVAILABLE", "Agent app-session request timed out.", {
          requestId: t.requestId
        }));
      }, n.timeoutMs ?? cp);
      this.pendingResponses.set(t.requestId, {
        client: r,
        timeoutId: s,
        resolve: i,
        reject: o
      }), r.sendJson(t), this.audit({
        action: "command_dispatched",
        clientId: r.id,
        requestId: t.requestId,
        command: t.command
      });
    });
  }
  getAuthoritativeClient() {
    if (this.clients.size === 0)
      throw new N("UNAVAILABLE", "No TaskTime Pro app session is connected.");
    const t = Array.from(this.clients).find((n) => n.id === this.authoritativeClientId);
    if (!t)
      throw new N("UNAVAILABLE", "No authoritative TaskTime Pro app session is available.");
    return t;
  }
  electAuthoritativeClient() {
    this.authoritativeClientId = Array.from(this.clients).find((t) => !t.reconnectPending)?.id ?? null;
  }
  resolvePendingResponse(t, n) {
    const r = t.requestId;
    if (!r)
      return !1;
    const i = this.pendingResponses.get(r);
    if (!i || i.client !== n)
      return !1;
    clearTimeout(i.timeoutId), this.pendingResponses.delete(r), i.resolve(t);
    const o = "error" in t.response ? t.response.error.code : void 0;
    return this.audit({
      action: t.response.ok ? "command_completed" : "command_failed",
      clientId: n.id,
      requestId: r,
      command: t.response.command,
      ok: t.response.ok,
      errorCode: o
    }), !0;
  }
  handleControlMessage(t, n) {
    return !n.session || !ve(t.sessionToken, n.session.sessionToken) ? (n.close(), !0) : t.action === "revoke" ? (this.revokeAllSessions(n.id), !0) : !1;
  }
  handleApprovalGrantMessage(t, n) {
    return !n.session || !ve(t.sessionToken, n.session.sessionToken) ? (n.close(), !0) : (this.audit({
      action: "approval_grant_received",
      clientId: n.id,
      details: {
        grantId: t.grant.id,
        grantClientId: t.grant.clientId,
        scopes: t.grant.scopes,
        expiresAt: t.grant.expiresAt ?? null
      }
    }), this.options.onApprovalGrantReceived?.(t.grant, n), !0);
  }
  handleApprovalGrantRevocationMessage(t, n) {
    return !n.session || !ve(t.sessionToken, n.session.sessionToken) ? (n.close(), !0) : (this.audit({
      action: "approval_grant_revoked",
      clientId: n.id,
      details: {
        grantId: t.grantId,
        revokedAt: t.revokedAt
      }
    }), this.options.onApprovalGrantRevoked?.(t.grantId, t.revokedAt, n), !0);
  }
  rejectPendingResponses(t, n) {
    for (const [r, i] of this.pendingResponses)
      n && i.client !== n || (clearTimeout(i.timeoutId), this.pendingResponses.delete(r), i.reject(t));
  }
  async importReconnectPublicKey(t) {
    if (t.kty !== "EC" || t.crv !== "P-256" || typeof t.x != "string" || !t.x || typeof t.y != "string" || !t.y || t.d !== void 0 || t.use !== void 0 && t.use !== "sig" || t.key_ops !== void 0 && (t.key_ops.length !== 1 || t.key_ops[0] !== "verify"))
      return null;
    try {
      return await globalThis.crypto.subtle.importKey(
        "jwk",
        t,
        { name: "ECDSA", namedCurve: "P-256" },
        !1,
        ["verify"]
      );
    } catch {
      return null;
    }
  }
  async handleReconnectRegisterMessage(t, n) {
    const r = n.session, i = this.options.pairing?.now ? this.options.pairing.now() : Date.now();
    if (!r || !ve(t.sessionToken, r.sessionToken) || gn(r, i) || n.origin.length === 0) {
      n.close();
      return;
    }
    const o = await this.importReconnectPublicKey(t.publicKeyJwk);
    if (!o) {
      n.close();
      return;
    }
    const s = Te(), a = {
      keyId: s,
      publicKey: o,
      origin: n.origin,
      scopes: new Set(r.scopes),
      createdAt: i,
      expiresAt: r.expiresAt,
      agentId: r.agentId,
      agentLabel: r.agentLabel
    };
    this.reconnectAuthorizations.set(s, a), n.sendJson({
      type: "agent_bridge_reconnect_registered",
      protocolVersion: Y,
      keyId: s,
      bridgeInstanceId: this.bridgeInstanceId,
      expiresAt: a.expiresAt
    });
  }
  createReconnectChallenge(t, n, r) {
    const i = Te(), o = {
      type: "agent_bridge_reconnect_challenge",
      protocolVersion: Y,
      bridgeInstanceId: this.bridgeInstanceId,
      keyId: n.keyId,
      challengeId: i,
      nonce: Tr(32).toString("base64url"),
      origin: n.origin,
      expiresAt: Math.min(r + up, n.expiresAt)
    };
    return this.reconnectChallenges.set(i, {
      clientId: t.id,
      message: o
    }), o;
  }
  async handleReconnectProofMessage(t, n) {
    const r = this.reconnectChallenges.get(t.challengeId);
    if (this.reconnectChallenges.delete(t.challengeId), !r) {
      n.close();
      return;
    }
    const i = this.reconnectAuthorizations.get(t.keyId), o = this.options.pairing?.now ? this.options.pairing.now() : Date.now();
    if (!i || r.clientId !== n.id || r.message.keyId !== t.keyId || r.message.bridgeInstanceId !== this.bridgeInstanceId || r.message.origin !== n.origin || r.message.expiresAt <= o || i.expiresAt <= o || i.origin !== n.origin) {
      n.close();
      return;
    }
    let s = !1;
    try {
      s = await globalThis.crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        i.publicKey,
        new Uint8Array(q.from(t.signature, "base64url")),
        new TextEncoder().encode(Kd(r.message))
      );
    } catch {
      s = !1;
    }
    if (!s) {
      n.close();
      return;
    }
    const a = this.options.pairing, l = hn({
      scopes: i.scopes,
      now: () => o,
      ttlMs: i.expiresAt - o,
      tokenBytes: a?.tokenBytes,
      tokenFactory: a?.tokenFactory,
      agentId: i.agentId,
      agentLabel: i.agentLabel
    });
    this.sessions.set(l.sessionToken, l), this.sessionReconnectKeyIds.set(l.sessionToken, i.keyId), n.session = l, n.reconnectPending = !1, this.authoritativeClientId || (this.authoritativeClientId = n.id), n.sendJson(this.createPairingMessage(l)), this.audit({
      action: "session_connected",
      clientId: n.id,
      details: {
        paired: !1,
        resumed: !1,
        browserReconnected: !0,
        authoritative: this.authoritativeClientId === n.id
      }
    });
  }
  handleReconnectForgetMessage(t, n) {
    if (!n.session || !ve(t.sessionToken, n.session.sessionToken))
      return n.close(), !0;
    this.reconnectAuthorizations.delete(t.keyId);
    for (const [i, o] of this.reconnectChallenges)
      o.message.keyId === t.keyId && this.reconnectChallenges.delete(i);
    const r = /* @__PURE__ */ new Set();
    for (const [i, o] of this.sessionReconnectKeyIds)
      o === t.keyId && (r.add(i), this.sessionReconnectKeyIds.delete(i), this.sessions.delete(i));
    for (const i of this.clients)
      (i === n || i.session && r.has(i.session.sessionToken)) && i.close();
    return !0;
  }
  findSessionByToken(t) {
    let n = null;
    for (const [r, i] of this.sessions)
      ve(r, t) && (n = { key: r, session: i });
    return n;
  }
  createSessionConnection(t, n) {
    const r = this.options.pairing, i = r?.now ? r.now() : Date.now(), o = t.searchParams.get("reconnectKeyId")?.trim();
    if (o) {
      const p = this.reconnectAuthorizations.get(o);
      if (!p || p.expiresAt <= i)
        throw p && this.reconnectAuthorizations.delete(o), new N("PERMISSION_DENIED", "Browser reconnect authorization expired or not found.");
      return {
        reconnectAuthorization: p,
        resumed: !1,
        session: null
      };
    }
    const a = (typeof n == "string" ? n.match(/^Bearer\s+(\S+)$/i) : null)?.[1]?.trim() || t.searchParams.get("sessionToken")?.trim();
    if (a) {
      const p = this.findSessionByToken(a);
      if (!p || gn(p.session, i))
        throw p && this.sessions.delete(p.key), new N("PERMISSION_DENIED", "Agent bridge session expired or not found.");
      return {
        resumed: !0,
        session: p.session
      };
    }
    if (!r)
      return null;
    const l = t.searchParams.get("pairingId"), u = t.searchParams.get("pairingCode");
    if (!l || !u) {
      if (r.required === !1)
        return null;
      throw new N("PERMISSION_DENIED", "Pairing credentials are required for the TaskTime Pro agent bridge.");
    }
    const d = r.store.consume(l, u, i), m = hn({
      scopes: d.scopes,
      now: () => i,
      ttlMs: r.sessionTtlMs,
      tokenBytes: r.tokenBytes,
      tokenFactory: r.tokenFactory,
      agentId: d.agentId,
      agentLabel: d.agentLabel
    });
    return this.sessions.set(m.sessionToken, m), { challenge: d, resumed: !1, session: m };
  }
  createPairingMessage(t) {
    const n = {
      type: "agent_bridge_session",
      protocolVersion: Y,
      sessionToken: t.sessionToken,
      scopes: Array.from(t.scopes),
      expiresAt: t.expiresAt
    };
    return t.agentId && (n.agentId = t.agentId), t.agentLabel && (n.agentLabel = t.agentLabel), n;
  }
  audit(t) {
    const n = this.auditLog.append(t);
    this.options.onAudit?.(n);
  }
  async handleUpgrade(t, n) {
    try {
      op(t.headers.origin, this.options.allowedOrigins || Mi);
      const r = new URL(String(t.headers.origin)).origin, i = gp(t);
      if (i.pathname !== (this.options.path || ap))
        throw new Error("Invalid agent bridge WebSocket path.");
      const o = t.headers["sec-websocket-key"];
      if (typeof o != "string" || !o.trim())
        throw new Error("Missing WebSocket key.");
      const s = this.createSessionConnection(
        i,
        typeof t.headers.authorization == "string" ? t.headers.authorization : void 0
      );
      n.write([
        "HTTP/1.1 101 Switching Protocols",
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Accept: ${mp(o)}`,
        "",
        ""
      ].join(`\r
`));
      const a = new fp(
        n,
        `client-${this.nextClientId++}`,
        r,
        s?.session ?? null,
        !!s?.reconnectAuthorization
      );
      this.clients.add(a), !this.authoritativeClientId && !a.reconnectPending && (this.authoritativeClientId = a.id), this.audit({
        action: "session_connected",
        clientId: a.id,
        details: {
          paired: !!s?.challenge,
          resumed: !!s?.resumed,
          browserReconnectPending: !!s?.reconnectAuthorization,
          authoritative: this.authoritativeClientId === a.id
        }
      }), s?.session && (a.sendJson(this.createPairingMessage(s.session)), s.challenge && (this.audit({
        action: "pairing_succeeded",
        clientId: a.id,
        details: {
          pairingId: s.challenge.id,
          scopes: s.challenge.scopes,
          expiresAt: s.session.expiresAt
        }
      }), this.options.onSessionCreated?.(s.session, a, s.challenge))), s?.reconnectAuthorization && a.sendJson(this.createReconnectChallenge(
        a,
        s.reconnectAuthorization,
        this.options.pairing?.now ? this.options.pairing.now() : Date.now()
      )), this.options.onClientConnected?.(a);
      const l = new pp({ requireMasked: !0 });
      n.on("data", (u) => {
        for (const d of l.push(u)) {
          if (d.type === "ping") {
            n.destroyed || n.write(Lt(10, d.payload));
            continue;
          }
          if (d.type === "pong")
            continue;
          if (d.type === "close") {
            if (!n.destroyed) {
              const b = d.payload.length >= 2 ? d.payload.subarray(0, 2) : q.alloc(0);
              n.end(Lt(8, b));
            }
            return;
          }
          if (d.type === "error") {
            n.destroyed || n.end(dp(d.code));
            return;
          }
          const m = d.message;
          let p;
          try {
            p = JSON.parse(m);
          } catch {
            p = m;
          }
          if (!(yp(p) && this.resolvePendingResponse(p, a)) && !(Zd(p) && this.handleControlMessage(p, a))) {
            if (qd(p)) {
              this.handleReconnectRegisterMessage(p, a);
              continue;
            }
            if (Fd(p)) {
              this.handleReconnectProofMessage(p, a);
              continue;
            }
            Gd(p) && this.handleReconnectForgetMessage(p, a) || Vd(p) && this.handleApprovalGrantMessage(p, a) || Wd(p) && this.handleApprovalGrantRevocationMessage(p, a) || this.options.onMessage?.(p, a);
          }
        }
      }), n.on("end", () => {
        n.destroy();
      }), n.on("close", () => {
        const u = this.authoritativeClientId === a.id;
        this.clients.delete(a);
        for (const [d, m] of this.reconnectChallenges)
          m.clientId === a.id && this.reconnectChallenges.delete(d);
        u && this.electAuthoritativeClient(), this.rejectPendingResponses(new N("UNAVAILABLE", "TaskTime Pro app session disconnected."), a), this.audit({
          action: "session_disconnected",
          clientId: a.id,
          details: {
            wasAuthoritative: u,
            nextAuthoritativeClientId: this.authoritativeClientId
          }
        }), this.options.onClientDisconnected?.(a);
      });
    } catch {
      n.write(`HTTP/1.1 403 Forbidden\r
Connection: close\r
\r
`), n.destroy();
    }
  }
}
class _p {
  constructor(t) {
    this.pairingStore = new wo(), this.approvalGrants = /* @__PURE__ */ new Map(), this.options = t, this.auditLog = t.auditLog ?? new Ar();
    const n = {
      host: t.host,
      port: t.port,
      path: t.path,
      allowedOrigins: t.allowedOrigins,
      auditLog: this.auditLog,
      pairing: {
        store: this.pairingStore,
        now: t.now,
        sessionTtlMs: t.sessionTtlMs,
        tokenBytes: t.tokenBytes,
        tokenFactory: t.tokenFactory
      },
      onAudit: t.onAudit,
      onApprovalGrantReceived: (r) => {
        this.approvalGrants.set(r.id, r);
      },
      onApprovalGrantRevoked: (r) => {
        this.approvalGrants.delete(r);
      }
    };
    this.server = new bp(n);
  }
  async start() {
    await this.server.start();
  }
  async stop() {
    await this.server.stop();
  }
  createPairingChallenge(t) {
    return this.pairingStore.create({
      endpoint: this.getEndpoint(),
      scopes: t.scopes,
      now: this.options.now,
      ttlMs: t.ttlMs,
      codeLength: t.codeLength,
      idFactory: t.idFactory,
      codeFactory: t.codeFactory,
      agentId: t.agentId,
      agentLabel: t.agentLabel
    });
  }
  sendCommand(t, n, r, i, o) {
    return this.server.sendPairedAppSessionCommand(t, n, r, { timeoutMs: i, approval: o });
  }
  disconnectClient(t) {
    return this.server.disconnectClient(t);
  }
  revoke() {
    this.server.revokeAllSessions();
  }
  getAuditEvents() {
    return this.auditLog.list();
  }
  getApprovalGrant(t) {
    return this.approvalGrants.get(t) ?? null;
  }
  listApprovalGrants() {
    return Array.from(this.approvalGrants.values());
  }
  getClientCount() {
    return this.server.getClientCount();
  }
  getBridgeInstanceId() {
    return this.server.getBridgeInstanceId();
  }
  getAuthoritativeClientId() {
    return this.server.getAuthoritativeClientId();
  }
  createApprovalToken(t) {
    if (!Ud(t.command))
      throw new N(
        "PERMISSION_DENIED",
        "Destructive wipe, restore, and deletion commands always require interactive approval in TaskTime Pro.",
        { command: t.command }
      );
    const n = vp(t.scopes), r = this.options.now ? this.options.now() : Date.now(), i = t.grantId ? this.approvalGrants.get(t.grantId) ?? null : Array.from(this.approvalGrants.values()).find((o) => this.isGrantBoundToConfiguredAgent(o) && ar(o.scopes, n)) ?? null;
    if (!i)
      throw new N("UNAVAILABLE", "No trusted TaskTime Pro approval grant is available for this bridge process.");
    if (!this.isGrantBoundToConfiguredAgent(i))
      throw new N("PERMISSION_DENIED", "Trusted TaskTime Pro approval grant belongs to a different agent identity.");
    if (i.expiresAt != null && i.expiresAt <= r)
      throw new N("PERMISSION_DENIED", "Trusted TaskTime Pro approval grant expired.");
    if (!ar(i.scopes, n))
      throw new N("PERMISSION_DENIED", "Trusted TaskTime Pro approval grant does not cover the requested scopes.");
    return ho({
      grant: i,
      command: t.command,
      inputHash: t.inputHash,
      scopes: n,
      category: t.category ?? Ip(t.command, n),
      now: () => r,
      ttlMs: t.ttlMs,
      nonce: t.nonce
    });
  }
  getEndpoint() {
    const t = this.server.getAddress();
    if (!t || typeof t == "string")
      throw new N("UNAVAILABLE", "Local agent bridge must be started before creating a pairing challenge.");
    const n = this.options.path ?? "/tasktime-agent";
    return `ws://${wp(this.options.host, t)}:${t.port}${n}`;
  }
  isGrantBoundToConfiguredAgent(t) {
    return !this.options.agentId || t.clientId === this.options.agentId;
  }
}
function vp(e) {
  return [...new Set(e)];
}
function ar(e, t) {
  const n = new Set(e);
  return t.every((r) => n.has(r));
}
function Ip(e, t) {
  return t.includes("billing") ? "billing" : t.includes("email") ? "email" : t.includes("export") ? "export" : e.startsWith("delete_") || e.startsWith("cascade_delete_") || e.startsWith("restore_") || e === "undo_latest_invoice" ? "destructive" : "sensitive";
}
function wp(e, t) {
  return e === "::1" || t.family === "IPv6" ? "[::1]" : e;
}
const c = { type: "string" }, A = { type: "number" }, v = { type: "boolean" }, g = { type: ["string", "null"] }, cr = {
  type: "object",
  properties: {
    id: c,
    title: c,
    hours: A,
    hourlyRate: A,
    flatRate: A,
    quantity: A,
    useFlatRate: v,
    parentTaskId: g
  },
  required: ["title"],
  additionalProperties: !1
}, Mt = {
  projectId: c,
  clientId: g,
  businessInfoId: g,
  paymentMethodId: g,
  invoiceTemplateId: g,
  note: c,
  quoteDate: c,
  quoteTimestamp: c,
  quoteTasks: {
    type: "array",
    items: cr
  },
  additionalTasks: {
    type: "array",
    items: cr
  }
}, ur = {
  ...Mt,
  emailTemplateId: g,
  to: g,
  fromName: g,
  replyTo: g,
  subject: g,
  body: g,
  attachmentTitle: g,
  forwardToSelf: v
}, G = {
  type: "object",
  properties: {},
  additionalProperties: !1
}, cn = [
  {
    name: "get_pairing_status",
    description: "Return the active local TaskTime Pro bridge endpoint, launch URL, pairing expiry, stable agent identity, and app-session status. This tool works before the browser app is paired.",
    scopes: [],
    inputSchema: G,
    bridgeLocal: !0
  },
  {
    name: "refresh_pairing",
    description: "Create a fresh local TaskTime Pro pairing challenge and launch URL for the same bridge process when the previous pairing code expired or was consumed. This tool works before the browser app is paired.",
    scopes: [],
    inputSchema: G,
    bridgeLocal: !0
  }
], Bi = [
  {
    name: "list_projects",
    description: "List active TaskTime Pro projects visible to the paired app session.",
    scopes: ["read"],
    inputSchema: G
  },
  {
    name: "create_project",
    description: "Create a non-archived TaskTime Pro project, optionally linked to an existing preferred client.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        id: c,
        title: c,
        description: c,
        hourlyRate: { type: ["number", "null"] },
        flatRate: v,
        preferredClientId: g,
        isPersonal: v,
        color: g,
        billableTimeIncrementMinutes: { type: ["number", "null"] },
        taskView: { type: "string", enum: ["list", "kanban"] },
        taskSort: { type: "string", enum: ["createdAt", "lastActive", "name", "manual"] },
        statusMode: { type: "string", enum: ["active", "quote"] },
        deadline: g,
        budgetAmount: { type: ["number", "null"] },
        idempotencyKey: c
      },
      required: ["title"],
      additionalProperties: !1
    }
  },
  {
    name: "update_project",
    description: "Update non-destructive project fields such as title, rates, client link, color, deadline, budget, and task view preferences.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: c,
        updates: {
          type: "object",
          additionalProperties: !0
        }
      },
      required: ["projectId", "updates"],
      additionalProperties: !1
    }
  },
  {
    name: "archive_project",
    description: "Archive an existing project without deleting related data.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: c
      },
      required: ["projectId"],
      additionalProperties: !1
    }
  },
  {
    name: "unarchive_project",
    description: "Restore an archived project without changing related data.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: c
      },
      required: ["projectId"],
      additionalProperties: !1
    }
  },
  {
    name: "preview_delete_project",
    description: "Preview the UI-style cascade impact of deleting a project without mutating data.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: c,
        includeInvoiceDeletion: v
      },
      required: ["projectId"],
      additionalProperties: !1
    }
  },
  {
    name: "cascade_delete_project",
    description: "Delete a project and related non-billed tasks, active time entries, timers, expenses, recurring templates, and planner attachments after preview matching, explicit confirmation, and TaskTime Pro approval. Invoice-linked, billed, or tax-claimed records are rejected.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: c,
        confirmDelete: v,
        confirmationText: c,
        expectedTaskIds: {
          type: "array",
          items: c
        },
        expectedTimeEntryIds: {
          type: "array",
          items: c
        },
        expectedTimerKeys: {
          type: "array",
          items: c
        },
        expectedExpenseIds: {
          type: "array",
          items: c
        },
        expectedRecurrenceIds: {
          type: "array",
          items: c
        },
        expectedPlannerAttachmentIds: {
          type: "array",
          items: c
        }
      },
      required: ["projectId", "confirmDelete", "confirmationText", "expectedTaskIds", "expectedTimeEntryIds"],
      additionalProperties: !1
    }
  },
  {
    name: "delete_project",
    description: "Delete one unreferenced project after explicit command confirmation and TaskTime Pro approval.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: c,
        confirmDelete: v,
        confirmationText: c
      },
      required: ["projectId", "confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "list_clients",
    description: "List TaskTime Pro clients visible to the paired app session.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        includeArchived: v
      },
      additionalProperties: !1
    }
  },
  {
    name: "create_client",
    description: "Create a non-archived TaskTime Pro client. Free includes one active client; trial and Pro include unlimited active clients.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        id: c,
        title: c,
        clientName: c,
        contactPerson: c,
        email: c,
        phone: c,
        address: c,
        city: c,
        state: c,
        zip: c,
        country: c,
        registrationNumber: c,
        vat: c,
        taxNumber: c,
        notes: c,
        disableTax: v,
        defaultHourlyRate: { type: ["number", "null"] },
        hourlyRate: { type: ["number", "null"] },
        flatRate: v,
        defaultCurrency: c,
        color: g,
        idempotencyKey: c
      },
      required: ["title"],
      additionalProperties: !1
    }
  },
  {
    name: "update_client",
    description: "Update client fields. Editing is always available; changing archived to false applies the active-client policy.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        clientId: c,
        updates: {
          type: "object",
          additionalProperties: !0
        }
      },
      required: ["clientId", "updates"],
      additionalProperties: !1
    }
  },
  {
    name: "archive_client",
    description: "Archive an existing client without deleting related data.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        clientId: c
      },
      required: ["clientId"],
      additionalProperties: !1
    }
  },
  {
    name: "unarchive_client",
    description: "Restore an archived client without changing related data. Free includes one active client; trial and Pro include unlimited active clients.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        clientId: c
      },
      required: ["clientId"],
      additionalProperties: !1
    }
  },
  {
    name: "preview_delete_client",
    description: "Preview the UI-style cascade impact of deleting a client without mutating data.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        clientId: c,
        alsoDeleteProjects: v,
        includeInvoiceDeletion: v
      },
      required: ["clientId"],
      additionalProperties: !1
    }
  },
  {
    name: "cascade_delete_client",
    description: "Delete a client and either convert linked projects to personal or delete related non-billed project data after preview matching, explicit confirmation, and TaskTime Pro approval. Invoice-linked, billed, or tax-claimed records are rejected.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        clientId: c,
        alsoDeleteProjects: v,
        confirmDelete: v,
        confirmationText: c,
        expectedProjectIdsToDelete: {
          type: "array",
          items: c
        },
        expectedProjectIdsToConvertToPersonal: {
          type: "array",
          items: c
        },
        expectedTaskIds: {
          type: "array",
          items: c
        },
        expectedTimeEntryIds: {
          type: "array",
          items: c
        },
        expectedTimerKeys: {
          type: "array",
          items: c
        },
        expectedExpenseIds: {
          type: "array",
          items: c
        },
        expectedRecurrenceIds: {
          type: "array",
          items: c
        },
        expectedPlannerAttachmentIds: {
          type: "array",
          items: c
        }
      },
      required: ["clientId", "confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "delete_client",
    description: "Delete one unreferenced client after explicit command confirmation and TaskTime Pro approval.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        clientId: c,
        confirmDelete: v,
        confirmationText: c
      },
      required: ["clientId", "confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "list_business_infos",
    description: "List business profiles used for invoices, expenses, and tax/reporting context.",
    scopes: ["read"],
    inputSchema: G
  },
  {
    name: "create_business_info",
    description: "Create a business profile for invoice sender/tax details. Requires title/name and businessName/name.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        id: c,
        title: c,
        name: c,
        businessName: c,
        email: c,
        phone: c,
        address: c,
        city: c,
        state: c,
        zip: c,
        country: c,
        registrationNumber: c,
        vat: c,
        taxNumber: c,
        taxId: c,
        isDefault: v,
        taxEnabled: v,
        taxLabel: c,
        taxRate: A,
        branding: { type: "object" },
        idempotencyKey: c
      },
      additionalProperties: !1
    }
  },
  {
    name: "update_business_info",
    description: "Update a business profile without deleting invoices, expenses, or brand assets.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        businessInfoId: c,
        updates: { type: "object", additionalProperties: !0 }
      },
      required: ["businessInfoId", "updates"],
      additionalProperties: !1
    }
  },
  {
    name: "set_default_business_info",
    description: "Set the default business profile and clear default status from the others.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        businessInfoId: c
      },
      required: ["businessInfoId"],
      additionalProperties: !1
    }
  },
  {
    name: "delete_business_info",
    description: "Delete one unreferenced business profile after explicit command confirmation and TaskTime Pro approval. Profiles referenced by invoices, brand assets, expenses, recurring templates, or tax return periods are rejected.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        businessInfoId: c,
        confirmDelete: v,
        confirmationText: c
      },
      required: ["businessInfoId", "confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "list_business_brand_assets",
    description: "List business logo brand assets, optionally scoped to a business profile and including archived assets or data URLs.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        businessInfoId: c,
        includeArchived: v,
        includeDataUrl: v
      },
      additionalProperties: !1
    }
  },
  {
    name: "create_business_brand_asset",
    description: "Create a validated business logo brand asset for an existing business profile, reusing an existing matching content hash when present.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        id: c,
        businessInfoId: c,
        kind: { type: "string", enum: ["logo"] },
        dataUrl: c,
        mimeType: { type: "string", enum: ["image/svg+xml", "image/png", "image/jpeg", "image/webp"] },
        fileName: g,
        width: A,
        height: A,
        byteSize: A,
        contentHash: c,
        idempotencyKey: c
      },
      required: ["businessInfoId", "dataUrl", "mimeType", "width", "height", "byteSize", "contentHash"],
      additionalProperties: !1
    }
  },
  {
    name: "update_business_brand_asset",
    description: "Update a business logo brand asset without deleting invoices or business profile references.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        businessBrandAssetId: c,
        updates: { type: "object", additionalProperties: !0 }
      },
      required: ["businessBrandAssetId", "updates"],
      additionalProperties: !1
    }
  },
  {
    name: "archive_business_brand_asset",
    description: "Archive a business logo brand asset without deleting invoices or business profile references.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        businessBrandAssetId: c
      },
      required: ["businessBrandAssetId"],
      additionalProperties: !1
    }
  },
  {
    name: "unarchive_business_brand_asset",
    description: "Restore an archived business logo brand asset without changing invoices or business profile references.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        businessBrandAssetId: c
      },
      required: ["businessBrandAssetId"],
      additionalProperties: !1
    }
  },
  {
    name: "delete_business_brand_asset",
    description: "Delete one unreferenced business logo brand asset after explicit command confirmation and TaskTime Pro approval. Assets referenced by business profiles or invoice snapshots are rejected.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        businessBrandAssetId: c,
        confirmDelete: v,
        confirmationText: c
      },
      required: ["businessBrandAssetId", "confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "list_payment_methods",
    description: "List payment methods used on invoices and expenses.",
    scopes: ["read"],
    inputSchema: G
  },
  {
    name: "create_payment_method",
    description: "Create a payment method. The first method becomes default unless specified otherwise.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        id: c,
        title: c,
        fullName: c,
        bank: c,
        iban: c,
        swift: c,
        bankAddress: c,
        paypal: c,
        instructions: c,
        custom: { type: "array" },
        isDefault: v,
        idempotencyKey: c
      },
      required: ["title"],
      additionalProperties: !1
    }
  },
  {
    name: "update_payment_method",
    description: "Update a payment method without deleting invoices or expenses that reference older snapshots.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        paymentMethodId: c,
        updates: { type: "object", additionalProperties: !0 }
      },
      required: ["paymentMethodId", "updates"],
      additionalProperties: !1
    }
  },
  {
    name: "set_default_payment_method",
    description: "Set the default payment method and clear default status from the others.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        paymentMethodId: c
      },
      required: ["paymentMethodId"],
      additionalProperties: !1
    }
  },
  {
    name: "delete_payment_method",
    description: "Delete one unreferenced payment method after explicit command confirmation and TaskTime Pro approval. Payment methods referenced by invoices are rejected.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        paymentMethodId: c,
        confirmDelete: v,
        confirmationText: c
      },
      required: ["paymentMethodId", "confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "list_invoice_templates",
    description: "List invoice templates, including sequence and branding defaults.",
    scopes: ["read"],
    inputSchema: G
  },
  {
    name: "create_invoice_template",
    description: "Create an invoice template with sequence, tax, notes, and branding defaults.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        id: c,
        name: c,
        prefix: c,
        useSequentialNumbers: v,
        currentSequentialNumber: A,
        defaultNotes: c,
        defaultTaxRate: A,
        defaultDueDays: A,
        isDefault: v,
        brandingOptions: { type: "object" },
        layoutStyle: { type: "string", enum: ["classic", "neutral"] },
        logoPlacement: { type: "string" },
        showBillingPeriod: v,
        showProjectTitle: v,
        idempotencyKey: c
      },
      required: ["name"],
      additionalProperties: !1
    }
  },
  {
    name: "update_invoice_template",
    description: "Update an invoice template. Sequence changes are allowed but should be deliberate.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        invoiceTemplateId: c,
        updates: { type: "object", additionalProperties: !0 }
      },
      required: ["invoiceTemplateId", "updates"],
      additionalProperties: !1
    }
  },
  {
    name: "set_default_invoice_template",
    description: "Set the default invoice template and clear default status from the others.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        invoiceTemplateId: c
      },
      required: ["invoiceTemplateId"],
      additionalProperties: !1
    }
  },
  {
    name: "delete_invoice_template",
    description: "Delete one unreferenced invoice template after explicit command confirmation and TaskTime Pro approval. Templates referenced by invoices are rejected.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        invoiceTemplateId: c,
        confirmDelete: v,
        confirmationText: c
      },
      required: ["invoiceTemplateId", "confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "list_email_templates",
    description: "List invoice/quote email templates, optionally filtered by template type.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        type: { type: ["string", "null"], enum: ["invoice", "quote", null] }
      },
      additionalProperties: !1
    }
  },
  {
    name: "create_email_template",
    description: "Create an invoice or quote email template with subject, body, reminder body, and attachment filename defaults.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        id: c,
        name: c,
        type: { type: "string", enum: ["invoice", "quote"] },
        fromName: c,
        replyTo: c,
        subject: c,
        sendBody: c,
        reminderBody: c,
        attachmentTitle: c,
        isDefault: v,
        idempotencyKey: c
      },
      required: ["name", "type", "subject", "sendBody", "reminderBody", "attachmentTitle"],
      additionalProperties: !1
    }
  },
  {
    name: "update_email_template",
    description: "Update an invoice or quote email template.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        emailTemplateId: c,
        updates: { type: "object", additionalProperties: !0 }
      },
      required: ["emailTemplateId", "updates"],
      additionalProperties: !1
    }
  },
  {
    name: "set_default_email_template",
    description: "Set the default email template for its type and clear default status from other templates of the same type.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        emailTemplateId: c
      },
      required: ["emailTemplateId"],
      additionalProperties: !1
    }
  },
  {
    name: "delete_email_template",
    description: "Delete one invoice or quote email template after explicit command confirmation and TaskTime Pro approval.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        emailTemplateId: c,
        confirmDelete: v,
        confirmationText: c
      },
      required: ["emailTemplateId", "confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "list_expense_categories",
    description: "List active expense categories used by expense and recurring expense workflows. Set includeArchived to true to include archived categories.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        includeArchived: v
      },
      additionalProperties: !1
    }
  },
  {
    name: "create_expense_category",
    description: "Create a non-archived expense category through the validated settings collection.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        id: c,
        name: c,
        group: g,
        color: g,
        isDefault: v,
        archived: v,
        idempotencyKey: c
      },
      required: ["name"],
      additionalProperties: !1
    }
  },
  {
    name: "update_expense_category",
    description: "Update expense category metadata such as name, group, color, default flag, and archive state.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        expenseCategoryId: c,
        updates: { type: "object", additionalProperties: !0 }
      },
      required: ["expenseCategoryId", "updates"],
      additionalProperties: !1
    }
  },
  {
    name: "archive_expense_category",
    description: "Archive an expense category without deleting expenses or recurring templates that reference it.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        expenseCategoryId: c
      },
      required: ["expenseCategoryId"],
      additionalProperties: !1
    }
  },
  {
    name: "unarchive_expense_category",
    description: "Restore an archived expense category without changing related expenses or recurring templates.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        expenseCategoryId: c
      },
      required: ["expenseCategoryId"],
      additionalProperties: !1
    }
  },
  {
    name: "delete_expense_category",
    description: "Delete one unreferenced expense category after explicit command confirmation and TaskTime Pro approval. Categories referenced by expenses or recurring templates are rejected.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        expenseCategoryId: c,
        confirmDelete: v,
        confirmationText: c
      },
      required: ["expenseCategoryId", "confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "get_preferences",
    description: "Return validated TaskTime Pro user preferences. Sync/backup control state is readable but not mutable through update_preferences.",
    scopes: ["read"],
    inputSchema: G
  },
  {
    name: "update_preferences",
    description: "Update non-sync user preferences such as currency, theme, date/time format, default view, week start, task visibility, default billable behavior, sorting, weekly goals, and notification time. Sync/backup preferences are intentionally rejected.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        updates: {
          type: "object",
          properties: {
            currency: c,
            dateFormat: c,
            timeFormat: c,
            theme: { type: "string", enum: ["light", "dark", "system"] },
            defaultView: c,
            weekStartsOn: A,
            autoHideTotalsOnRevisit: v,
            showCompletedTasks: v,
            defaultBillable: v,
            projectSort: { type: "string", enum: ["createdAt", "lastActive", "name"] },
            clientSort: { type: "string", enum: ["createdAt", "lastActive", "name"] },
            weeklyGoalTargetHours: { type: ["number", "null"] },
            weeklyGoalTargetEarnings: { type: ["number", "null"] },
            systemNotificationsEnabled: v,
            systemNotificationTime: c
          },
          additionalProperties: !1
        }
      },
      required: ["updates"],
      additionalProperties: !1
    }
  },
  {
    name: "list_tasks",
    description: "List TaskTime Pro tasks, optionally scoped to a project ID.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: g
      },
      additionalProperties: !1
    }
  },
  {
    name: "create_task",
    description: "Create a TaskTime Pro task or subtask. Subtasks cannot be recurring.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        title: c,
        projectId: g,
        parentTaskId: g,
        note: g,
        billable: v,
        startDate: g,
        recurring: {
          type: ["object", "null"],
          properties: {
            type: { type: "string", enum: ["weekly", "monthly", "yearly"] },
            paused: v,
            weeklyDays: { type: "array", items: A },
            monthlyType: { type: "string", enum: ["first", "last", "specific"] },
            monthlyDay: A,
            yearlyDate: c
          },
          required: ["type"],
          additionalProperties: !1
        },
        promptTimeEntry: v,
        estimatedHours: { type: ["number", "null"] },
        estimatedFlatAmount: { type: ["number", "null"] },
        idempotencyKey: c
      },
      required: ["title"],
      additionalProperties: !1
    }
  },
  {
    name: "update_task",
    description: "Update a TaskTime Pro task through relationship and task-state invariants. Use complete_task for recurring occurrences. Set updates.recurring.paused to true to pause the schedule or false to resume without catching up; include the recurrence type and schedule. Timer state is unchanged.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        taskId: c,
        updates: { type: "object" }
      },
      required: ["taskId", "updates"],
      additionalProperties: !1
    }
  },
  {
    name: "complete_task",
    description: "Complete a non-recurring task or a specific recurring occurrence.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        taskId: c,
        occurrenceDate: c
      },
      required: ["taskId"],
      additionalProperties: !1
    }
  },
  {
    name: "archive_task",
    description: "Archive a task using TaskTime Pro archive behavior. This is not a destructive delete.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        taskId: c
      },
      required: ["taskId"],
      additionalProperties: !1
    }
  },
  {
    name: "unarchive_task",
    description: "Restore an archived task using TaskTime Pro unarchive behavior. This is not a destructive recreate.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        taskId: c
      },
      required: ["taskId"],
      additionalProperties: !1
    }
  },
  {
    name: "preview_delete_task",
    description: "Preview the UI-style cascade impact of deleting an active or archived task without mutating data.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        taskId: c
      },
      required: ["taskId"],
      additionalProperties: !1
    }
  },
  {
    name: "cascade_delete_task",
    description: "Delete a task, descendant tasks, related active time entries, matching timers, and planner attachments after preview matching, explicit confirmation, and TaskTime Pro approval. Billed or invoice-linked tasks are rejected.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        taskId: c,
        confirmDelete: v,
        confirmationText: c,
        expectedTaskIds: {
          type: "array",
          items: c
        },
        expectedTimeEntryIds: {
          type: "array",
          items: c
        },
        expectedTimerKeys: {
          type: "array",
          items: c
        },
        expectedPlannerAttachmentIds: {
          type: "array",
          items: c
        }
      },
      required: ["taskId", "confirmDelete", "confirmationText", "expectedTaskIds", "expectedTimeEntryIds"],
      additionalProperties: !1
    }
  },
  {
    name: "delete_task",
    description: "Delete one unreferenced active or archived task after explicit command confirmation and TaskTime Pro approval.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        taskId: c,
        confirmDelete: v,
        confirmationText: c
      },
      required: ["taskId", "confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "get_active_timers",
    description: "List active timers with resolved timer keys and elapsed time.",
    scopes: ["read"],
    inputSchema: G
  },
  {
    name: "start_timer",
    description: "Start a timer for a task. Existing active timers for the same key are not overwritten.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        taskId: c,
        note: c,
        idempotencyKey: c
      },
      required: ["taskId"],
      additionalProperties: !1
    }
  },
  {
    name: "pause_timer",
    description: "Pause a timer by timer key or task ID.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        timerKey: c,
        taskId: c,
        pausedAt: A
      },
      additionalProperties: !1
    }
  },
  {
    name: "resume_timer",
    description: "Resume a paused timer by timer key or task ID.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        timerKey: c,
        taskId: c,
        idempotencyKey: c
      },
      additionalProperties: !1
    }
  },
  {
    name: "stop_timer",
    description: "Stop a timer and create one matching time entry with complete-history validation and replay/concurrency recovery.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        timerKey: c,
        taskId: c,
        idempotencyKey: c
      },
      additionalProperties: !1
    }
  },
  {
    name: "clear_timer",
    description: "Discard an active timer without creating a time entry after explicit confirmation and TaskTime Pro approval.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        timerKey: c,
        taskId: c,
        confirmClear: v,
        confirmationText: c
      },
      required: ["confirmClear", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "update_timer",
    description: "Update an active timer note and/or start timestamp.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        timerKey: c,
        taskId: c,
        startTime: A,
        note: g
      },
      additionalProperties: !1
    }
  },
  {
    name: "add_manual_time_entry",
    description: "Create a manual time entry after TaskTime Pro validates billing cutoffs and overlaps against complete local history.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        taskId: c,
        start: A,
        end: A,
        note: c,
        billingIncrementMinutes: { type: ["number", "null"] },
        idempotencyKey: c
      },
      required: ["taskId", "start", "end"],
      additionalProperties: !1
    }
  },
  {
    name: "update_time_entry",
    description: "Edit an active unbilled time entry after validating source/target task, billing cutoff, and complete-history overlap rules. Historical and billed entries are rejected.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        entryId: c,
        taskId: c,
        start: A,
        end: A,
        note: g,
        billingIncrementMinutes: { type: ["number", "null"] }
      },
      required: ["entryId"],
      additionalProperties: !1
    }
  },
  {
    name: "delete_time_entry",
    description: "Delete one active unbilled time entry after explicit command confirmation and TaskTime Pro approval. Historical and billed entries are rejected.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        entryId: c,
        confirmDelete: v,
        confirmationText: c
      },
      required: ["entryId", "confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "list_planner_attachments",
    description: "List planner attachments, optionally filtered by entity, mode, date, or weekday.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["client", "project", "task"] },
        referenceId: c,
        mode: { type: "string", enum: ["static", "date", "weekday"] },
        date: c,
        weekday: A
      },
      additionalProperties: !1
    }
  },
  {
    name: "attach_planner_item",
    description: "Attach a client, project, or task to the planner for a static pin, date, weekday, this week, or every week.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["client", "project", "task"] },
        referenceId: c,
        mode: { type: "string", enum: ["static", "date", "weekday", "week", "every-week"] },
        date: g,
        weekday: { type: ["number", "null"] },
        weekStartDate: g,
        includeWeekends: v,
        estimatedHours: { type: ["number", "null"] },
        duplicateMode: { type: "string", enum: ["reject", "skip", "overwrite"] },
        idempotencyKey: c
      },
      required: ["type", "referenceId", "mode"],
      additionalProperties: !1
    }
  },
  {
    name: "update_planner_attachment",
    description: "Update planner attachment options such as estimated hours.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        plannerAttachmentId: c,
        estimatedHours: { type: ["number", "null"] }
      },
      required: ["plannerAttachmentId"],
      additionalProperties: !1
    }
  },
  {
    name: "remove_planner_attachment",
    description: "Remove one planner attachment without deleting the referenced entity.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        plannerAttachmentId: c
      },
      required: ["plannerAttachmentId"],
      additionalProperties: !1
    }
  },
  {
    name: "list_daily_goals",
    description: "List weekday daily planner goals.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        weekday: A
      },
      additionalProperties: !1
    }
  },
  {
    name: "set_daily_goal",
    description: "Set or clear a weekday daily planner goal.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        weekday: A,
        targetHours: { type: ["number", "null"] },
        targetEarnings: { type: ["number", "null"] }
      },
      required: ["weekday"],
      additionalProperties: !1
    }
  },
  {
    name: "remove_daily_goal",
    description: "Remove a weekday daily planner goal.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        weekday: A
      },
      required: ["weekday"],
      additionalProperties: !1
    }
  },
  {
    name: "get_project_notes",
    description: "Read project notes in persisted TipTap JSON format plus plain text.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: c
      },
      required: ["projectId"],
      additionalProperties: !1
    }
  },
  {
    name: "update_project_notes",
    description: "Update project notes with plain text or TipTap JSON using the same persisted notes payload as the UI.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: c,
        plainText: c,
        content: {
          type: ["object", "null"],
          additionalProperties: !0
        },
        clear: v
      },
      required: ["projectId"],
      additionalProperties: !1
    }
  },
  {
    name: "list_expenses",
    description: "List expenses, optionally scoped by client, project, or billable state.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        clientId: g,
        projectId: g,
        billableOnly: v
      },
      additionalProperties: !1
    }
  },
  {
    name: "create_expense",
    description: "Create an expense through the TaskTime Pro command layer.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        title: c,
        date: c,
        amount: A,
        currency: c,
        isPersonal: v,
        billable: v,
        note: g,
        supplierName: g,
        receiptNumber: g,
        paidOn: g,
        paidBy: g,
        paymentStatus: { type: "string", enum: ["unpaid", "paid"] },
        paymentMode: { type: "string", enum: ["manual", "auto"] },
        clientId: g,
        projectId: g,
        businessId: g,
        categoryId: g,
        isRecurring: v,
        recurrenceId: g,
        amountType: { type: ["string", "null"], enum: ["fixed", "variable", null] },
        taxNumber: g,
        isTaxExempt: v,
        amountExcludingTax: { type: ["number", "null"] },
        taxLabel: g,
        taxRate: { type: ["number", "null"] },
        idempotencyKey: c
      },
      required: ["title", "date", "amount", "currency", "isPersonal", "billable"],
      additionalProperties: !1
    }
  },
  {
    name: "delete_expense",
    description: "Delete one active unbilled and unclaimed expense after explicit command confirmation and TaskTime Pro approval. Billed and tax-claimed expenses are rejected.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        expenseId: c,
        confirmDelete: v,
        confirmationText: c
      },
      required: ["expenseId", "confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "list_expense_recurrences",
    description: "List recurring expense templates, optionally scoped by client/project or active status.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        activeOnly: v,
        clientId: g,
        projectId: g
      },
      additionalProperties: !1
    }
  },
  {
    name: "create_expense_recurrence",
    description: "Create a recurring expense template and optionally generate the initial expense instance when due, matching the UI flow.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        id: c,
        title: c,
        note: g,
        supplierName: g,
        paidBy: g,
        paymentMode: { type: "string", enum: ["manual", "auto"] },
        currency: c,
        amount: A,
        amountType: { type: "string", enum: ["fixed", "variable"] },
        repeat: { type: "string", enum: ["monthly", "yearly"] },
        monthlyType: { type: "string", enum: ["first", "last", "specific"] },
        monthlyDay: A,
        startDate: c,
        endDate: g,
        clientId: g,
        projectId: g,
        businessId: g,
        categoryId: g,
        isPersonal: v,
        billable: v,
        taxNumber: g,
        isTaxExempt: v,
        amountExcludingTax: { type: ["number", "null"] },
        taxLabel: g,
        taxRate: { type: ["number", "null"] },
        active: v,
        generateInitial: v,
        idempotencyKey: c
      },
      required: ["title", "currency", "amount", "amountType", "repeat", "startDate", "isPersonal", "billable", "isTaxExempt"],
      additionalProperties: !1
    }
  },
  {
    name: "update_expense_recurrence",
    description: "Update a recurring expense template for future generated expenses without mutating already-created expenses.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        recurrenceId: c,
        updates: { type: "object", additionalProperties: !0 }
      },
      required: ["recurrenceId", "updates"],
      additionalProperties: !1
    }
  },
  {
    name: "pause_expense_recurrence",
    description: "Pause a recurring expense template without deleting generated expenses.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        recurrenceId: c
      },
      required: ["recurrenceId"],
      additionalProperties: !1
    }
  },
  {
    name: "resume_expense_recurrence",
    description: "Resume a paused recurring expense template without changing already-generated expenses.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        recurrenceId: c
      },
      required: ["recurrenceId"],
      additionalProperties: !1
    }
  },
  {
    name: "delete_expense_recurrence",
    description: "Delete one recurring expense template after explicit command confirmation and TaskTime Pro approval without deleting generated expenses.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        recurrenceId: c,
        confirmDelete: v,
        confirmationText: c
      },
      required: ["recurrenceId", "confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "mark_expense_paid",
    description: "Mark an expense paid using existing TaskTime Pro payment snapshot behavior.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        expenseId: c,
        amount: A,
        paidOn: g,
        paidBy: g
      },
      required: ["expenseId"],
      additionalProperties: !1
    }
  },
  {
    name: "mark_expense_unpaid",
    description: "Mark an expense unpaid.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        expenseId: c
      },
      required: ["expenseId"],
      additionalProperties: !1
    }
  },
  {
    name: "list_tax_return_periods",
    description: "List tax return periods used by Reports tax-claim workflows.",
    scopes: ["read"],
    inputSchema: G
  },
  {
    name: "create_tax_return_period",
    description: "Create a tax return period for VAT, income-tax, sales-tax, or other reporting workflows.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        id: c,
        title: c,
        type: { type: "string", enum: ["vat", "income-tax", "sales-tax", "other"] },
        startDate: c,
        endDate: c,
        businessInfoId: g,
        status: { type: "string", enum: ["draft", "filed", "paid"] },
        filedAt: { type: ["number", "null"] },
        paidAt: { type: ["number", "null"] },
        notes: g,
        idempotencyKey: c
      },
      required: ["title", "type", "startDate", "endDate"],
      additionalProperties: !1
    }
  },
  {
    name: "update_tax_return_period",
    description: "Update non-status tax return period metadata such as title, dates, business profile, and notes. Filing/payment status changes use explicit status tools.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        taxReturnPeriodId: c,
        updates: {
          type: "object",
          additionalProperties: !0
        }
      },
      required: ["taxReturnPeriodId", "updates"],
      additionalProperties: !1
    }
  },
  {
    name: "mark_tax_return_period_filed",
    description: "Mark a tax return period filed after explicit confirmation and TaskTime Pro approval.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        taxReturnPeriodId: c,
        filedAt: A,
        confirmFiled: v
      },
      required: ["taxReturnPeriodId", "confirmFiled"],
      additionalProperties: !1
    }
  },
  {
    name: "mark_tax_return_period_paid",
    description: "Mark a tax return period paid after explicit confirmation and TaskTime Pro approval.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        taxReturnPeriodId: c,
        filedAt: A,
        paidAt: A,
        confirmPaid: v
      },
      required: ["taxReturnPeriodId", "confirmPaid"],
      additionalProperties: !1
    }
  },
  {
    name: "mark_expenses_tax_claimed",
    description: "Mark selected expenses as tax claimed against an existing tax return period after explicit confirmation and TaskTime Pro approval.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        expenseIds: {
          type: "array",
          items: c,
          minItems: 1
        },
        taxReturnPeriodId: c,
        confirmClaim: v
      },
      required: ["expenseIds", "taxReturnPeriodId", "confirmClaim"],
      additionalProperties: !1
    }
  },
  {
    name: "mark_expenses_tax_unclaimed",
    description: "Clear tax claim status and period links from selected expenses after explicit confirmation and TaskTime Pro approval.",
    scopes: ["write"],
    inputSchema: {
      type: "object",
      properties: {
        expenseIds: {
          type: "array",
          items: c,
          minItems: 1
        },
        confirmUnclaim: v
      },
      required: ["expenseIds", "confirmUnclaim"],
      additionalProperties: !1
    }
  },
  {
    name: "list_invoices",
    description: "List invoices as bounded summary records, optionally scoped by client, project, or status.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        clientId: g,
        projectId: g,
        status: { enum: ["draft", "sent", "paid", "overdue", "canceled"] },
        limit: A
      },
      additionalProperties: !1
    }
  },
  {
    name: "preview_invoice_from_unbilled_work",
    description: "Calculate a read-only invoice preview from unbilled project work. This does not create invoices, mark billing state, or advance invoice numbering.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: c,
        billingPeriodStart: c,
        billingPeriodEnd: c,
        includeClientLevelExpenses: v,
        exchangeRates: { type: ["object", "null"] }
      },
      required: ["projectId"],
      additionalProperties: !1
    }
  },
  {
    name: "create_invoice_draft",
    description: "Create a draft invoice from unbilled project work. This creates only a draft invoice record and does not mark entries or expenses billed, update task billing cutoffs, update project invoice references, or advance invoice numbering.",
    scopes: ["read", "write"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: c,
        clientId: c,
        invoiceNumber: c,
        invoiceDate: c,
        dueDate: g,
        templateId: g,
        businessInfoId: g,
        paymentMethodId: g,
        notes: c,
        billingPeriodStart: c,
        billingPeriodEnd: c,
        includeClientLevelExpenses: v,
        exchangeRates: { type: ["object", "null"] },
        idempotencyKey: c
      },
      required: ["projectId"],
      additionalProperties: !1
    }
  },
  {
    name: "update_invoice_draft",
    description: "Edit allowed metadata, line items, totals, and UI composition fields on an existing draft invoice. Set draftNumberMode to automatic or manual; an invoiceNumber edit defaults to manual. This does not mark billing state, update task billing cutoffs, link projects, or advance invoice numbering.",
    scopes: ["read", "write"],
    inputSchema: {
      type: "object",
      properties: {
        invoiceId: c,
        updates: {
          type: "object",
          additionalProperties: !0
        }
      },
      required: ["invoiceId", "updates"],
      additionalProperties: !1
    }
  },
  {
    name: "delete_invoice_draft",
    description: "Delete an unissued draft after confirmation. Source time, expenses and numbering remain unchanged.",
    scopes: ["read", "write"],
    inputSchema: {
      type: "object",
      properties: { invoiceId: c, confirmDelete: v },
      required: ["invoiceId", "confirmDelete"],
      additionalProperties: !1
    }
  },
  {
    name: "refresh_invoice_draft",
    description: "Rebuild and save linked work for the draft client/project scope and billing period after confirmation, including client-only expenses. Reset linked task/expense selections, hours, rates and merged rows. Retain manual items, notes, discount, shipping and tax settings. Review the refreshed draft before finalization.",
    scopes: ["read", "write"],
    inputSchema: {
      type: "object",
      properties: { invoiceId: c, confirmRefresh: v, exchangeRates: { type: ["object", "null"] } },
      required: ["invoiceId", "confirmRefresh"],
      additionalProperties: !1
    }
  },
  {
    name: "finalize_invoice",
    description: "Finalize a UI- or agent-created draft invoice after explicit confirmation. This revalidates the saved source selection and marks its time entries and expenses billed, updates task billing cutoffs, links the invoice to the project, advances invoice sequence state, and changes the invoice from draft to sent.",
    scopes: ["read", "write", "billing"],
    inputSchema: {
      type: "object",
      properties: {
        invoiceId: c,
        confirmFinalize: v,
        finalizedAt: A,
        idempotencyKey: c
      },
      required: ["invoiceId", "confirmFinalize"],
      additionalProperties: !1
    }
  },
  {
    name: "mark_invoice_paid",
    description: "Mark an invoice paid after explicit confirmation. Cross-currency invoices require exchange rates so TaskTime Pro can store the existing payment currency snapshot.",
    scopes: ["read", "write", "billing"],
    inputSchema: {
      type: "object",
      properties: {
        invoiceId: c,
        confirmPaid: v,
        paidAt: A,
        exchangeRates: { type: ["object", "null"] },
        idempotencyKey: c
      },
      required: ["invoiceId", "confirmPaid"],
      additionalProperties: !1
    }
  },
  {
    name: "mark_invoice_unpaid",
    description: "Mark an invoice unpaid after explicit confirmation, matching TaskTime Pro UI status fallback behavior.",
    scopes: ["read", "write", "billing"],
    inputSchema: {
      type: "object",
      properties: {
        invoiceId: c,
        confirmUnpaid: v,
        referenceAt: A,
        idempotencyKey: c
      },
      required: ["invoiceId", "confirmUnpaid"],
      additionalProperties: !1
    }
  },
  {
    name: "cancel_invoice",
    description: "Cancel a finalized unpaid invoice after explicit confirmation and exact invoice-number confirmation text. The invoice and number remain as an audit record while source claims owned by that invoice are released for future billing.",
    scopes: ["read", "write", "billing"],
    inputSchema: {
      type: "object",
      properties: {
        invoiceId: c,
        reason: { type: "string", minLength: 1, maxLength: 500 },
        confirmCancel: v,
        confirmationText: c,
        canceledAt: A,
        idempotencyKey: c
      },
      required: ["invoiceId", "reason", "confirmCancel", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "undo_latest_invoice",
    description: "Undo the latest unpaid invoice after explicit confirmation text matching the invoice number. Restores billed time entries, invoice adjustments, quoted flat amounts, linked expenses, project invoice references, task cutoffs, and sequence state when safe.",
    scopes: ["read", "write", "billing"],
    inputSchema: {
      type: "object",
      properties: {
        invoiceId: c,
        confirmUndo: v,
        confirmationText: c,
        undoneAt: A,
        idempotencyKey: c
      },
      required: ["invoiceId", "confirmUndo", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "export_invoice_pdf",
    description: "Generate and download an invoice PDF in the paired browser app session. The bridge returns status metadata only, not PDF bytes.",
    scopes: ["read", "export"],
    inputSchema: {
      type: "object",
      properties: {
        invoiceId: c,
        filename: c
      },
      required: ["invoiceId"],
      additionalProperties: !1
    }
  },
  {
    name: "preview_project_quote",
    description: "Build a non-persistent quote document from project estimates without creating invoices or billing side effects.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: Mt,
      required: ["projectId"],
      additionalProperties: !1
    }
  },
  {
    name: "export_project_quote_pdf",
    description: "Generate and download a non-persistent project quote PDF in the paired browser app session. The bridge returns status metadata only, not PDF bytes.",
    scopes: ["read", "export"],
    inputSchema: {
      type: "object",
      properties: {
        ...Mt,
        filename: c
      },
      required: ["projectId"],
      additionalProperties: !1
    }
  },
  {
    name: "preview_project_quote_email",
    description: "Resolve project quote email recipient, template fields, body, and attachment title without sending email or mutating data.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: ur,
      required: ["projectId"],
      additionalProperties: !1
    }
  },
  {
    name: "send_project_quote_email",
    description: "Hosted quote Send requires a Pro trial or subscription, explicit confirmation, and TaskTime Pro approval. Preview and PDF export remain available without hosted Send.",
    scopes: ["read", "email"],
    inputSchema: {
      type: "object",
      properties: {
        ...ur,
        confirmSend: v,
        idempotencyKey: c
      },
      required: ["projectId", "confirmSend"],
      additionalProperties: !1
    }
  },
  {
    name: "preview_invoice_email",
    description: "Resolve invoice email recipient, template, subject, body, and attachment filename without sending email or mutating invoice state.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        invoiceId: c,
        sendType: { type: "string", enum: ["invoice", "reminder", "quote"] },
        templateId: g,
        to: g,
        fromName: g,
        replyTo: g,
        subject: g,
        body: g,
        attachmentTitle: g,
        forwardToSelf: v
      },
      required: ["invoiceId"],
      additionalProperties: !1
    }
  },
  {
    name: "send_invoice_email",
    description: "Hosted invoice, reminder, or quote Send requires a Pro trial or subscription, explicit confirmation, and TaskTime Pro approval. Preview and PDF export remain available without hosted Send.",
    scopes: ["read", "write", "email"],
    inputSchema: {
      type: "object",
      properties: {
        invoiceId: c,
        sendType: { type: "string", enum: ["invoice", "reminder", "quote"] },
        templateId: g,
        to: g,
        fromName: g,
        replyTo: g,
        subject: g,
        body: g,
        attachmentTitle: g,
        forwardToSelf: v,
        confirmSend: v,
        idempotencyKey: c
      },
      required: ["invoiceId", "confirmSend"],
      additionalProperties: !1
    }
  },
  {
    name: "get_email_send_status",
    description: "Read one durable hosted-email attempt without contacting the provider or sending/retrying a message.",
    scopes: ["read", "email"],
    inputSchema: {
      type: "object",
      properties: { attemptId: c },
      required: ["attemptId"],
      additionalProperties: !1
    }
  },
  {
    name: "get_dashboard_summary",
    description: "Get a bounded summary of current work and canonical invoice-eligible time across complete local history.",
    scopes: ["read"],
    inputSchema: G
  },
  {
    name: "get_project_overview",
    description: "Get a bounded project summary with canonical invoice-eligible time across complete local history.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: c
      },
      required: ["projectId"],
      additionalProperties: !1
    }
  },
  {
    name: "get_client_overview",
    description: "Get a bounded client summary with project, expense, and invoice totals.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        clientId: c
      },
      required: ["clientId"],
      additionalProperties: !1
    }
  },
  {
    name: "get_report_summary",
    description: "Get the Free basic current-month Overview with scope=basic-current-month, or Pro advanced Reports summaries. Omitted scope remains advanced.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        scope: { type: "string", enum: ["basic-current-month", "advanced"] },
        section: { type: "string", enum: ["overview", "monthly", "statement", "work-summary", "tax", "invoices", "outstanding", "expenses", "hours", "to-invoice"] },
        period: { type: "string", enum: ["this-month", "last-month", "this-quarter", "last-quarter", "this-year", "last-year", "custom"] },
        customStart: g,
        customEnd: g,
        businessId: g,
        clientId: g,
        projectId: g,
        categoryId: g,
        invoiceStatus: { type: "string", enum: ["all", "non-draft", "paid", "unpaid", "overdue", "draft", "canceled"] },
        expenseStatus: { type: "string", enum: ["all", "paid", "unpaid", "claimed", "unclaimed", "excluded"] },
        incomeDateBasis: { type: "string", enum: ["invoice-date", "paid-date"] },
        expenseDateBasis: { type: "string", enum: ["expense-date", "paid-date"] },
        includeRows: v,
        rowLimit: A
      },
      additionalProperties: !1
    }
  },
  {
    name: "export_report_csv",
    description: "Generate and download a CSV export for a Reports-page section in the paired browser app session without returning file contents through the bridge.",
    scopes: ["read", "export"],
    inputSchema: {
      type: "object",
      properties: {
        section: { type: "string", enum: ["overview", "monthly", "statement", "work-summary", "tax", "invoices", "outstanding", "expenses", "hours", "to-invoice"] },
        period: { type: "string", enum: ["this-month", "last-month", "this-quarter", "last-quarter", "this-year", "last-year", "custom"] },
        customStart: g,
        customEnd: g,
        businessId: g,
        clientId: g,
        projectId: g,
        categoryId: g,
        invoiceStatus: { type: "string", enum: ["all", "non-draft", "paid", "unpaid", "overdue", "draft", "canceled"] },
        expenseStatus: { type: "string", enum: ["all", "paid", "unpaid", "claimed", "unclaimed", "excluded"] },
        incomeDateBasis: { type: "string", enum: ["invoice-date", "paid-date"] },
        expenseDateBasis: { type: "string", enum: ["expense-date", "paid-date"] },
        rowLimit: A,
        filename: c
      },
      required: ["section"],
      additionalProperties: !1
    }
  },
  {
    name: "export_report_pdf",
    description: "Generate and download a PDF export for Reports-page sections that have existing UI PDF exporters, without returning file contents through the bridge.",
    scopes: ["read", "export"],
    inputSchema: {
      type: "object",
      properties: {
        section: { type: "string", enum: ["overview", "monthly", "statement", "work-summary", "invoices", "outstanding", "expenses"] },
        period: { type: "string", enum: ["this-month", "last-month", "this-quarter", "last-quarter", "this-year", "last-year", "custom"] },
        customStart: g,
        customEnd: g,
        businessId: g,
        clientId: g,
        projectId: g,
        categoryId: g,
        invoiceStatus: { type: "string", enum: ["all", "non-draft", "paid", "unpaid", "overdue", "draft", "canceled"] },
        expenseStatus: { type: "string", enum: ["all", "paid", "unpaid", "claimed", "unclaimed", "excluded"] },
        incomeDateBasis: { type: "string", enum: ["invoice-date", "paid-date"] },
        expenseDateBasis: { type: "string", enum: ["expense-date", "paid-date"] },
        rowLimit: A,
        filename: c
      },
      required: ["section"],
      additionalProperties: !1
    }
  },
  {
    name: "export_accountant_pack",
    description: "Generate and download the Reports accountant pack ZIP in the paired browser app session without returning file contents through the bridge.",
    scopes: ["read", "export"],
    inputSchema: {
      type: "object",
      properties: {
        period: { type: "string", enum: ["this-month", "last-month", "this-quarter", "last-quarter", "this-year", "last-year", "custom"] },
        customStart: g,
        customEnd: g,
        businessId: g,
        clientId: g,
        projectId: g,
        categoryId: g,
        invoiceStatus: { type: "string", enum: ["all", "non-draft", "paid", "unpaid", "overdue", "draft", "canceled"] },
        expenseStatus: { type: "string", enum: ["all", "paid", "unpaid", "claimed", "unclaimed", "excluded"] },
        incomeDateBasis: { type: "string", enum: ["invoice-date", "paid-date"] },
        expenseDateBasis: { type: "string", enum: ["expense-date", "paid-date"] },
        rowLimit: A,
        filename: c,
        includeInvoicePdfs: v
      },
      additionalProperties: !1
    }
  },
  {
    name: "export_backup_json",
    description: "Export all TaskTime Pro backup data as a browser-downloaded JSON file without returning backup contents through the bridge.",
    scopes: ["read", "export"],
    inputSchema: {
      type: "object",
      properties: {
        filename: c,
        exportDate: c,
        refreshFromCloud: v
      },
      additionalProperties: !1
    }
  },
  {
    name: "list_cloud_backups",
    description: "List TaskTime Pro backup snapshots in the active cloud provider without returning backup contents.",
    scopes: ["read", "export"],
    inputSchema: G
  },
  {
    name: "create_cloud_backup",
    description: "Create a TaskTime Pro backup snapshot in the active cloud provider using the existing backup manager.",
    scopes: ["read", "export"],
    inputSchema: G
  },
  {
    name: "download_cloud_backup_json",
    description: "Download a selected backup from the active cloud provider as a browser JSON file without returning backup contents through the bridge.",
    scopes: ["read", "export"],
    inputSchema: {
      type: "object",
      properties: {
        backupId: c,
        filename: c
      },
      required: ["backupId"],
      additionalProperties: !1
    }
  },
  {
    name: "list_drive_backups",
    description: "Deprecated Google Drive compatibility alias for list_cloud_backups. List TaskTime Pro backup snapshots in Google Drive without returning backup contents.",
    scopes: ["read", "export"],
    inputSchema: G
  },
  {
    name: "create_drive_backup",
    description: "Deprecated Google Drive compatibility alias for create_cloud_backup. Create a TaskTime Pro backup snapshot in Google Drive.",
    scopes: ["read", "export"],
    inputSchema: G
  },
  {
    name: "download_drive_backup_json",
    description: "Deprecated Google Drive compatibility alias for download_cloud_backup_json. Download a selected Google Drive backup as a browser JSON file without returning backup contents through the bridge.",
    scopes: ["read", "export"],
    inputSchema: {
      type: "object",
      properties: {
        backupId: c,
        filename: c
      },
      required: ["backupId"],
      additionalProperties: !1
    }
  },
  {
    name: "preview_backup_import_json",
    description: "Validate a TaskTime Pro backup JSON payload and return version/count metadata without changing current data.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        backupJson: c
      },
      required: ["backupJson"],
      additionalProperties: !1
    }
  },
  {
    name: "restore_backup_json",
    description: "Replace current local TaskTime Pro data with a validated backup JSON payload after explicit confirmation and TaskTime Pro approval. Requires confirmationText to equal RESTORE.",
    scopes: ["read", "write", "export"],
    inputSchema: {
      type: "object",
      properties: {
        backupJson: c,
        confirmRestore: v,
        confirmationText: c
      },
      required: ["backupJson", "confirmRestore", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "restore_cloud_backup",
    description: "Replace current local TaskTime Pro data from a selected backup in the active cloud provider after explicit confirmation and TaskTime Pro approval. Requires confirmationText to equal RESTORE.",
    scopes: ["read", "write", "export"],
    inputSchema: {
      type: "object",
      properties: {
        backupId: c,
        confirmRestore: v,
        confirmationText: c
      },
      required: ["backupId", "confirmRestore", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "restore_drive_backup",
    description: "Deprecated Google Drive compatibility alias for restore_cloud_backup. Replace current local TaskTime Pro data from a selected Google Drive backup after explicit confirmation and TaskTime Pro approval. Requires confirmationText to equal RESTORE.",
    scopes: ["read", "write", "export"],
    inputSchema: {
      type: "object",
      properties: {
        backupId: c,
        confirmRestore: v,
        confirmationText: c
      },
      required: ["backupId", "confirmRestore", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "get_sync_status",
    description: "Read the active cloud provider, sync status, auto-sync mode, pending changes, and backup preference metadata.",
    scopes: ["read"],
    inputSchema: G
  },
  {
    name: "update_sync_settings",
    description: "Update explicit cloud sync and backup preferences for the active provider. Backup mode requires confirmBackupMode: true. Optional runSync triggers Sync Now after saving.",
    scopes: ["read", "write", "export"],
    inputSchema: {
      type: "object",
      properties: {
        autoSyncEnabled: v,
        autoSyncMode: { type: "string", enum: ["backup", "sync"] },
        backupEnabled: v,
        backupFrequencyHours: A,
        confirmBackupMode: v,
        runSync: v
      },
      additionalProperties: !1
    }
  },
  {
    name: "delete_all_account_data",
    description: "Delete all local TaskTime Pro data and, when cloud storage is connected, wipe all TaskTime sync data and backups and revoke the active provider after explicit confirmation and TaskTime Pro approval. Requires confirmationText to equal DELETE ALL DATA.",
    scopes: ["read", "write", "export"],
    inputSchema: {
      type: "object",
      properties: {
        confirmDelete: v,
        confirmationText: c,
        includeCloudData: v,
        includeDriveData: v
      },
      required: ["confirmDelete", "confirmationText"],
      additionalProperties: !1
    }
  },
  {
    name: "find_unbilled_time",
    description: "Find canonical invoice-eligible time across complete local history, optionally scoped by project or task.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: g,
        taskId: g,
        limit: A
      },
      additionalProperties: !1
    }
  },
  {
    name: "list_recent_entries",
    description: "List recent entries across complete local history with actual and billable duration summaries.",
    scopes: ["read"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: g,
        taskId: g,
        limit: A
      },
      additionalProperties: !1
    }
  },
  {
    name: "open_dashboard_view",
    description: "Open the TaskTime Pro dashboard route in the paired app session.",
    scopes: ["navigation"],
    inputSchema: G
  },
  {
    name: "open_planner_view",
    description: "Open the TaskTime Pro planner route, optionally for a specific year and week.",
    scopes: ["navigation"],
    inputSchema: {
      type: "object",
      properties: {
        year: A,
        week: A
      },
      additionalProperties: !1
    }
  },
  {
    name: "open_account_view",
    description: "Open the TaskTime Pro account route, optionally focused on a specific Account section.",
    scopes: ["navigation"],
    inputSchema: {
      type: "object",
      properties: {
        section: {
          type: "string",
          enum: ["preferences", "email-templates", "sync", "agent", "data"]
        }
      },
      additionalProperties: !1
    }
  },
  {
    name: "open_project_view",
    description: "Open a project view in the paired TaskTime Pro app session after validating the project exists.",
    scopes: ["navigation"],
    inputSchema: {
      type: "object",
      properties: {
        projectId: c
      },
      required: ["projectId"],
      additionalProperties: !1
    }
  },
  {
    name: "open_client_view",
    description: "Open a client view in the paired TaskTime Pro app session after validating the client exists.",
    scopes: ["navigation"],
    inputSchema: {
      type: "object",
      properties: {
        clientId: c
      },
      required: ["clientId"],
      additionalProperties: !1
    }
  },
  {
    name: "open_invoice_view",
    description: "Open the invoices route, optionally focused on an existing invoice.",
    scopes: ["navigation"],
    inputSchema: {
      type: "object",
      properties: {
        invoiceId: c
      },
      additionalProperties: !1
    }
  },
  {
    name: "open_expenses_view",
    description: "Open the expenses route, optionally scoped by client or project.",
    scopes: ["navigation"],
    inputSchema: {
      type: "object",
      properties: {
        clientId: c,
        projectId: c
      },
      additionalProperties: !1
    }
  },
  {
    name: "open_reports_view",
    description: "Open the TaskTime Pro reports route in the paired app session.",
    scopes: ["navigation"],
    inputSchema: G
  },
  {
    name: "focus_running_timer",
    description: "Focus the TaskTime Pro app on a running timer by timer key or task ID.",
    scopes: ["navigation"],
    inputSchema: {
      type: "object",
      properties: {
        timerKey: c,
        taskId: c
      },
      additionalProperties: !1
    }
  }
];
function kp(e) {
  return [
    ...cn,
    ...Bi.filter((t) => t.scopes.every((n) => e.has(n)))
  ].sort((t, n) => t.name.localeCompare(n.name));
}
function lr(e) {
  return cn.find((t) => t.name === e) ?? Bi.find((t) => t.name === e) ?? null;
}
function dr(e) {
  return cn.some((t) => t.name === e);
}
const Tp = (e) => e === null ? "null" : Array.isArray(e) ? "array" : typeof e;
function pr(e, t) {
  const n = [];
  return Bt(e, t, "$", n), { valid: n.length === 0, errors: n };
}
function Bt(e, t, n, r) {
  if (!e || typeof e != "object") return;
  const i = Array.isArray(e.type) ? e.type : e.type ? [e.type] : [], o = Tp(t);
  if (i.length > 0 && !i.includes(o)) {
    r.push(`${n} must be ${i.join(" or ")}, received ${o}`);
    return;
  }
  if (e.enum && !e.enum.some((s) => Object.is(s, t))) {
    r.push(`${n} must be one of the advertised enum values`);
    return;
  }
  if (o === "object") {
    const s = t, a = e.properties ?? {};
    for (const l of e.required ?? [])
      Object.prototype.hasOwnProperty.call(s, l) || r.push(`${n}.${l} is required`);
    for (const [l, u] of Object.entries(s)) {
      const d = a[l];
      d ? Bt(d, u, `${n}.${l}`, r) : e.additionalProperties === !1 && r.push(`${n}.${l} is not allowed`);
    }
  }
  if (o === "array") {
    const s = t;
    typeof e.minItems == "number" && s.length < e.minItems && r.push(`${n} must contain at least ${e.minItems} item(s)`), e.items && s.forEach((a, l) => Bt(e.items, a, `${n}[${l}]`, r));
  }
}
const Sp = "2025-11-25", nt = "2.0", Ap = 120, Pp = 6e4, Ep = 5 * 6e4;
class xp {
  constructor(t) {
    if (this.toolCallCount = 0, this.nextRequestId = 0, this.bridge = t.bridge, this.scopes = new Set(t.scopes), this.commandTimeoutMs = t.commandTimeoutMs, this.requestIdFactory = t.requestIdFactory ?? (() => `mcp-request-${this.nextRequestId++}`), this.toolCallRateLimit = t.toolCallRateLimit ?? Ap, this.toolCallRateWindowMs = t.toolCallRateWindowMs ?? Pp, this.now = t.now ?? (() => Date.now()), !Number.isInteger(this.toolCallRateLimit) || this.toolCallRateLimit < 0)
      throw new Error("toolCallRateLimit must be a non-negative integer.");
    if (!Number.isInteger(this.toolCallRateWindowMs) || this.toolCallRateWindowMs <= 0)
      throw new Error("toolCallRateWindowMs must be a positive integer.");
    this.toolCallWindowStartedAt = this.now();
  }
  async handleMessage(t) {
    if (!Cp(t))
      return this.error(null, -32600, "Invalid JSON-RPC request.");
    if (t.id === void 0)
      return null;
    switch (t.method) {
      case "initialize":
        return this.result(t.id, {
          protocolVersion: Sp,
          capabilities: {
            tools: {}
          },
          serverInfo: {
            name: "tasktime-local-bridge",
            version: "1.1.0"
          }
        });
      case "ping":
        return this.result(t.id, {});
      case "tools/list":
        return this.result(t.id, {
          tools: kp(this.scopes).map((n) => ({
            name: n.name,
            description: n.description,
            inputSchema: n.inputSchema
          }))
        });
      case "tools/call":
        return this.result(t.id, await this.callTool(t.params));
      case "tasktime/create_approval_token":
        return this.result(t.id, await this.createApprovalToken(t.params));
      default:
        return this.error(t.id, -32601, `Unsupported MCP method: ${t.method || "unknown"}`);
    }
  }
  async callTool(t) {
    const n = t;
    if (!n || typeof n != "object" || typeof n.name != "string")
      return Z("INVALID_INPUT", "tools/call requires a string tool name.");
    const r = lr(n.name);
    if (!r)
      return Z("INVALID_INPUT", `Unsupported TaskTime Pro tool: ${n.name}`);
    const i = n.arguments ?? {}, o = pr(r.inputSchema, i);
    if (!o.valid)
      return Z("INVALID_INPUT", `Invalid input for ${r.name}.`, {
        validationErrors: o.errors
      });
    if (dr(r.name))
      return this.callBridgeSetupTool(r.name);
    const s = r.scopes.find((u) => !this.scopes.has(u));
    if (s)
      return Z("PERMISSION_DENIED", `Missing ${s} permission.`, {
        scope: s
      });
    const a = this.consumeToolCallBudget(r.name);
    if (a)
      return a;
    let l;
    try {
      l = await this.bridge.sendCommand(
        this.requestIdFactory(),
        r.name,
        i,
        this.commandTimeoutMs,
        Op(n.approval)
      );
    } catch (u) {
      return u instanceof N ? Z(u.code, u.message, fr(u)) : Z(
        "UNAVAILABLE",
        u instanceof Error ? u.message : "TaskTime Pro app session is unavailable.",
        Ui()
      );
    }
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(l.response)
        }
      ],
      structuredContent: l.response,
      isError: !l.response.ok
    };
  }
  callBridgeSetupTool(t) {
    return t === "get_pairing_status" ? this.bridge.getPairingStatus ? mr(t, this.bridge.getPairingStatus()) : Z("UNAVAILABLE", "TaskTime Pro bridge pairing status is unavailable.") : this.bridge.refreshPairing ? mr(t, this.bridge.refreshPairing()) : Z("UNAVAILABLE", "TaskTime Pro bridge pairing refresh is unavailable.");
  }
  async createApprovalToken(t) {
    if (!this.bridge.createApprovalToken)
      return Z("UNAVAILABLE", "TaskTime Pro approval-token signing is unavailable.");
    const n = t;
    if (!n || typeof n != "object" || typeof n.command != "string")
      return Z("INVALID_INPUT", "tasktime/create_approval_token requires a string command.");
    const r = lr(n.command);
    if (!r)
      return Z("INVALID_INPUT", `Unsupported TaskTime Pro tool: ${n.command}`);
    if (dr(r.name))
      return Z("INVALID_INPUT", `TaskTime Pro setup tool does not require approval tokens: ${n.command}`);
    const i = n.arguments ?? {}, o = pr(r.inputSchema, i);
    if (!o.valid)
      return Z("INVALID_INPUT", `Invalid input for ${r.name}.`, {
        validationErrors: o.errors
      });
    const s = jp(n.scopes, r.scopes);
    if (!s)
      return Z("INVALID_INPUT", "Approval token scopes must be an array of strings.");
    const a = s.find((u) => !this.scopes.has(u));
    if (a)
      return Z("PERMISSION_DENIED", `Missing ${a} permission.`, {
        scope: a
      });
    const l = Np(n.ttlMs);
    if (l === null)
      return Z("INVALID_INPUT", "Approval token ttlMs must be a positive integer no greater than 300000.");
    try {
      const u = typeof n.inputHash == "string" ? n.inputHash : Dp(i);
      return {
        approval: this.bridge.createApprovalToken({
          grantId: typeof n.grantId == "string" ? n.grantId : void 0,
          command: n.command,
          inputHash: u,
          scopes: s,
          category: typeof n.category == "string" ? n.category : void 0,
          ttlMs: l,
          nonce: typeof n.nonce == "string" ? n.nonce : void 0
        })
      };
    } catch (u) {
      return u instanceof N ? Z(u.code, u.message, fr(u)) : Z("UNAVAILABLE", u instanceof Error ? u.message : "TaskTime Pro approval-token signing failed.");
    }
  }
  consumeToolCallBudget(t) {
    if (this.toolCallRateLimit <= 0)
      return null;
    const n = this.now();
    if (n - this.toolCallWindowStartedAt >= this.toolCallRateWindowMs && (this.toolCallWindowStartedAt = n, this.toolCallCount = 0), this.toolCallCount >= this.toolCallRateLimit) {
      const r = Math.max(0, this.toolCallRateWindowMs - (n - this.toolCallWindowStartedAt));
      return Z("RATE_LIMITED", "TaskTime Pro MCP tool call rate limit exceeded.", {
        tool: t,
        limit: this.toolCallRateLimit,
        windowMs: this.toolCallRateWindowMs,
        retryAfterMs: r
      });
    }
    return this.toolCallCount += 1, null;
  }
  result(t, n) {
    return {
      jsonrpc: nt,
      id: t,
      result: n
    };
  }
  error(t, n, r, i) {
    return {
      jsonrpc: nt,
      id: t,
      error: {
        code: n,
        message: r,
        data: i
      }
    };
  }
}
function Op(e) {
  if (!e || typeof e != "object")
    return;
  const t = e;
  if (!(typeof t.token != "string" || t.token.trim().length === 0))
    return t;
}
function jp(e, t) {
  return e === void 0 ? t : !Array.isArray(e) || !e.every((n) => typeof n == "string") ? null : e;
}
function Ut(e) {
  return e === void 0 || typeof e == "function" || typeof e == "symbol" ? null : e === null || typeof e == "string" || typeof e == "number" || typeof e == "boolean" ? e : Array.isArray(e) ? e.map((t) => Ut(t)) : typeof e == "object" ? Object.fromEntries(
    Object.entries(e).filter(([, t]) => t !== void 0 && typeof t != "function" && typeof t != "symbol").sort(([t], [n]) => t.localeCompare(n)).map(([t, n]) => [t, Ut(n)])
  ) : null;
}
function Dp(e) {
  const t = JSON.stringify(Ut(e ?? {}));
  return `sha256:${Pe("sha256").update(t).digest("hex")}`;
}
function Np(e) {
  if (e !== void 0)
    return !Number.isInteger(e) || e <= 0 || e > Ep ? null : e;
}
function fr(e) {
  return e.code !== "UNAVAILABLE" ? e.details : {
    ...e.details,
    ...Ui()
  };
}
function Ui() {
  return {
    recovery: {
      action: "launch_tasktime",
      reason: "authoritative_app_session_required",
      message: "Open TaskTime Pro and connect the local agent bridge, then retry the tool call.",
      statusTool: "get_pairing_status",
      refreshTool: "refresh_pairing"
    }
  };
}
function mr(e, t) {
  const n = {
    ok: !0,
    command: e,
    data: t
  };
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(n)
      }
    ],
    structuredContent: n,
    isError: !1
  };
}
function Z(e, t, n) {
  const r = {
    ok: !1,
    command: "tools/call",
    error: {
      code: e,
      message: t,
      details: n
    }
  };
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(r)
      }
    ],
    structuredContent: r,
    isError: !0
  };
}
function Rp(e) {
  let t = "";
  const n = (r) => {
    for (t += r.toString(); t.includes(`
`); ) {
      const i = t.indexOf(`
`), o = t.slice(0, i).trim();
      t = t.slice(i + 1), o && zp(o, e);
    }
  };
  return e.input.on("data", n), () => {
    e.input.off("data", n);
  };
}
async function zp(e, t) {
  try {
    const n = await t.server.handleMessage(JSON.parse(e));
    n && t.output.write(`${JSON.stringify(n)}
`);
  } catch (n) {
    const r = n instanceof Error ? n : new Error("MCP stdio message handling failed.");
    t.onError?.(r), t.output.write(`${JSON.stringify({
      jsonrpc: nt,
      id: null,
      error: {
        code: -32700,
        message: r.message
      }
    })}
`);
  }
}
function Cp(e) {
  if (!e || typeof e != "object")
    return !1;
  const t = e;
  return t.jsonrpc === nt && typeof t.method == "string";
}
const $p = "127.0.0.1", hr = 0, Zi = "/tasktime-agent", Zt = ["read", "write", "navigation"], vt = 300 * 1e3, gr = 12e4, yr = 120, br = 6e4, rt = "tasktime.agent.local-bridge", qt = "Local agent bridge", it = ["read", "write", "billing", "export", "email", "navigation"];
function Lp(e, t = process.env) {
  const n = {
    host: t.TASKTIME_AGENT_BRIDGE_HOST || $p,
    port: te(t.TASKTIME_AGENT_BRIDGE_PORT, hr, "TASKTIME_AGENT_BRIDGE_PORT"),
    path: t.TASKTIME_AGENT_BRIDGE_PATH || Zi,
    scopes: Gi(t.TASKTIME_AGENT_BRIDGE_SCOPES) ?? Zt,
    allowedOrigins: Wp(t.TASKTIME_AGENT_BRIDGE_ORIGINS, "TASKTIME_AGENT_BRIDGE_ORIGINS"),
    agentId: we(t.TASKTIME_AGENT_ID, rt, "TASKTIME_AGENT_ID"),
    agentLabel: we(t.TASKTIME_AGENT_LABEL, qt, "TASKTIME_AGENT_LABEL"),
    pairingTtlMs: te(t.TASKTIME_AGENT_BRIDGE_PAIRING_TTL_MS, vt, "TASKTIME_AGENT_BRIDGE_PAIRING_TTL_MS"),
    sessionTtlMs: Kp(t.TASKTIME_AGENT_BRIDGE_SESSION_TTL_MS, "TASKTIME_AGENT_BRIDGE_SESSION_TTL_MS"),
    commandTimeoutMs: te(t.TASKTIME_AGENT_BRIDGE_COMMAND_TIMEOUT_MS, gr, "TASKTIME_AGENT_BRIDGE_COMMAND_TIMEOUT_MS"),
    toolCallRateLimit: te(t.TASKTIME_AGENT_BRIDGE_TOOL_RATE_LIMIT, yr, "TASKTIME_AGENT_BRIDGE_TOOL_RATE_LIMIT"),
    toolCallRateWindowMs: kr(t.TASKTIME_AGENT_BRIDGE_TOOL_RATE_WINDOW_MS, br, "TASKTIME_AGENT_BRIDGE_TOOL_RATE_WINDOW_MS"),
    appUrl: Vp(
      t.TASKTIME_APP_URL ?? $i,
      "TASKTIME_APP_URL"
    ),
    statusFile: Jp(t.TASKTIME_AGENT_BRIDGE_STATUS_FILE, "TASKTIME_AGENT_BRIDGE_STATUS_FILE"),
    help: !1,
    manifest: !1
  }, r = [], i = [];
  for (let o = 0; o < e.length; o += 1) {
    const s = e[o];
    switch (s) {
      case "--help":
      case "-h":
        n.help = !0;
        break;
      case "--manifest":
        n.manifest = !0;
        break;
      case "--host":
        n.host = V(e, ++o, s);
        break;
      case "--port":
        n.port = te(V(e, ++o, s), hr, s);
        break;
      case "--path":
        n.path = wr(V(e, ++o, s));
        break;
      case "--scopes":
        n.scopes = Gp(V(e, ++o, s), s);
        break;
      case "--scope":
        r.push(Ki(V(e, ++o, s), s));
        break;
      case "--origin":
        i.push(Vi(V(e, ++o, s), s));
        break;
      case "--agent-id":
        n.agentId = we(V(e, ++o, s), rt, s);
        break;
      case "--agent-label":
        n.agentLabel = we(V(e, ++o, s), qt, s);
        break;
      case "--pairing-ttl-ms":
        n.pairingTtlMs = te(V(e, ++o, s), vt, s);
        break;
      case "--session-ttl-ms":
        n.sessionTtlMs = te(V(e, ++o, s), vt, s);
        break;
      case "--command-timeout-ms":
        n.commandTimeoutMs = te(V(e, ++o, s), gr, s);
        break;
      case "--tool-rate-limit":
        n.toolCallRateLimit = te(V(e, ++o, s), yr, s);
        break;
      case "--tool-rate-window-ms":
        n.toolCallRateWindowMs = kr(V(e, ++o, s), br, s);
        break;
      case "--app-url":
        n.appUrl = un(V(e, ++o, s), s);
        break;
      case "--status-file":
        n.statusFile = we(V(e, ++o, s), "", s);
        break;
      default:
        throw new Error(`Unsupported option: ${s}`);
    }
  }
  return r.length > 0 && (n.scopes = Ft(r)), i.length > 0 && (n.allowedOrigins = i), n.path = wr(n.path), n.scopes = Ft(n.scopes), n;
}
function Mp() {
  return [
    "TaskTime Pro local agent bridge",
    "",
    "Usage:",
    "  tasktime-agent-bridge [options]",
    "",
    "Options:",
    "  --host <host>                 Loopback host to bind. Default: 127.0.0.1",
    "  --port <port>                 Loopback port to bind. Default: 0",
    "  --path <path>                 App-session WebSocket path. Default: /tasktime-agent",
    "  --scopes <list>               Comma-separated scopes. Default: read,write,navigation",
    "  --scope <scope>               Add one scope. Can be repeated.",
    "  --origin <origin>             Allowed TaskTime Pro browser origin. Can be repeated.",
    "  --agent-id <id>               Stable local agent identity. Default: tasktime.agent.local-bridge",
    "  --agent-label <label>         User-facing local agent label. Default: Local agent bridge",
    "  --pairing-ttl-ms <ms>         Pairing code lifetime. Default: 300000",
    "  --session-ttl-ms <ms>         App-session token lifetime.",
    "  --command-timeout-ms <ms>     App command timeout. Default: 120000",
    "  --tool-rate-limit <count>     Max MCP tools/call requests per window. Default: 120. Use 0 to disable.",
    "  --tool-rate-window-ms <ms>    MCP tools/call rate-limit window. Default: 60000",
    "  --app-url <url>               Print a TaskTime Pro launch URL with pairing details.",
    "  --status-file <path>          Write non-secret machine-readable bridge status JSON.",
    "  --manifest                    Print local agent discovery metadata as JSON and exit.",
    "  --help                        Show this help.",
    "",
    "MCP JSON-RPC messages are read from stdin and written to stdout.",
    "Bridge status and pairing details are written to stderr."
  ].join(`
`);
}
function Bp() {
  return {
    schemaVersion: 1,
    app: {
      id: "pro.tasktime",
      name: "TaskTime Pro",
      category: "task-time-invoicing",
      localFirst: !0,
      coreUseAccountRequired: !1,
      coreUseFree: !0,
      offlineCapable: !0,
      openSource: !0,
      workDataStorage: "browser-local",
      aggregateUsageMetrics: !0
    },
    clawHub: {
      owner: "tasktimepro",
      slug: "tasktime-agent",
      canonicalRef: "@tasktimepro/tasktime-agent",
      sourceRepository: "https://github.com/tasktimepro/tasktime",
      sourcePath: "integrations/openclaw/tasktime/skills/tasktime"
    },
    docs: {
      ...Yd
    },
    bridge: {
      packageName: "@tasktimepro/agent-bridge",
      binary: "tasktime-agent-bridge",
      transport: "mcp-stdio-json-rpc",
      install: {
        npmPackage: "@tasktimepro/agent-bridge",
        officialMcpRegistryName: "pro.tasktime/agent-bridge",
        openClawBundlePackage: "@tasktimepro/openclaw",
        claudeCodeMarketplace: "tasktimepro",
        claudeCodeMarketplaceRepository: "https://github.com/tasktimepro/tasktime",
        claudeCodePlugin: "tasktime"
      },
      appSession: {
        protocol: "websocket",
        defaultPath: Zi,
        allowedHosts: ["127.0.0.1", "localhost", "::1"],
        pairingRequired: !0,
        defaultSessionTtlMs: 1440 * 60 * 1e3,
        resume: {
          queryParam: "sessionToken",
          currentTabStorage: "sessionStorage",
          browserReopen: "non-exportable-p256-proof-of-possession",
          bearerTokenDurable: !1,
          until: ["session_expiry", "access_revocation", "bridge_process_exit"]
        }
      },
      statusFile: {
        argument: "--status-file",
        environment: "TASKTIME_AGENT_BRIDGE_STATUS_FILE",
        schemaVersion: 2,
        containsPairingCredentials: !1
      },
      identity: {
        argument: "--agent-id",
        labelArgument: "--agent-label",
        defaultAgentId: rt
      },
      defaultScopes: Zt,
      optionalScopes: it.filter((e) => !Zt.includes(e)),
      methods: {
        mcp: ["initialize", "ping", "tools/list", "tools/call"],
        tasktime: ["tasktime/create_approval_token"]
      },
      approvalTokens: {
        format: "tasktime-hmac-sha256-v1",
        requiresTrustedGrant: !0,
        trustedGrantDurations: ["until_revoked", "today", "30_days"],
        defaultTrustedGrantDuration: "until_revoked",
        maxTtlMs: 3e5,
        singleUse: !0
      },
      launch: {
        accountPath: "/account",
        sectionParam: {
          name: "section",
          value: "agent"
        },
        pairingParams: {
          endpoint: "agentBridgeEndpoint",
          pairingId: "agentBridgePairingId",
          pairingCode: "agentBridgePairingCode",
          agentId: "agentBridgeAgentId",
          agentLabel: "agentBridgeAgentLabel",
          scopes: "agentBridgeScopes"
        }
      },
      recovery: {
        unavailableAction: "launch_tasktime",
        reason: "authoritative_app_session_required",
        setupTools: ["get_pairing_status", "refresh_pairing"]
      }
    }
  };
}
function qi(e, t) {
  const n = new URL(un(t, "app URL"));
  return n.pathname = "/account", n.search = "", n.hash = "", n.searchParams.set("section", "agent"), n.searchParams.set("agentBridgeEndpoint", e.endpoint), n.searchParams.set("agentBridgePairingId", e.id), n.searchParams.set("agentBridgePairingCode", e.code), n.searchParams.set("agentBridgeScopes", e.scopes.join(",")), e.agentId && n.searchParams.set("agentBridgeAgentId", e.agentId), e.agentLabel && n.searchParams.set("agentBridgeAgentLabel", e.agentLabel), n.toString();
}
function Up(e, t) {
  const n = [
    "TaskTime Pro local agent bridge is running.",
    `App endpoint: ${e.endpoint}`,
    `Pairing ID: ${e.id}`,
    `Pairing code: ${e.code}`,
    `Agent: ${e.agentLabel || qt} (${e.agentId || rt})`,
    `Scopes: ${e.scopes.join(",")}`,
    `Pairing expires at: ${new Date(e.expiresAt).toISOString()}`
  ];
  return t && n.push(`TaskTime Pro launch URL: ${qi(e, t)}`), n.push(
    "",
    "Open TaskTime Pro and connect the agent bridge using the endpoint, pairing ID, and pairing code above."
  ), n.join(`
`);
}
async function Zp(e, t) {
  let n = null, r = null, i = null;
  const o = (/* @__PURE__ */ new Date()).toISOString(), s = e.statusFile ? eo(e.statusFile) : void 0, a = () => {
    if (!(!s || !r || !i))
      try {
        const S = _r({
          bridge: i,
          challenge: r,
          appUrl: e.appUrl,
          agentId: e.agentId,
          agentLabel: e.agentLabel,
          startedAt: o,
          activeSessionExpiresAt: n
        }), j = vr(s, S.bridgeInstanceId);
        Xi(to(s), { recursive: !0, mode: 448 }), Yi(j, `${JSON.stringify(qp(S), null, 2)}
`, {
          mode: 384
        }), fn(j, 384), Qi(j, s), fn(s, 384);
      } catch (S) {
        t.stderr.write(`TaskTime Pro bridge status file write failed: ${S instanceof Error ? S.message : String(S)}
`);
      }
  }, l = (S) => {
    S.action === "pairing_succeeded" && (n = typeof S.details?.expiresAt == "number" ? S.details.expiresAt : null), S.action === "session_disconnected" && i?.getClientCount() === 0 && (n = null), a();
  }, u = e.allowedOrigins && e.allowedOrigins.length > 0 ? e.allowedOrigins : Array.from(/* @__PURE__ */ new Set([
    ...Li,
    ...e.appUrl ? [new URL(e.appUrl).origin] : []
  ]));
  i = new _p({
    host: e.host,
    port: e.port,
    path: e.path,
    agentId: e.agentId,
    allowedOrigins: u,
    sessionTtlMs: e.sessionTtlMs,
    onAudit: l
  }), await i.start();
  const d = i, m = () => (r = d.createPairingChallenge({
    scopes: e.scopes,
    ttlMs: e.pairingTtlMs,
    agentId: e.agentId,
    agentLabel: e.agentLabel
  }), a(), r), p = () => _r({
    bridge: d,
    challenge: r ?? m(),
    appUrl: e.appUrl,
    agentId: e.agentId,
    agentLabel: e.agentLabel,
    startedAt: o,
    activeSessionExpiresAt: n
  }), b = () => (m(), p()), _ = m(), k = new xp({
    bridge: {
      sendCommand: d.sendCommand.bind(d),
      createApprovalToken: d.createApprovalToken.bind(d),
      getPairingStatus: p,
      refreshPairing: b
    },
    scopes: e.scopes,
    commandTimeoutMs: e.commandTimeoutMs,
    toolCallRateLimit: e.toolCallRateLimit,
    toolCallRateWindowMs: e.toolCallRateWindowMs
  }), T = Rp({
    input: t.stdin,
    output: t.stdout,
    server: k,
    onError: (S) => {
      t.stderr.write(`TaskTime Pro MCP bridge error: ${S.message}
`);
    }
  });
  return t.stderr.write(`${Up(_, e.appUrl)}
`), {
    bridge: d,
    challenge: _,
    getStatus: p,
    refreshPairing: b,
    stop: async () => {
      T(), await d.stop(), Ir(s), s && Ir(vr(s, d.getBridgeInstanceId()));
    }
  };
}
function _r(e) {
  const t = Date.now();
  return {
    schemaVersion: 1,
    pid: process.pid,
    bridgeInstanceId: e.bridge.getBridgeInstanceId(),
    startedAt: e.startedAt,
    updatedAt: new Date(t).toISOString(),
    agent: {
      id: e.agentId,
      label: e.agentLabel
    },
    endpoint: e.challenge.endpoint,
    appUrl: e.appUrl,
    launchUrl: e.appUrl ? qi(e.challenge, e.appUrl) : void 0,
    scopes: [...e.challenge.scopes],
    pairing: {
      id: e.challenge.id,
      code: e.challenge.code,
      expiresAt: new Date(e.challenge.expiresAt).toISOString(),
      expired: e.challenge.expiresAt <= t
    },
    session: {
      paired: e.bridge.getClientCount() > 0,
      clientCount: e.bridge.getClientCount(),
      connectedBrowserSessions: e.bridge.getClientCount(),
      authoritativeClientId: e.bridge.getAuthoritativeClientId(),
      expiresAt: e.activeSessionExpiresAt ? new Date(e.activeSessionExpiresAt).toISOString() : void 0
    }
  };
}
function qp(e) {
  return {
    schemaVersion: 2,
    pid: e.pid,
    bridgeInstanceId: e.bridgeInstanceId,
    startedAt: e.startedAt,
    updatedAt: e.updatedAt,
    agent: e.agent,
    endpoint: e.endpoint,
    appUrl: e.appUrl,
    scopes: e.scopes,
    pairing: {
      expiresAt: e.pairing.expiresAt,
      expired: e.pairing.expired
    },
    session: e.session
  };
}
function vr(e, t) {
  return `${e}.${process.pid}.${t}.tmp`;
}
function Ir(e) {
  if (e)
    try {
      Hi(e);
    } catch {
    }
}
async function Fp(e = process.argv.slice(2), t = {
  stdin: process.stdin,
  stdout: process.stdout,
  stderr: process.stderr
}, n = process.env) {
  const r = Lp(e, n);
  if (r.help)
    return t.stderr.write(`${Mp()}
`), null;
  if (r.manifest)
    return t.stdout.write(`${JSON.stringify(Bp(), null, 2)}
`), null;
  const i = await Zp(r, t), o = async () => {
    await i.stop(), process.exit(0);
  };
  return process.once("SIGINT", () => {
    o();
  }), process.once("SIGTERM", () => {
    o();
  }), i;
}
function Fi(e) {
  if (!e)
    return;
  const t = e.split(",").map((n) => n.trim()).filter(Boolean);
  return t.length > 0 ? t : void 0;
}
function Gp(e, t) {
  const n = Gi(e);
  if (!n || n.length === 0)
    throw new Error(`${t} must include at least one scope.`);
  return n;
}
function Gi(e) {
  const t = Fi(e);
  if (t)
    return Ft(t.map((n) => Ki(n, "scope")));
}
function Ki(e, t) {
  if (it.includes(e))
    return e;
  throw new Error(`${t} must be one of: ${it.join(", ")}`);
}
function Ft(e) {
  return it.filter((t) => e.includes(t));
}
function wr(e) {
  return e.startsWith("/") ? e : `/${e}`;
}
function V(e, t, n) {
  const r = e[t];
  if (!r || r.startsWith("--"))
    throw new Error(`${n} requires a value.`);
  return r;
}
function te(e, t, n) {
  if (e === void 0 || e === "")
    return t;
  const r = Number(e);
  if (!Number.isInteger(r) || r < 0)
    throw new Error(`${n} must be a non-negative integer.`);
  return r;
}
function Kp(e, t) {
  if (!(e === void 0 || e === ""))
    return te(e, 0, t);
}
function kr(e, t, n) {
  const r = te(e, t, n);
  if (r <= 0)
    throw new Error(`${n} must be a positive integer.`);
  return r;
}
function Vp(e, t) {
  if (e)
    return un(e, t);
}
function Vi(e, t) {
  try {
    return an(e, "agent bridge");
  } catch {
    throw new Error(`${t} must be an exact HTTPS or loopback HTTP origin.`);
  }
}
function Wp(e, t) {
  return Fi(e)?.map((r) => Vi(r, t));
}
function Jp(e, t) {
  if (!(e === void 0 || e === ""))
    return we(e, "", t);
}
function we(e, t, n) {
  const r = e === void 0 ? t : e;
  if (!r.trim())
    throw new Error(`${n} must be a non-empty string.`);
  return r.trim();
}
function un(e, t) {
  let n;
  try {
    n = new URL(e);
  } catch {
    throw new Error(`${t} must be a valid http:// or https:// URL.`);
  }
  if (n.protocol !== "http:" && n.protocol !== "https:")
    throw new Error(`${t} must be a valid http:// or https:// URL.`);
  return n.toString();
}
function Hp() {
  const e = process.argv[1];
  if (!e)
    return !1;
  try {
    return pn(e) === pn(no(import.meta.url));
  } catch {
    return import.meta.url === ro(e).href;
  }
}
Hp() && Fp().catch((e) => {
  process.stderr.write(`TaskTime Pro local agent bridge failed: ${e instanceof Error ? e.message : String(e)}
`), process.exitCode = 1;
});
export {
  qi as buildTaskTimeAgentBridgeLaunchUrl,
  Up as formatPairingInstructions,
  Mp as getTaskTimeAgentBridgeCliUsage,
  Bp as getTaskTimeAgentBridgeManifest,
  Lp as parseTaskTimeAgentBridgeCliOptions,
  Fp as runTaskTimeAgentBridgeCli,
  Zp as startTaskTimeAgentBridgeCli
};
