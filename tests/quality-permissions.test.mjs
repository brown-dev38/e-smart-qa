import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { canAddQualityDocuments } from "../lib/quality-permissions.ts";

test("only admin and staff may add quality documents", () => {
  assert.equal(canAddQualityDocuments("admin"), true);
  assert.equal(canAddQualityDocuments("staff"), true);
  for (const role of ["user", "", null, undefined, "Admin", "guest"]) {
    assert.equal(canAddQualityDocuments(role), false, String(role));
  }
});

test("the dashboard hides every way into the add-document page without the permission", async () => {
  const dashboard = await readFile(new URL("../app/dashboard.tsx", import.meta.url), "utf8");
  assert.match(dashboard, /\.\.\.\(canAddDocuments \? \[\{\s*key: "documents-create"/, "sidebar item");
  assert.match(dashboard, /canAddDocuments && section === "documents-create"/, "page itself");
  assert.match(dashboard, /onNavigateCreate=\{canAddDocuments \?/, "overview button");
  assert.match(dashboard, /onUpdateRevision=\{canAddDocuments \?/, "new-version button in the list");
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /canAddDocuments = canAddQualityDocuments\(role\)/);
});
