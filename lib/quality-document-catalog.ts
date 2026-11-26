import type { MasterData, QaCriterion } from "@/types/master-data";
import { isQualityCalendarDate } from "./quality-effective-date";
import { buildQualityDocumentCode, criterionChoiceValue, criterionCodeLabel, normalizeQualityTitle, qualityTitleError } from "./quality-document-code";

/** Form order: หน่วยงาน → ชื่องาน → เกณฑ์ → ระดับ → ชื่อ → วันที่อนุมัติ. Only title and date are required. */
export type DocumentFormValues = {
  documentMode?: "new" | "revision";
  documentId?: string;
  /** Approval date, ISO (ค.ศ.). Today or earlier takes effect at once; a later date waits as "รออนุมัติ". */
  effectiveDate?: string;
  department?: string;
  job?: string;
  /** "<framework>::<criterion code>"; a main or sub criterion. */
  criterion?: string;
  level?: string;
  title: string;
  description: string;
};

export const EMPTY_DOCUMENT: DocumentFormValues = {
  documentMode: "new",
  title: "",
  description: "",
};

export type CatalogOption = { value: string; label: string };
export type CriterionGroup = { label: string; options: CatalogOption[] };
export type CriterionChoice = { value: string; label: string; code: string; depth: number };

export type DocumentCatalog = {
  departments: {
    value: string;
    label: string;
    hasSubDepartment: boolean;
  }[];
  subDepartments: Record<string, CatalogOption[]>;
  programs: {
    value: string;
    label: string;
    name: string;
    framework: string;
  }[];
  levels: CatalogOption[];
  criteria: Record<string, CriterionGroup[]>;
  criterionCodes: Record<string, string[]>;
  /** Every active criterion grouped by framework, for the quality document form. */
  criterionChoices: { label: string; options: CriterionChoice[] }[];
  courses: { value: string; label: string; code: string; program: string }[];
};

export function buildDocumentCatalog(data: MasterData): DocumentCatalog {
  const departments = data.departments
    .filter((item) => item.is_active)
    .map((item) => ({
      value: item.code,
      label: `${item.name_th} (${item.code})`,
      hasSubDepartment: item.has_sub_department,
    }));

  const departmentCodeById = new Map(
    data.departments.map((item) => [item.id, item.code]),
  );

  const subDepartments: Record<string, CatalogOption[]> = {};
  for (const item of data.sub_departments.filter((item) => item.is_active)) {
    const departmentCode = departmentCodeById.get(item.department_id);
    if (!departmentCode) continue;
    (subDepartments[departmentCode] ??= []).push({
      value: item.code,
      label: `${item.name_th} (${item.code})`,
    });
  }

  const frameworkCodeById = new Map(
    data.frameworks
      .filter((item) => item.is_active)
      .map((item) => [item.id, item.code]),
  );

  const programs = data.programs
    .filter(
      (item) => item.is_active && frameworkCodeById.has(item.framework_id),
    )
    .map((item) => {
      const framework = frameworkCodeById.get(item.framework_id)!;
      return {
        value: item.code,
        label: `${item.name_th} (${item.code})`,
        name: item.name_th,
        framework,
      };
    });

  const levels = data.document_levels
    .filter((item) => item.is_active)
    .sort((a, b) => a.level_order - b.level_order)
    .map((item) => ({
      value: item.code,
      label: `${item.name_th} (${item.code})`,
    }));

  const criteria: Record<string, CriterionGroup[]> = {};
  const criterionCodes: Record<string, string[]> = {};
  const criteriaById = new Map(
    data.criteria.filter((item) => item.is_active).map((item) => [item.id, item]),
  );

  for (const framework of data.frameworks.filter((item) => item.is_active)) {
    const items = data.criteria.filter(
      (item) => item.is_active && item.framework_id === framework.id,
    );

    const rootOrder = new Map(
      items
        .filter((item) => item.parent_id === null)
        .sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code))
        .map((item, index) => [item.id, index]),
    );

    const groups = new Map<number, CriterionGroup>();
    for (const item of items) {
      if (!item.is_selectable) continue;
      const root = findRoot(item, criteriaById);
      const group = groups.get(root.id) ?? {
        label: `${root.code} — ${root.title_th}`,
        options: [],
      };
      group.options.push({
        value: item.code,
        label: `${item.code} — ${item.title_th}`,
      });
      groups.set(root.id, group);
    }

    criteria[framework.code] = [...groups.entries()]
      .sort(
        ([a], [b]) =>
          (rootOrder.get(a) ?? Number.MAX_SAFE_INTEGER) -
          (rootOrder.get(b) ?? Number.MAX_SAFE_INTEGER),
      )
      .map(([, group]) => group);

    criterionCodes[framework.code] = items
      .filter((item) => item.is_selectable)
      .map((item) => item.code);
  }

  const criterionChoices = data.frameworks.filter(item => item.is_active).map(framework => ({
    label: `${framework.name_th} (${framework.code})`,
    options: orderCriteria(data.criteria.filter(item => item.is_active && item.framework_id === framework.id)).map(item => {
      const code = criterionCodeLabel(framework.code, item.section_number);
      return { value: criterionChoiceValue(framework.code, item.code), code, depth: item.level_depth, label: `${code} — ${item.title_th}` };
    }),
  })).filter(group => group.options.length > 0);

  return {
    departments,
    subDepartments,
    programs,
    levels,
    criteria,
    criterionCodes,
    criterionChoices,
    courses: (data.courses ?? []).filter(item => item.is_active).flatMap(item => {
      const program = data.programs.find(program => program.id === item.program_id);
      return program && programs.some(option => option.value === program.code)
        ? [{ value: String(item.id), label: `${item.code} — ${item.name_th}`, code: item.code, program: program.code }] : [];
    }),
  };
}

function findRoot(
  item: QaCriterion,
  criteriaById: Map<number, QaCriterion>,
): QaCriterion {
  let current = item;
  const seen = new Set<number>();
  while (current.parent_id !== null && !seen.has(current.id)) {
    seen.add(current.id);
    const parent = criteriaById.get(current.parent_id);
    if (!parent) break;
    current = parent;
  }
  return current;
}

/** Parents first, then their children, each level in sort order. */
function orderCriteria(items: QaCriterion[]): QaCriterion[] {
  const byParent = new Map<number | null, QaCriterion[]>();
  const ids = new Set(items.map(item => item.id));
  for (const item of items) {
    const parent = item.parent_id !== null && ids.has(item.parent_id) ? item.parent_id : null;
    (byParent.get(parent) ?? byParent.set(parent, []).get(parent)!).push(item);
  }
  const ordered: QaCriterion[] = [];
  const visit = (parent: number | null) => {
    for (const item of (byParent.get(parent) ?? []).sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code))) {
      ordered.push(item);
      visit(item.id);
    }
  };
  visit(null);
  return ordered;
}

export function findCriterionChoice(catalog: DocumentCatalog, value: string | undefined): CriterionChoice | undefined {
  return value ? catalog.criterionChoices.flatMap(group => group.options).find(option => option.value === value) : undefined;
}

/** The code the server will store, or null while the title or date is not usable yet. */
export function previewDocumentCode(values: DocumentFormValues, catalog: DocumentCatalog): string | null {
  const title = normalizeQualityTitle(values.title);
  if (qualityTitleError(title) || !isQualityCalendarDate(values.effectiveDate)) return null;
  const department = catalog.departments.find(item => item.value === values.department);
  const job = department?.hasSubDepartment ? (catalog.subDepartments[department.value] ?? []).find(item => item.value === values.job) : undefined;
  const level = catalog.levels.find(item => item.value === values.level);
  return buildQualityDocumentCode({
    department: department?.value, job: job?.value, criterion: findCriterionChoice(catalog, values.criterion)?.code,
    level: level?.value, title, date: values.effectiveDate,
  });
}

export function readDocumentDraft(
  raw: string | null,
  catalog: DocumentCatalog,
): { values: DocumentFormValues; hadAttachment: boolean } | null {
  try {
    const saved: unknown = JSON.parse(raw ?? "null");
    if (!saved || typeof saved !== "object" || !("values" in saved) || !saved.values || typeof saved.values !== "object") return null;
    const values = saved.values as Record<string, unknown>;
    const department = catalog.departments.find(item => item.value === values.department);
    const job = department?.hasSubDepartment && typeof values.job === "string"
      ? (catalog.subDepartments[department.value] ?? []).find(item => item.value === values.job)?.value : undefined;
    return {
      values: {
        documentMode: values.documentMode === "revision" ? "revision" : "new",
        documentId: typeof values.documentId === "string" && /^[1-9]d{0,19}$/.test(values.documentId) ? values.documentId : undefined,
        effectiveDate: isQualityCalendarDate(values.effectiveDate) ? values.effectiveDate : undefined,
        department: department?.value,
        job,
        criterion: typeof values.criterion === "string" ? findCriterionChoice(catalog, values.criterion)?.value : undefined,
        level: catalog.levels.find(item => item.value === values.level)?.value,
        title: typeof values.title === "string" ? values.title.slice(0, 200) : "",
        description: typeof values.description === "string" ? values.description.slice(0, 2000) : "",
      },
      hadAttachment: "hadAttachment" in saved && saved.hadAttachment === true,
    };
  } catch {
    return null;
  }
}
