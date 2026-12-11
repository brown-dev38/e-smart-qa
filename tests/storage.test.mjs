import assert from "node:assert/strict";
import test, { after } from "node:test";
import path from "node:path";
import { registerTsResolve, projectRoot } from "./helpers/ts-resolve.mjs";

// lib/work-documents.ts imports Prisma, which builds its client on import; nothing here queries it.
process.env.DATABASE_URL ??= "mysql://unit:unit@127.0.0.1:9/unit";
const hook = registerTsResolve();
after(() => hook.deregister());
const { storageRoot, storageDirectory, storagePath, resolveStoragePath, isPlainFileName } = await import("../lib/storage.ts");
const { qualityFilePath, qualityDownloadFileName, revisionFileUrl, revisionReviewFileUrl, submissionFileUrl, submissionReviewFileUrl } = await import("../lib/quality-document-files.ts");
const { workDocumentFilePath, workDocumentFileUrl } = await import("../lib/work-documents.ts");

function withStorageRoot(value, run) {
  const previous = process.env.STORAGE_ROOT;
  if (value === undefined) delete process.env.STORAGE_ROOT; else process.env.STORAGE_ROOT = value;
  try { return run(); } finally {
    if (previous === undefined) delete process.env.STORAGE_ROOT; else process.env.STORAGE_ROOT = previous;
  }
}

test("files are stored under STORAGE_ROOT, outside the code, or ./storage without it", () => {
  withStorageRoot(String.raw`C:\data\e-smart-qa\storage`, () => {
    assert.equal(storageRoot(), path.resolve(String.raw`C:\data\e-smart-qa\storage`));
    assert.equal(storageDirectory("qa-documents"), path.join(path.resolve(String.raw`C:\data\e-smart-qa\storage`), "qa-documents"));
  });
  withStorageRoot(undefined, () => assert.equal(storageRoot(), path.join(process.cwd(), "storage")));
  withStorageRoot("   ", () => assert.equal(storageRoot(), path.join(process.cwd(), "storage")), "blank means unset");
});

test("the database keeps the same logical path wherever the folder is", () => {
  assert.equal(storagePath("qa-documents", "a.pdf"), "storage/qa-documents/a.pdf");
  withStorageRoot(String.raw`D:\files`, () => {
    assert.equal(resolveStoragePath("qa-documents", "storage/qa-documents/a.pdf"), path.join(path.resolve(String.raw`D:\files`), "qa-documents", "a.pdf"));
    assert.equal(qualityFilePath("storage/qa-documents/a.pdf"), path.join(path.resolve(String.raw`D:\files`), "qa-documents", "a.pdf"));
    assert.equal(workDocumentFilePath("storage/work-documents/b.docx"), path.join(path.resolve(String.raw`D:\files`), "work-documents", "b.docx"));
  });
});

test("paths that could leave the storage folder are rejected", () => {
  const bad = [
    "storage/qa-documents/../secret.pdf", "storage/qa-documents/..", "storage/qa-documents/.", "storage/qa-documents/",
    "storage/qa-documents/a/b.pdf", String.raw`storage/qa-documents/a\b.pdf`, "storage/qa-documents/C:evil.pdf",
    "storage/qa-documents/a\0.pdf", "storage/work-documents/a.pdf", "/etc/passwd", String.raw`C:\Windows\win.ini`, "", null,
  ];
  for (const value of bad) assert.throws(() => qualityFilePath(value), undefined, String(value));
  assert.throws(() => workDocumentFilePath("storage/qa-documents/a.pdf"), undefined, "areas are not interchangeable");
  assert.throws(() => qualityFilePath("/uploads/qa-documents/../../.env"));
  assert.throws(() => workDocumentFilePath("/uploads/work-documents/..%2F.env/x"));
  for (const name of ["a.pdf", "550e8400-e29b-41d4-a716-446655440000.xlsx"]) assert.equal(isPlainFileName(name), true, name);
  for (const name of ["", ".", "..", "a/b", String.raw`a\b`, "a:b"]) assert.equal(isPlainFileName(name), false, name);
});

test("files saved before the storage folder still resolve to public/uploads", () => {
  assert.equal(qualityFilePath("/uploads/qa-documents/old.pdf"), path.join(process.cwd(), "public", "uploads", "qa-documents", "old.pdf"));
  assert.equal(workDocumentFilePath("/uploads/work-documents/old.pdf"), path.join(process.cwd(), "public", "uploads", "work-documents", "old.pdf"));
});

test("downloads go through authenticated routes, never a static path", () => {
  assert.equal(revisionFileUrl(12n), "/api/quality-documents/revisions/12/file");
  assert.equal(revisionReviewFileUrl("12"), "/api/quality-documents/revisions/12/file?purpose=review");
  assert.equal(submissionFileUrl(3n), "/api/quality-documents/submissions/3/file");
  assert.equal(submissionReviewFileUrl(3n), "/api/quality-documents/submissions/3/file?purpose=review");
  assert.equal(workDocumentFileUrl(7n), "/api/work-documents/7/file");
});

test("download names drop review prefixes and duplicate counters", () => {
  assert.equal(qualityDownloadFileName("สำหรับตรวจทาน-คู่มือ.pdf"), "คู่มือ.pdf");
  assert.equal(qualityDownloadFileName("สำหรับตรวจทาน-สำหรับตรวจทาน-คู่มือ (2).pdf"), "คู่มือ.pdf");
  assert.equal(qualityDownloadFileName("report (1) (3).docx"), "report.docx");
  assert.equal(qualityDownloadFileName("plain.xlsx"), "plain.xlsx");
  assert.equal(qualityDownloadFileName("(1).pdf"), "(1).pdf", "a name that is only a counter is kept");
});

test("nothing in the app still writes uploads under public/", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const file of ["lib/quality-document-files.ts", "lib/work-documents.ts"]) {
    const source = await readFile(path.join(projectRoot, file), "utf8");
    assert.doesNotMatch(source, /file_path:\s*`\/uploads/, `${file} must store new files in STORAGE_ROOT`);
  }
});
