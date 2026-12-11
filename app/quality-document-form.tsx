"use client";

import { startTransition, useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Alert, Button, Card, DatePicker, Descriptions, Form, Input, Modal, Popover, Segmented, Select, Upload, type UploadFile } from "antd";
import thTH from "antd/locale/th_TH";
import dayjs from "dayjs";
import buddhistEra from "dayjs/plugin/buddhistEra";
import "dayjs/locale/th";
import { Copy, Eye, FileText, Info, Paperclip, RotateCcw, Save, Trash2, UploadCloud } from "lucide-react";
import toast from "react-hot-toast";
import { EMPTY_DOCUMENT, documentCodeParts, findCriterionChoice, jobOptionsFor, previewDocumentCode, readDocumentDraft, type DocumentCatalog, type DocumentFormValues } from "@/lib/quality-document-catalog";
import { buddhistDate, buddhistYear, MANUAL_CODE_MAX, manualCodeError, normalizeManualCode, normalizeQualityTitle, QUALITY_TITLE_MAX, qualityTitleError } from "@/lib/quality-document-code";
import { documentDraftKey } from "@/lib/quality-document-draft";
import { listQualityRevisionTargetsAction, saveQualityDocumentAction } from "./documents/actions";
import QualityDocumentVersions from "./quality-document-versions";
import { effectiveDateError, qualityToday } from "@/lib/quality-effective-date";
import type { QualityRevisionTarget } from "@/types/quality-document-schedule";
import "./quality-document-form.css";

const THAI_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

function thaiDate(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return `${day} ${THAI_MONTHS[month - 1]} พ.ศ. ${buddhistYear(year)}`;
}

dayjs.extend(buddhistEra);

// Thai calendar with พ.ศ. years in the field, the year panel and the panel header.
const BUDDHIST_PICKER_LOCALE = {
  ...thTH.DatePicker!,
  lang: { ...thTH.DatePicker!.lang, locale: "th", yearFormat: "BBBB", cellYearFormat: "BBBB", fieldDateFormat: "D MMMM BBBB" },
} as NonNullable<typeof thTH.DatePicker>;

/** Approval date picked from a calendar in พ.ศ.; the value stays an ISO (ค.ศ.) date. */
function BuddhistDateInput({ value, onChange, id, disabled }: { value?: string; onChange?: (value: string) => void; id?: string; disabled?: boolean }) {
  return <DatePicker id={id} disabled={disabled} className="w-full" locale={BUDDHIST_PICKER_LOCALE}
    format="D MMMM BBBB" inputReadOnly allowClear={false} placeholder="เลือกวันที่อนุมัติ"
    value={value ? dayjs(value, "YYYY-MM-DD") : null}
    onChange={date => { if (date) onChange?.(date.format("YYYY-MM-DD")); }} />;
}

export default function QualityDocumentForm({ userId, catalog, initialDocumentId }: { userId: string; catalog: DocumentCatalog; initialDocumentId?: string }) {
  const [form] = Form.useForm<DocumentFormValues>();
  const values = (Form.useWatch([], { form, preserve: true }) ?? EMPTY_DOCUMENT) as DocumentFormValues;
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [restored, setRestored] = useState(false);
  const [needsAttachment, setNeedsAttachment] = useState(false);
  const [saving, startSaving] = useTransition();
  const [saved, setSaved] = useState<{ code: string; id: string; status: string; date: string } | null>(null);
  const [targets, setTargets] = useState<QualityRevisionTarget[]>([]);
  const [targetsError, setTargetsError] = useState<string | null>(null);
  const [loadingTargets, startLoadingTargets] = useTransition();
  const [openedDocument, setOpenedDocument] = useState<string | null>(null);
  const initializedRevision = useRef(false);
  const draftKey = documentDraftKey(userId);
  const department = catalog.departments.find(item => item.value === values.department);
  const jobOptions = jobOptionsFor(catalog, department?.value);
  const revisionMode = values.documentMode === "revision";
  const manualCodeMode = !revisionMode && values.codeMode === "manual";
  const target = targets.find(document => document.id === values.documentId);
  const code = previewDocumentCode(values, catalog);
  const codeParts = documentCodeParts(values, catalog);
  const pendingApproval = !!values.effectiveDate && values.effectiveDate > qualityToday();
  const showClassification = !revisionMode || !!target;

  useEffect(() => {
    if (initialDocumentId) return;
    try {
      const draft = readDocumentDraft(localStorage.getItem(draftKey), catalog);
      if (draft) startTransition(() => {
        form.setFieldsValue({ ...draft.values, effectiveDate: draft.values.effectiveDate ?? qualityToday() });
        setRestored(true);
        setNeedsAttachment(draft.hadAttachment);
      });
    } catch { /* The form also works without browser storage. */ }
  }, [draftKey, form, catalog, initialDocumentId]);

  const applyTarget = useCallback((document: QualityRevisionTarget) => {
    // Classification starts from the current registry and may be changed for the new code.
    form.setFieldsValue({
      documentId: document.id, title: document.title, description: document.description,
      department: document.department, job: document.job, level: document.level,
      criterion: findCriterionChoice(catalog, document.criterion)?.value, effectiveDate: qualityToday(),
    });
  }, [catalog, form]);

  const loadTargets = useCallback(() => startLoadingTargets(async () => {
    try {
      const result = await listQualityRevisionTargetsAction();
      if (result.ok) {
        setTargets(result.documents); setTargetsError(null);
        if (initialDocumentId && !initializedRevision.current) {
          const selected = result.documents.find(document => document.id === initialDocumentId);
          form.setFieldsValue({ documentMode: "revision" });
          if (selected) { applyTarget(selected); initializedRevision.current = true; }
          else {
            form.setFieldsValue({ documentId: initialDocumentId });
            setTargetsError("เอกสารนี้ไม่พร้อมเพิ่มฉบับใหม่ อาจมีฉบับร่างหรือฉบับรออนุมัติอยู่แล้ว กรุณารีเฟรชรายการเอกสาร");
          }
        }
      }
      else setTargetsError(result.error);
    } catch { setTargetsError("โหลดรายการเอกสารเดิมไม่สำเร็จ"); }
  }), [form, initialDocumentId, applyTarget]);
  useEffect(loadTargets, [loadTargets]);

  function saveDraft() {
    try {
      localStorage.setItem(draftKey, JSON.stringify({ values: form.getFieldsValue(true), hadAttachment: files.length > 0 || needsAttachment }));
      setRestored(true);
      toast.success("เก็บข้อมูลไว้กรอกต่อในเครื่องนี้แล้ว ไฟล์แนบต้องเลือกใหม่เมื่อเปิดครั้งถัดไป");
    } catch { toast.error("เก็บข้อมูลไม่ได้ กรุณาตรวจสอบพื้นที่จัดเก็บของเบราว์เซอร์"); }
  }
  function resetForm() {
    form.resetFields(); setFiles([]); setRestored(false); setNeedsAttachment(false);
    try { localStorage.removeItem(draftKey); }
    catch { toast.error("ล้างแบบฟอร์มแล้ว แต่ลบข้อมูลที่เก็บในเครื่องไม่ได้"); }
  }
  async function copyCode(value: string) {
    try { await navigator.clipboard.writeText(value); toast.success("คัดลอกรหัสเอกสารแล้ว"); }
    catch { toast.error("คัดลอกรหัสไม่ได้ กรุณาเลือกรหัสแล้วคัดลอกด้วยตนเอง"); }
  }
  function saveDocument() {
    const current = form.getFieldsValue(true) as DocumentFormValues;
    const expectedCode = previewDocumentCode(current, catalog);
    if (!expectedCode) {
      toast.error(current.documentMode !== "revision" && current.codeMode === "manual"
        ? "กรุณาระบุรหัสเอกสาร ชื่อเอกสาร และวันที่อนุมัติให้ถูกต้อง"
        : "กรุณาระบุชื่อเอกสารและวันที่อนุมัติให้ถูกต้อง");
      return;
    }
    const file = files[0]?.originFileObj as File | undefined;
    if (!file) { toast.error("กรุณาแนบไฟล์เอกสาร"); return; }
    const payload = new FormData();
    const isManual = current.documentMode !== "revision" && current.codeMode === "manual";
    for (const [key, value] of Object.entries({
      department: current.department, job: jobOptions.some(item => item.value === current.job) ? current.job : undefined, criterion: current.criterion, level: current.level,
      title: normalizeQualityTitle(current.title), description: current.description, effectiveDate: current.effectiveDate, expectedDocumentCode: expectedCode,
      codeMode: isManual ? "manual" : "auto",
      ...(isManual ? { customCode: normalizeManualCode(current.customCode) } : {}),
    })) payload.set(key, value ?? "");
    if (current.documentMode === "revision") payload.set("documentId", current.documentId ?? "");
    payload.set("file", file);
    startSaving(async () => {
      try {
        const result = await saveQualityDocumentAction(payload);
        if (!result.ok) {
          toast.error(result.error); setReviewOpen(false);
          if (result.field === "title") form.setFields([{ name: "title", errors: [result.error] }]);
          if (result.field === "customCode") form.setFields([{ name: "customCode", errors: [result.error] }]);
          return;
        }
        setSaved({ code: result.documentCode, id: result.documentId, status: result.status ?? "DRAFT", date: result.effectiveDate ?? "" });
        toast.success("บันทึกเอกสารแล้ว"); setReviewOpen(false); resetForm();
        loadTargets();
      } catch { toast.error("เชื่อมต่อไม่สำเร็จ กรุณาลองบันทึกอีกครั้ง"); }
    });
  }
  async function preview() {
    try { await form.validateFields(); if (!files.length) { toast.error("กรุณาแนบไฟล์เอกสาร"); return; } setReviewOpen(true); }
    catch { toast.error("กรุณากรอกข้อมูลที่จำเป็นให้ครบถ้วน"); }
  }
  const summary = [
    { key: "department", label: "หน่วยงาน", children: department?.label || "ไม่ระบุ" },
    { key: "job", label: "ชื่องาน", children: jobOptions.find(item => item.value === values.job)?.label || "ไม่ระบุ" },
    { key: "criterion", label: "เกณฑ์", children: findCriterionChoice(catalog, values.criterion)?.label || "ไม่ระบุ" },
    { key: "level", label: "ระดับเอกสารคุณภาพ", children: catalog.levels.find(item => item.value === values.level)?.label || "ไม่ระบุ" },
    { key: "date", label: "วันที่อนุมัติ", children: values.effectiveDate ? `${thaiDate(values.effectiveDate)}${pendingApproval ? " · รออนุมัติ" : ""}` : "—" },
  ];

  return <Form<DocumentFormValues> form={form} name="quality-document" layout="vertical" initialValues={{ ...EMPTY_DOCUMENT, effectiveDate: qualityToday() }} disabled={saving}
    scrollToFirstError={{ focus: true }} onFinish={saveDocument}
    onFinishFailed={() => toast.error("กรุณากรอกข้อมูลที่จำเป็นให้ครบถ้วน", { id: "document-validation" })}
    className="qa-document-form">
    {saved && <Alert className="mb-3" type="success" showIcon
      title={saved.status === "PUBLISHED" ? "อนุมัติและมีผลใช้บังคับแล้ว" : `บันทึกแล้ว · รออนุมัติถึงวันที่ ${saved.date ? thaiDate(saved.date) : "กำหนด"}`}
      description={<span className="break-all font-mono text-xs">{saved.code}</span>}
      action={<div className="flex flex-wrap gap-2"><Button size="small" onClick={() => copyCode(saved.code)} icon={<Copy size={14} aria-hidden="true" />}>คัดลอก</Button><Button size="small" type="primary" onClick={() => setOpenedDocument(saved.id)}>ดูรายละเอียดเอกสาร</Button></div>} />}
    <Card size="small">
      <div className="qa-form-columns">
        <section className="min-w-0" aria-labelledby="qa-category-title">
          <h2 id="qa-category-title" className="qa-form-section-title">1. จัดหมวดหมู่เอกสาร <span className="font-normal text-muted">(ไม่บังคับ)</span></h2>
          <Form.Item name="documentMode" label="ประเภทการเพิ่มเอกสาร">
            <Segmented block options={[{ value: "new", label: "เอกสารใหม่" }, { value: "revision", label: "เวอร์ชันของเอกสารเดิม" }]}
              onChange={(next) => {
                form.setFieldValue("documentId", undefined);
                if (next === "revision") form.setFieldValue("codeMode", "auto");
                setFiles([]);
              }} />
          </Form.Item>
          {revisionMode && <>
            <Form.Item name="documentId" label="เอกสารเดิม" rules={[{ required: true, message: "กรุณาเลือกเอกสารเดิม" }, {
              validator: (_, value) => !value || targets.some(document => document.id === value) ? Promise.resolve() : Promise.reject(new Error("เอกสารที่เลือกไม่พร้อมเพิ่มเวอร์ชัน กรุณาเลือกรายการใหม่")),
            }]}>
              <Select showSearch={{ optionFilterProp: "label" }} loading={loadingTargets} placeholder="เลือกรหัสหรือชื่อเอกสารเดิม"
                options={targets.map(document => ({ value: document.id, label: `${document.code} — ${document.title}` }))}
                notFoundContent="ไม่พบเอกสารที่พร้อมเพิ่มเวอร์ชัน หรือมีฉบับรออนุมัติอยู่แล้ว"
                onChange={id => { const document = targets.find(item => item.id === id); if (document) applyTarget(document); setFiles([]); }} />
            </Form.Item>
            {targetsError && <Alert className="mb-4" type="error" showIcon title={targetsError} action={<Button onClick={loadTargets}>ลองใหม่</Button>} />}
            {target && <Alert className="mb-4" type="info" showIcon title={`ฉบับเดิม ${target.currentVersion} ยังมีผลใช้บังคับ`}
              description={<>รหัสเดิม <span className="break-all font-mono">{target.code}</span> ยังใช้จนถึงวันที่อนุมัติฉบับใหม่ ระบบเก็บรหัสเดิมไว้ในประวัติของเอกสารเดียวกัน</>} />}
          </>}
          {showClassification && <div className="grid gap-x-4 sm:grid-cols-2">
            <Form.Item name="department" label="หน่วยงาน">
              <Select allowClear placeholder="ไม่ระบุหน่วยงาน" options={catalog.departments.map(item => ({ value: item.value, label: item.label }))}
                onChange={(next?: string) => {
                  if (!jobOptionsFor(catalog, next).some(item => item.value === form.getFieldValue("job"))) form.setFieldValue("job", undefined);
                }} />
            </Form.Item>
            <Form.Item name="job" label="ชื่องาน">
              <Select allowClear placeholder={jobOptions.length ? "ไม่ระบุชื่องาน" : department ? "หน่วยงานนี้ไม่มีงานย่อย" : "ยังไม่มีงานที่ไม่ผูกหน่วยงาน"}
                disabled={saving || !jobOptions.length} options={jobOptions} />
            </Form.Item>
            <Form.Item name="criterion" label="เกณฑ์ (หลักหรือย่อย)" className="sm:col-span-2">
              <Select allowClear placeholder="ไม่ระบุเกณฑ์ หรือค้นหา เช่น WFME1" showSearch={{ optionFilterProp: "label" }}
                options={catalog.criterionChoices} virtual={false} listHeight={256} classNames={{ popup: { root: "qa-criterion-dropdown" } }}
                optionRender={option => <span style={{ paddingInlineStart: Math.max(0, ((option.data as { depth?: number }).depth ?? 1) - 1) * 14 }}>{option.label}</span>}
                notFoundContent="ไม่พบเกณฑ์ที่ค้นหา" />
            </Form.Item>
            <Form.Item name="level" label="ระดับเอกสารคุณภาพ" className="sm:col-span-2">
              <Select allowClear placeholder="ไม่ระบุระดับเอกสาร" options={catalog.levels} />
            </Form.Item>
          </div>}
        </section>
        <section className="min-w-0" aria-labelledby="qa-content-title">
          <h2 id="qa-content-title" className="qa-form-section-title">2. ชื่อ วันที่อนุมัติ และไฟล์เอกสาร</h2>
          {!revisionMode && (
            <Form.Item name="codeMode" label="รูปแบบการออกรหัสเอกสาร">
              <Segmented
                block
                options={[
                  { value: "auto", label: "ออกรหัสอัตโนมัติตามระบบ" },
                  { value: "manual", label: "กำหนดรหัสเอง (เอกสารเดิม)" },
                ]}
              />
            </Form.Item>
          )}
          {manualCodeMode && (
            <Form.Item
              name="customCode"
              label="รหัสเอกสาร (กำหนดเอง)"
              extra="ระบุรหัสเดิมของเอกสาร สูงสุด 100 ตัวอักษร · ห้ามซ้ำกับรหัสที่มีในระบบ"
              rules={[
                {
                  validator: (_, value) => {
                    const error = manualCodeError(normalizeManualCode(value));
                    return error ? Promise.reject(new Error(error)) : Promise.resolve();
                  },
                },
              ]}
            >
              <Input placeholder="เช่น QA-MED-001 หรือ พย.01/2568" maxLength={MANUAL_CODE_MAX} showCount />
            </Form.Item>
          )}
          <Form.Item name="title" label="ชื่อเอกสาร" extra="ใช้เป็นส่วนหนึ่งของรหัสและชื่อไฟล์ ห้ามซ้ำกับเอกสารอื่น" rules={[{
            validator: (_, value) => { const error = qualityTitleError(normalizeQualityTitle(value)); return error ? Promise.reject(new Error(error)) : Promise.resolve(); },
          }]}>
            <Input placeholder="เช่น ระเบียบปฏิบัติระบบเอกสารคุณภาพ" maxLength={QUALITY_TITLE_MAX} showCount />
          </Form.Item>
          <Form.Item name="effectiveDate" label="วันที่อนุมัติ (พ.ศ.)" rules={[{
            validator: (_, value) => { const error = effectiveDateError(value); return error ? Promise.reject(new Error(error.replace("วันที่มีผลใช้บังคับ", "วันที่อนุมัติ"))) : Promise.resolve(); },
          }]} extra={pendingApproval
            ? "วันที่อนุมัติยังไม่ถึง เอกสารจะอยู่สถานะรออนุมัติ และมีผลใช้อัตโนมัติเมื่อถึงวันนั้น"
            : "อนุมัติและมีผลใช้ทันทีเมื่อบันทึก"}>
            <BuddhistDateInput disabled={saving} />
          </Form.Item>
          <Form.Item name="description" label="คำอธิบาย (ไม่บังคับ)">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} maxLength={2000} placeholder="ขอบเขตหรือรายละเอียดเพิ่มเติม" />
          </Form.Item>
          <label className="mb-2 block text-[13px]">ไฟล์เอกสาร <span className="text-red-500">*</span></label>
          {needsAttachment && !files.length && <Alert className="mb-2" type="warning" showIcon title="เลือกไฟล์แนบอีกครั้ง ไฟล์ไม่ถูกเก็บในเครื่อง" />}
          <Upload.Dragger accept=".pdf,.doc,.docx,.xls,.xlsx" maxCount={1} fileList={files} disabled={saving}
            beforeUpload={file => {
              if (!/\.(pdf|docx?|xlsx?)$/i.test(file.name)) { toast.error("รองรับไฟล์ PDF, Word และ Excel"); return Upload.LIST_IGNORE; }
              if (file.size > 20 * 1024 * 1024) { toast.error("ไฟล์ต้องมีขนาดไม่เกิน 20 MB"); return Upload.LIST_IGNORE; }
              return false;
            }}
            onChange={({ fileList }) => { setFiles(fileList); if (fileList.length) setNeedsAttachment(false); }}
            iconRender={() => <FileText size={16} aria-hidden="true" />} showUploadList={{ showPreviewIcon: false, removeIcon: <Trash2 size={15} aria-hidden="true" /> }}>
            <div className="flex items-center justify-center gap-3"><UploadCloud size={24} className="text-accent" aria-hidden="true" />
              <div className="text-left"><p className="text-sm">เลือกไฟล์ หรือลากมาวาง</p><p className="mt-1 text-xs text-muted">PDF, Word, Excel · ไม่เกิน 20 MB</p></div>
            </div>
          </Upload.Dragger>
        </section>
      </div>
      <div className="qa-form-code-row mt-4">
        <div className="min-w-0 flex-1"><span className="text-xs text-muted">{revisionMode && target ? "รหัสเอกสารฉบับใหม่" : manualCodeMode ? "รหัสเอกสาร (กำหนดเอง)" : "รหัสเอกสาร"}</span>
          <output id="document-code-preview" className="mt-1 block break-all font-mono text-xs" aria-live="polite">
            {manualCodeMode ? (
              normalizeManualCode(values.customCode) || <span className="qa-code-placeholder">ระบุรหัสเอกสารเดิม</span>
            ) : (
              <>
                {/* Shows each part as soon as it is chosen; missing title/date stay as muted placeholders. */}
                {codeParts.head && <>{codeParts.head}_</>}
                {codeParts.title ?? <span className="qa-code-placeholder">ชื่อเอกสาร</span>}_
                {codeParts.date ?? <span className="qa-code-placeholder">วันที่อนุมัติ</span>}
              </>
            )}
          </output>
          {!code && <span className="mt-1 block text-xs text-muted">{manualCodeMode ? "ระบุรหัสเอกสาร ชื่อเอกสาร และวันที่อนุมัติให้ครบ" : "ระบุชื่อเอกสารและวันที่อนุมัติให้ครบเพื่อออกรหัส"}</span>}
          {code && <span className="mt-1 block text-xs text-muted">{pendingApproval ? `รออนุมัติ · มีผลวันที่ ${thaiDate(values.effectiveDate!)}` : "มีผลใช้ทันทีเมื่อบันทึก"}</span>}
        </div>
        <Popover trigger="click" title="รหัสเอกสาร" content={<div className="max-w-72 text-sm leading-6">หน่วยงาน-ชื่องาน-เกณฑ์-ระดับ_ชื่อเอกสาร_วันที่อนุมัติ พ.ศ.<br />ส่วนที่ไม่ได้เลือกจะถูกข้าม<br />ฉบับใหม่ได้รหัสใหม่ตามชื่อและวันที่อนุมัติ ส่วนรหัสเดิมยังอยู่ในประวัติของเอกสารเดียวกัน<br />แก้ชื่อหลังอนุมัติ รหัสยังคงเดิม</div>}>
          <Button type="text" size="small" aria-label="วิธีออกรหัสเอกสาร" icon={<Info size={16} aria-hidden="true" />} />
        </Popover>
      </div>
    </Card>
    <div className="qa-document-actions">
      <div className="qa-form-secondary-actions">
        <Button type="text" onClick={resetForm} disabled={saving} icon={<RotateCcw size={15} aria-hidden="true" />}>ล้างข้อมูล</Button>
        <Button type="text" onClick={saveDraft} disabled={saving}>{restored ? "เก็บข้อมูลต่อ" : "เก็บไว้กรอกต่อ"}</Button>
      </div>
      <Button onClick={preview} disabled={saving} icon={<Eye size={16} aria-hidden="true" />}>ตรวจสอบก่อนบันทึก</Button>
      <Button type="primary" htmlType="submit" loading={saving} icon={<Save size={16} aria-hidden="true" />}>บันทึกเอกสาร</Button>
    </div>
    <Modal title="ตรวจสอบก่อนบันทึก" open={reviewOpen} onCancel={() => { if (!saving) setReviewOpen(false); }} width={660}
      styles={{ body: { maxHeight: "65dvh", overflowY: "auto" } }} mask={{ closable: false }}
      footer={<div className="flex justify-end gap-2"><Button onClick={() => setReviewOpen(false)} disabled={saving}>กลับไปแก้ไข</Button><Button type="primary" loading={saving} onClick={saveDocument}>บันทึกเอกสาร</Button></div>}>
      <h2 className="mb-2 break-words font-semibold">{values.title}</h2>
      <p className="mb-4 break-all font-mono text-xs text-accent">{code}</p>
      {revisionMode && target && <p className="mb-4 break-all text-xs text-muted">รหัสเดิม: <span className="font-mono">{target.code}</span></p>}
      <Descriptions column={1} size="small" items={summary} />
      {values.description && <p className="mt-3 whitespace-pre-wrap break-words text-sm text-muted">{values.description}</p>}
      {files[0] && <p className="mt-3 flex items-center gap-2 break-all text-sm"><Paperclip size={15} aria-hidden="true" />{files[0].name}</p>}
      <p className="mt-4 text-xs text-muted">{pendingApproval
        ? `เอกสารจะอยู่สถานะรออนุมัติ และมีผลใช้อัตโนมัติวันที่ ${values.effectiveDate ? buddhistDate(values.effectiveDate) : ""}`
        : "เอกสารจะอนุมัติและมีผลใช้ทันทีเมื่อบันทึก"}{revisionMode ? " ฉบับเดิมยังใช้งานได้จนถึงวันนั้น" : ""}</p>
    </Modal>
    {openedDocument && <QualityDocumentVersions documentId={openedDocument} onClose={() => setOpenedDocument(null)} onChanged={loadTargets} />}
  </Form>;
}
