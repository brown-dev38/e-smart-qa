import type { Prisma, docs_qa_documents } from "@prisma/client";
import { prisma } from "./prisma";
import { revisionFileUrl } from "./quality-document-files";
import { writeAudit } from "./audit-log";
import { qualityToday } from "./quality-effective-date";
import { readRegistrySnapshot } from "./quality-document-number";
export { qualityToday } from "./quality-effective-date";


export function nextQualityRevision(lastApproved: number | null): number {
  return lastApproved === null ? 0 : lastApproved + 1;
}

// Call while holding the document row lock. Approved future revisions do not
// replace the current file until their effective date in Asia/Bangkok.
export async function activateQualityPublication(tx: Prisma.TransactionClient, doc: docs_qa_documents) {
  if (doc.deleted_at || doc.status === "ARCHIVED") return doc;
  const today = new Date(`${qualityToday()}T00:00:00Z`);
  const due = await tx.docs_qa_document_revisions.findFirst({
    where: { document_id: doc.id, OR: [
      { status: "APPROVED", OR: [{ effective_date: { lte: today } }, { effective_date: null }] },
      { status: "DRAFT", auto_publish: true, effective_date: { lte: today }, file_path: { not: null } },
    ] }, orderBy: { revision_number: "desc" },
  });
  if (!due || due.version_label === doc.current_version) return doc;
  const now = new Date();
  if (due.status === "DRAFT") {
    await tx.docs_qa_document_revisions.update({ where: { id: due.id }, data: {
      status: "APPROVED", open_slot: null, approved_by: "SYSTEM", approved_name: "ระบบ", approved_at: now,
      lock_version: { increment: 1 },
    } });
  }
  await tx.docs_qa_document_revisions.updateMany({
    where: { document_id: doc.id, status: "APPROVED", revision_number: { lt: due.revision_number ?? 0 } },
    data: { status: "SUPERSEDED", superseded_at: now, superseded_by_version: due.version_label },
  });
  // A revision issued under a new code carries the code and classification the
  // registry adopts from now on; the registry id keeps old and new codes linked.
  const snapshot = readRegistrySnapshot(due.registry_snapshot);
  const updated = await tx.docs_qa_documents.update({ where: { id: doc.id }, data: {
    ...(due.document_code ? { document_code: due.document_code } : {}),
    ...(snapshot ? {
      department_id: snapshot.departmentId, sub_department_id: snapshot.subDepartmentId, program_id: snapshot.programId,
      document_level_id: snapshot.levelId, criterion_id: snapshot.criterionId, course_id: null, sequence_no: null,
    } : {}),
    title: due.title, description: due.description, current_version: due.version_label,
    status: "PUBLISHED", effective_date: due.effective_date,
    approved_revision_no: Math.max(doc.approved_revision_no ?? -1, due.revision_number ?? 0),
    registry_version: { increment: 1 },
    file_path: revisionFileUrl(due.id), file_name: due.file_name,
    file_mime_type: due.file_mime_type, file_size_bytes: due.file_size_bytes,
  } });
  await tx.docs_qa_review_events.create({ data: { revision_id: due.id, action: "EFFECTIVE", actor_id: "SYSTEM", actor_name: "ระบบ", comment: `มีผลใช้ฉบับ ${due.version_label}` } });
  await writeAudit(tx, { id: "", name: "ระบบ" }, {
    action: "EFFECTIVE", entityType: "QUALITY_DOCUMENT", entityId: String(doc.id), entityLabel: updated.document_code,
    summary: `มีผลใช้ฉบับ ${due.version_label}`, details: {
      version: due.version_label, previousVersion: doc.current_version, automatic: due.auto_publish,
      ...(updated.document_code !== doc.document_code ? { previousCode: doc.document_code, documentCode: updated.document_code } : {}),
    },
  });
  return updated;
}

// Activation is idempotent and is also run on reads, so a scheduled revision
// becomes current even when no operator is logged in at midnight.
export async function refreshQualityPublications(documentId?: bigint) {
  const today = new Date(`${qualityToday()}T00:00:00Z`);
  const due = await prisma.docs_qa_document_revisions.findMany({
    where: { ...(documentId ? { document_id: documentId } : {}),
      document: { deleted_at: null, status: { not: "ARCHIVED" } },
      OR: [
        { status: "APPROVED", OR: [{ effective_date: { lte: today } }, { effective_date: null }] },
        { status: "DRAFT", auto_publish: true, effective_date: { lte: today }, file_path: { not: null } },
      ],
    }, select: { document_id: true, version_label: true, document: { select: { current_version: true } } },
  });
  const ids = new Set(due.filter(row => row.version_label !== row.document.current_version).map(row => row.document_id));
  for (const id of ids) await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM docs_qa_documents WHERE id = ${id} FOR UPDATE`;
    const doc = await tx.docs_qa_documents.findUnique({ where: { id } });
    if (doc) await activateQualityPublication(tx, doc);
  }, { isolationLevel: "ReadCommitted" });
}
