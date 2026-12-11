import { prisma } from "./prisma";
import { refreshQualityPublications } from "./quality-document-publication";
import type {
  OverviewActionItem,
  OverviewAuditItem,
  OverviewData,
  OverviewDepartmentBreakdown,
  OverviewFrameworkBreakdown,
  OverviewLevelBreakdown,
  OverviewRecentDocument,
} from "@/types/overview";

type CriterionNode = {
  id: number;
  framework_id: number;
  parent_id: number | null;
  level_depth: number;
};

function findRootCriterion(
  criterionId: number,
  byId: Map<number, CriterionNode>,
): CriterionNode | undefined {
  let current = byId.get(criterionId);
  const visited = new Set<number>();
  while (current?.parent_id !== null && current?.parent_id !== undefined) {
    if (visited.has(current.id)) break;
    visited.add(current.id);
    const parent = byId.get(current.parent_id);
    if (!parent) break;
    current = parent;
  }
  return current;
}

export async function loadOverviewData(actor: {
  id: string;
  admin: boolean;
}): Promise<OverviewData> {
  await refreshQualityPublications();

  const [docs, departments, frameworks, levels, criteria, audits] =
    await Promise.all([
      prisma.docs_qa_documents.findMany({
        where: { deleted_at: null },
        orderBy: { updated_at: "desc" },
        select: {
          id: true,
          document_code: true,
          title: true,
          status: true,
          current_version: true,
          created_by: true,
          department_id: true,
          document_level_id: true,
          criterion_id: true,
          updated_at: true,
          department: { select: { code: true, name_th: true } },
          program: { select: { code: true, framework_id: true } },
          criterion: { select: { id: true, framework_id: true } },
          revisions: {
            where: { open_slot: 1 },
            orderBy: { id: "desc" },
            take: 1,
            select: {
              status: true,
              title: true,
              submissions: {
                orderBy: { round_no: "desc" },
                take: 1,
                select: { status: true, reviewed_at: true, submitted_at: true },
              },
              events: {
                where: { action: "RETURN" },
                take: 1,
                select: { id: true },
              },
            },
          },
        },
      }),
      prisma.docs_departments.findMany({
        where: { is_active: true },
        orderBy: [{ sort_order: "asc" }, { code: "asc" }],
        select: { id: true, code: true, name_th: true },
      }),
      prisma.docs_accreditation_frameworks.findMany({
        where: { is_active: true },
        orderBy: { code: "asc" },
        select: { id: true, code: true, name_th: true },
      }),
      prisma.docs_document_levels.findMany({
        where: { is_active: true },
        orderBy: [{ level_order: "asc" }, { code: "asc" }],
        select: { id: true, code: true, name_th: true },
      }),
      prisma.docs_qa_criteria.findMany({
        where: { is_active: true },
        select: { id: true, framework_id: true, parent_id: true, level_depth: true },
      }),
      actor.admin
        ? prisma.audit_logs.findMany({
            orderBy: [{ created_at: "desc" }, { id: "desc" }],
            take: 6,
            select: {
              id: true,
              actor_name: true,
              action: true,
              entity_type: true,
              entity_label: true,
              summary: true,
              outcome: true,
              created_at: true,
            },
          })
        : Promise.resolve(null),
    ]);

  const criteriaById = new Map<number, CriterionNode>(
    criteria.map((item) => [item.id, item]),
  );
  const topLevelCriteria = criteria.filter(
    (item) => item.parent_id === null || item.level_depth === 1,
  );

  const visibleDocs = docs.filter(
    (doc) => doc.status !== "DRAFT" || actor.admin || doc.created_by === actor.id,
  );

  let publishedDocuments = 0;
  let draftDocuments = 0;
  let archivedDocuments = 0;
  let pendingRevisions = 0;
  let returnedRevisions = 0;

  const coveredRootCriteria = new Set<number>();
  const coveredCriteriaByFramework = new Map<number, Set<number>>();
  const docsByFramework = new Map<number, number>();
  const deptCounts = new Map<
    number,
    { published: number; inProgress: number; archived: number }
  >();
  const levelCounts = new Map<number, number>();

  const actionItems: OverviewActionItem[] = [];

  for (const doc of visibleDocs) {
    const open = doc.revisions[0];
    const visibleOpen = actor.admin || doc.created_by === actor.id;
    const openStatus =
      visibleOpen && (open?.status === "DRAFT" || open?.status === "PENDING")
        ? open.status
        : null;
    const isReturned = !!(
      visibleOpen &&
      open?.status === "DRAFT" &&
      (open.submissions[0]
        ? open.submissions[0].status === "RETURNED"
        : open.events.length > 0)
    );
    const displayTitle = doc.status === "DRAFT" && open ? open.title : doc.title;

    if (doc.status === "PUBLISHED") publishedDocuments += 1;
    else if (doc.status === "DRAFT") draftDocuments += 1;
    else if (doc.status === "ARCHIVED") archivedDocuments += 1;

    if (openStatus === "PENDING") pendingRevisions += 1;
    if (isReturned) returnedRevisions += 1;

    if (doc.status !== "ARCHIVED" && doc.criterion_id) {
      const rootCriterion = findRootCriterion(doc.criterion_id, criteriaById);
      if (rootCriterion) {
        coveredRootCriteria.add(rootCriterion.id);
        const fwId = rootCriterion.framework_id;
        const set = coveredCriteriaByFramework.get(fwId) ?? new Set<number>();
        set.add(rootCriterion.id);
        coveredCriteriaByFramework.set(fwId, set);
      }
    }

    const frameworkId = doc.criterion?.framework_id ?? doc.program?.framework_id;
    if (frameworkId && doc.status !== "ARCHIVED") {
      docsByFramework.set(
        frameworkId,
        (docsByFramework.get(frameworkId) ?? 0) + 1,
      );
    }

    if (doc.department_id !== null) {
      const deptEntry = deptCounts.get(doc.department_id) ?? {
        published: 0,
        inProgress: 0,
        archived: 0,
      };
      if (doc.status === "PUBLISHED") deptEntry.published += 1;
      else if (doc.status === "ARCHIVED") deptEntry.archived += 1;
      else deptEntry.inProgress += 1;
      deptCounts.set(doc.department_id, deptEntry);
    }

    if (doc.status !== "ARCHIVED" && doc.document_level_id !== null) {
      levelCounts.set(
        doc.document_level_id,
        (levelCounts.get(doc.document_level_id) ?? 0) + 1,
      );
    }

    if (isReturned) {
      actionItems.push({
        documentId: doc.id.toString(),
        documentCode: doc.document_code,
        title: displayTitle,
        kind: "RETURNED",
        statusLabel: "ส่งกลับให้แก้ไข",
        detailText: "มีข้อเสนอแนะจากผู้ตรวจสอบ รอแก้ไขและส่งตรวจซ้ำ",
        dateIso:
          open?.submissions[0]?.reviewed_at?.toISOString().slice(0, 10) ?? null,
        departmentName: doc.department?.name_th ?? null,
      });
    } else if (openStatus === "PENDING") {
      actionItems.push({
        documentId: doc.id.toString(),
        documentCode: doc.document_code,
        title: displayTitle,
        kind: "PENDING",
        statusLabel: "รออนุมัติ",
        detailText:
          doc.status === "PUBLISHED"
            ? "ฉบับปรับปรุงใหม่ส่งตรวจแล้ว รอการพิจารณา"
            : "เอกสารใหม่ส่งตรวจแล้ว รอการพิจารณาอนุมัติ",
        dateIso:
          open?.submissions[0]?.submitted_at?.toISOString().slice(0, 10) ?? null,
        departmentName: doc.department?.name_th ?? null,
      });
    }
  }

  const priority: Record<OverviewActionItem["kind"], number> = {
    RETURNED: 0,
    PENDING: 1,
  };
  actionItems.sort((a, b) => priority[a.kind] - priority[b.kind]);

  const totalCriteriaByFramework = new Map<number, number>();
  for (const c of topLevelCriteria) {
    totalCriteriaByFramework.set(
      c.framework_id,
      (totalCriteriaByFramework.get(c.framework_id) ?? 0) + 1,
    );
  }

  const departmentBreakdown: OverviewDepartmentBreakdown[] = departments
    .map((dept) => {
      const counts = deptCounts.get(dept.id) ?? {
        published: 0,
        inProgress: 0,
        archived: 0,
      };
      return {
        departmentId: dept.id,
        code: dept.code,
        nameTh: dept.name_th,
        published: counts.published,
        inProgress: counts.inProgress,
        archived: counts.archived,
        total: counts.published + counts.inProgress + counts.archived,
      };
    })
    .filter((item) => item.total > 0 || departments.length <= 8);

  const frameworkBreakdown: OverviewFrameworkBreakdown[] = frameworks.map(
    (fw) => ({
      frameworkId: fw.id,
      code: fw.code,
      nameTh: fw.name_th,
      documentCount: docsByFramework.get(fw.id) ?? 0,
      coveredCriteria: coveredCriteriaByFramework.get(fw.id)?.size ?? 0,
      totalCriteria: totalCriteriaByFramework.get(fw.id) ?? 0,
    }),
  );

  const levelBreakdown: OverviewLevelBreakdown[] = levels.map((lv) => ({
    levelId: lv.id,
    code: lv.code,
    nameTh: lv.name_th,
    count: levelCounts.get(lv.id) ?? 0,
  }));

  const recentDocuments: OverviewRecentDocument[] = visibleDocs
    .slice(0, 8)
    .map((doc) => {
      const open = doc.revisions[0];
      const visibleOpen = actor.admin || doc.created_by === actor.id;
      const openRevisionStatus =
        visibleOpen && (open?.status === "DRAFT" || open?.status === "PENDING")
          ? open.status
          : null;
      const openRevisionReturned = !!(
        visibleOpen &&
        open?.status === "DRAFT" &&
        (open.submissions[0]
          ? open.submissions[0].status === "RETURNED"
          : open.events.length > 0)
      );
      return {
        id: doc.id.toString(),
        documentCode: doc.document_code,
        title: doc.status === "DRAFT" && open ? open.title : doc.title,
        status: doc.status,
        currentVersion: doc.current_version,
        departmentName: doc.department?.name_th ?? null,
        programCode: doc.program?.code ?? null,
        updatedAt: doc.updated_at.toISOString(),
        openRevisionStatus,
        openRevisionReturned,
      };
    });

  const recentAudits: OverviewAuditItem[] | null = audits
    ? audits.map((item) => ({
        id: item.id.toString(),
        actorName: item.actor_name,
        action: item.action,
        entityType: item.entity_type,
        entityLabel: item.entity_label,
        summary: item.summary,
        outcome: item.outcome,
        createdAt: item.created_at.toISOString(),
      }))
    : null;

  return {
    kpi: {
      totalDocuments: visibleDocs.length,
      publishedDocuments,
      draftDocuments,
      archivedDocuments,
      pendingRevisions,
      returnedRevisions,
      coveredCriteria: coveredRootCriteria.size,
      totalTopLevelCriteria: topLevelCriteria.length,
    },
    actionItems: actionItems.slice(0, 10),
    departmentBreakdown,
    frameworkBreakdown,
    levelBreakdown,
    recentDocuments,
    recentAudits,
    generatedAt: new Date().toISOString(),
  };
}
