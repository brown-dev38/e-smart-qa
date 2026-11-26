export type QualityRevisionTarget = {
  id: string; code: string; title: string; description: string; currentVersion: string;
  department?: string; job?: string; level?: string;
  /** Criterion form value: "<framework>::<criterion code>" */
  criterion?: string;
};
