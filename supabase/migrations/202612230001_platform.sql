-- Apply AFTER the two existing migrations. No platform administrator is granted here.
BEGIN;
CREATE TABLE private.platform_admins(
 user_id uuid PRIMARY KEY REFERENCES auth.users(id),active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE private.company_controls(
 company_id text PRIMARY KEY REFERENCES public.companies(id),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','trashed')),
 previous_status text CHECK(previous_status IN ('active','suspended')),
 version integer NOT NULL DEFAULT 0,reason text NOT NULL DEFAULT '',
 updated_at timestamptz NOT NULL DEFAULT now(),updated_by uuid,
 trashed_at timestamptz,retention_until timestamptz
);
INSERT INTO private.company_controls(company_id) SELECT id FROM public.companies;
CREATE TABLE private.platform_audit(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_id uuid NOT NULL,actor_email text NOT NULL,
 company_id text,action text NOT NULL,reason text NOT NULL DEFAULT '',
 details jsonb NOT NULL DEFAULT '{}'::jsonb,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX platform_audit_date ON private.platform_audit(created_at DESC,id);
CREATE INDEX platform_audit_company ON private.platform_audit(company_id,created_at DESC);
CREATE TABLE private.recovery_requests(
 id uuid PRIMARY KEY,actor_id uuid NOT NULL,company_id text NOT NULL,member_id text NOT NULL,
 user_id uuid NOT NULL,email text NOT NULL,reason text NOT NULL,
 status text NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','sent','unconfirmed')),
 created_at timestamptz NOT NULL DEFAULT now(),finished_at timestamptz
);
CREATE INDEX recovery_rate ON private.recovery_requests(user_id,created_at DESC);
REVOKE ALL ON private.platform_admins,private.company_controls,private.platform_audit,private.recovery_requests
 FROM PUBLIC,anon,authenticated,terrack_app;
ALTER TABLE private.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.company_controls ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.platform_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.recovery_requests ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION private.is_platform_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.platform_admins p JOIN auth.users u ON u.id=p.user_id
  WHERE p.user_id=auth.uid() AND p.active AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL);
$$;
CREATE FUNCTION private.company_enabled(cid text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM private.company_controls WHERE company_id=cid AND status='active');
$$;
CREATE FUNCTION private.new_company_control() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN INSERT INTO private.company_controls(company_id) VALUES(NEW.id); RETURN NEW; END $$;
CREATE TRIGGER new_company_control AFTER INSERT ON public.companies FOR EACH ROW EXECUTE FUNCTION private.new_company_control();

CREATE OR REPLACE FUNCTION private.company_access(cid text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT private.is_platform_admin() AND private.company_enabled(cid) AND (
 EXISTS(SELECT 1 FROM public.members m WHERE m.company_id=cid AND m.active=1
  AND (m.user_id=auth.uid()::text OR (m.user_id IS NULL AND m.email=lower(auth.jwt()->>'email'))))
 OR EXISTS(SELECT 1 FROM public.companies c WHERE c.id=cid AND c.created_by=auth.uid()::text
  AND NOT EXISTS(SELECT 1 FROM public.members m WHERE m.company_id=cid)));
$$;
DROP POLICY company_insert ON public.companies;
CREATE POLICY company_insert ON public.companies FOR INSERT TO terrack_app
 WITH CHECK(created_by=auth.uid()::text AND NOT private.is_platform_admin());
-- Do not let the normal tenant role edit ownership or platform lifecycle fields.
REVOKE UPDATE ON public.companies FROM terrack_app;
GRANT UPDATE(name) ON public.companies TO terrack_app;

CREATE FUNCTION private.my_companies() RETURNS TABLE(id text,name text,role text,status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT c.id,c.name,m.role,s.status FROM public.companies c
 JOIN public.members m ON m.company_id=c.id JOIN private.company_controls s ON s.company_id=c.id
 WHERE NOT private.is_platform_admin() AND m.active=1
 AND (m.user_id=auth.uid()::text OR (m.user_id IS NULL AND m.email=lower(auth.jwt()->>'email')))
 ORDER BY c.created_at,c.id;
$$;
CREATE FUNCTION private.lock_company_access(cid text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE state text;
BEGIN
 SELECT status INTO state FROM private.company_controls WHERE company_id=cid FOR SHARE;
 IF NOT private.company_access(cid) OR state IS DISTINCT FROM 'active' THEN
  RAISE EXCEPTION 'company_unavailable';
 END IF;
END $$;

CREATE OR REPLACE FUNCTION private.storage_write(ws text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT private.is_platform_admin() AND EXISTS(
  SELECT 1 FROM public.company_spaces s JOIN public.members m ON m.company_id=s.company_id
  WHERE s.id=ws AND private.company_enabled(s.company_id) AND m.active=1
  AND m.role IN ('admin','administration','maintenance')
  AND (m.user_id=auth.uid()::text OR (m.user_id IS NULL AND m.email=lower(auth.jwt()->>'email'))));
$$;
CREATE OR REPLACE FUNCTION private.storage_read(object_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT private.is_platform_admin() AND EXISTS(
  SELECT 1 FROM public.files f JOIN public.company_spaces s ON s.id=f.workspace
  JOIN public.members m ON m.company_id=s.company_id
  WHERE f.object_key=object_name AND private.company_enabled(s.company_id) AND m.active=1
  AND (m.user_id=auth.uid()::text OR (m.user_id IS NULL AND m.email=lower(auth.jwt()->>'email')))
  AND (m.role<>'operator' OR (f.entity_type IN ('machine','machine_photo') AND EXISTS(
   SELECT 1 FROM public.machine_assignments a WHERE a.machine_id=f.entity_id AND a.member_id=m.id AND a.revoked_at IS NULL))));
$$;

-- The JWT claims below are installed by the server only after getUser/getClaims verification.
CREATE FUNCTION private.platform_require() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE verified_at double precision;
BEGIN
 IF NOT private.is_platform_admin() THEN RAISE EXCEPTION 'platform_forbidden'; END IF;
 verified_at:=COALESCE((auth.jwt()->>'mfa_verified_at')::double precision,0);
 IF auth.jwt()->>'aal' IS DISTINCT FROM 'aal2'
  OR verified_at<extract(epoch FROM now())-900 OR verified_at>extract(epoch FROM now())+60
  OR NOT EXISTS(SELECT 1 FROM auth.mfa_factors WHERE user_id=auth.uid() AND status='verified' AND factor_type='totp')
 THEN RAISE EXCEPTION 'platform_mfa_required'; END IF;
END $$;
CREATE FUNCTION private.platform_log(cid text,event text,why text,info jsonb DEFAULT '{}'::jsonb) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 INSERT INTO private.platform_audit(actor_id,actor_email,company_id,action,reason,details)
 VALUES(auth.uid(),auth.jwt()->>'email',cid,event,why,info);
$$;
-- Helpers platform_log/platform_summary are intentionally NOT granted to the app role.
CREATE FUNCTION private.platform_summary(cid text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('id',c.id,'name',c.name,'created_at',c.created_at,
  'status',s.status,'version',s.version,'reason',s.reason,'updated_at',s.updated_at,
  'trashed_at',s.trashed_at,'retention_until',s.retention_until,
  'members',(SELECT count(*) FROM public.members m WHERE m.company_id=c.id AND m.active=1),
  'machines',(SELECT count(*) FROM public.machines m JOIN public.company_spaces w ON w.id=m.workspace WHERE w.company_id=c.id AND w.mode='live'))
 FROM public.companies c JOIN private.company_controls s ON s.company_id=c.id WHERE c.id=cid;
$$;
CREATE FUNCTION private.platform_companies(term text,filter text,page_offset integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 PERFORM private.platform_require();
 IF length(term)>150 OR filter NOT IN ('all','active','suspended','trashed') OR page_offset<0 OR page_offset>100000
 THEN RAISE EXCEPTION 'platform_invalid'; END IF;
 SELECT jsonb_build_object(
  'items',COALESCE((SELECT jsonb_agg(private.platform_summary(t.id) ORDER BY t.created_at DESC,t.id) FROM (
   SELECT c.id,c.created_at FROM public.companies c JOIN private.company_controls s ON s.company_id=c.id
   WHERE (filter='all' OR s.status=filter) AND (term='' OR strpos(lower(c.name),lower(term))>0 OR c.id=term)
   ORDER BY c.created_at DESC,c.id LIMIT 30 OFFSET page_offset) t),'[]'::jsonb),
  'total',(SELECT count(*) FROM public.companies c JOIN private.company_controls s ON s.company_id=c.id
   WHERE (filter='all' OR s.status=filter) AND (term='' OR strpos(lower(c.name),lower(term))>0 OR c.id=term)),
  'counts',(SELECT jsonb_build_object('active',count(*) FILTER(WHERE status='active'),
   'suspended',count(*) FILTER(WHERE status='suspended'),'trashed',count(*) FILTER(WHERE status='trashed'))
   FROM private.company_controls)
 ) INTO result;
 RETURN result;
END $$;
CREATE FUNCTION private.platform_company(cid text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 PERFORM private.platform_require();
 IF NOT EXISTS(SELECT 1 FROM public.companies WHERE id=cid) THEN RAISE EXCEPTION 'platform_not_found'; END IF;
 result:=jsonb_build_object('company',private.platform_summary(cid),'members',COALESCE((
  SELECT jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'email',m.email,'role',m.role,'active',m.active)
   ORDER BY m.name,m.id) FROM public.members m WHERE m.company_id=cid),'[]'::jsonb));
 PERFORM private.platform_log(cid,'view_company','Consulta de gestión, sin datos operativos');
 RETURN result;
END $$;
CREATE FUNCTION private.platform_transition(cid text,operation text,expected integer,why text,confirmation text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE state private.company_controls%ROWTYPE; company_name text; next_status text;
BEGIN
 PERFORM private.platform_require();
 IF length(trim(why))<10 OR length(why)>1000 THEN RAISE EXCEPTION 'platform_reason'; END IF;
 SELECT * INTO state FROM private.company_controls WHERE company_id=cid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'platform_not_found'; END IF;
 PERFORM private.platform_require();
 IF state.version<>expected THEN RAISE EXCEPTION 'platform_stale'; END IF;
 SELECT name INTO company_name FROM public.companies WHERE id=cid;
 IF operation='suspend' AND state.status='active' THEN next_status:='suspended';
 ELSIF operation='reactivate' AND state.status='suspended' THEN next_status:='active';
 ELSIF operation='trash' AND state.status IN ('active','suspended') THEN
  IF confirmation IS DISTINCT FROM company_name THEN RAISE EXCEPTION 'platform_confirmation'; END IF;
  next_status:='trashed';
 ELSIF operation='restore' AND state.status='trashed' THEN next_status:=state.previous_status;
 ELSE RAISE EXCEPTION 'platform_transition'; END IF;
 UPDATE private.company_controls SET status=next_status,version=version+1,reason=trim(why),
  updated_by=auth.uid(),updated_at=now(),
  previous_status=CASE WHEN operation='trash' THEN state.status WHEN operation='restore' THEN NULL ELSE previous_status END,
  trashed_at=CASE WHEN operation='trash' THEN now() WHEN operation='restore' THEN NULL ELSE trashed_at END,
  retention_until=CASE WHEN operation='trash' THEN now()+interval '30 days' WHEN operation='restore' THEN NULL ELSE retention_until END
 WHERE company_id=cid;
 PERFORM private.platform_log(cid,operation,trim(why),jsonb_build_object('before',state.status,'after',next_status,'version',expected+1));
 RETURN private.platform_summary(cid);
END $$;
CREATE FUNCTION private.platform_audit_list(cid text,page_offset integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM private.platform_require();
 IF page_offset<0 OR page_offset>100000 THEN RAISE EXCEPTION 'platform_invalid'; END IF;
 RETURN jsonb_build_object('items',COALESCE((
  SELECT jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC,t.id) FROM (
   SELECT id,actor_email,company_id,action,reason,details,created_at FROM private.platform_audit
   WHERE cid IS NULL OR company_id=cid ORDER BY created_at DESC,id LIMIT 50 OFFSET page_offset
  ) t),'[]'::jsonb),'total',(SELECT count(*) FROM private.platform_audit WHERE cid IS NULL OR company_id=cid));
END $$;
CREATE FUNCTION private.platform_reserve_recovery(cid text,mid text,rid uuid,why text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE target record; previous private.recovery_requests%ROWTYPE; state text;
BEGIN
 PERFORM private.platform_require();
 IF length(trim(why))<10 OR length(why)>1000 THEN RAISE EXCEPTION 'platform_reason'; END IF;
 -- Serialize requests by actor, then recipient. Retries never dispatch twice.
 PERFORM pg_advisory_xact_lock(hashtextextended('recovery-actor:'||auth.uid()::text,0));
 SELECT * INTO previous FROM private.recovery_requests WHERE id=rid;
 IF FOUND THEN
  IF previous.actor_id<>auth.uid() OR previous.company_id<>cid OR previous.member_id<>mid OR previous.reason<>trim(why)
  THEN RAISE EXCEPTION 'platform_stale'; END IF;
  RETURN jsonb_build_object('id',previous.id,'status',previous.status,'dispatch',false);
 END IF;
 SELECT status INTO state FROM private.company_controls WHERE company_id=cid FOR SHARE;
 IF state IS NULL THEN RAISE EXCEPTION 'platform_not_found'; END IF;
 IF state='trashed' THEN RAISE EXCEPTION 'platform_transition'; END IF;
 SELECT u.id,u.email INTO target FROM public.members m JOIN auth.users u ON
  (u.id::text=m.user_id OR (m.user_id IS NULL AND lower(u.email)=m.email))
 WHERE m.company_id=cid AND m.id=mid AND m.active=1 AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM private.platform_admins p WHERE p.user_id=u.id);
 IF NOT FOUND THEN RAISE EXCEPTION 'platform_recovery_target'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('recovery-user:'||target.id::text,0));
 IF EXISTS(SELECT 1 FROM private.recovery_requests WHERE user_id=target.id AND created_at>now()-interval '60 seconds')
  OR (SELECT count(*) FROM private.recovery_requests WHERE user_id=target.id AND created_at>now()-interval '1 hour')>=3
  OR (SELECT count(*) FROM private.recovery_requests WHERE actor_id=auth.uid() AND created_at>now()-interval '1 hour')>=10
 THEN RAISE EXCEPTION 'platform_rate_limit'; END IF;
 INSERT INTO private.recovery_requests(id,actor_id,company_id,member_id,user_id,email,reason)
 VALUES(rid,auth.uid(),cid,mid,target.id,target.email,trim(why));
 PERFORM private.platform_log(cid,'recovery_requested',trim(why),jsonb_build_object('request_id',rid,'member_id',mid));
 RETURN jsonb_build_object('id',rid,'status','reserved','dispatch',true,'email',target.email);
END $$;
CREATE FUNCTION private.platform_finish_recovery(rid uuid,sent boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE request private.recovery_requests%ROWTYPE;
BEGIN
 PERFORM private.platform_require();
 SELECT * INTO request FROM private.recovery_requests WHERE id=rid AND actor_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'platform_not_found'; END IF;
 IF request.status<>'reserved' THEN RETURN; END IF;
 UPDATE private.recovery_requests SET status=CASE WHEN sent THEN 'sent' ELSE 'unconfirmed' END,finished_at=now() WHERE id=rid;
 PERFORM private.platform_log(request.company_id,CASE WHEN sent THEN 'recovery_sent' ELSE 'recovery_unconfirmed' END,
  request.reason,jsonb_build_object('request_id',rid,'member_id',request.member_id));
END $$;

REVOKE ALL ON FUNCTION private.is_platform_admin(),private.company_enabled(text),private.new_company_control(),
 private.my_companies(),private.lock_company_access(text),private.platform_require(),private.platform_log(text,text,text,jsonb),
 private.platform_summary(text),private.platform_companies(text,text,integer),private.platform_company(text),
 private.platform_transition(text,text,integer,text,text),private.platform_audit_list(text,integer),
 private.platform_reserve_recovery(text,text,uuid,text),private.platform_finish_recovery(uuid,boolean) FROM PUBLIC,anon,authenticated,terrack_app;
GRANT EXECUTE ON FUNCTION private.is_platform_admin(),private.company_enabled(text),private.my_companies(),
 private.lock_company_access(text),private.platform_require(),private.platform_companies(text,text,integer),private.platform_company(text),
 private.platform_transition(text,text,integer,text,text),private.platform_audit_list(text,integer),
 private.platform_reserve_recovery(text,text,uuid,text),private.platform_finish_recovery(uuid,boolean) TO terrack_app;
COMMIT;
