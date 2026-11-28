-- The table's UNIQUE(user_id, room_name) constraint already owns an equivalent
-- unique index. Remove the redundant manually-created index.
DROP INDEX IF EXISTS public.camera_heartbeats_user_room_unique;
