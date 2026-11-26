-- Quality document codes now follow
--   <หน่วยงาน>-<งาน>-<กรอบ+ข้อเกณฑ์>(<ระดับ>)_<ชื่อเอกสาร>_<วันที่อนุมัติ พ.ศ.>
-- Every classification part is optional, so the registry no longer requires
-- a department, program or document level. Each revision keeps the code it
-- was issued under, linked to its registry through document_id.
ALTER TABLE `docs_qa_documents`
  MODIFY `document_code` VARCHAR(400) NOT NULL,
  MODIFY `department_id` INTEGER UNSIGNED NULL,
  MODIFY `program_id` INTEGER UNSIGNED NULL,
  MODIFY `document_level_id` INTEGER UNSIGNED NULL;

ALTER TABLE `docs_qa_document_revisions`
  ADD COLUMN `document_code` VARCHAR(400) NULL,
  ADD COLUMN `registry_snapshot` JSON NULL;

-- Existing revisions keep the code their registry carries today.
UPDATE `docs_qa_document_revisions` r
  JOIN `docs_qa_documents` d ON d.`id` = r.`document_id`
  SET r.`document_code` = d.`document_code`;

CREATE INDEX `docs_qa_document_revisions_document_code_idx` ON `docs_qa_document_revisions`(`document_code`);
