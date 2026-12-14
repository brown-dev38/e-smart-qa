import { auth } from "@/lib/auth";
import { loadMasterData } from "@/lib/master-data";
import { loadUserDirectory } from "@/lib/user-directory";
import { loadOwnProfile } from "@/lib/user-profile";
import { buildDocumentCatalog } from "@/lib/quality-document-catalog";
import { buildDepartmentDocumentCatalog } from "@/lib/department-documents";
import { loadOverviewData } from "@/lib/overview-data";
import { canAddQualityDocuments } from "@/lib/quality-permissions";
import { connection } from "next/server";
import Dashboard from "./dashboard";

export const instant = false;

const roleLabel: Record<string, string> = {
  admin: "ผู้ดูแลระบบ",
  staff: "เจ้าหน้าที่",
  user: "ผู้ใช้งาน",
};

export default async function Home() {
  await connection();
  const session = await auth();

  if (!session?.user) {
    return (
      <div className="flex min-h-dvh items-center justify-center px-6">
        <div className="text-center">
          <p className="text-sm text-muted">ต้องเข้าสู่ระบบก่อนใช้งาน</p>
          <a
            href="/login"
            className="mt-3 inline-block text-sm font-medium text-accent underline underline-offset-4"
          >
            ไปที่หน้าเข้าสู่ระบบ
          </a>
        </div>
      </div>
    );
  }

  const { name, role } = session.user;
  const roleText = role ? (roleLabel[role] ?? role) : "ไม่ระบุบทบาท";
  const canManage = role === "admin";
  const canAddDocuments = canAddQualityDocuments(role);
  const masterData = await loadMasterData();
  const [userDirectory, ownProfile, documentCatalog, overviewData] = await Promise.all([
    canManage ? loadUserDirectory() : Promise.resolve(null),
    Promise.resolve(loadOwnProfile(session.user.id)),
    Promise.resolve(buildDocumentCatalog(masterData)),
    loadOverviewData({ id: session.user.id, admin: canManage }),
  ]);

  return (
    <Dashboard
      userId={session.user.id}
      name={name || "ผู้ใช้งาน"}
      role={roleText}
      canManage={canManage}
      canAddDocuments={canAddDocuments}
      settings={canManage ? masterData : null}
      userDirectory={userDirectory}
      ownProfile={ownProfile}
      documentCatalog={documentCatalog}
      departmentDocumentCatalog={buildDepartmentDocumentCatalog(masterData)}
      overviewData={overviewData}
    />
  );
}
