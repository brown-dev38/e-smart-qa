import assert from "node:assert/strict";
import test, { after } from "node:test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcrypt";
import { registerTsResolve, projectRoot } from "./helpers/ts-resolve.mjs";

const hook = registerTsResolve();
after(() => hook.deregister());
const { LoginRateLimiter, clientAddress, LOGIN_LOCKED } = await import("../lib/login-rate-limit.ts");
const source = file => readFile(path.join(projectRoot, file), "utf8");

function clock(start = 1_000_000) {
  let now = start;
  return { now: () => now, advance: ms => { now += ms; } };
}

test("an account is locked after 5 failed logins in 15 minutes, then unlocks", () => {
  const time = clock();
  const limiter = new LoginRateLimiter({ now: time.now });
  for (let i = 0; i < 4; i++) limiter.recordFailure("somchai", "10.0.0.1");
  assert.equal(limiter.isLocked("somchai", "10.0.0.1"), false, "4 failures still allowed");
  limiter.recordFailure("somchai", "10.0.0.1");
  assert.equal(limiter.isLocked("somchai", "10.0.0.1"), true);
  assert.equal(limiter.isLocked("SomChai ", "10.0.0.2"), true, "the lock follows the account, any case or address");
  assert.equal(limiter.isLocked("somsri", "10.0.0.1"), false, "other accounts on the same address are not locked");
  time.advance(15 * 60 * 1000 + 1);
  assert.equal(limiter.isLocked("somchai", "10.0.0.1"), false, "the window slides");
});

test("one address guessing many accounts is locked after 30 failures", () => {
  const limiter = new LoginRateLimiter({ now: clock().now });
  for (let i = 0; i < 30; i++) limiter.recordFailure(`user${i}`, "203.0.113.9");
  assert.equal(limiter.isLocked("fresh-user", "203.0.113.9"), true);
  assert.equal(limiter.isLocked("fresh-user", "203.0.113.10"), false);
  assert.equal(limiter.isLocked("fresh-user", null), false, "no address known: only the account counts");
});

test("a successful login clears the account count", () => {
  const limiter = new LoginRateLimiter({ now: clock().now });
  for (let i = 0; i < 4; i++) limiter.recordFailure("somchai", "10.0.0.1");
  limiter.recordSuccess("somchai");
  limiter.recordFailure("somchai", "10.0.0.1");
  assert.equal(limiter.isLocked("somchai", "10.0.0.1"), false);
});

test("memory stays bounded under a flood of random usernames", () => {
  const limiter = new LoginRateLimiter({ now: clock().now, maxKeys: 100 });
  for (let i = 0; i < 5000; i++) limiter.recordFailure(`random-${i}`, null);
  assert.ok(limiter.failures.size <= 100);
});

test("the client address is the last X-Forwarded-For entry, the one IIS added", () => {
  assert.equal(clientAddress({ "x-forwarded-for": "10.1.2.3" }), "10.1.2.3");
  assert.equal(clientAddress({ "x-forwarded-for": "1.1.1.1, 10.1.2.3" }), "10.1.2.3", "a spoofed first entry is ignored");
  assert.equal(clientAddress({ "x-forwarded-for": "10.1.2.3:51234" }), "10.1.2.3", "ARR's port is dropped");
  assert.equal(clientAddress({ "x-forwarded-for": "[2001:db8::1]:443" }), "2001:db8::1");
  assert.equal(clientAddress({ "x-forwarded-for": ["1.1.1.1", "10.9.9.9"] }), "10.9.9.9");
  assert.equal(clientAddress({}), null);
  assert.equal(clientAddress(undefined), null);
  assert.equal(clientAddress({ "x-forwarded-for": "x".repeat(500) }).length, 64);
});

test("login uses the rate limiter, a constant-time dummy check, and short sessions", async () => {
  const auth = await source("lib/auth.ts");
  assert.match(auth, /loginRateLimiter\.isLocked\(/);
  assert.match(auth, /throw new Error\(LOGIN_LOCKED\)/);
  assert.equal((auth.match(/loginRateLimiter\.recordFailure\(/g) ?? []).length, 2, "both failure paths are counted");
  assert.match(auth, /maxAge:\s*12 \* 60 \* 60/);
  const dummy = auth.match(/DUMMY_HASH = "([^"]+)"/)?.[1];
  assert.ok(dummy, "dummy hash present");
  assert.equal(bcrypt.getRounds(dummy), 10, "the dummy hash has the same cost as real ones, so timing matches");
  assert.equal(await bcrypt.compare("anything", dummy), false);
  const form = await source("app/login/login-form.tsx");
  assert.match(form, new RegExp(`"${LOGIN_LOCKED}"`), "the form explains a lockout");
});

test("every response carries security headers and no X-Powered-By", async () => {
  const { default: config } = await import("../next.config.ts");
  assert.equal(config.poweredByHeader, false);
  const [rule] = await config.headers();
  assert.equal(rule.source, "/:path*");
  const headers = Object.fromEntries(rule.headers.map(({ key, value }) => [key, value]));
  assert.equal(headers["X-Frame-Options"], "DENY");
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
  assert.equal(headers["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.match(headers["Content-Security-Policy"], /frame-ancestors 'none'/);
  assert.match(headers["Content-Security-Policy"], /object-src 'none'/);
  assert.match(headers["Permissions-Policy"], /camera=\(\)/);
});

test("Next.js is on a release with the 2026 security fixes", async () => {
  const { version } = JSON.parse(await source("node_modules/next/package.json"));
  const [major, minor, patch] = version.split(".").map(Number);
  // GHSA-2464-fhr4-w9xw, GHSA-673q-mjm6-r5xr and others affect 16.0.0 – 16.4.4.
  assert.ok(major > 16 || (major === 16 && (minor > 4 || (minor === 4 && patch >= 5))), `next ${version} is vulnerable`);
});

test("old public upload URLs are blocked, so files are only reachable after login", async () => {
  const proxy = await source("proxy.ts");
  const pattern = new RegExp(proxy.match(/if \(\/(.+)\/\.test\(filePath\)\)/)[1]);
  for (const blocked of ["/uploads/qa-documents/a.pdf", "/uploads/work-documents/a.pdf", "/uploads/qa-documents"]) assert.ok(pattern.test(blocked), blocked);
  for (const allowed of ["/uploads/other/a.png", "/logo.png"]) assert.ok(!pattern.test(allowed), allowed);
});

test("file download routes require a session and never let the browser sniff or cache", async () => {
  for (const route of [
    "app/api/quality-documents/revisions/[id]/file/route.ts",
    "app/api/quality-documents/submissions/[id]/file/route.ts",
    "app/api/quality-documents/corrections/[id]/file/route.ts",
    "app/api/work-documents/[id]/file/route.ts",
  ]) {
    const code = await source(route);
    assert.match(code, /await auth\(\)/, `${route} checks the session`);
    assert.match(code, /status: 401/, `${route} answers 401 without a session`);
    assert.match(code, /attachment; filename\*=UTF-8''/, `${route} forces a download`);
    assert.match(code, /nosniff/, `${route} sets nosniff`);
    assert.match(code, /no-store/, `${route} disables caching`);
  }
});

test("every server action checks the session first", async () => {
  const files = ["app/admin/actions.ts", "app/admin/audit-actions.ts", "app/admin/user-actions.ts", "app/documents/actions.ts",
    "app/documents/approval-actions.ts", "app/documents/version-actions.ts", "app/documents/work-actions.ts", "app/profile-actions.ts"];
  for (const file of files) {
    const code = await source(file);
    // Local helpers that call auth() (e.g. identity()) count as a session check.
    const functions = [...code.matchAll(/(?:export )?async function (\w+)\([^)]*\)[^{]*\{([\s\S]*?)\n\}/g)];
    const checks = new Set(["auth"]);
    for (const [, name, body] of functions) if (/await auth\(\)/.test(body)) checks.add(name);
    const actions = functions.filter(([whole]) => whole.startsWith("export "));
    assert.ok(actions.length, `${file} has actions`);
    const pattern = new RegExp(`await (?:${[...checks].join("|")})\\(`);
    for (const [, name, body] of actions) assert.match(body, pattern, `${file}: ${name} must check the session`);
  }
});
