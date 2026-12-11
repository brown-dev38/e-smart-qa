import type { QualityDocumentStatus } from "./quality-document";

export type OverviewKpi = {
  totalDocuments: number;
  publishedDocuments: number;
  draftDocuments: number;
  archivedDocuments: number;
  pendingRevisions: number;
  returnedRevisions: number;
  coveredCriteria: number;
  totalTopLevelCriteria: number;
};

export type OverviewActionItem = {
  documentId: string;
  documentCode: string;
  title: string;
  kind: "RETURNED" | "PENDING";
  statusLabel: string;
  detailText: string;
  dateIso: string | null;
  departmentName: string | null;
};

export type OverviewDepartmentBreakdown = {
  departmentId: number;
  code: string;
  nameTh: string;
  published: number;
  inProgress: number;
  archived: number;
  total: number;
};

export type OverviewFrameworkBreakdown = {
  frameworkId: number;
  code: string;
  nameTh: string;
  documentCount: number;
  coveredCriteria: number;
  totalCriteria: number;
};

export type OverviewLevelBreakdown = {
  levelId: number;
  code: string;
  nameTh: string;
  count: number;
};

export type OverviewRecentDocument = {
  id: string;
  documentCode: string;
  title: string;
  status: QualityDocumentStatus;
  currentVersion: string | null;
  departmentName: string | null;
  programCode: string | null;
  updatedAt: string;
  openRevisionStatus: "DRAFT" | "PENDING" | null;
  openRevisionReturned: boolean;
};

export type OverviewAuditItem = {
  id: string;
  actorName: string;
  action: string;
  entityType: string;
  entityLabel: string | null;
  summary: string;
  outcome: string;
  createdAt: string;
};

export type OverviewData = {
  kpi: OverviewKpi;
  actionItems: OverviewActionItem[];
  departmentBreakdown: OverviewDepartmentBreakdown[];
  frameworkBreakdown: OverviewFrameworkBreakdown[];
  levelBreakdown: OverviewLevelBreakdown[];
  recentDocuments: OverviewRecentDocument[];
  recentAudits: OverviewAuditItem[] | null;
  generatedAt: string;
};
