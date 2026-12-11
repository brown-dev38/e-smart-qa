"use client";

import { useState, useTransition } from "react";
import { Alert, Input, Modal, Select } from "antd";
import toast from "react-hot-toast";
import { correctQualityRevisionAction } from "./documents/version-actions";
import { effectiveDateError } from "@/lib/quality-effective-date";
import type { DocumentVersion, DocumentVersions } from "@/types/quality-document-versions";

export default function QualityDocumentCorrection({ revision, documentDetail, onClose, onSaved }: {
  revision: DocumentVersion;
  documentDetail: Pick<DocumentVersions, "levelId" | "criterionId" | "levelOptions" | "criterionOptions">;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(revision.title);
  const [effectiveDate, setEffectiveDate] = useState(revision.effectiveDate ?? "");
  const [levelId, setLevelId] = useState<number | null>(documentDetail.levelId);
  const [criterionId, setCriterionId] = useState<number | null>(documentDetail.criterionId);
  const [reason, setReason] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dateValidation = effectiveDate ? effectiveDateError(effectiveDate) : null;
  const changed =
    title.trim() !== revision.title ||
    effectiveDate !== (revision.effectiveDate ?? "") ||
    levelId !== documentDetail.levelId ||
    criterionId !== documentDetail.criterionId ||
    !!file;

  function save() {
    if (!changed || !title.trim() || !reason.trim() || dateValidation || pending) return;
    startTransition(async () => {
      const form = new FormData();
      form.set("revisionId", revision.id);
      form.set("lockVersion", String(revision.lockVersion));
      form.set("title", title);
      form.set("effectiveDate", effectiveDate);
      form.set("levelId", levelId === null ? "" : String(levelId));
      form.set("criterionId", criterionId === null ? "" : String(criterionId));
      form.set("reason", reason);
      if (file) form.set("file", file);
      setError(null);
      try {
        const result = await correctQualityRevisionAction(form);
        if (!result.ok) { setError(result.error); return; }
        toast.success("แก้ไขข้อมูลแล้ว โดยคงเลขฉบับเดิม");
        onSaved();
      } catch { setError("บันทึกไม่สำเร็จ กรุณาลองใหม่"); }
    });
  }

  return <Modal open title="แก้ไขข้อมูลฉบับเดิม" onCancel={onClose} onOk={save}
    okText="บันทึกการแก้ไข" cancelText="ยกเลิก" confirmLoading={pending} closable={!pending}
    cancelButtonProps={{ disabled: pending }} okButtonProps={{ disabled: !changed || !title.trim() || !reason.trim() || !!dateValidation }} mask={{ closable: !pending }}>
    <Alert type="info" showIcon title={`คงรหัสเอกสารและเลขฉบับ ${revision.version}`}
      description="ใช้แก้ชื่อเอกสาร วันที่อนุมัติ ระดับเอกสาร เกณฑ์ หรือไฟล์ที่แนบผิด ระบบเก็บข้อมูลและไฟล์ก่อนแก้ไขไว้ในประวัติ หากเนื้อหาเปลี่ยนเป็นฉบับใหม่ ให้ใช้เมนูอัปเดตฉบับใหม่" />
    <div className="mt-4">
      <label className="mb-2 block text-sm font-medium" htmlFor="correction-title">ชื่อเอกสาร *</label>
      <Input id="correction-title" value={title} maxLength={500} disabled={pending} onChange={event => setTitle(event.target.value)} />
    </div>
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="correction-level">ระดับเอกสารคุณภาพ</label>
        <Select
          id="correction-level"
          className="w-full"
          allowClear
          placeholder="ไม่ระบุระดับเอกสาร"
          disabled={pending}
          value={levelId ?? undefined}
          options={documentDetail.levelOptions}
          onChange={(next) => setLevelId(next ?? null)}
        />
      </div>
      <div>
        <label className="mb-2 block text-sm font-medium" htmlFor="correction-effective-date">วันที่อนุมัติ / มีผลใช้</label>
        <Input id="correction-effective-date" type="date" value={effectiveDate} min="1000-01-01" disabled={pending}
          status={dateValidation ? "error" : undefined} aria-invalid={!!dateValidation}
          onChange={event => setEffectiveDate(event.target.value)} />
        {dateValidation
          ? <p role="alert" className="mt-1 text-xs text-red-600">{dateValidation}</p>
          : <p className="mt-1 text-xs text-muted">ไม่เปลี่ยนวันที่ = คงวันที่เดิม ({revision.effectiveDate || "ยังไม่กำหนด"})</p>}
      </div>
    </div>
    <div className="mt-4">
      <label className="mb-2 block text-sm font-medium" htmlFor="correction-criterion">เกณฑ์ (หลักหรือย่อย)</label>
      <Select
        id="correction-criterion"
        className="w-full"
        allowClear
        showSearch={{ optionFilterProp: "label" }}
        placeholder="ไม่ระบุเกณฑ์ หรือค้นหา เช่น WFME1"
        disabled={pending}
        value={criterionId ?? undefined}
        options={documentDetail.criterionOptions}
        virtual={false}
        listHeight={256}
        optionRender={option => <span style={{ paddingInlineStart: Math.max(0, ((option.data as { depth?: number }).depth ?? 1) - 1) * 14 }}>{option.label}</span>}
        notFoundContent="ไม่พบเกณฑ์ที่ค้นหา"
        onChange={(next) => setCriterionId(next ?? null)}
      />
    </div>
    <div className="mt-4">
      <label className="mb-2 block text-sm font-medium" htmlFor="correction-file">เปลี่ยนไฟล์แนบ</label>
      <p className="mb-2 break-words text-xs text-muted">ไฟล์ปัจจุบัน: {revision.fileName || "ยังไม่มีไฟล์"}</p>
      <input id="correction-file" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx" disabled={pending}
        onChange={event => {
          const selected = event.target.files?.[0] ?? null;
          if (selected && (!selected.size || selected.size > 20 * 1024 * 1024 || !/\.(pdf|docx?|xlsx?)$/i.test(selected.name))) {
            setError("เลือกไฟล์ PDF, Word หรือ Excel ที่ไม่ว่างและมีขนาดไม่เกิน 20 MB");
            event.target.value = ""; setFile(null); return;
          }
          setError(null); setFile(selected);
        }} className="block w-full text-sm" />
      <p className="mt-2 text-xs text-muted">ไม่เลือกไฟล์ใหม่ = ใช้ไฟล์เดิม · PDF, Word, Excel ไม่เกิน 20 MB</p>
    </div>
    <div className="mt-4">
      <label className="mb-2 block text-sm font-medium" htmlFor="correction-reason">เหตุผลการแก้ไข *</label>
      <Input.TextArea id="correction-reason" value={reason} maxLength={2000} autoSize={{ minRows: 3, maxRows: 5 }}
        placeholder="เช่น กรอกชื่อเอกสารผิด และแนบไฟล์คนละฉบับ" disabled={pending} onChange={event => setReason(event.target.value)} />
    </div>
    {error && <Alert className="mt-4" type="error" showIcon title={error} />}
  </Modal>;
}
