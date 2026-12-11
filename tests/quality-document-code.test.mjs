import assert from "node:assert/strict";
import test, { after } from "node:test";
import { registerTsResolve } from "./helpers/ts-resolve.mjs";

const hook = registerTsResolve();
after(() => hook.deregister());
const code = await import("../lib/quality-document-code.ts");
const { documentDraftKey, clearDocumentDraft } = await import("../lib/quality-document-draft.ts");
const { settingsGroups, settingsPages, settingsHomePage } = await import("../lib/settings-navigation.ts");
const { ACADEMIC_ENTITIES } = await import("../types/academic.ts");

test("dates in codes use the Buddhist year, and convert both ways", () => {
  assert.equal(code.buddhistDate("2026-10-26"), "2569-10-26");
  assert.equal(code.buddhistDate("2000-02-29"), "2543-02-29");
  assert.equal(code.buddhistYear(2026), 2569);
  assert.equal(code.gregorianYear(2569), 2026);
  assert.equal(code.gregorianYear(code.buddhistYear(1999)), 1999);
});

test("titles are normalized: Unicode NFC, single spaces, trimmed", () => {
  assert.equal(code.normalizeQualityTitle("  คู่มือ   คุณภาพ \n ฉบับ 1  "), "คู่มือ คุณภาพ ฉบับ 1");
  const decomposed = "é"; // e + combining acute
  assert.equal(code.normalizeQualityTitle(decomposed), "é");
  assert.equal(code.normalizeQualityTitle(undefined), "");
  assert.equal(code.normalizeQualityTitle(123), "");
});

test("titles must be usable as Windows file names", () => {
  assert.equal(code.qualityTitleError("ระเบียบปฏิบัติระบบเอกสารคุณภาพ"), null);
  assert.equal(code.qualityTitleError("แบบฟอร์ม (ฉบับปรับปรุง) - 2569"), null, "brackets and dashes are fine");
  assert.match(code.qualityTitleError(""), /กรุณาระบุ/);
  assert.match(code.qualityTitleError("ก".repeat(code.QUALITY_TITLE_MAX + 1)), /ไม่เกิน/);
  assert.equal(code.qualityTitleError("ก".repeat(code.QUALITY_TITLE_MAX)), null, "exactly the limit is allowed");
  for (const bad of ["a/b", String.raw`a\b`, "a:b", "a*b", "a?b", 'a"b', "a<b", "a>b", "a|b", "a\u0001b"]) {
    assert.ok(code.qualityTitleError(bad), JSON.stringify(bad));
  }
  assert.ok(code.qualityTitleError(".hidden"));
  assert.ok(code.qualityTitleError("trailing."));
});

test("criteria: framework + section number, and a parseable form value", () => {
  assert.equal(code.criterionCodeLabel("WFME", "1.1.1"), "WFME1.1.1");
  assert.equal(code.criterionCodeLabel("AUN-QA", "3"), "AUN-QA3");
  const value = code.criterionChoiceValue("AUN-QA", "A3");
  assert.equal(value, "AUN-QA::A3");
  assert.deepEqual(code.parseCriterionChoice(value), { framework: "AUN-QA", code: "A3" });
  for (const bad of ["A3", "::A3", "WFME::", "a::b::c", 5, null]) assert.equal(code.parseCriterionChoice(bad), null, String(bad));
});

test("the code joins chosen parts with '-' and the level without brackets", () => {
  const date = "2026-10-26", title = "คู่มือคุณภาพ";
  assert.equal(code.buildQualityDocumentCode({ department: "MED", job: "CUR", criterion: "WFME1", level: "QM", title, date }), "MED-CUR-WFME1-QM_คู่มือคุณภาพ_2569-10-26");
  assert.equal(code.buildQualityDocumentCode({ level: "QM", title, date }), "QM_คู่มือคุณภาพ_2569-10-26");
  assert.equal(code.buildQualityDocumentCode({ title, date }), "คู่มือคุณภาพ_2569-10-26");
  assert.equal(code.buildQualityCodeHead({ department: "MED", job: null, criterion: "", level: undefined }), "MED");
  assert.doesNotMatch(code.buildQualityDocumentCode({ level: "SP", title, date }), /[()]/);
});

test("drafts are stored per user and clearing never throws", () => {
  assert.equal(documentDraftKey("7"), "e-smart-qa:document-draft:v2:7");
  assert.notEqual(documentDraftKey("7"), documentDraftKey("8"));
  const removed = [];
  globalThis.localStorage = { removeItem: key => removed.push(key) };
  try {
    clearDocumentDraft("7");
    assert.deepEqual(removed, ["e-smart-qa:document-draft:v2:7", "e-smart-qa:document-draft:7"], "the legacy key goes too");
    globalThis.localStorage = { removeItem: () => { throw new Error("blocked"); } };
    assert.doesNotThrow(() => clearDocumentDraft("7"));
  } finally { delete globalThis.localStorage; }
});

test("every settings page belongs to a group and edits a known entity", () => {
  const groups = new Set(settingsGroups.map(group => group.id));
  const entities = new Set([...ACADEMIC_ENTITIES, "departments", "sub_departments", "frameworks", "programs", "document_levels", "criteria"]);
  const ids = new Set();
  for (const page of settingsPages) {
    assert.ok(groups.has(page.group), `${page.id} group`);
    assert.ok(entities.has(page.entity), `${page.id} entity ${page.entity}`);
    assert.ok(!ids.has(page.id), `${page.id} is unique`);
    ids.add(page.id);
    assert.equal(page.path[0], "ตั้งค่าข้อมูลพื้นฐาน");
  }
  assert.equal(settingsHomePage.id, "settings-overview");
  for (const group of groups) assert.ok(settingsPages.some(page => page.group === group), `${group} has pages`);
});
