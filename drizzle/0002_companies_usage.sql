-- Existing installations keep their data in the legacy company's two spaces.
CREATE TABLE companies (
 id text PRIMARY KEY NOT NULL,
 name text NOT NULL,
 created_by text NOT NULL,
 created_at text NOT NULL
);
--> statement-breakpoint
INSERT INTO companies VALUES ('legacy','Mi empresa','migration',strftime('%Y-%m-%dT%H:%M:%fZ','now'));
--> statement-breakpoint
CREATE TABLE company_spaces (
 id text PRIMARY KEY NOT NULL,
 company_id text NOT NULL REFERENCES companies(id),
 mode text NOT NULL CHECK(mode IN ('live','demo')),
 UNIQUE(company_id,mode)
);
--> statement-breakpoint
INSERT INTO company_spaces VALUES ('live','legacy','live'),('demo','legacy','demo');
--> statement-breakpoint
ALTER TABLE members ADD company_id text NOT NULL DEFAULT 'legacy' REFERENCES companies(id);
--> statement-breakpoint
DROP INDEX member_email;
--> statement-breakpoint
CREATE UNIQUE INDEX member_company_email ON members(company_id,email);
--> statement-breakpoint
CREATE UNIQUE INDEX member_company_user ON members(company_id,user_id) WHERE user_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE machines ADD usage_mode text NOT NULL DEFAULT 'meter' CHECK(usage_mode IN ('meter','manual'));
--> statement-breakpoint
ALTER TABLE machines ADD revision integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TRIGGER machine_revision AFTER UPDATE ON machines WHEN NEW.revision=OLD.revision
BEGIN UPDATE machines SET revision=OLD.revision+1 WHERE id=NEW.id; END;
--> statement-breakpoint
CREATE TABLE machine_assignments (
 id text PRIMARY KEY NOT NULL,
 machine_id text NOT NULL REFERENCES machines(id),
 member_id text NOT NULL REFERENCES members(id),
 assigned_at text NOT NULL,
 revoked_at text
);
--> statement-breakpoint
CREATE UNIQUE INDEX assignment_active ON machine_assignments(machine_id,member_id) WHERE revoked_at IS NULL;
--> statement-breakpoint
CREATE TRIGGER assignment_revision_insert AFTER INSERT ON machine_assignments
BEGIN UPDATE machines SET revision=revision+1 WHERE id=NEW.machine_id; END;
--> statement-breakpoint
CREATE TRIGGER assignment_revision_update AFTER UPDATE ON machine_assignments
BEGIN UPDATE machines SET revision=revision+1 WHERE id=NEW.machine_id; END;
--> statement-breakpoint
-- No automatic conversion of ambiguous operator names into access permissions.
CREATE TRIGGER assignment_company_guard BEFORE INSERT ON machine_assignments
BEGIN
 SELECT CASE WHEN NOT EXISTS (
  SELECT 1 FROM machines m JOIN company_spaces s ON s.id=m.workspace
  JOIN members u ON u.company_id=s.company_id
  WHERE m.id=NEW.machine_id AND u.id=NEW.member_id AND u.active=1 AND u.role='operator'
 ) THEN RAISE(ABORT,'assignment_company') END;
END;
--> statement-breakpoint
-- Transaction assertion: a stale read aborts the entire D1 batch.
CREATE TABLE write_guards (id text PRIMARY KEY NOT NULL, valid integer NOT NULL CHECK(valid=1));
--> statement-breakpoint
CREATE TABLE usage_logs (
 id text PRIMARY KEY NOT NULL,
 workspace text NOT NULL REFERENCES company_spaces(id),
 machine_id text NOT NULL REFERENCES machines(id),
 member_id text NOT NULL REFERENCES members(id),
 kind text NOT NULL CHECK(kind IN ('usage','fault')),
 mode text NOT NULL CHECK(mode IN ('meter','manual','fault')),
 date text NOT NULL,
 started_at text,
 ended_at text,
 pause_minutes integer NOT NULL DEFAULT 0,
 meter_start real,
 meter_end real,
 meter_segment integer,
 hours real NOT NULL DEFAULT 0 CHECK(hours>=0 AND hours<=24),
 location text NOT NULL DEFAULT '',
 notes text NOT NULL DEFAULT '',
 severity text NOT NULL DEFAULT 'normal',
 client_created_at text NOT NULL,
 received_at text NOT NULL,
 status text NOT NULL CHECK(status IN ('accepted','review','rejected')),
 review_reason text NOT NULL DEFAULT '',
 reviewed_by text,
 reviewed_at text,
 payload text NOT NULL
);
--> statement-breakpoint
CREATE INDEX usage_machine_date ON usage_logs(machine_id,date);
--> statement-breakpoint
CREATE INDEX usage_workspace_status ON usage_logs(workspace,status);
--> statement-breakpoint
CREATE TRIGGER usage_company_guard BEFORE INSERT ON usage_logs
BEGIN
 SELECT CASE WHEN NOT EXISTS (
  SELECT 1 FROM machines m JOIN company_spaces s ON s.id=m.workspace
  JOIN members u ON u.company_id=s.company_id
  WHERE m.id=NEW.machine_id AND m.workspace=NEW.workspace AND u.id=NEW.member_id
 ) THEN RAISE(ABORT,'assignment_company') END;
END;
--> statement-breakpoint
CREATE TRIGGER usage_immutable BEFORE UPDATE ON usage_logs WHEN OLD.status<>'review'
BEGIN SELECT RAISE(ABORT,'usage_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER usage_overlap BEFORE INSERT ON usage_logs WHEN NEW.status='accepted' AND NEW.kind='usage'
BEGIN
 SELECT CASE WHEN EXISTS (
  SELECT 1 FROM usage_logs u WHERE u.machine_id=NEW.machine_id AND u.kind='usage' AND u.status='accepted'
  AND ((NEW.started_at IS NOT NULL AND u.started_at IS NOT NULL AND NEW.started_at<u.ended_at AND NEW.ended_at>u.started_at)
    OR (NEW.date=u.date AND (NEW.started_at IS NULL OR u.started_at IS NULL)))
 ) THEN RAISE(ABORT,'usage_overlap') END;
END;
--> statement-breakpoint
CREATE TRIGGER usage_overlap_review BEFORE UPDATE OF status ON usage_logs WHEN NEW.status='accepted' AND NEW.kind='usage'
BEGIN
 SELECT CASE WHEN EXISTS (
  SELECT 1 FROM usage_logs u WHERE u.id<>NEW.id AND u.machine_id=NEW.machine_id AND u.kind='usage' AND u.status='accepted'
  AND ((NEW.started_at IS NOT NULL AND u.started_at IS NOT NULL AND NEW.started_at<u.ended_at AND NEW.ended_at>u.started_at)
    OR (NEW.date=u.date AND (NEW.started_at IS NULL OR u.started_at IS NULL)))
 ) THEN RAISE(ABORT,'usage_overlap') END;
END;
