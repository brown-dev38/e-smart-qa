import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectionOptions, EXCLUDED_TABLES, FORMAT, FORMAT_VERSION, quoteIdentifier, toJsonValue, toSqlValue } from "../prisma/initial-data-common.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("audit_logs and Prisma's migration table are never exported", () => {
  assert.deepEqual(EXCLUDED_TABLES, ["audit_logs", "_prisma_migrations"]);
});

test("values survive JSON: big ids as text, JSON columns as JSON text", () => {
  assert.equal(toJsonValue(18446744073709551615n), "18446744073709551615");
  assert.equal(toJsonValue("2026-01-02 03:04:05"), "2026-01-02 03:04:05");
  assert.equal(toJsonValue(null), null);
  assert.throws(() => toJsonValue(Buffer.from("x")), /Binary/);
  assert.equal(toSqlValue({ a: 1 }, { type: "json" }), '{"a":1}');
  assert.equal(toSqlValue('{"a":1}', { type: "json" }), '{"a":1}');
  assert.equal(toSqlValue(null, { type: "json" }), null);
  assert.equal(toSqlValue(undefined, { type: "varchar" }), null);
  assert.equal(toSqlValue("18446744073709551615", { type: "bigint" }), "18446744073709551615");
});

test("only plain table and column names reach SQL", () => {
  assert.equal(quoteIdentifier("docs_qa_documents"), "`docs_qa_documents`");
  for (const bad of ["a`b", "a b", "a;DROP", "", "a.b"]) assert.throws(() => quoteIdentifier(bad), undefined, bad);
});

test("connections keep dates as text and big numbers exact", () => {
  const options = connectionOptions("mysql://user:p%40ss@db.local:3307/e-smart-qa");
  assert.equal(options.host, "db.local");
  assert.equal(options.port, 3307);
  assert.equal(options.password, "p@ss", "URL-encoded passwords are decoded");
  assert.equal(options.database, "e-smart-qa");
  assert.equal(options.dateStrings, true);
  assert.equal(options.bigIntAsNumber, false);
  assert.throws(() => connectionOptions(undefined), /DATABASE_URL/);
});

test("an exported file, when present, has every table but the excluded ones", { skip: !existsSync(path.join(root, "prisma", "seed-data", "initial-data.json")) }, async () => {
  const data = JSON.parse(await readFile(path.join(root, "prisma", "seed-data", "initial-data.json"), "utf8"));
  assert.equal(data.format, FORMAT);
  assert.equal(data.version, FORMAT_VERSION);
  assert.equal(data.timestampsAreUtc, true);
  assert.match(data.migration, /^\d{14}_/);
  for (const excluded of EXCLUDED_TABLES) assert.ok(!(excluded in data.tables), `${excluded} must not be exported`);
  for (const table of ["users", "role", "docs_qa_documents", "docs_qa_document_revisions", "docs_qa_criteria", "docs_sub_departments"]) {
    assert.ok(table in data.tables, `${table} is exported`);
  }
  for (const [name, table] of Object.entries(data.tables)) {
    for (const row of table.rows) assert.deepEqual(Object.keys(row), table.columns, `${name} rows match its columns`);
  }
});
