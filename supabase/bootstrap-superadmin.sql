-- Run manually as postgres ONLY in the Terrack Supabase project after migration 202612230001.
-- This is an explicit enrollment, not a public signup rule or an application endpoint.
BEGIN;
DO $$
DECLARE target uuid:='5fdc59ea-68c6-4389-b69e-62d7510d836d';
BEGIN
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=target AND email_confirmed_at IS NOT NULL AND deleted_at IS NULL)
 THEN RAISE EXCEPTION 'El UID indicado no existe o su correo no está confirmado. No se asignaron permisos.'; END IF;
 IF EXISTS(SELECT 1 FROM public.members WHERE user_id=target::text)
  OR EXISTS(SELECT 1 FROM public.companies WHERE created_by=target::text)
  OR EXISTS(SELECT 1 FROM public.members m JOIN auth.users u ON lower(u.email)=m.email WHERE u.id=target)
 THEN RAISE EXCEPTION 'La cuenta debe ser exclusiva y no pertenecer a empresas. No se asignaron permisos.'; END IF;
 IF EXISTS(SELECT 1 FROM private.platform_admins WHERE user_id<>target AND active)
 THEN RAISE EXCEPTION 'Ya existe otro superadmin. Revisa la asignación manualmente.'; END IF;
 INSERT INTO private.platform_admins(user_id) VALUES(target) ON CONFLICT(user_id) DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM private.platform_audit WHERE actor_id=target AND action='bootstrap_superadmin') THEN
  INSERT INTO private.platform_audit(actor_id,actor_email,action,reason)
  SELECT target,email,'bootstrap_superadmin','Asignación manual al UID autorizado por el propietario' FROM auth.users WHERE id=target;
 END IF;
END $$;
COMMIT;
