import { prisma } from "./prisma";
import { storeQualityFile, removeQualityFile } from "./quality-document-files";
import { qualityActor } from "./quality-document-workflow";
import { writeAudit } from "./audit-log";
import type { DocumentSaveResult } from "@/types/quality-document";
import {
  assertQualityNameAvailable, documentField as field, lockQualityNames, qualityDocumentCode, qualitySaveFailure, unlockQualityNames,
} from "./quality-document-number";
import { activateQualityPublication } from "./quality-document-publication";
import { saveScheduledQualityRevision } from "./quality-document-schedule";
import { ActionError } from "./current-actor";
import { QUALITY_AUTHOR_REQUIRED } from "./quality-permissions";

export async function saveQualityDocument(formData: FormData, userId: string): Promise<DocumentSaveResult> {
  if (!(await qualityActor(userId)).canAddDocuments) return { ok: false, error: QUALITY_AUTHOR_REQUIRED };
  if (formData.has("documentId")) return saveScheduledQualityRevision(formData, userId);
  const description = field(formData, "description");
  if (description.length > 2000) return { ok: false, error: "คำอธิบายต้องไม่เกิน 2,000 ตัวอักษร" };

  let fileData: Awaited<ReturnType<typeof storeQualityFile>> = null;
  try {
    // Validate before storing the upload so a rejected title leaves no file behind.
    await qualityDocumentCode(formData);
    fileData = await storeQualityFile(formData.get("file"));
    if (!fileData) throw new ActionError("กรุณาแนบไฟล์เอกสาร");
    const attachment = fileData;
    const saved = await prisma.$transaction(async tx => {
      await lockQualityNames(tx);
      try {
        const actor = await qualityActor(userId, tx);
        const { snapshot, title, date, code, manualCode } = await qualityDocumentCode(formData, tx);
        await assertQualityNameAvailable(tx, title, code, undefined, manualCode);
        const expected = field(formData, "expectedDocumentCode");
        if (expected && expected !== code) throw new ActionError("ข้อมูลหมวดหมู่เปลี่ยนแล้ว กรุณาตรวจรหัสเอกสารอีกครั้ง");
        const created = await tx.docs_qa_documents.create({
          data: {
            document_code: code, sequence_no: null, title, description: description || null,
            department_id: snapshot.departmentId, sub_department_id: snapshot.subDepartmentId, program_id: snapshot.programId,
            document_level_id: snapshot.levelId, criterion_id: snapshot.criterionId, course_id: null,
            current_version: null, status: "DRAFT", created_by: userId,
            revisions: { create: {
              version_label: "000", status: "DRAFT", open_slot: 1, auto_publish: true, revision_number: 0,
              effective_date: new Date(`${date}T00:00:00Z`), document_code: code,
              title, description: description || null, uploaded_by: userId, ...attachment,
              events: { create: { action: "CREATE", actor_id: actor.id, actor_name: actor.name, comment: `วันที่อนุมัติ ${date}` } },
            } },
          },
        });
        await writeAudit(tx, actor, {
          action: "CREATE", entityType: "QUALITY_DOCUMENT", entityId: String(created.id), entityLabel: code,
          summary: `เพิ่มเอกสารคุณภาพ: ${title}`, details: { title, version: "000", effectiveDate: date, automatic: !manualCode, ...(manualCode ? { manualCode: true } : {}) },
        });
        const published = await activateQualityPublication(tx, created);
        return { documentCode: code, documentId: String(created.id), status: published.status, effectiveDate: date };
      } finally {
        await unlockQualityNames(tx);
      }
    }, { isolationLevel: "ReadCommitted" });
    return { ok: true, ...saved };
  } catch (error) {
    if (fileData) await removeQualityFile(fileData.file_path);
    return qualitySaveFailure(error, "quality-document-save");
  }
}
