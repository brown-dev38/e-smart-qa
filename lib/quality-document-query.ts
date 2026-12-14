import { prisma } from "./prisma";
import { revisionFileUrl } from "./quality-document-files";
import type { QualityDocumentListItem, QualityDocumentScope } from "@/types/quality-document";
import { refreshQualityPublications } from "./quality-document-publication";
import { criterionCodeLabel } from "./quality-document-code";

export async function listQualityDocuments(scope: QualityDocumentScope = {}, actor?: { id: string; admin: boolean; canAddDocuments?: boolean }): Promise<
  QualityDocumentListItem[]
> {
  await refreshQualityPublications();
  const rows = await prisma.docs_qa_documents.findMany({
    where: {
      deleted_at: null,
      ...(scope.programCode ? { program: { code: scope.programCode } } : {}),
      ...(scope.departmentCode ? { department: { code: scope.departmentCode } } : {}),
      ...(scope.subDepartmentCode === null
        ? { sub_department_id: null }
        : scope.subDepartmentCode
          ? { sub_department: { code: scope.subDepartmentCode } }
          : {}),
    },
    orderBy: { created_at: "desc" },
    select: {
      id: true,
      document_code: true,
      title: true,
      status: true,
      current_version: true,
      created_by: true,
      // All versions are loaded so earlier codes stay searchable; status logic uses the active ones.
      revisions: { orderBy: { id: "desc" }, select: {
        id: true, status: true, open_slot: true, version_label: true, title: true, file_path: true, file_name: true, file_size_bytes: true, document_code: true,
        auto_publish: true, effective_date: true,
        submissions: { orderBy: { round_no: "desc" }, take: 1, select: { status: true } },
        events: { where: { action: "RETURN" }, take: 1, select: { id: true } },
      } },
      created_at: true,
      effective_date: true,
      file_name: true,
      file_size_bytes: true,
      department: { select: { code: true, name_th: true } },
      sub_department: { select: { code: true, name_th: true } },
      program: { select: { code: true, name_th: true, framework: { select: { code: true } } } },
      document_level: { select: { code: true, name_th: true } },
      criterion: {
        select: {
          code: true,
          section_number: true,
          title_th: true,
          framework: { select: { code: true } },
        },
      },
    },
  });

  return rows.filter(row => row.status !== "DRAFT" || actor?.admin || row.created_by === actor?.id).map((row) => {
    const revisions = row.revisions.filter(revision => revision.open_slot === 1 || revision.status === "APPROVED");
    const open = revisions.find(revision => revision.status === "DRAFT" || revision.status === "PENDING");
    const approved = revisions.find(revision => revision.status === "APPROVED" && revision.version_label === row.current_version);
    const showDraft = row.status === "DRAFT";
    const visibleOpen = actor?.admin || row.created_by === actor?.id;
    const scheduled = revisions.find(revision => revision.status === "APPROVED" && revision.version_label !== row.current_version)
      ?? (visibleOpen && open?.status === "DRAFT" && open.auto_publish ? open : undefined);
    return ({
    id: row.id.toString(),
    document_code: row.document_code,
    other_codes: [...new Set(row.revisions.map(revision => revision.document_code).filter((code): code is string => !!code && code !== row.document_code))],
    title: showDraft && open ? open.title : row.title,
    status: row.status,
    current_version: row.current_version,
    can_create_revision: !!actor?.canAddDocuments && !!visibleOpen && row.status === "PUBLISHED" && row.current_version !== null && !open && !scheduled,
    scheduled_version: scheduled?.version_label ?? null,
    scheduled_is_draft: scheduled?.status === "DRAFT",
    scheduled_effective_date: scheduled?.effective_date?.toISOString().slice(0, 10) ?? null,
    open_revision_status: visibleOpen ? open?.status ?? null : null,
    open_revision_returned: !!(visibleOpen && open?.status === "DRAFT" && (open.submissions[0] ? open.submissions[0].status === "RETURNED" : open.events.length)),
    created_at: row.created_at.toISOString(),
    effective_date: row.effective_date
      ? row.effective_date.toISOString().slice(0, 10)
      : null,
    department_code: row.department?.code ?? null,
    department_name: row.department?.name_th ?? null,
    sub_department_code: row.sub_department?.code ?? null,
    sub_department_name: row.sub_department?.name_th ?? null,
    program_code: row.program?.code ?? null,
    program_name: row.program?.name_th ?? null,
    framework_code: row.criterion?.framework.code ?? row.program?.framework.code ?? null,
    level_code: row.document_level?.code ?? null,
    level_name: row.document_level?.name_th ?? null,
    criterion_code: row.criterion ? criterionCodeLabel(row.criterion.framework.code, row.criterion.section_number) : null,
    criterion_title: row.criterion?.title_th ?? null,
    file_path: row.status === "PUBLISHED" && approved?.file_path ? revisionFileUrl(approved.id) : null,
    file_name: showDraft ? open?.file_name ?? null : row.file_name,
    file_size_bytes: (showDraft ? open?.file_size_bytes : row.file_size_bytes)?.toString() ?? null,
  }); });
}
