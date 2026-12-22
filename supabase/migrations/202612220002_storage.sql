BEGIN;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('terrack-private','terrack-private',false,4194304,ARRAY['image/jpeg','image/png','image/webp','application/pdf'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

CREATE FUNCTION private.storage_write(ws text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.company_spaces s JOIN public.members m ON m.company_id=s.company_id
  WHERE s.id=ws AND m.active=1 AND m.role IN ('admin','administration','maintenance')
  AND (m.user_id=auth.uid()::text OR (m.user_id IS NULL AND m.email=lower(auth.jwt()->>'email'))));
$$;
CREATE FUNCTION private.storage_read(object_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
  SELECT 1 FROM public.files f JOIN public.company_spaces s ON s.id=f.workspace
  JOIN public.members m ON m.company_id=s.company_id
  WHERE f.object_key=object_name AND m.active=1
  AND (m.user_id=auth.uid()::text OR (m.user_id IS NULL AND m.email=lower(auth.jwt()->>'email')))
  AND (m.role<>'operator' OR (f.entity_type IN ('machine','machine_photo') AND EXISTS(
   SELECT 1 FROM public.machine_assignments a WHERE a.machine_id=f.entity_id AND a.member_id=m.id AND a.revoked_at IS NULL)))
 );
$$;
REVOKE ALL ON FUNCTION private.storage_write(text),private.storage_read(text) FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.storage_write(text),private.storage_read(text) TO authenticated;
CREATE POLICY terrack_upload ON storage.objects FOR INSERT TO authenticated
 WITH CHECK(bucket_id='terrack-private' AND private.storage_write(split_part(name,'/',1)));
CREATE POLICY terrack_download ON storage.objects FOR SELECT TO authenticated
 USING(bucket_id='terrack-private' AND
  (private.storage_read(name) OR private.storage_write(split_part(name,'/',1))));
CREATE POLICY terrack_remove ON storage.objects FOR DELETE TO authenticated
 USING(bucket_id='terrack-private' AND private.storage_write(split_part(name,'/',1)));
-- No UPDATE policy: uploads use fresh keys and never overwrite an existing object.
COMMIT;
