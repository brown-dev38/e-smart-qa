import { readFile } from "node:fs/promises";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { workDocumentFilePath } from "@/lib/work-documents";

const PRIVATE = { "Cache-Control": "private, no-store" };

// Work documents are listed to every signed-in user, so any signed-in user may download them.
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401, headers: PRIVATE });
  try {
    const { id } = await context.params;
    if (!/^[1-9]\d{0,19}$/.test(id) || BigInt(id) > BigInt("18446744073709551615")) throw new Error("bad id");
    const row = await prisma.docs_work_documents.findUnique({ where: { id: BigInt(id) }, select: { file_path: true, file_name: true } });
    if (!row) throw new Error("not found");
    const data = await readFile(workDocumentFilePath(row.file_path));
    return new Response(data, { headers: {
      ...PRIVATE,
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(row.file_name)}`,
      "X-Content-Type-Options": "nosniff",
    } });
  } catch { return new Response("Not found", { status: 404, headers: PRIVATE }); }
}
