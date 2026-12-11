export type VersionState = "DRAFT" | "RETURNED" | "PENDING" | "SCHEDULED" | "EFFECTIVE" | "SUPERSEDED" | "WITHDRAWN";
export type DocumentVersion = {
  id: string; version: string; title: string; description: string; changeNote: string;
  /** Code this version was issued under; older versions may carry a previous code. */
  code: string;
  state: VersionState; effectiveDate: string | null; approvedAt: string | null;
  fileName: string | null; previewUrl: string | null; downloadUrl: string | null;
  lockVersion: number; canReschedule: boolean; canCorrect: boolean;
};
export type VersionSelectOption = { value: number; label: string; depth?: number };
export type DocumentVersions = {
  id: string; code: string; title: string; currentVersion: string | null; deleted: boolean;
  archived: boolean; canWithdraw: boolean; registryVersion: number;
  levelId: number | null; criterionId: number | null;
  levelOptions: VersionSelectOption[];
  criterionOptions: { label: string; options: VersionSelectOption[] }[];
  versions: DocumentVersion[];
  today: string;
  corrections: { id: string; revisionId: string; version: string; actor: string; at: string;
    reason: string; previousTitle: string; title: string;
    previousEffectiveDate: string | null; effectiveDate: string | null;
    previousLevelLabel: string | null; levelLabel: string | null;
    previousCriterionLabel: string | null; criterionLabel: string | null;
    previousFileName: string | null; fileName: string | null; originalFileUrl: string | null }[];
};
export type EffectiveDateCommand = { revisionId: string; lockVersion: number; effectiveDate: string };
export type DocumentPreview =
  | { kind: "pdf"; image: string; width: number; height: number; page: number; totalPages: number }
  | { kind: "text"; text: string; truncated: boolean }
  | { kind: "spreadsheet"; sheets: { name: string; rows: string[][]; truncated: boolean }[] };
