"use client";

import { Button, Card, Empty, Progress, Tag, Tooltip } from "antd";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileClock,
  FilePlus2,
  Files,
  History,
  Layers,
  ShieldCheck,
} from "lucide-react";
import { AUDIT_ACTIONS, AUDIT_ENTITIES } from "@/types/audit";
import type {
  OverviewActionItem,
  OverviewData,
  OverviewRecentDocument,
} from "@/types/overview";

function formatThaiDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  if (!year || !month || !day) return isoDate;
  return `${day}/${month}/${Number(year) + 543}`;
}

function formatThaiDateTime(isoTimestamp: string): string {
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  }).format(new Date(isoTimestamp));
}

const ACTION_META: Record<
  OverviewActionItem["kind"],
  { color: string; iconColor: string }
> = {
  RETURNED: { color: "orange", iconColor: "text-amber-600" },
  PENDING: { color: "gold", iconColor: "text-amber-600" },
};

const OUTCOME_META: Record<string, { label: string; color: string }> = {
  SUCCESS: { label: "สำเร็จ", color: "success" },
  FAILED: { label: "ไม่สำเร็จ", color: "red" },
  STARTED: { label: "รอดำเนินการ", color: "gold" },
};

function recentDocumentStatusTag(doc: OverviewRecentDocument) {
  if (doc.openRevisionReturned) {
    return (
      <Tag color="orange" className="!m-0">
        {doc.status === "PUBLISHED" ? "ใช้งาน · รอแก้ไข" : "ส่งกลับให้แก้ไข"}
      </Tag>
    );
  }
  if (doc.openRevisionStatus === "PENDING") {
    return (
      <Tag color="gold" className="!m-0">
        {doc.status === "PUBLISHED" ? "ใช้งาน · รออนุมัติฉบับใหม่" : "รออนุมัติ"}
      </Tag>
    );
  }
  if (doc.status === "PUBLISHED") {
    return (
      <Tag color="success" className="!m-0">
        มีผลใช้บังคับ
      </Tag>
    );
  }
  if (doc.status === "ARCHIVED") {
    return (
      <Tag color="orange" className="!m-0">
        ยกเลิกใช้
      </Tag>
    );
  }
  return (
    <Tag color="default" className="!m-0">
      ฉบับร่าง
    </Tag>
  );
}

export default function OverviewDashboard({
  data,
  canManage,
  onNavigateDocumentsAll,
  onNavigateCreate,
  onOpenDocumentRevision,
  onNavigateAuditLog,
}: {
  data: OverviewData;
  canManage: boolean;
  onNavigateDocumentsAll: () => void;
  /** Omitted for accounts that may not add quality documents: the button is hidden. */
  onNavigateCreate?: () => void;
  onOpenDocumentRevision: (documentId: string) => void;
  onNavigateAuditLog: () => void;
}) {
  const {
    kpi,
    actionItems,
    departmentBreakdown,
    frameworkBreakdown,
    levelBreakdown,
    recentDocuments,
    recentAudits,
  } = data;

  const criteriaPercent =
    kpi.totalTopLevelCriteria > 0
      ? Math.round((kpi.coveredCriteria / kpi.totalTopLevelCriteria) * 100)
      : 0;
  const maxDeptTotal = Math.max(
    1,
    ...departmentBreakdown.map((dept) => dept.total),
  );
  const maxLevelCount = Math.max(
    1,
    ...levelBreakdown.map((level) => level.count),
  );

  return (
    <div className="mb-9 space-y-6">
      {/* 1. KPI Summary Cards */}
      <section aria-label="สรุปตัวเลขสำคัญ">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card className="h-full" styles={{ body: { padding: "20px" } }}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted">
                  เอกสารมีผลใช้บังคับ
                </p>
                <p className="mt-2 text-3xl font-semibold tabular-nums">
                  {kpi.publishedDocuments.toLocaleString("th-TH")}
                </p>
                <p className="mt-2 text-xs text-muted">
                  จากทั้งหมด{" "}
                  <span className="font-medium text-foreground tabular-nums">
                    {kpi.totalDocuments.toLocaleString("th-TH")}
                  </span>{" "}
                  รายการ
                  {kpi.archivedDocuments > 0
                    ? ` · ยกเลิกใช้ ${kpi.archivedDocuments.toLocaleString("th-TH")}`
                    : ""}
                </p>
              </div>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600">
                <FileCheck2 size={22} aria-hidden="true" />
              </span>
            </div>
          </Card>

          <Card className="h-full" styles={{ body: { padding: "20px" } }}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted">
                  ฉบับร่างและรออนุมัติ
                </p>
                <p className="mt-2 text-3xl font-semibold tabular-nums">
                  {(kpi.draftDocuments + kpi.pendingRevisions).toLocaleString(
                    "th-TH",
                  )}
                </p>
                <p className="mt-2 text-xs text-muted">
                  รออนุมัติ{" "}
                  <span className="font-medium text-amber-600 tabular-nums">
                    {kpi.pendingRevisions.toLocaleString("th-TH")}
                  </span>{" "}
                  · ส่งกลับแก้ไข{" "}
                  <span className="font-medium text-orange-600 tabular-nums">
                    {kpi.returnedRevisions.toLocaleString("th-TH")}
                  </span>
                </p>
              </div>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600">
                <FileClock size={22} aria-hidden="true" />
              </span>
            </div>
          </Card>

          <Card className="h-full" styles={{ body: { padding: "20px" } }}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-muted">
                  ความครอบคลุมตามเกณฑ์
                </p>
                <p className="mt-2 text-3xl font-semibold tabular-nums">
                  {criteriaPercent}%
                </p>
                <p className="mt-2 text-xs text-muted">
                  ครอบคลุม{" "}
                  <span className="font-medium text-foreground tabular-nums">
                    {kpi.coveredCriteria.toLocaleString("th-TH")}
                  </span>{" "}
                  / {kpi.totalTopLevelCriteria.toLocaleString("th-TH")} หัวข้อเกณฑ์
                </p>
              </div>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <ShieldCheck size={22} aria-hidden="true" />
              </span>
            </div>
          </Card>
        </div>
      </section>

      {/* 2. Action Required & Quick Shortcuts */}
      <section aria-label="รายการที่ต้องดำเนินการ">
        <Card
          styles={{ body: { padding: 0 } }}
          title={
            <div className="flex flex-wrap items-center justify-between gap-2 py-1">
              <span className="flex items-center gap-2 text-base font-semibold">
                <AlertTriangle
                  size={18}
                  className="text-amber-600"
                  aria-hidden="true"
                />
                รายการที่ต้องติดตาม / ดำเนินการ
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {onNavigateCreate && (
                  <Button
                    size="small"
                    icon={<FilePlus2 size={14} aria-hidden="true" />}
                    onClick={onNavigateCreate}
                  >
                    เพิ่มเอกสารคุณภาพ
                  </Button>
                )}
                <Button
                  size="small"
                  type="primary"
                  icon={<Files size={14} aria-hidden="true" />}
                  onClick={onNavigateDocumentsAll}
                >
                  ดูเอกสารทั้งหมด
                </Button>
              </div>
            </div>
          }
        >
          {actionItems.length > 0 ? (
            <div className="divide-y divide-line">
              {actionItems.map((item) => {
                const meta = ACTION_META[item.kind];
                return (
                  <div
                    key={`${item.kind}-${item.documentId}`}
                    className="flex flex-col justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-accent/5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Tag color={meta.color} className="!m-0">
                          {item.statusLabel}
                        </Tag>
                        <span className="font-mono text-xs text-muted">
                          {item.documentCode}
                        </span>
                        {item.departmentName && (
                          <span className="text-xs text-muted">
                            · {item.departmentName}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-sm font-medium">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {item.detailText}
                        {item.dateIso
                          ? ` (${formatThaiDate(item.dateIso)})`
                          : ""}
                      </p>
                    </div>
                    <Button
                      size="small"
                      className="shrink-0 self-start sm:self-center"
                      icon={<ArrowRight size={14} aria-hidden="true" />}
                      iconPlacement="end"
                      onClick={() => onOpenDocumentRevision(item.documentId)}
                    >
                      เปิดจัดการ
                    </Button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-8">
              <Empty
                image={
                  <CheckCircle2
                    size={40}
                    strokeWidth={1.5}
                    className="mx-auto text-emerald-500"
                    aria-hidden="true"
                  />
                }
                description={
                  <span className="text-sm text-muted">
                    ไม่มีรายการค้างส่งแก้ไขหรือรออนุมัติในขณะนี้
                  </span>
                }
              />
            </div>
          )}
        </Card>
      </section>

      {/* 3. Analytics & Breakdown */}
      <section aria-label="สัดส่วนเอกสารคุณภาพ">
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <Card
            className="h-full"
            title={
              <span className="flex items-center gap-2 text-base font-semibold">
                <Building2
                  size={18}
                  className="text-accent"
                  aria-hidden="true"
                />
                สัดส่วนเอกสารแยกตามหน่วยงาน
              </span>
            }
          >
            {departmentBreakdown.length > 0 ? (
              <div className="space-y-4">
                {departmentBreakdown.map((dept) => {
                  const publishedWidth = Math.round(
                    (dept.published / maxDeptTotal) * 100,
                  );
                  const inProgressWidth = Math.round(
                    (dept.inProgress / maxDeptTotal) * 100,
                  );
                  return (
                    <div key={dept.departmentId}>
                      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
                        <span className="truncate font-medium">
                          {dept.code} · {dept.nameTh}
                        </span>
                        <span className="shrink-0 tabular-nums text-muted">
                          ใช้บังคับ {dept.published} · ร่าง/ตรวจ{" "}
                          {dept.inProgress} · รวม {dept.total}
                        </span>
                      </div>
                      <Tooltip
                        title={`มีผลใช้บังคับ ${dept.published} · ร่าง/รออนุมัติ ${dept.inProgress}${dept.archived ? ` · ยกเลิกใช้ ${dept.archived}` : ""}`}
                      >
                        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-line/60">
                          {dept.published > 0 && (
                            <div
                              className="h-full bg-emerald-500 transition-all"
                              style={{ width: `${publishedWidth}%` }}
                            />
                          )}
                          {dept.inProgress > 0 && (
                            <div
                              className="h-full bg-amber-400 transition-all"
                              style={{ width: `${inProgressWidth}%` }}
                            />
                          )}
                        </div>
                      </Tooltip>
                    </div>
                  );
                })}
                <div className="flex flex-wrap items-center gap-4 border-t border-line pt-3 text-xs text-muted">
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    มีผลใช้บังคับ
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />
                    ฉบับร่าง / รออนุมัติ
                  </span>
                </div>
              </div>
            ) : (
              <Empty description="ยังไม่มีข้อมูลหน่วยงาน" />
            )}
          </Card>

          <div className="flex flex-col gap-5">
            <Card
              title={
                <span className="flex items-center gap-2 text-base font-semibold">
                  <ShieldCheck
                    size={18}
                    className="text-accent"
                    aria-hidden="true"
                  />
                  ความก้าวหน้าตามกรอบมาตรฐานคุณภาพ
                </span>
              }
            >
              {frameworkBreakdown.length > 0 ? (
                <div className="space-y-4">
                  {frameworkBreakdown.map((fw) => {
                    const percent =
                      fw.totalCriteria > 0
                        ? Math.round(
                            (fw.coveredCriteria / fw.totalCriteria) * 100,
                          )
                        : 0;
                    return (
                      <div key={fw.frameworkId}>
                        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium">
                            {fw.code} · {fw.nameTh}
                          </span>
                          <span className="tabular-nums text-muted">
                            {fw.coveredCriteria}/{fw.totalCriteria} ข้อเกณฑ์ ·{" "}
                            {fw.documentCount} เอกสาร
                          </span>
                        </div>
                        <Progress
                          percent={percent}
                          size="small"
                          strokeColor="var(--color-accent, #7c3aed)"
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <Empty description="ยังไม่มีกรอบมาตรฐานคุณภาพ" />
              )}
            </Card>

            <Card
              title={
                <span className="flex items-center gap-2 text-base font-semibold">
                  <Layers
                    size={18}
                    className="text-accent"
                    aria-hidden="true"
                  />
                  จำนวนเอกสารตามระดับเอกสาร
                </span>
              }
            >
              {levelBreakdown.length > 0 ? (
                <div className="space-y-3">
                  {levelBreakdown.map((level) => (
                    <div key={level.levelId} className="flex items-center gap-3">
                      <span className="w-36 shrink-0 truncate text-xs font-medium">
                        {level.code} · {level.nameTh}
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-line/60">
                        <div
                          className="h-full rounded-full bg-accent transition-all"
                          style={{
                            width: `${Math.round((level.count / maxLevelCount) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="w-12 shrink-0 text-right text-xs font-medium tabular-nums text-muted">
                        {level.count.toLocaleString("th-TH")}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty description="ยังไม่มีข้อมูลระดับเอกสาร" />
              )}
            </Card>
          </div>
        </div>
      </section>

      {/* 4. Recent Activity */}
      <section aria-label="ความเคลื่อนไหวล่าสุด">
        <div
          className={`grid grid-cols-1 gap-5 ${canManage && recentAudits ? "xl:grid-cols-2" : ""}`}
        >
          <Card
            styles={{ body: { padding: 0 } }}
            title={
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-base font-semibold">
                  <Clock
                    size={18}
                    className="text-accent"
                    aria-hidden="true"
                  />
                  เอกสารคุณภาพที่อัปเดตล่าสุด
                </span>
                <Button
                  type="link"
                  size="small"
                  onClick={onNavigateDocumentsAll}
                >
                  ดูทั้งหมด
                </Button>
              </div>
            }
          >
            {recentDocuments.length > 0 ? (
              <div className="divide-y divide-line">
                {recentDocuments.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-col justify-between gap-2 px-5 py-3.5 transition-colors hover:bg-accent/5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-medium text-accent">
                          {doc.documentCode}
                        </span>
                        {doc.currentVersion && (
                          <span className="text-xs text-muted">
                            ฉบับ {doc.currentVersion}
                          </span>
                        )}
                        {recentDocumentStatusTag(doc)}
                      </div>
                      <p className="mt-1 truncate text-sm font-medium">
                        {doc.title}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {[doc.departmentName, doc.programCode]
                          .filter(Boolean)
                          .join(" · ") || "ไม่ระบุหมวดหมู่"}{" "}
                        · อัปเดต {formatThaiDateTime(doc.updatedAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8">
                <Empty description="ยังไม่มีเอกสารคุณภาพในระบบ" />
              </div>
            )}
          </Card>

          {canManage && recentAudits && (
            <Card
              styles={{ body: { padding: 0 } }}
              title={
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-base font-semibold">
                    <History
                      size={18}
                      className="text-accent"
                      aria-hidden="true"
                    />
                    ประวัติการทำงานล่าสุด (Audit Log)
                  </span>
                  <Button type="link" size="small" onClick={onNavigateAuditLog}>
                    ดูทั้งหมด
                  </Button>
                </div>
              }
            >
              {recentAudits.length > 0 ? (
                <div className="divide-y divide-line">
                  {recentAudits.map((audit) => {
                    const outcomeMeta = OUTCOME_META[audit.outcome] ?? {
                      label: audit.outcome,
                      color: "default",
                    };
                    const actionLabel =
                      AUDIT_ACTIONS[
                        audit.action as keyof typeof AUDIT_ACTIONS
                      ] ?? audit.action;
                    const entityLabel =
                      AUDIT_ENTITIES[
                        audit.entityType as keyof typeof AUDIT_ENTITIES
                      ] ?? audit.entityType;
                    return (
                      <div key={audit.id} className="px-5 py-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Tag color={outcomeMeta.color} className="!m-0">
                              {outcomeMeta.label}
                            </Tag>
                            <span className="text-xs font-medium">
                              {actionLabel}
                            </span>
                            <span className="text-xs text-muted">
                              · {entityLabel}
                            </span>
                          </div>
                          <span className="text-xs text-muted">
                            {formatThaiDateTime(audit.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm">
                          {audit.entityLabel
                            ? `${audit.entityLabel} — `
                            : ""}
                          {audit.summary}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          โดย {audit.actorName}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-8">
                  <Empty description="ยังไม่มีประวัติการทำงาน" />
                </div>
              )}
            </Card>
          )}
        </div>
      </section>
    </div>
  );
}
