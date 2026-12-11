import type { MasterData } from "@/types/master-data";
import type {
  DepartmentDocumentCatalog,
  DepartmentSelection,
} from "@/types/department-documents";

export function buildDepartmentDocumentCatalog(
  data: MasterData,
): DepartmentDocumentCatalog {
  const frameworks = new Map(
    data.frameworks.filter((item) => item.is_active).map((item) => [item.id, item.code]),
  );

  return {
    academic: {
      academic_years: data.academic_years.filter((item) => item.is_active),
      semesters: data.semesters.filter((item) => item.is_active),
      study_years: data.study_years.filter((item) => item.is_active),
      curriculum_versions: data.curriculum_versions.filter((item) => item.is_active),
      courses: data.courses.filter((item) => item.is_active),
      course_offerings: data.course_offerings.filter((item) => item.is_active),
    },
    programs: data.programs
      .filter((item) => item.is_active && frameworks.has(item.framework_id))
      .map((item) => ({
        id: item.id,
        value: item.code,
        name: item.name_th,
        englishName: item.name_en,
        framework: frameworks.get(item.framework_id)!,
      })),
    workTypes: data.departments.filter((item) => item.is_active).flatMap<
      DepartmentDocumentCatalog["workTypes"][number]
    >((department) => {
      const parent = {
        departmentName: department.name_th,
        departmentCode: department.code,
      };
      // The department itself (when it has no own jobs), then its own jobs, then shared jobs
      // (no department), which are offered under every department, as in the quality document form.
      const own = department.has_sub_department
        ? data.sub_departments.filter((item) => item.is_active && item.department_id === department.id) : [];
      const shared = data.sub_departments.filter((item) => item.is_active && item.department_id === null);
      const self = department.has_sub_department ? [] : [{
        ...parent,
        value: `department:${department.id}`,
        label: `${department.name_th} (${department.code})`,
        subDepartmentCode: null,
        workflow: null,
      }];
      return [...self, ...[...own, ...shared]
        .map((item) => ({
          ...parent,
          value: item.department_id === null ? `sub-department:${item.id}:${department.id}` : `sub-department:${item.id}`,
          label: `${item.name_th} (${department.code}/${item.code})`,
          subDepartmentCode: item.code,
          workflow: item.document_workflow ?? null,
        }))];
    }),
  };
}

// Restore selections saved before the page used database codes and IDs.
const legacyPrograms: Record<string, string> = { md: "M.D.", bpmd: "B.PMD." };
const legacyJobs: Record<string, string> = {
  teaching: "TCH",
  assessment: "ASM",
  admissions: "ADM",
};

export function readDepartmentSelection(
  saved: { curriculum?: unknown; workType?: unknown },
  catalog: DepartmentDocumentCatalog,
): DepartmentSelection {
  const rawProgram = typeof saved.curriculum === "string" ? saved.curriculum : "";
  const program = catalog.programs.find((item) => item.value === rawProgram)
    ?? catalog.programs.find((item) => item.value === legacyPrograms[rawProgram]);
  const rawJob = typeof saved.workType === "string" ? saved.workType : "";
  const job = catalog.workTypes.find((item) => item.value === rawJob)
    ?? catalog.workTypes.find((item) =>
      item.departmentCode === "EDU" && item.subDepartmentCode === legacyJobs[rawJob]);

  return {
    curriculum: program?.value ?? null,
    workType: program || !rawProgram ? (job?.value ?? null) : null,
  };
}
