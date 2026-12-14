/**
 * Roles that may add quality documents: new documents and new versions of existing ones.
 * Everyone else (role "user", inactive or unknown roles) can only view.
 */
const QUALITY_AUTHOR_ROLES = new Set(["admin", "staff"]);

export const QUALITY_AUTHOR_REQUIRED = "บัญชีของคุณไม่มีสิทธิ์เพิ่มเอกสารคุณภาพ";

export function canAddQualityDocuments(role: string | null | undefined): boolean {
  return !!role && QUALITY_AUTHOR_ROLES.has(role);
}
