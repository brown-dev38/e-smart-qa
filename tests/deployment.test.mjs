import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(path.join(root, file), "utf8");
const require = createRequire(import.meta.url);
const PORT = "3103";

test("pm2 runs one Next.js process on 127.0.0.1:3103 with storage outside the code", () => {
  const { apps } = require(path.join(root, "ecosystem.config.cjs"));
  assert.equal(apps.length, 1);
  const [app] = apps;
  assert.equal(app.name, "e-smart-qa");
  assert.equal(app.script, path.join(root, "node_modules", "next", "dist", "bin", "next"), "runs Next's CLI with node, not a .cmd shim");
  assert.match(app.args, new RegExp(`--port ${PORT}\\b`));
  assert.match(app.args, /--hostname 127\.0\.0\.1\b/, "only IIS on the same machine can reach it");
  assert.equal(app.exec_mode, "fork");
  assert.equal(app.instances, 1, "in-memory login limiter and name lock need a single process");
  assert.equal(app.env.NODE_ENV, "production");
  assert.equal(app.env.PORT, PORT);
  assert.equal(app.env.STORAGE_ROOT, String.raw`C:\data\e-smart-qa\storage`);
  assert.ok(!path.resolve(app.env.STORAGE_ROOT).startsWith(root), "uploads are not kept with the code");
});

test("IIS proxies everything to the same port and keeps maintenance off by default", async () => {
  const config = await read("deploy/iis/web.config");
  assert.match(config, new RegExp(`url="http://127\\.0\\.0\\.1:${PORT}/\\{C:1\\}"`));
  assert.match(config, /<rule name="Maintenance" enabled="false" stopProcessing="true">/);
  const assets = config.indexOf('name="Maintenance assets"'), maintenance = config.indexOf('name="Maintenance"'), proxy = config.indexOf('name="Proxy to Next.js"');
  assert.ok(assets >= 0 && assets < maintenance && maintenance < proxy, "rule order: assets, maintenance, proxy");
  assert.match(config, /<error statusCode="502" path="\/maintenance\.html" responseMode="ExecuteURL" \/>/, "app down shows the maintenance page");
  assert.match(config, /HTTP_X_FORWARDED_PROTO" value="https"/);
  assert.match(config, /Strict-Transport-Security/);
  assert.match(config, /removeServerHeader="true"/);
  assert.doesNotMatch(config, /<allowedServerVariables>/, "locked at server level; it would break the site with 500.19");
});

test("IIS accepts the same upload size as Next.js", async () => {
  const config = await read("deploy/iis/web.config");
  const iisBytes = Number(config.match(/maxAllowedContentLength="(\d+)"/)[1]);
  const nextLimit = (await read("next.config.ts")).match(/uploadRequestLimit = "(\d+)mb"/)[1];
  assert.equal(iisBytes, Number(nextLimit) * 1024 * 1024);
});

test("the maintenance page stands alone, so it works while the app is down", async () => {
  const html = await read("deploy/iis/maintenance.html");
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<html lang="th">/);
  assert.match(html, /ปิดปรับปรุง/);
  assert.doesNotMatch(html, /(?:src|href)="(?:https?:)?\/\//, "no external scripts, styles or fonts");
  // No file references at all: IIS rewrites every other URL to this page, and "/" or "./" paths break
  // on deep URLs, under an IIS sub-path, or when the file is opened directly. The logo is embedded.
  assert.deepEqual([...html.matchAll(/(?:src|href)="(?!data:)([^"]*)"/g)].map(match => match[1]), []);
  assert.match(html, /<img src="data:image\/png;base64,[A-Za-z0-9+/]+=*"/);
  assert.ok(!existsSync(path.join(root, "deploy", "iis", "maintenance-logo.png")), "no separate logo file to forget");
  assert.match(html, /location\.reload\(\)/, "it rechecks by itself");
});

test("the production env template lists every variable the app reads, without real secrets", async () => {
  const template = await read(".env.production.example");
  for (const name of ["DATABASE_URL", "NEXTAUTH_URL", "NEXTAUTH_SECRET", "STORAGE_ROOT"]) assert.match(template, new RegExp(`^${name}=`, "m"), name);
  assert.match(template, /NEXTAUTH_SECRET="CHANGE_ME"/);
  assert.match(template, /NEXTAUTH_URL="https:\/\//, "production runs on HTTPS");
  const ignore = await read(".gitignore");
  assert.match(ignore, /^!\.env\.production\.example$/m, "the template is committed");
  assert.match(ignore, /^\/storage$/m);
  assert.match(ignore, /^\/prisma\/seed-data\/\*\.json$/m, "exports with password hashes stay out of git");
});
