import type { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { prisma } from "./prisma";
import { ActionError, currentActor } from "./current-actor";
import { workflowId } from "./quality-document-workflow";
import { activateQualityPublication } from "./quality-document-publication";
import { qualityFilePath, removeQualityFile, snapshotQualityFile, storeQualityFile } from "./quality-document-files";
import { correctionRecord, type CorrectionRecord } from "./quality-document-correction-history";
import { writeAudit } from "./audit-log";
import { criterionCodeLabel, normalizeQualityTitle, qualityTitleError } from "./quality-document-code";
import { effectiveDateError } from "./quality-effective-date";
import { assertQualityNameAvailable, lockQualityNames, QualityTitleError, unlockQualityNames } from "./quality-document-number";

function parseOptionalIntId(raw: FormDataEntryValue | null, label: string): number | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  if (!/^[1-9]\d{0,9}$/.test(value)) throw new ActionError(`${label}ไม่ถูกต้อง`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed > 2_147_483_647) throw new ActionError(`${label}ไม่ถูกต้อง`);
  return parsed;
}

export async function correctQualityRevision(form: FormData, userId: string) {
  let attachment: Awaited<ReturnType<typeof storeQualityFile>> = null;
  let snapshot: Awaited<ReturnType<typeof snapshotQualityFile>> | null = null;
  try {
    const actor = await currentActor(userId);
    const id = workflowId(String(form.get("revisionId") ?? ""));
    const lock = String(form.get("lockVersion") ?? "");
    const lockVersion = Number(lock);
    const title = normalizeQualityTitle(form.get("title"));
    const effectiveDateInput = String(form.get("effectiveDate") ?? "").trim();
    const hasLevel = form.has("levelId");
    const hasCriterion = form.has("criterionId");
    const nextLevelIdInput = hasLevel ? parseOptionalIntId(form.get("levelId"), "ระดับเอกสาร") : undefined;
    const nextCriterionIdInput = hasCriterion ? parseOptionalIntId(form.get("criterionId"), "เกณฑ์") : undefined;
    const reason = String(form.get("reason") ?? "").trim();
    if (!/^\d+$/.test(lock) || !Number.isSafeInteger(lockVersion)) throw new ActionError("ข้อมูลฉบับเอกสารไม่ถูกต้อง");
    const titleError = qualityTitleError(title);
    if (titleError) throw new QualityTitleError(titleError);
    if (effectiveDateInput) {
      const dateError = effectiveDateError(effectiveDateInput);
      if (dateError) throw new ActionError(dateError);
    }
    if (!reason || reason.length > 2000) throw new ActionError("กรุณาระบุเหตุผลการแก้ไขไม่เกิน 2,000 ตัวอักษร");
    const target = await prisma.docs_qa_document_revisions.findUnique({ where: { id }, include: { document: true } });
    if (!target || (!actor.admin && target.document.created_by !== actor.id)) throw new ActionError("ไม่มีสิทธิ์แก้ไขเอกสารนี้");
    const entry = form.get("file");
    if (entry instanceof File && entry.size === 0) throw new ActionError("ไฟล์แนบต้องไม่ว่าง");
    attachment = await storeQualityFile(entry);
    const file = attachment;
    return await prisma.$transaction(async tx => {
      await lockQualityNames(tx);
      try { return await correct(tx); }
      finally { await unlockQualityNames(tx); }
    }, { isolationLevel: "ReadCommitted", timeout: 15000 });
    async function correct(tx: Prisma.TransactionClient) {
      await tx.$queryRaw`SELECT id FROM docs_qa_documents WHERE id = ${target!.document_id} FOR UPDATE`;
      const current = await currentActor(userId, tx);
      const row = await tx.docs_qa_documents.findUniqueOrThrow({ where: { id: target!.document_id } });
      if (!current.admin && row.created_by !== current.id) throw new ActionError("ไม่มีสิทธิ์แก้ไขเอกสารนี้");
      if (row.deleted_at || row.status === "ARCHIVED") throw new ActionError("เอกสารนี้ถูกลบหรือยกเลิกใช้แล้ว");
      const document = await activateQualityPublication(tx, row);
      const revision = await tx.docs_qa_document_revisions.findUniqueOrThrow({ where: { id } });
      if (revision.lock_version !== lockVersion) throw new ActionError("ข้อมูลมีการเปลี่ยนแปลงแล้ว กรุณาโหลดรายละเอียดใหม่");
      if (revision.status !== "DRAFT" && revision.status !== "APPROVED") throw new ActionError("แก้ไขได้เฉพาะฉบับร่างหรือฉบับอนุมัติที่ยังไม่ยกเลิกใช้ ระหว่างรอตรวจต้องส่งกลับแก้ไขก่อน");
      const previousDate = revision.effective_date?.toISOString().slice(0, 10) ?? "";
      // An empty or missing date keeps the current one (as the form says), like a missing level or criterion.
      // A correction never removes an approval date: an approved revision without one would be invalid.
      const dateChanged = effectiveDateInput !== "" && effectiveDateInput !== previousDate;
      const nextLevelId = hasLevel ? (nextLevelIdInput ?? null) : document.document_level_id;
      const nextCriterionId = hasCriterion ? (nextCriterionIdInput ?? null) : document.criterion_id;
      const levelChanged = hasLevel && nextLevelId !== document.document_level_id;
      const criterionChanged = hasCriterion && nextCriterionId !== document.criterion_id;
      if (title === revision.title && !file && !dateChanged && !levelChanged && !criterionChanged) {
        throw new ActionError("ยังไม่มีการเปลี่ยนแปลงข้อมูลเอกสาร");
      }
      const [prevLevel, nextLevel, prevCriterion, nextCriterion] = await Promise.all([
        levelChanged && document.document_level_id
          ? tx.docs_document_levels.findUnique({ where: { id: document.document_level_id }, select: { code: true, name_th: true } })
          : Promise.resolve(null),
        levelChanged && nextLevelId
          ? tx.docs_document_levels.findUnique({ where: { id: nextLevelId }, select: { id: true, code: true, name_th: true, is_active: true } })
          : Promise.resolve(null),
        criterionChanged && document.criterion_id
          ? tx.docs_qa_criteria.findUnique({ where: { id: document.criterion_id }, select: { section_number: true, title_th: true, framework: { select: { code: true } } } })
          : Promise.resolve(null),
        criterionChanged && nextCriterionId
          ? tx.docs_qa_criteria.findUnique({ where: { id: nextCriterionId }, select: { id: true, framework_id: true, section_number: true, title_th: true, is_active: true, framework: { select: { code: true } } } })
          : Promise.resolve(null),
      ]);
      if (levelChanged && nextLevelId && (!nextLevel || !nextLevel.is_active)) {
        throw new ActionError("ไม่พบระดับเอกสารที่เลือก หรือถูกปิดใช้งานแล้ว");
      }
      if (criterionChanged && nextCriterionId && (!nextCriterion || !nextCriterion.is_active)) {
        throw new ActionError("ไม่พบเกณฑ์ที่เลือก หรือถูกปิดใช้งานแล้ว");
      }
      const nextProgram = criterionChanged
        ? (nextCriterion
          ? await tx.docs_programs.findFirst({ where: { framework_id: nextCriterion.framework_id, is_active: true }, orderBy: { id: "asc" }, select: { id: true } })
          : null)
        : undefined;
      const prevLevelLabel = prevLevel ? `${prevLevel.name_th} (${prevLevel.code})` : (document.document_level_id ? null : "ไม่ระบุ");
      const nextLevelLabel = nextLevel ? `${nextLevel.name_th} (${nextLevel.code})` : (nextLevelId ? null : "ไม่ระบุ");
      const prevCriterionLabel = prevCriterion ? `${criterionCodeLabel(prevCriterion.framework.code, prevCriterion.section_number)} — ${prevCriterion.title_th}` : (document.criterion_id ? null : "ไม่ระบุ");
      const nextCriterionLabel = nextCriterion ? `${criterionCodeLabel(nextCriterion.framework.code, nextCriterion.section_number)} — ${nextCriterion.title_th}` : (nextCriterionId ? null : "ไม่ระบุ");
      // The document code stays as approved; only the title must remain unique.
      if (title !== revision.title) await assertQualityNameAvailable(tx, title, null, document.id);
      // Keep a private independent copy: later draft saves may remove their old file.
      snapshot = revision.file_path ? await snapshotQualityFile(revision.file_path) : null;
      const nextPath = file?.file_path ?? revision.file_path;
      const nextHash = file
        ? createHash("sha256").update(await readFile(qualityFilePath(file.file_path))).digest("hex")
        : snapshot?.file_sha256 ?? null;
      const nextEffectiveDate = dateChanged
        ? (effectiveDateInput ? new Date(`${effectiveDateInput}T00:00:00Z`) : null)
        : undefined;
      const record: CorrectionRecord = {
        kind: "REVISION_CORRECTION", revisionId: String(id), version: revision.version_label, reason,
        before: { title: revision.title, description: revision.description,
          effective_date: previousDate || null,
          ...(levelChanged ? { level_id: document.document_level_id, level_label: prevLevelLabel } : {}),
          ...(criterionChanged ? { criterion_id: document.criterion_id, criterion_label: prevCriterionLabel } : {}),
          file_path: snapshot?.file_path ?? null, file_name: revision.file_name, file_sha256: snapshot?.file_sha256 ?? null },
        after: { title, description: revision.description,
          effective_date: dateChanged ? effectiveDateInput : previousDate || null,
          ...(levelChanged ? { level_id: nextLevelId, level_label: nextLevelLabel } : {}),
          ...(criterionChanged ? { criterion_id: nextCriterionId, criterion_label: nextCriterionLabel } : {}),
          file_path: nextPath,
          file_name: file?.file_name ?? revision.file_name, file_sha256: nextHash },
      };
      await tx.docs_qa_document_revisions.update({ where: { id }, data: {
        title,
        ...(dateChanged ? { effective_date: nextEffectiveDate } : {}),
        ...(file ?? {}),
        lock_version: { increment: 1 },
      } });
      if (document.current_version === null || document.current_version === revision.version_label) {
        await tx.docs_qa_documents.update({ where: { id: document.id }, data: {
          title,
          ...(dateChanged ? { effective_date: nextEffectiveDate } : {}),
          ...(levelChanged ? { document_level_id: nextLevelId } : {}),
          ...(criterionChanged ? { criterion_id: nextCriterionId, program_id: nextProgram?.id ?? null } : {}),
          ...(file ? { file_name: file.file_name, file_mime_type: file.file_mime_type, file_size_bytes: file.file_size_bytes } : {}),
          registry_version: { increment: 1 },
        } });
      }
      await tx.docs_qa_review_events.create({ data: {
        revision_id: id, action: "CORRECT", actor_id: current.id, actor_name: current.name, comment: reason,
      } });
      await writeAudit(tx, current, { action: "UPDATE", entityType: "QUALITY_DOCUMENT",
        entityId: String(document.id), entityLabel: document.document_code,
        summary: `แก้ไขข้อมูลฉบับเดิม ${revision.version_label}: ${title}`, details: { ...record },
      });
      return { ok: true as const };
    }
  } catch (error) {
    if (attachment) await removeQualityFile(attachment.file_path);
    const retained = snapshot as Awaited<ReturnType<typeof snapshotQualityFile>> | null;
    if (retained) await removeQualityFile(retained.file_path);
    if (error instanceof ActionError || (error instanceof Error && /ไฟล์|รองรับเฉพาะ/.test(error.message))) throw new ActionError(error.message);
    throw error;
  }
}

export async function qualityCorrectionOriginal(correctionId: string, userId: string) {
  const actor = await currentActor(userId);
  const log = await prisma.audit_logs.findUnique({ where: { id: workflowId(correctionId) } });
  const record = log?.entity_type === "QUALITY_DOCUMENT" && log.action === "UPDATE" && log.outcome === "SUCCESS" ? correctionRecord(log.details) : null;
  if (!log?.entity_id || !record) throw new ActionError("ไม่พบประวัติการแก้ไข");
  const document = await prisma.docs_qa_documents.findUnique({ where: { id: workflowId(log.entity_id) } });
  if (!document || (!actor.admin && (document.created_by !== actor.id || !!document.deleted_at))) throw new ActionError("ไม่มีสิทธิ์ดูไฟล์ก่อนแก้ไข");
  if (!record.before.file_path || !record.before.file_sha256) throw new ActionError("ไม่มีไฟล์ก่อนแก้ไข");
  return { file_path: record.before.file_path, file_sha256: record.before.file_sha256, name: record.before.file_name || "document" };
}
