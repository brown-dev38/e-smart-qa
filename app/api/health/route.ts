import { connection } from "next/server";

/**
 * Answers JSON only when the app itself answers. In IIS maintenance mode every URL, this one
 * included, is rewritten to maintenance.html, so the client sees HTML and reloads into that page
 * (see app/maintenance-check.ts). No auth and no data: it only says the app is up.
 */
export async function GET() {
  await connection(); // always run at request time, never a prerendered copy
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
