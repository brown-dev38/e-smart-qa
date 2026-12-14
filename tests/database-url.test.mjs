import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { databaseUrl } from "../lib/database-url.ts";

test("a MySQL on the same machine may send its RSA key, so new MySQL 8+ accounts can log in", () => {
  for (const host of ["127.0.0.1", "localhost", "[::1]"]) {
    const url = new URL(databaseUrl(`mysql://app:secret@${host}:3306/e-smart-qa`));
    assert.equal(url.searchParams.get("allowPublicKeyRetrieval"), "true", host);
  }
});

test("remote hosts and explicit settings are left alone; credentials survive untouched", () => {
  assert.equal(new URL(databaseUrl("mysql://app:secret@db.example.ac.th:3306/x")).searchParams.has("allowPublicKeyRetrieval"), false);
  assert.equal(new URL(databaseUrl("mysql://app:secret@127.0.0.1/x?allowPublicKeyRetrieval=false")).searchParams.get("allowPublicKeyRetrieval"), "false");
  const url = new URL(databaseUrl("mysql://e_smart_qa:p%40ss%23word@127.0.0.1:3306/e-smart-qa?connectionLimit=5"));
  assert.equal(decodeURIComponent(url.password), "p@ss#word");
  assert.equal(url.username, "e_smart_qa");
  assert.equal(url.pathname, "/e-smart-qa");
  assert.equal(url.searchParams.get("connectionLimit"), "5");
  assert.throws(() => databaseUrl(undefined), /DATABASE_URL is not set/);
});

test("the app's Prisma client uses it", async () => {
  const source = await readFile(new URL("../lib/prisma.ts", import.meta.url), "utf8");
  assert.match(source, /new PrismaMariaDb\(databaseUrl\(process\.env\.DATABASE_URL\)\)/);
});
