-- Expose the private Neon Object Storage metadata schema through the Data API.
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO authenticated, anonymous;
GRANT SELECT ON TABLE storage.buckets TO authenticated, anonymous;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE storage.objects TO authenticated;
DROP POLICY IF EXISTS storage_objects_owner_select ON storage.objects;
DROP POLICY IF EXISTS storage_objects_owner_insert ON storage.objects;
DROP POLICY IF EXISTS storage_objects_owner_update ON storage.objects;
DROP POLICY IF EXISTS storage_objects_owner_delete ON storage.objects;
CREATE POLICY storage_objects_owner_select ON storage.objects FOR SELECT TO authenticated
 USING (owner_id = auth.uid() OR public.has_role(auth.uid(),'admin'::public.app_role));
CREATE POLICY storage_objects_owner_insert ON storage.objects FOR INSERT TO authenticated
 WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(),'admin'::public.app_role));
CREATE POLICY storage_objects_owner_update ON storage.objects FOR UPDATE TO authenticated
 USING (owner_id = auth.uid() OR public.has_role(auth.uid(),'admin'::public.app_role))
 WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(),'admin'::public.app_role));
CREATE POLICY storage_objects_owner_delete ON storage.objects FOR DELETE TO authenticated
 USING (owner_id = auth.uid() OR public.has_role(auth.uid(),'admin'::public.app_role));

-- Public, high-entropy viewer/invitation tokens can resolve only to a room name
-- and opaque grant identifier. No owner email or account data is returned.
CREATE OR REPLACE FUNCTION public.get_room_for_viewer_token(_token text)
RETURNS TABLE(room_id uuid, room_name text, grant_id text, grant_type text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF coalesce(length(_token),0)<24 OR length(_token)>200 THEN RETURN; END IF;
 RETURN QUERY SELECT sa.room_id,r.room_name,sa.id::text,'shared'::text
 FROM public.shared_access sa JOIN public.rooms r ON r.id=sa.room_id
 WHERE sa.access_code=_token AND sa.is_active=true LIMIT 1;
 IF FOUND THEN RETURN; END IF;
 RETURN QUERY SELECT ci.room_id,r.room_name,ci.id::text,'invitation'::text
 FROM public.camera_invitations ci JOIN public.rooms r ON r.id=ci.room_id
 WHERE ci.token=_token AND ci.revoked_at IS NULL AND ci.expires_at>now() LIMIT 1;
END $$;
REVOKE ALL ON FUNCTION public.get_room_for_viewer_token(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_room_for_viewer_token(text) TO anonymous,authenticated;

-- Enable public and storage schemas in the Neon Data API and keep the
-- configured browser origins restricted to BabyCam production and preview.
