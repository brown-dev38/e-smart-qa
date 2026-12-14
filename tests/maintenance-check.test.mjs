import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { APP_STATUS_URL, isAppResponse } from "../app/maintenance-check.ts";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

test("only the app's own JSON answer counts as the app being up", async () => {
  assert.equal(await isAppResponse(json({ ok: true })), true);
  // IIS maintenance rule: every URL is rewritten to maintenance.html with status 200.
  const maintenance = await readFile(new URL("../deploy/iis/maintenance.html", import.meta.url), "utf8");
  assert.equal(await isAppResponse(new Response(maintenance, { headers: { "Content-Type": "text/html" } })), false);
  // App down: ARR fails with 502/503 and IIS answers with the same page.
  assert.equal(await isAppResponse(new Response(maintenance, { status: 502, headers: { "Content-Type": "text/html" } })), false);
  assert.equal(await isAppResponse(json({ ok: true }, 503)), false);
  assert.equal(await isAppResponse(json({ ok: false })), false);
  assert.equal(await isAppResponse(new Response("{not json", { headers: { "Content-Type": "application/json" } })), false);
});

test("the status route is never prerendered or cached, and menu clicks check it", async () => {
  assert.equal(APP_STATUS_URL, "/api/health");
  const route = await readFile(new URL("../app/api/health/route.ts", import.meta.url), "utf8");
  assert.match(route, /await connection\(\)/);
  assert.match(route, /"Cache-Control": "no-store"/);
  const dashboard = await readFile(new URL("../app/dashboard.tsx", import.meta.url), "utf8");
  assert.match(dashboard, /function navigate\(next: Section\) \{[^}]*reloadIfUnderMaintenance\(\)/);
  assert.match(dashboard, /visibilitychange/);
  // The maintenance rule must cover the status URL too, or the check would never notice it.
  const webConfig = await readFile(new URL("../deploy/iis/web.config", import.meta.url), "utf8");
  assert.match(webConfig, /<rule name="Maintenance"[^>]*>\s*<match url="\.\*" \/>/);
});
