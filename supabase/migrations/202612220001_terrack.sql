-- Fresh Supabase installation only. Does not import or delete the old D1 database.
-- Run as postgres in Supabase SQL Editor, or use `supabase db push`.
BEGIN;
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='terrack_app') THEN
  CREATE ROLE terrack_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT;
 END IF;
END $$;
GRANT terrack_app TO postgres;
GRANT USAGE ON SCHEMA public,private,auth TO terrack_app;
GRANT EXECUTE ON FUNCTION auth.uid(),auth.jwt() TO terrack_app;

CREATE TABLE public.companies(id text PRIMARY KEY,name text NOT NULL,created_by text NOT NULL,created_at text NOT NULL);
CREATE TABLE public.company_spaces(
 id text PRIMARY KEY,company_id text NOT NULL REFERENCES public.companies(id),
 mode text NOT NULL CHECK(mode IN ('live','demo')),UNIQUE(company_id,mode)
);
CREATE TABLE public.members(
 id text PRIMARY KEY,company_id text NOT NULL REFERENCES public.companies(id),user_id text,
 email text NOT NULL CHECK(email=lower(email)),name text NOT NULL,
 role text NOT NULL CHECK(role IN ('admin','administration','maintenance','operator')),
 active integer NOT NULL DEFAULT 1 CHECK(active IN (0,1)),UNIQUE(company_id,email)
);
CREATE UNIQUE INDEX member_company_user ON public.members(company_id,user_id) WHERE user_id IS NOT NULL;
CREATE TABLE public.machines(
 id text PRIMARY KEY,workspace text NOT NULL REFERENCES public.company_spaces(id),
 code text NOT NULL,name text NOT NULL,type text NOT NULL,brand text NOT NULL,model text NOT NULL,
 serial text NOT NULL DEFAULT '',year integer NOT NULL,status text NOT NULL,location text NOT NULL DEFAULT '',
 operator text NOT NULL DEFAULT '',hours double precision NOT NULL DEFAULT 0,km double precision NOT NULL DEFAULT 0,
 hours_offset double precision NOT NULL DEFAULT 0,km_offset double precision NOT NULL DEFAULT 0,
 hours_segment integer NOT NULL DEFAULT 0,km_segment integer NOT NULL DEFAULT 0,last_reading text,last_km_reading text,
 notes text NOT NULL DEFAULT '',created_at text NOT NULL,
 usage_mode text NOT NULL DEFAULT 'meter' CHECK(usage_mode IN ('meter','manual')),
 revision integer NOT NULL DEFAULT 0,UNIQUE(workspace,code)
);
CREATE TABLE public.suppliers(
 id text PRIMARY KEY,workspace text NOT NULL REFERENCES public.company_spaces(id),name text NOT NULL,
 tax_id text NOT NULL DEFAULT '',contact text NOT NULL DEFAULT '',phone text NOT NULL DEFAULT '',email text NOT NULL DEFAULT '',
 address text NOT NULL DEFAULT '',services text NOT NULL DEFAULT '',notes text NOT NULL DEFAULT '',
 active integer NOT NULL DEFAULT 1,created_at text NOT NULL
);
CREATE TABLE public.plans(
 id text PRIMARY KEY,workspace text NOT NULL REFERENCES public.company_spaces(id),machine_id text NOT NULL REFERENCES public.machines(id),
 title text NOT NULL,interval_days integer,interval_hours double precision,interval_km double precision,active integer NOT NULL DEFAULT 1
);
CREATE TABLE public.maintenance(
 id text PRIMARY KEY,workspace text NOT NULL REFERENCES public.company_spaces(id),machine_id text NOT NULL REFERENCES public.machines(id),
 plan_id text REFERENCES public.plans(id),supplier_id text REFERENCES public.suppliers(id),
 title text NOT NULL,type text NOT NULL,system text NOT NULL DEFAULT 'General',priority text NOT NULL,
 responsible text NOT NULL DEFAULT '',status text NOT NULL,due_date text,due_hours double precision,due_km double precision,
 scheduled_date text,started_at text,completed_at text,completed_hours double precision,completed_km double precision,
 notes text NOT NULL DEFAULT '',checklist text NOT NULL DEFAULT '[]',estimate_cents bigint NOT NULL DEFAULT 0,created_at text NOT NULL
);
CREATE TABLE public.expenses(
 id text PRIMARY KEY,workspace text NOT NULL REFERENCES public.company_spaces(id),supplier_id text NOT NULL REFERENCES public.suppliers(id),
 date text NOT NULL,due_date text,reference text NOT NULL DEFAULT '',description text NOT NULL,
 status text NOT NULL CHECK(status IN ('draft','pending','approved','returned','void')),
 exception_reason text NOT NULL DEFAULT '',return_reason text NOT NULL DEFAULT '',created_at text NOT NULL,
 created_by text NOT NULL,approved_at text
);
CREATE UNIQUE INDEX expense_reference_unique ON public.expenses(workspace,supplier_id,reference) WHERE reference<>'' AND status<>'void';
CREATE TABLE public.expense_lines(
 id text PRIMARY KEY,expense_id text NOT NULL REFERENCES public.expenses(id),machine_id text NOT NULL REFERENCES public.machines(id),
 maintenance_id text REFERENCES public.maintenance(id),category text NOT NULL,description text NOT NULL DEFAULT '',
 amount_cents bigint NOT NULL CHECK(amount_cents>0 AND amount_cents<=9007199254740991),quantity double precision,unit text NOT NULL DEFAULT ''
);
CREATE TABLE public.payments(
 id text PRIMARY KEY,expense_id text NOT NULL REFERENCES public.expenses(id),date text NOT NULL,
 amount_cents bigint NOT NULL CHECK(amount_cents>0 AND amount_cents<=9007199254740991),
 method text NOT NULL,reference text NOT NULL DEFAULT '',created_at text NOT NULL
);
CREATE TABLE public.files(
 id text PRIMARY KEY,workspace text NOT NULL REFERENCES public.company_spaces(id),entity_type text NOT NULL,
 entity_id text NOT NULL,name text NOT NULL,mime text NOT NULL,size integer NOT NULL CHECK(size>0 AND size<=4194304),
 object_key text NOT NULL UNIQUE,expires text,created_at text NOT NULL
);
CREATE TABLE public.machine_photos(
 machine_id text PRIMARY KEY REFERENCES public.machines(id),file_id text NOT NULL UNIQUE REFERENCES public.files(id)
);
CREATE TABLE public.readings(
 id text PRIMARY KEY,machine_id text NOT NULL REFERENCES public.machines(id),kind text NOT NULL,
 raw_value double precision NOT NULL,value double precision NOT NULL,segment integer NOT NULL DEFAULT 0,
 date text NOT NULL,author text NOT NULL,note text NOT NULL DEFAULT ''
);
CREATE TABLE public.settings(workspace text PRIMARY KEY REFERENCES public.company_spaces(id),value text NOT NULL);
CREATE TABLE public.audit(
 id text PRIMARY KEY,workspace text NOT NULL REFERENCES public.company_spaces(id),actor text NOT NULL,
 action text NOT NULL,entity_id text NOT NULL,details text NOT NULL,created_at text NOT NULL
);
CREATE TABLE public.alert_states(
 id text PRIMARY KEY,workspace text NOT NULL REFERENCES public.company_spaces(id),user_id text NOT NULL,read_at text NOT NULL
);
CREATE TABLE public.machine_assignments(
 id text PRIMARY KEY,machine_id text NOT NULL REFERENCES public.machines(id),member_id text NOT NULL REFERENCES public.members(id),
 assigned_at text NOT NULL,revoked_at text
);
CREATE UNIQUE INDEX assignment_active ON public.machine_assignments(machine_id,member_id) WHERE revoked_at IS NULL;
CREATE TABLE public.write_guards(id text PRIMARY KEY,valid integer NOT NULL CONSTRAINT write_guards_valid CHECK(valid=1));
CREATE TABLE public.usage_logs(
 id text PRIMARY KEY,workspace text NOT NULL REFERENCES public.company_spaces(id),
 machine_id text NOT NULL REFERENCES public.machines(id),member_id text NOT NULL REFERENCES public.members(id),
 kind text NOT NULL CHECK(kind IN ('usage','fault')),mode text NOT NULL CHECK(mode IN ('meter','manual','fault')),
 date text NOT NULL,started_at text,ended_at text,pause_minutes integer NOT NULL DEFAULT 0,
 meter_start double precision,meter_end double precision,meter_segment integer,
 hours double precision NOT NULL DEFAULT 0 CHECK(hours>=0 AND hours<=24),
 location text NOT NULL DEFAULT '',notes text NOT NULL DEFAULT '',severity text NOT NULL DEFAULT 'normal',
 client_created_at text NOT NULL,received_at text NOT NULL,
 status text NOT NULL CHECK(status IN ('accepted','review','rejected')),review_reason text NOT NULL DEFAULT '',
 reviewed_by text,reviewed_at text,payload text NOT NULL
);
CREATE INDEX usage_machine_date ON public.usage_logs(machine_id,date);
CREATE INDEX usage_workspace_status ON public.usage_logs(workspace,status);
CREATE INDEX expense_workspace_date ON public.expenses(workspace,date);
CREATE INDEX maintenance_workspace_status ON public.maintenance(workspace,status);
CREATE INDEX readings_machine_date ON public.readings(machine_id,kind,date);
CREATE INDEX members_identity ON public.members(user_id,email) WHERE active=1;

-- No business table is exposed directly through PostgREST. Only the server role
-- receives grants, and it is not granted to Supabase's authenticator.
-- Permissions inside a tenant (including operator assignment) are checked by the API.
CREATE FUNCTION private.company_access(cid text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.members m WHERE m.company_id=cid AND m.active=1
  AND (m.user_id=auth.uid()::text OR (m.user_id IS NULL AND m.email=lower(auth.jwt()->>'email'))))
 OR EXISTS(SELECT 1 FROM public.companies c WHERE c.id=cid AND c.created_by=auth.uid()::text);
$$;
CREATE FUNCTION private.space_access(ws text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.company_spaces s WHERE s.id=ws AND private.company_access(s.company_id));
$$;
CREATE FUNCTION private.machine_access(mid text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.machines m WHERE m.id=mid AND private.space_access(m.workspace));
$$;
CREATE FUNCTION private.expense_access(eid text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.expenses e WHERE e.id=eid AND private.space_access(e.workspace));
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO terrack_app;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['companies','company_spaces','members','machines','suppliers','plans','maintenance','expenses',
  'expense_lines','payments','files','machine_photos','readings','settings','audit','alert_states','machine_assignments','write_guards','usage_logs']
 LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.%I TO terrack_app',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['machines','suppliers','plans','maintenance','expenses','files','settings','audit','alert_states','usage_logs']
 LOOP
  EXECUTE format('CREATE POLICY tenant ON public.%I TO terrack_app USING(private.space_access(workspace)) WITH CHECK(private.space_access(workspace))',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['company_spaces','members'] LOOP
  EXECUTE format('CREATE POLICY tenant ON public.%I TO terrack_app USING(private.company_access(company_id)) WITH CHECK(private.company_access(company_id))',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['expense_lines','payments'] LOOP
  EXECUTE format('CREATE POLICY tenant ON public.%I TO terrack_app USING(private.expense_access(expense_id)) WITH CHECK(private.expense_access(expense_id))',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['readings','machine_photos','machine_assignments'] LOOP
  EXECUTE format('CREATE POLICY tenant ON public.%I TO terrack_app USING(private.machine_access(machine_id)) WITH CHECK(private.machine_access(machine_id))',t);
 END LOOP;
END $$;
CREATE POLICY company_read ON public.companies FOR SELECT TO terrack_app USING(private.company_access(id));
CREATE POLICY company_insert ON public.companies FOR INSERT TO terrack_app WITH CHECK(created_by=auth.uid()::text);
CREATE POLICY company_update ON public.companies FOR UPDATE TO terrack_app USING(private.company_access(id)) WITH CHECK(private.company_access(id));
CREATE POLICY assertions ON public.write_guards TO terrack_app USING(true) WITH CHECK(true);

-- Integrity functions run as the caller, so RLS remains active.
CREATE FUNCTION private.machine_revision() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN NEW.revision:=OLD.revision+1; RETURN NEW; END $$;
CREATE TRIGGER machine_revision BEFORE UPDATE ON public.machines FOR EACH ROW EXECUTE FUNCTION private.machine_revision();

CREATE FUNCTION private.assignment_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.machines m JOIN public.company_spaces s ON s.id=m.workspace
  JOIN public.members u ON u.company_id=s.company_id
  WHERE m.id=NEW.machine_id AND u.id=NEW.member_id AND (NEW.revoked_at IS NOT NULL OR (u.active=1 AND u.role='operator')))
 THEN RAISE EXCEPTION 'assignment_company'; END IF;
 UPDATE public.machines SET revision=revision+1 WHERE id=NEW.machine_id;
 RETURN NEW;
END $$;
CREATE TRIGGER assignment_guard BEFORE INSERT OR UPDATE ON public.machine_assignments FOR EACH ROW EXECUTE FUNCTION private.assignment_guard();

CREATE FUNCTION private.usage_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 -- Serialize conflicting work on one machine, not the whole database.
 PERFORM id FROM public.machines WHERE id=NEW.machine_id FOR UPDATE;
 IF TG_OP='UPDATE' AND (OLD.status<>'review' OR
  (to_jsonb(NEW)-ARRAY['status','review_reason','reviewed_by','reviewed_at']) IS DISTINCT FROM
  (to_jsonb(OLD)-ARRAY['status','review_reason','reviewed_by','reviewed_at']))
 THEN RAISE EXCEPTION 'usage_immutable'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.machines m JOIN public.company_spaces s ON s.id=m.workspace
  JOIN public.members u ON u.company_id=s.company_id
  WHERE m.id=NEW.machine_id AND m.workspace=NEW.workspace AND u.id=NEW.member_id)
 THEN RAISE EXCEPTION 'assignment_company'; END IF;
 IF NEW.status='accepted' AND NEW.kind='usage' AND EXISTS(
  SELECT 1 FROM public.usage_logs u WHERE u.id<>NEW.id AND u.machine_id=NEW.machine_id AND u.kind='usage' AND u.status='accepted'
  AND ((NEW.started_at IS NOT NULL AND u.started_at IS NOT NULL AND NEW.started_at<u.ended_at AND NEW.ended_at>u.started_at)
   OR (NEW.date=u.date AND (NEW.started_at IS NULL OR u.started_at IS NULL))))
 THEN RAISE EXCEPTION 'usage_overlap'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER usage_guard BEFORE INSERT OR UPDATE ON public.usage_logs FOR EACH ROW EXECUTE FUNCTION private.usage_guard();

CREATE FUNCTION private.payment_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE state text; paid numeric; total numeric;
BEGIN
 SELECT status INTO state FROM public.expenses WHERE id=NEW.expense_id FOR UPDATE;
 SELECT COALESCE(sum(amount_cents),0) INTO paid FROM public.payments WHERE expense_id=NEW.expense_id;
 SELECT COALESCE(sum(amount_cents),0) INTO total FROM public.expense_lines WHERE expense_id=NEW.expense_id;
 IF NEW.amount_cents<=0 OR state IS DISTINCT FROM 'approved' OR paid+NEW.amount_cents>total
 THEN RAISE EXCEPTION 'payment_exceeds'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER payment_guard BEFORE INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION private.payment_guard();
-- There are no payment edit/delete endpoints: corrections require a separate accounting workflow.
REVOKE UPDATE,DELETE ON public.payments FROM terrack_app;

CREATE FUNCTION private.expense_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.status<>OLD.status AND NOT (
  (OLD.status='draft' AND NEW.status IN ('pending','approved','void')) OR
  (OLD.status='pending' AND NEW.status IN ('approved','returned','void')) OR
  (OLD.status='returned' AND NEW.status IN ('draft','pending','void')) OR
  (OLD.status='approved' AND NEW.status='void'))
 THEN RAISE EXCEPTION 'invalid_transition'; END IF;
 IF NEW.status='approved' THEN
  IF NOT EXISTS(SELECT 1 FROM public.expense_lines WHERE expense_id=NEW.id) THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  IF length(trim(NEW.exception_reason))<5 AND NOT EXISTS(
   SELECT 1 FROM public.files WHERE workspace=NEW.workspace AND entity_type='expense' AND entity_id=NEW.id)
  THEN RAISE EXCEPTION 'proof_required'; END IF;
 END IF;
 IF NEW.status='void' AND EXISTS(SELECT 1 FROM public.payments WHERE expense_id=NEW.id) THEN RAISE EXCEPTION 'payment_exceeds'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER expense_guard BEFORE UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION private.expense_guard();
CREATE FUNCTION private.line_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE eid text; state text; ws text;
BEGIN
 eid:=CASE WHEN TG_OP='DELETE' THEN OLD.expense_id ELSE NEW.expense_id END;
 SELECT status,workspace INTO state,ws FROM public.expenses WHERE id=eid FOR UPDATE;
 IF state NOT IN ('draft','returned') THEN RAISE EXCEPTION 'approved_immutable'; END IF;
 IF TG_OP<>'DELETE' THEN
  IF TG_OP='UPDATE' AND NEW.expense_id<>OLD.expense_id THEN RAISE EXCEPTION 'approved_immutable'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.machines WHERE id=NEW.machine_id AND workspace=ws)
   OR (NEW.maintenance_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.maintenance WHERE id=NEW.maintenance_id AND machine_id=NEW.machine_id AND workspace=ws))
  THEN RAISE EXCEPTION 'assignment_company'; END IF;
  RETURN NEW;
 END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER line_guard BEFORE INSERT OR UPDATE OR DELETE ON public.expense_lines FOR EACH ROW EXECUTE FUNCTION private.line_guard();

CREATE FUNCTION private.photo_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM id FROM public.machines WHERE id=NEW.machine_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.machines m JOIN public.files f ON f.workspace=m.workspace
  WHERE m.id=NEW.machine_id AND f.id=NEW.file_id AND f.entity_type='machine_photo' AND f.entity_id=m.id
  AND f.mime IN ('image/jpeg','image/png','image/webp'))
 THEN RAISE EXCEPTION 'invalid_machine_photo'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER photo_guard BEFORE INSERT OR UPDATE ON public.machine_photos FOR EACH ROW EXECUTE FUNCTION private.photo_guard();

CREATE FUNCTION private.next_cycle() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.status='completed' AND OLD.status<>'completed' AND NEW.plan_id IS NOT NULL THEN
  INSERT INTO public.maintenance(id,workspace,machine_id,plan_id,supplier_id,title,type,system,priority,responsible,status,
   due_date,due_hours,due_km,scheduled_date,notes,checklist,estimate_cents,created_at)
  SELECT 'cycle-'||gen_random_uuid()::text,NEW.workspace,NEW.machine_id,NEW.plan_id,NEW.supplier_id,NEW.title,'preventive',NEW.system,
   NEW.priority,NEW.responsible,'scheduled',
   CASE WHEN p.interval_days IS NOT NULL THEN ((NEW.completed_at::timestamptz AT TIME ZONE 'America/Bogota')::date+p.interval_days)::text END,
   CASE WHEN p.interval_hours IS NOT NULL THEN NEW.completed_hours+p.interval_hours END,
   CASE WHEN p.interval_km IS NOT NULL THEN NEW.completed_km+p.interval_km END,
   CASE WHEN p.interval_days IS NOT NULL THEN ((NEW.completed_at::timestamptz AT TIME ZONE 'America/Bogota')::date+p.interval_days)::text END,
   'Generado desde la intervención anterior.',
   COALESCE((SELECT jsonb_agg(jsonb_build_object('id',v->>'id','title',v->>'title','done',false)) FROM jsonb_array_elements(NEW.checklist::jsonb) v),'[]'::jsonb)::text,
   NEW.estimate_cents,to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  FROM public.plans p WHERE p.id=NEW.plan_id AND p.active=1;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER maintenance_next_cycle AFTER UPDATE ON public.maintenance FOR EACH ROW EXECUTE FUNCTION private.next_cycle();
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO terrack_app;
COMMIT;
