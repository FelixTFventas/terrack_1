CREATE TABLE `alert_states` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace` text NOT NULL,
	`user_id` text NOT NULL,
	`read_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `audit` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace` text NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`entity_id` text NOT NULL,
	`details` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `expense_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`expense_id` text NOT NULL,
	`machine_id` text NOT NULL,
	`maintenance_id` text,
	`category` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`amount_cents` integer NOT NULL,
	`quantity` real,
	`unit` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`expense_id`) REFERENCES `expenses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`machine_id`) REFERENCES `machines`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`maintenance_id`) REFERENCES `maintenance`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace` text NOT NULL,
	`supplier_id` text NOT NULL,
	`date` text NOT NULL,
	`due_date` text,
	`reference` text DEFAULT '' NOT NULL,
	`description` text NOT NULL,
	`status` text NOT NULL,
	`exception_reason` text DEFAULT '' NOT NULL,
	`return_reason` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`created_by` text NOT NULL,
	`approved_at` text,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `files` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`name` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`object_key` text NOT NULL,
	`expires` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `machines` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`brand` text NOT NULL,
	`model` text NOT NULL,
	`serial` text DEFAULT '' NOT NULL,
	`year` integer NOT NULL,
	`status` text NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`operator` text DEFAULT '' NOT NULL,
	`hours` real DEFAULT 0 NOT NULL,
	`km` real DEFAULT 0 NOT NULL,
	`hours_offset` real DEFAULT 0 NOT NULL,
	`km_offset` real DEFAULT 0 NOT NULL,
	`hours_segment` integer DEFAULT 0 NOT NULL,
	`km_segment` integer DEFAULT 0 NOT NULL,
	`last_reading` text,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `machine_code` ON `machines` (`workspace`,`code`);--> statement-breakpoint
CREATE TABLE `maintenance` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace` text NOT NULL,
	`machine_id` text NOT NULL,
	`plan_id` text,
	`supplier_id` text,
	`title` text NOT NULL,
	`type` text NOT NULL,
	`system` text DEFAULT 'General' NOT NULL,
	`priority` text NOT NULL,
	`responsible` text DEFAULT '' NOT NULL,
	`status` text NOT NULL,
	`due_date` text,
	`due_hours` real,
	`due_km` real,
	`scheduled_date` text,
	`started_at` text,
	`completed_at` text,
	`completed_hours` real,
	`completed_km` real,
	`notes` text DEFAULT '' NOT NULL,
	`checklist` text DEFAULT '[]' NOT NULL,
	`estimate_cents` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`machine_id`) REFERENCES `machines`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `members` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `member_email` ON `members` (`email`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`expense_id` text NOT NULL,
	`date` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`method` text NOT NULL,
	`reference` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`expense_id`) REFERENCES `expenses`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `plans` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace` text NOT NULL,
	`machine_id` text NOT NULL,
	`title` text NOT NULL,
	`interval_days` integer,
	`interval_hours` real,
	`interval_km` real,
	`active` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`machine_id`) REFERENCES `machines`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `readings` (
	`id` text PRIMARY KEY NOT NULL,
	`machine_id` text NOT NULL,
	`kind` text NOT NULL,
	`raw_value` real NOT NULL,
	`value` real NOT NULL,
	`segment` integer DEFAULT 0 NOT NULL,
	`date` text NOT NULL,
	`author` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`machine_id`) REFERENCES `machines`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`workspace` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace` text NOT NULL,
	`name` text NOT NULL,
	`tax_id` text DEFAULT '' NOT NULL,
	`contact` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`services` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX expense_reference_unique ON expenses(workspace,supplier_id,reference) WHERE reference <> '' AND status <> 'void';
--> statement-breakpoint
CREATE INDEX expense_workspace_date ON expenses(workspace,date);
--> statement-breakpoint
CREATE INDEX maintenance_workspace_status ON maintenance(workspace,status);
--> statement-breakpoint
CREATE INDEX readings_machine_date ON readings(machine_id,kind,date);
--> statement-breakpoint
CREATE TRIGGER payment_balance_guard BEFORE INSERT ON payments BEGIN SELECT CASE WHEN NEW.amount_cents <= 0 OR (SELECT status FROM expenses WHERE id=NEW.expense_id) <> 'approved' OR NEW.amount_cents + COALESCE((SELECT SUM(amount_cents) FROM payments WHERE expense_id=NEW.expense_id),0) > COALESCE((SELECT SUM(amount_cents) FROM expense_lines WHERE expense_id=NEW.expense_id),0) THEN RAISE(ABORT,'payment_exceeds') END; END;
--> statement-breakpoint
CREATE TRIGGER expense_approval_guard BEFORE UPDATE OF status ON expenses WHEN NEW.status = 'approved' BEGIN SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM expense_lines WHERE expense_id=NEW.id) THEN RAISE(ABORT,'invalid_transition') END; SELECT CASE WHEN length(trim(NEW.exception_reason)) < 5 AND NOT EXISTS(SELECT 1 FROM files WHERE entity_type='expense' AND entity_id=NEW.id) THEN RAISE(ABORT,'proof_required') END; END;
--> statement-breakpoint
CREATE TRIGGER line_positive BEFORE INSERT ON expense_lines BEGIN SELECT CASE WHEN NEW.amount_cents <= 0 THEN RAISE(ABORT,'invalid_amount') END; SELECT CASE WHEN (SELECT status FROM expenses WHERE id=NEW.expense_id) NOT IN ('draft','returned') THEN RAISE(ABORT,'approved_immutable') END; END;
--> statement-breakpoint
CREATE TRIGGER line_immutable_delete BEFORE DELETE ON expense_lines WHEN (SELECT status FROM expenses WHERE id=OLD.expense_id) NOT IN ('draft','returned') BEGIN SELECT RAISE(ABORT,'approved_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER expense_paid_void_guard BEFORE UPDATE OF status ON expenses WHEN NEW.status='void' AND EXISTS(SELECT 1 FROM payments WHERE expense_id=NEW.id) BEGIN SELECT RAISE(ABORT,'payment_exceeds'); END;
--> statement-breakpoint
CREATE TRIGGER maintenance_next_cycle AFTER UPDATE OF status ON maintenance WHEN NEW.status='completed' AND OLD.status <> 'completed' AND NEW.plan_id IS NOT NULL BEGIN INSERT INTO maintenance(id,workspace,machine_id,plan_id,supplier_id,title,type,system,priority,responsible,status,due_date,due_hours,due_km,scheduled_date,notes,checklist,estimate_cents,created_at) SELECT 'cycle-'||lower(hex(randomblob(16))),NEW.workspace,NEW.machine_id,NEW.plan_id,NEW.supplier_id,NEW.title,'preventive',NEW.system,NEW.priority,NEW.responsible,'scheduled',CASE WHEN p.interval_days IS NOT NULL THEN date(NEW.completed_at,'-5 hours','+'||p.interval_days||' days') END,CASE WHEN p.interval_hours IS NOT NULL THEN NEW.completed_hours+p.interval_hours END,CASE WHEN p.interval_km IS NOT NULL THEN NEW.completed_km+p.interval_km END,CASE WHEN p.interval_days IS NOT NULL THEN date(NEW.completed_at,'-5 hours','+'||p.interval_days||' days') END,'Generado desde la intervención anterior.',COALESCE((SELECT json_group_array(json_object('id',json_extract(value,'$.id'),'title',json_extract(value,'$.title'),'done',json('false'))) FROM json_each(NEW.checklist)),'[]'),NEW.estimate_cents,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM plans p WHERE p.id=NEW.plan_id AND p.active=1; END;
