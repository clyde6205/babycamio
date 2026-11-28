-- Lock down trigger-only and authorization helper RPCs.
-- Public viewer endpoints remain executable by anon/authenticated:
-- get_camera_health(uuid) and validate_invitation(text).
REVOKE ALL ON FUNCTION public.auto_assign_founder_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;

REVOKE ALL ON FUNCTION public.is_room_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_room_owner(uuid) TO authenticated;

-- Cover foreign-key lookups and deletes with indexes.
CREATE INDEX IF NOT EXISTS growth_measurements_baby_id_idx ON public.growth_measurements (baby_id);
CREATE INDEX IF NOT EXISTS milestones_baby_id_idx ON public.milestones (baby_id);
CREATE INDEX IF NOT EXISTS payments_subscription_id_idx ON public.payments (subscription_id);
CREATE INDEX IF NOT EXISTS rooms_owner_id_idx ON public.rooms (owner_id);
CREATE INDEX IF NOT EXISTS shared_access_granted_by_idx ON public.shared_access (granted_by);
CREATE INDEX IF NOT EXISTS shared_access_room_id_idx ON public.shared_access (room_id);
CREATE INDEX IF NOT EXISTS shared_recordings_recording_id_idx ON public.shared_recordings (recording_id);
