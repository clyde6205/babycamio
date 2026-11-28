-- Restore the camera invitation table required by the application and
-- the later room-security migrations. This table was referenced by code and
-- generated types but was absent from the committed migration history.
CREATE TABLE IF NOT EXISTS public.camera_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (length(trim(email)) BETWEEN 3 AND 320),
  token text NOT NULL UNIQUE DEFAULT (
    replace(gen_random_uuid()::text, '-', '') ||
    replace(gen_random_uuid()::text, '-', '')
  ),
  status text NOT NULL DEFAULT 'queued',
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  opened_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS camera_invitations_room_created_idx
  ON public.camera_invitations (room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS camera_invitations_owner_idx
  ON public.camera_invitations (owner_id);
CREATE INDEX IF NOT EXISTS camera_invitations_token_idx
  ON public.camera_invitations (token);

ALTER TABLE public.camera_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.camera_invitations FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.camera_invitations TO authenticated;
GRANT ALL ON TABLE public.camera_invitations TO service_role;

DROP POLICY IF EXISTS "Owners manage camera invitations" ON public.camera_invitations;
CREATE POLICY "Owners manage camera invitations"
  ON public.camera_invitations
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());
