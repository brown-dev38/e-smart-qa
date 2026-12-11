/**
 * Slows down password guessing. Failed logins are counted per account identifier and per client
 * address inside a sliding window; past the limit, further attempts are refused until the window
 * passes, without checking the password at all.
 *
 * The counts live in this process's memory. That fits the single pm2 process this app runs as;
 * a restart clears them, which only gives an attacker a fresh, still-limited window.
 */
export const LOGIN_LOCKED = "LOGIN_LOCKED";

export type LoginRateLimitOptions = {
  windowMs: number;
  maxPerIdentifier: number;
  maxPerAddress: number;
  /** Upper bound on tracked keys, so a flood of random usernames cannot exhaust memory. */
  maxKeys: number;
  now: () => number;
};

const DEFAULTS: LoginRateLimitOptions = {
  windowMs: 15 * 60 * 1000,
  maxPerIdentifier: 5,
  maxPerAddress: 30,
  maxKeys: 10_000,
  now: () => Date.now(),
};

export class LoginRateLimiter {
  private readonly options: LoginRateLimitOptions;
  private readonly failures = new Map<string, number[]>();

  constructor(options: Partial<LoginRateLimitOptions> = {}) {
    this.options = { ...DEFAULTS, ...options };
  }

  private recent(key: string): number[] {
    const since = this.options.now() - this.options.windowMs;
    const kept = (this.failures.get(key) ?? []).filter(time => time > since);
    if (kept.length) this.failures.set(key, kept);
    else this.failures.delete(key);
    return kept;
  }

  /** Whether a login for this identifier from this address must be refused right now. */
  isLocked(identifier: string, address: string | null): boolean {
    if (this.recent(identifierKey(identifier)).length >= this.options.maxPerIdentifier) return true;
    return !!address && this.recent(addressKey(address)).length >= this.options.maxPerAddress;
  }

  recordFailure(identifier: string, address: string | null) {
    const now = this.options.now();
    for (const key of [identifierKey(identifier), ...(address ? [addressKey(address)] : [])]) {
      const list = this.recent(key);
      list.push(now);
      this.failures.delete(key); // re-insert so the map stays ordered by last use
      this.failures.set(key, list);
    }
    while (this.failures.size > this.options.maxKeys) {
      const oldest = this.failures.keys().next().value;
      if (oldest === undefined) break;
      this.failures.delete(oldest);
    }
  }

  /** A correct password clears that account's count; the address count stays. */
  recordSuccess(identifier: string) {
    this.failures.delete(identifierKey(identifier));
  }
}

function identifierKey(identifier: string) {
  return `id:${identifier.trim().toLowerCase()}`;
}

function addressKey(address: string) {
  return `ip:${address}`;
}

/**
 * The client address as IIS/ARR forwards it. IIS appends the real peer to X-Forwarded-For,
 * so the last entry is the one the proxy saw; earlier entries are client-supplied.
 */
export function clientAddress(headers: Record<string, unknown> | undefined | null): string | null {
  const raw = headers?.["x-forwarded-for"];
  const value = Array.isArray(raw) ? raw.join(",") : typeof raw === "string" ? raw : "";
  const last = value.split(",").map(part => part.trim()).filter(Boolean).pop();
  if (!last) return null;
  // ARR adds the client port (e.g. 10.0.0.5:51234, [::1]:443); count the address only.
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(last);
  if (bracketed) return bracketed[1].slice(0, 64);
  const ipv4WithPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(last);
  return (ipv4WithPort ? ipv4WithPort[1] : last).slice(0, 64);
}

export const loginRateLimiter = new LoginRateLimiter();
