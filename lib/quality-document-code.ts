// Shared by the browser form and the server so the previewed code is exactly
// the code that gets stored.
//
//   <หน่วยงาน>-<งาน>-<กรอบ+ข้อเกณฑ์>-<ระดับ>_<ชื่อเอกสาร>_<ปี พ.ศ.-เดือน-วัน>
//   MED-CUR-WFME1-SP_ระเบียบปฏิบัติระบบเอกสารคุณภาพ_2569-10-26
//
// Every classification part is optional; empty parts are skipped.

export const QUALITY_TITLE_MAX = 200;
export const QUALITY_CODE_MAX = 400;
export const MANUAL_CODE_MAX = 100;
const BUDDHIST_OFFSET = 543;
const FILE_NAME_FORBIDDEN = /[\\/:*?"<>|\u0000-\u001f\u007f]/;

export type QualityCodeParts = {
  department?: string | null;
  job?: string | null;
  criterion?: string | null;
  level?: string | null;
  title: string;
  date: string;
};

export function normalizeQualityTitle(value: unknown): string {
  return typeof value === "string" ? value.normalize("NFC").replace(/\s+/g, " ").trim() : "";
}

/** The title becomes part of the code and of downloaded file names. */
export function qualityTitleError(title: string): string | null {
  if (!title) return "กรุณาระบุชื่อเอกสาร";
  if (title.length > QUALITY_TITLE_MAX) return `ชื่อเอกสารต้องไม่เกิน ${QUALITY_TITLE_MAX} ตัวอักษร`;
  if (FILE_NAME_FORBIDDEN.test(title)) return "ชื่อเอกสารใช้อักขระ \\ / : * ? \" < > | ไม่ได้ เพราะใช้เป็นชื่อไฟล์";
  if (title.startsWith(".") || title.endsWith(".")) return "ชื่อเอกสารต้องไม่ขึ้นต้นหรือลงท้ายด้วยจุด";
  return null;
}

export function normalizeManualCode(value: unknown): string {
  return typeof value === "string" ? value.normalize("NFC").replace(/\s+/g, " ").trim() : "";
}

export function manualCodeError(code: string): string | null {
  if (!code) return "กรุณาระบุรหัสเอกสาร";
  if (code.length > MANUAL_CODE_MAX) return `รหัสเอกสารต้องไม่เกิน ${MANUAL_CODE_MAX} ตัวอักษร`;
  if (FILE_NAME_FORBIDDEN.test(code)) return "รหัสเอกสารใช้อักขระ \\ / : * ? \" < > | ไม่ได้";
  if (code.startsWith(".") || code.endsWith(".")) return "รหัสเอกสารต้องไม่ขึ้นต้นหรือลงท้ายด้วยจุด";
  return null;
}

/** 2026-10-26 → 2569-10-26 */
export function buddhistDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${Number(year) + BUDDHIST_OFFSET}-${month}-${day}`;
}

export function buddhistYear(gregorianYear: number): number {
  return gregorianYear + BUDDHIST_OFFSET;
}

export function gregorianYear(buddhistYearValue: number): number {
  return buddhistYearValue - BUDDHIST_OFFSET;
}

/** WFME + 1.1.1 → WFME1.1.1 */
export function criterionCodeLabel(frameworkCode: string, sectionNumber: string): string {
  return `${frameworkCode}${sectionNumber}`;
}

/** Form value for a criterion: criterion codes are unique only inside a framework. */
export function criterionChoiceValue(frameworkCode: string, criterionCode: string): string {
  return `${frameworkCode}::${criterionCode}`;
}

export function parseCriterionChoice(value: unknown): { framework: string; code: string } | null {
  if (typeof value !== "string") return null;
  const [framework, code, extra] = value.split("::");
  return framework && code && extra === undefined ? { framework, code } : null;
}

/** The classification part: หน่วยงาน-งาน-เกณฑ์-ระดับ, skipping what is not chosen. */
export function buildQualityCodeHead(parts: Omit<QualityCodeParts, "title" | "date">): string {
  return [parts.department, parts.job, parts.criterion, parts.level]
    .filter((part): part is string => !!part).join("-");
}

export function buildQualityDocumentCode(parts: QualityCodeParts): string {
  return [buildQualityCodeHead(parts), parts.title, buddhistDate(parts.date)].filter(Boolean).join("_");
}
