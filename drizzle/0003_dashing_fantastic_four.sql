CREATE TABLE `machine_photos` (
	`machine_id` text PRIMARY KEY NOT NULL,
	`file_id` text NOT NULL,
	FOREIGN KEY (`machine_id`) REFERENCES `machines`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `machine_photo_file` ON `machine_photos` (`file_id`);
--> statement-breakpoint
CREATE TRIGGER machine_photo_scope_insert BEFORE INSERT ON machine_photos
BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM machines m JOIN files f ON f.workspace=m.workspace
  WHERE m.id=NEW.machine_id AND f.id=NEW.file_id AND f.entity_type='machine_photo'
   AND f.entity_id=m.id AND f.mime IN ('image/jpeg','image/png','image/webp')
 ) THEN RAISE(ABORT,'invalid_machine_photo') END;
END;
--> statement-breakpoint
CREATE TRIGGER machine_photo_scope_update BEFORE UPDATE ON machine_photos
BEGIN
 SELECT CASE WHEN NOT EXISTS(
  SELECT 1 FROM machines m JOIN files f ON f.workspace=m.workspace
  WHERE m.id=NEW.machine_id AND f.id=NEW.file_id AND f.entity_type='machine_photo'
   AND f.entity_id=m.id AND f.mime IN ('image/jpeg','image/png','image/webp')
 ) THEN RAISE(ABORT,'invalid_machine_photo') END;
END;
