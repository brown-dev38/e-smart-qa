import type { Prisma } from "@prisma/client";
import type { DocumentSaveResult } from "@/types/quality-document";
import { prisma } from "./prisma";
import { ActionError } from "./current-actor";
import {
  buildQualityDocumentCode, criterionCodeLabel, manualCodeError, normalizeManualCode, normalizeQualityTitle, parseCriterionChoice,
  QUALITY_CODE_MAX, qualityTitleError,
} from "./quality-document-code";
import { effectiveDateError } from "./quality-effective-date";

/** Rejections that belong to the title field, so the form can mark it. */
export class QualityTitleError extends ActionError {}
/** Rejections that belong to the customCode field, so the form can mark it. */
export class QualityCodeError extends ActionError {}

export function documentField(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** Registry classification applied when a revision becomes effective. */
export type QualityRegistrySnapshot = {
  departmentId: number | null;
  subDepartmentId: number | null;
  programId: number | null;
  levelId: number | null;
  criterionId: number | null;
};

export function readRegistrySnapshot(value: Prisma.JsonValue | null): QualityRegistrySnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const id = (key: string) => {
    const entry = (value as Record<string, unknown>)[key];
    return typeof entry === "number" && Number.isSafeInteger(entry) && entry > 0 ? entry : null;
  };
  return { departmentId: id("departmentId"), subDepartmentId: id("subDepartmentId"), programId: id("programId"),
    levelId: id("levelId"), criterionId: id("criterionId") };
}

/**
 * Every part is optional: หน่วยงาน → ชื่องาน → เกณฑ์ (หลักหรือย่อย) → ระดับเอกสาร.
 * The program is derived from the criterion's framework (WFME → M.D., AUN-QA → B.PMD.).
 */
export async function resolveQualityClassification(form: FormData, db: Prisma.TransactionClient = prisma) {
  const departmentCode = documentField(form, "department").toUpperCase();
  const jobCode = documentField(form, "job").toUpperCase();
  const levelCode = documentField(form, "level").toUpperCase();
  const criterionValue = documentField(form, "criterion");
  const choice = criterionValue ? parseCriterionChoice(criterionValue) : null;
  if (criterionValue && !choice) throw new ActionError("กรุณาเลือกเกณฑ์จากรายการ");

  const department = departmentCode ? await db.docs_departments.findUnique({ where: { code: departmentCode } }) : null;
  if (departmentCode && !department?.is_active) throw new ActionError("ไม่พบหน่วยงานที่เลือก หรือถูกปิดใช้งานแล้ว");
  // The department's own job wins; a shared job (no department) is valid with any department or none.
  const subDepartment = !jobCode ? null : (department?.has_sub_department
    ? await db.docs_sub_departments.findFirst({ where: { department_id: department.id, code: jobCode } })
    : null) ?? await db.docs_sub_departments.findFirst({ where: { department_id: null, code: jobCode } });
  if (jobCode && !subDepartment?.is_active) throw new ActionError("ไม่พบชื่องานที่เลือก หรือถูกปิดใช้งานแล้ว");

  const framework = choice ? await db.docs_accreditation_frameworks.findUnique({ where: { code: choice.framework } }) : null;
  if (choice && !framework?.is_active) throw new ActionError("ไม่พบกรอบเกณฑ์ที่เลือก หรือถูกปิดใช้งานแล้ว");
  const criterion = choice && framework ? await db.docs_qa_criteria.findUnique({
    where: { framework_id_code: { framework_id: framework.id, code: choice.code } },
  }) : null;
  if (choice && !criterion?.is_active) throw new ActionError("ไม่พบเกณฑ์ที่เลือก หรือถูกปิดใช้งานแล้ว");
  const program = framework ? await db.docs_programs.findFirst({
    where: { framework_id: framework.id, is_active: true }, orderBy: { id: "asc" },
  }) : null;

  const level = levelCode ? await db.docs_document_levels.findUnique({ where: { code: levelCode } }) : null;
  if (levelCode && !level?.is_active) throw new ActionError("ไม่พบระดับเอกสารที่เลือก หรือถูกปิดใช้งานแล้ว");

  const snapshot: QualityRegistrySnapshot = {
    departmentId: department?.id ?? null, subDepartmentId: subDepartment?.id ?? null, programId: program?.id ?? null,
    levelId: level?.id ?? null, criterionId: criterion?.id ?? null,
  };
  return {
    snapshot,
    codeParts: {
      department: department?.code ?? null,
      job: subDepartment?.code ?? null,
      criterion: criterion && framework ? criterionCodeLabel(framework.code, criterion.section_number) : null,
      level: level?.code ?? null,
    },
  };
}

/** Validates title and date, then builds or validates the document code. */
export async function qualityDocumentCode(form: FormData, db: Prisma.TransactionClient = prisma) {
  const title = normalizeQualityTitle(form.get("title"));
  const titleError = qualityTitleError(title);
  if (titleError) throw new QualityTitleError(titleError);
  const date = documentField(form, "effectiveDate");
  const dateError = effectiveDateError(date);
  if (dateError) throw new ActionError(dateError.replace("วันที่มีผลใช้บังคับ", "วันที่อนุมัติ"));
  const manualCode = documentField(form, "codeMode") === "manual" && !documentField(form, "documentId");
  let customCode = "";
  if (manualCode) {
    customCode = normalizeManualCode(form.get("customCode"));
    const codeError = manualCodeError(customCode);
    if (codeError) throw new QualityCodeError(codeError);
  }
  const classification = await resolveQualityClassification(form, db);
  const code = manualCode ? customCode : buildQualityDocumentCode({ ...classification.codeParts, title, date });
  if (!manualCode && code.length > QUALITY_CODE_MAX) throw new QualityTitleError(`รหัสเอกสารยาวเกิน ${QUALITY_CODE_MAX} ตัวอักษร กรุณาย่อชื่อเอกสาร`);
  return { ...classification, title, date, code, manualCode };
}

/**
 * Serialises title checks across requests; ordinary row locks cannot cover a
 * title that does not exist yet. Call inside an interactive transaction.
 */
export async function lockQualityNames(tx: Prisma.TransactionClient) {
  const [row] = await tx.$queryRaw<{ locked: bigint | number | null }[]>`SELECT GET_LOCK('e_smart_qa_document_names', 10) AS locked`;
  if (Number(row?.locked) !== 1) throw new ActionError("ระบบกำลังบันทึกเอกสารอื่น กรุณาลองใหม่อีกครั้ง");
}

export async function unlockQualityNames(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT RELEASE_LOCK('e_smart_qa_document_names')`;
}

/** Titles are unique across documents still in use; codes are unique forever. */
export async function assertQualityNameAvailable(tx: Prisma.TransactionClient, title: string, code: string | null, documentId?: bigint, manualCode = false) {
  const others = documentId ? { NOT: { id: documentId } } : {};
  const sameTitle = await tx.docs_qa_documents.findFirst({
    where: { ...others, deleted_at: null, status: { not: "ARCHIVED" }, OR: [
      { title }, { revisions: { some: { title, status: { in: ["DRAFT", "PENDING", "APPROVED"] } } } },
    ] },
    select: { document_code: true },
  });
  if (sameTitle) throw new QualityTitleError(`ชื่อเอกสารนี้ซ้ำกับเอกสาร ${sameTitle.document_code} กรุณาตั้งชื่อใหม่`);
  if (!code) return;
  const sameCode = await tx.docs_qa_documents.findFirst({ where: { ...others, document_code: code }, select: { id: true } })
    ?? await tx.docs_qa_document_revisions.findFirst({
      where: { document_code: code, ...(documentId ? { document_id: { not: documentId } } : {}) }, select: { id: true },
    });
  if (sameCode) {
    if (manualCode) throw new QualityCodeError("รหัสเอกสารนี้มีในระบบแล้ว กรุณากำหนดรหัสเอกสารใหม่");
    throw new QualityTitleError("รหัสเอกสารนี้มีในระบบแล้ว กรุณาตั้งชื่อเอกสารใหม่");
  }
}

/** Maps a save failure to the message (and field) shown on the form. */
export function qualitySaveFailure(error: unknown, scope: string): Extract<DocumentSaveResult, { ok: false }> {
  if (error instanceof QualityTitleError) return { ok: false, error: error.message, field: "title" };
  if (error instanceof QualityCodeError) return { ok: false, error: error.message, field: "customCode" };
  if (error instanceof ActionError) return { ok: false, error: error.message };
  if ((error as { code?: string }).code === "P2002") {
    return { ok: false, error: "รหัสเอกสารนี้มีในระบบแล้ว กรุณาตั้งชื่อเอกสารใหม่", field: "title" };
  }
  if (error instanceof Error && /ไฟล์|รองรับเฉพาะ/.test(error.message)) return { ok: false, error: error.message };
  console.error(`[${scope}] Unexpected save failure`, error);
  return { ok: false, error: "บันทึกเอกสารไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" };
}
