import assert from "node:assert/strict";
import test from "node:test";
import crypto from "node:crypto";

// Against a running server: RUN_HTTP_TESTS=1 NEXT_TEST_URL=http://127.0.0.1:3199 node --test tests/security.http.test.mjs
const skip = process.env.RUN_HTTP_TESTS !== "1";
const base = new URL(process.env.NEXT_TEST_URL || "http://localhost:3000");

test("pages carry the security headers and hide the framework", { skip }, async () => {
  const response = await fetch(new URL("/login", base));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.match(response.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  assert.equal(response.headers.get("x-powered-by"), null);
});

test("files and pages need a session", { skip }, async () => {
  for (const url of ["/api/quality-documents/revisions/1/file", "/api/quality-documents/submissions/1/file",
    "/api/quality-documents/corrections/1/file", "/api/work-documents/1/file"]) {
    const response = await fetch(new URL(url, base), { redirect: "manual" });
    assert.equal(response.status, 401, url);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/, url);
  }
  for (const url of ["/uploads/qa-documents/x.pdf", "/uploads/work-documents/x.pdf", "/uploads/%77ork-documents/x.pdf"]) {
    assert.equal((await fetch(new URL(url, base), { redirect: "manual" })).status, 404, url);
  }
  const home = await fetch(base, { redirect: "manual" });
  assert.equal(home.status, 307);
  assert.equal(new URL(home.headers.get("location"), base).pathname, "/login");
});

test("repeated wrong passwords lock the account for a while", { skip, timeout: 60_000 }, async () => {
  const username = `zz-lockout-${crypto.randomUUID().slice(0, 8)}`; // no such account: nothing real is locked
  async function attempt() {
    const csrf = await fetch(new URL("/api/auth/csrf", base));
    const cookie = csrf.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
    const { csrfToken } = await csrf.json();
    const response = await fetch(new URL("/api/auth/callback/credentials", base), {
      method: "POST", redirect: "manual",
      headers: { "Content-Type": "application/x-www-form-urlencoded", cookie, "X-Auth-Return-Redirect": "1" },
      body: new URLSearchParams({ username, password: "wrong-password", csrfToken, json: "true" }),
    });
    const location = response.headers.get("location") ?? (await response.json().catch(() => ({}))).url ?? "";
    return new URL(location, base).searchParams.get("error");
  }
  for (let i = 0; i < 5; i++) assert.equal(await attempt(), "CredentialsSignin", `attempt ${i + 1} is a normal failure`);
  assert.equal(await attempt(), "LOGIN_LOCKED", "the 6th attempt is refused without checking the password");
});
