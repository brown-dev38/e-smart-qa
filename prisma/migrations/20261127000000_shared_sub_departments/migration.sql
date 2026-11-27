-- A sub-department (ชื่องาน / ประเภทงาน) may now stand alone, shared by every department.
-- MySQL keeps rows with a NULL department_id out of the (department_id, code) unique index,
-- so the application enforces unique codes among shared rows.
ALTER TABLE `docs_sub_departments` DROP FOREIGN KEY `docs_sub_departments_department_id_fkey`;
ALTER TABLE `docs_sub_departments` MODIFY `department_id` INT UNSIGNED NULL;
ALTER TABLE `docs_sub_departments` ADD CONSTRAINT `docs_sub_departments_department_id_fkey`
  FOREIGN KEY (`department_id`) REFERENCES `docs_departments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
