import path from "node:path";

/**
 * Uploaded files live outside the code, so a redeploy never touches them.
 * Production sets STORAGE_ROOT (e.g. C:\data\e-smart-qa\storage); without it, ./storage is used.
 *
 * The database keeps logical paths such as "storage/qa-documents/<uuid>.pdf"; only the
 * folder they resolve to changes, so moving the storage needs no data migration.
 */
export type StorageArea = "qa-documents" | "work-documents";

export function storageRoot(): string {
  const configured = process.env.STORAGE_ROOT?.trim();
  return configured ? path.resolve(configured) : path.join(/* turbopackIgnore: true */ process.cwd(), "storage");
}

export function storageDirectory(area: StorageArea): string {
  return path.join(storageRoot(), area);
}

/** The logical path stored in the database for a file in an area. */
export function storagePath(area: StorageArea, name: string): string {
  return `storage/${area}/${name}`;
}

/**
 * Resolves a logical path written by storagePath to a file on disk.
 * Only a bare file name inside the expected area is accepted, never a nested or relative path.
 */
export function resolveStoragePath(area: StorageArea, value: string): string {
  const prefix = `storage/${area}/`;
  const name = typeof value === "string" && value.startsWith(prefix) ? value.slice(prefix.length) : "";
  if (!isPlainFileName(name)) throw new Error("เส้นทางไฟล์ไม่ถูกต้อง");
  return path.join(storageDirectory(area), name);
}

export function isPlainFileName(name: string): boolean {
  return !!name && name === path.basename(name) && !/[\\/:\0]/.test(name) && name !== "." && name !== "..";
}
