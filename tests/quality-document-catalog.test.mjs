import assert from "node:assert/strict";
import test, { after } from "node:test";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const hook = registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith(".") && context.parentURL) {
    const url = new URL(specifier, context.parentURL);
    if (!url.pathname.split("/").pop().includes(".") && existsSync(fileURLToPath(url) + ".ts")) return next(url.href + ".ts", context);
  }
  return next(specifier, context);
} });
const { buildDocumentCatalog, documentCodeParts, jobOptionsFor, previewDocumentCode, readDocumentDraft } = await import("../lib/quality-document-catalog.ts");
const { buildQualityDocumentCode, buddhistDate, manualCodeError, MANUAL_CODE_MAX, normalizeManualCode, normalizeQualityTitle, parseCriterionChoice, qualityTitleError } = await import("../lib/quality-document-code.ts");
after(() => hook.deregister());

const criterion = (id, parent_id, code, section_number, level_depth, framework_id = 1) => ({
  id, framework_id, parent_id, code, section_number, level_depth, wfme_standard_type: "NONE", title_th: `เกณฑ์ ${code}`,
  title_en: null, description_th: null, is_selectable: level_depth === 3, sort_order: id, is_active: true,
});
const catalog = buildDocumentCatalog({
  departments: [
    { id: 1, code: "MED", name_th: "คณะแพทยศาสตร์", has_sub_department: true, is_active: true },
    { id: 2, code: "OFF", name_th: "สำนักงาน", has_sub_department: false, is_active: true },
  ],
  sub_departments: [
    { id: 1, department_id: 1, code: "CUR", name_th: "งานบริหารหลักสูตร", is_active: true },
    { id: 2, department_id: null, code: "QAS", name_th: "งานประกันคุณภาพ", is_active: true },
  ],
  frameworks: [
    { id: 1, code: "WFME", prefix_char: "W", name_th: "WFME", name_en: null, version_year: null, is_active: true },
    { id: 2, code: "AUN-QA", prefix_char: "A", name_th: "AUN-QA", name_en: null, version_year: null, is_active: true },
  ],
  programs: [{ id: 1, code: "M.D.", name_th: "แพทยศาสตรบัณฑิต", framework_id: 1, is_active: true }],
  document_levels: [{ id: 1, code: "SP", name_th: "ระเบียบปฏิบัติ", level_order: 2, is_active: true }],
  criteria: [criterion(1, null, "W1", "1", 1), criterion(2, 1, "W1.1", "1.1", 2), criterion(3, 2, "W1.1.1", "1.1.1", 3),
    criterion(4, null, "A1", "1", 1, 2)],
  courses: [],
});
const values = { department: "MED", job: "CUR", criterion: "WFME::W1", level: "SP", title: "ระเบียบปฏิบัติระบบเอกสารคุณภาพ", description: "", effectiveDate: "2026-10-26" };

test("the code follows หน่วยงาน-งาน-เกณฑ์-ระดับ_ชื่อ_วันที่อนุมัติ พ.ศ.", () => {
  assert.equal(previewDocumentCode(values, catalog), "MED-CUR-WFME1-SP_ระเบียบปฏิบัติระบบเอกสารคุณภาพ_2569-10-26");
  assert.equal(buddhistDate("2026-01-05"), "2569-01-05");
});

test("main and sub criteria from every framework can be chosen", () => {
  const options = catalog.criterionChoices.flatMap(group => group.options);
  assert.deepEqual(options.map(option => option.code), ["WFME1", "WFME1.1", "WFME1.1.1", "AUN-QA1"]);
  assert.equal(previewDocumentCode({ ...values, criterion: "WFME::W1.1.1" }, catalog), "MED-CUR-WFME1.1.1-SP_ระเบียบปฏิบัติระบบเอกสารคุณภาพ_2569-10-26");
  assert.deepEqual(parseCriterionChoice("AUN-QA::A1"), { framework: "AUN-QA", code: "A1" });
  assert.equal(parseCriterionChoice("A1"), null);
});

test("every classification part is optional and skipped when empty", () => {
  const code = overrides => previewDocumentCode({ ...values, ...overrides }, catalog);
  assert.equal(code({ criterion: undefined }), "MED-CUR-SP_ระเบียบปฏิบัติระบบเอกสารคุณภาพ_2569-10-26");
  assert.equal(code({ level: undefined }), "MED-CUR-WFME1_ระเบียบปฏิบัติระบบเอกสารคุณภาพ_2569-10-26");
  assert.equal(code({ job: undefined }), "MED-WFME1-SP_ระเบียบปฏิบัติระบบเอกสารคุณภาพ_2569-10-26");
  assert.equal(code({ department: undefined, job: undefined, criterion: undefined, level: undefined }), "ระเบียบปฏิบัติระบบเอกสารคุณภาพ_2569-10-26");
  assert.equal(code({ department: undefined, job: undefined }), "WFME1-SP_ระเบียบปฏิบัติระบบเอกสารคุณภาพ_2569-10-26");
  assert.equal(code({ department: "OFF", job: "CUR" }), "OFF-WFME1-SP_ระเบียบปฏิบัติระบบเอกสารคุณภาพ_2569-10-26", "jobs only apply under their department");
});

test("jobs without a department are offered everywhere, even with no department", () => {
  assert.deepEqual(jobOptionsFor(catalog, "MED").map(item => item.value), ["CUR", "QAS"]);
  assert.deepEqual(jobOptionsFor(catalog, "OFF").map(item => item.value), ["QAS"]);
  assert.deepEqual(jobOptionsFor(catalog, undefined).map(item => item.value), ["QAS"]);
  const code = overrides => previewDocumentCode({ ...values, ...overrides }, catalog);
  assert.equal(code({ department: "OFF", job: "QAS" }), "OFF-QAS-WFME1-SP_ระเบียบปฏิบัติระบบเอกสารคุณภาพ_2569-10-26");
  assert.equal(code({ department: undefined, job: "QAS" }), "QAS-WFME1-SP_ระเบียบปฏิบัติระบบเอกสารคุณภาพ_2569-10-26");
  assert.equal(code({ department: undefined, job: "CUR" }), "WFME1-SP_ระเบียบปฏิบัติระบบเอกสารคุณภาพ_2569-10-26", "a department's job needs its department");
});

test("the live preview shows chosen parts before the title or date is filled in", () => {
  assert.deepEqual(documentCodeParts({ department: "MED", title: "", description: "" }, catalog), { head: "MED", title: null, date: null });
  assert.deepEqual(documentCodeParts({ ...values, title: "" }, catalog), { head: "MED-CUR-WFME1-SP", title: null, date: "2569-10-26" });
  assert.deepEqual(documentCodeParts({ title: "", description: "" }, catalog), { head: "", title: null, date: null });
});

test("title and approval date are required before a code exists", () => {
  assert.equal(previewDocumentCode({ ...values, title: "  " }, catalog), null);
  assert.equal(previewDocumentCode({ ...values, effectiveDate: "2026-02-30" }, catalog), null);
});

test("titles are validated for use in file names", () => {
  assert.equal(normalizeQualityTitle("  ระเบียบ   ปฏิบัติ  "), "ระเบียบ ปฏิบัติ");
  for (const bad of ["a/b", "a\b", "a:b", "a*b", "a?b", "a\"b", "a<b", "a>b", "a|b", ".hidden", "ends."]) assert.ok(qualityTitleError(bad), bad);
  assert.ok(qualityTitleError(""));
  assert.ok(qualityTitleError("ก".repeat(201)));
  assert.equal(qualityTitleError("ระเบียบปฏิบัติ (ฉบับปรับปรุง) 2569"), null);
  assert.equal(buildQualityDocumentCode({ title: "ชื่อ", date: "2026-10-26", job: "CUR" }), "CUR_ชื่อ_2569-10-26", "the builder keeps a job without a department; the catalog decides which jobs are valid");
});

test("drafts restore the new fields and drop unknown selections", () => {
  const restored = readDocumentDraft(JSON.stringify({ values: { ...values, curriculum: "M.D.", courseId: "1" }, hadAttachment: true }), catalog);
  assert.deepEqual({ ...restored.values }, { documentMode: "new", documentId: undefined, codeMode: "auto", customCode: "", ...values });
  assert.equal(restored.hadAttachment, true);
  const invalid = readDocumentDraft(JSON.stringify({ values: { ...values, department: "OFF", job: "CUR", criterion: "W1", level: "XX", effectiveDate: "2030-02-30" } }), catalog);
  assert.equal(invalid.values.job, undefined);
  assert.equal(invalid.values.criterion, undefined);
  assert.equal(invalid.values.level, undefined);
  assert.equal(invalid.values.effectiveDate, undefined);
});

test("a new document may keep its old code instead of the generated one", () => {
  const manual = { ...values, codeMode: "manual", customCode: "  EDU-CUR-M.D.-SP-001 " };
  assert.equal(previewDocumentCode(manual, catalog), "EDU-CUR-M.D.-SP-001", "spaces are trimmed");
  assert.equal(previewDocumentCode({ ...manual, customCode: "" }, catalog), null, "an empty custom code gives no code");
  assert.equal(previewDocumentCode({ ...manual, title: "" }, catalog), null, "title and date are still required");
  assert.equal(previewDocumentCode({ ...manual, documentMode: "revision" }, catalog),
    "MED-CUR-WFME1-SP_ระเบียบปฏิบัติระบบเอกสารคุณภาพ_2569-10-26", "a new revision always uses the generated code");
});

test("custom codes are validated like file names", () => {
  assert.equal(normalizeManualCode("  A   B	C "), "A B C");
  assert.equal(normalizeManualCode(42), "");
  assert.equal(manualCodeError("EDU-CUR-M.D.-SP-001"), null);
  assert.match(manualCodeError(""), /กรุณาระบุ/);
  assert.match(manualCodeError("A".repeat(MANUAL_CODE_MAX + 1)), /ไม่เกิน/);
  for (const bad of ["A/B", String.raw`A\B`, "A:B", "A*B", "A?B", 'A"B', "A<B", "A>B", "A|B"]) assert.ok(manualCodeError(bad), bad);
  assert.ok(manualCodeError(".hidden"));
  assert.ok(manualCodeError("end."));
});

test("drafts keep the custom-code mode only for new documents", () => {
  const draft = mode => readDocumentDraft(JSON.stringify({ values: { ...values, documentMode: mode, codeMode: "manual", customCode: "OLD-001" } }), catalog).values;
  assert.equal(draft("new").codeMode, "manual");
  assert.equal(draft("new").customCode, "OLD-001");
  assert.equal(draft("revision").codeMode, "auto");
  assert.equal(readDocumentDraft("not json", catalog), null);
  assert.equal(readDocumentDraft(JSON.stringify({ nope: 1 }), catalog), null);
});
