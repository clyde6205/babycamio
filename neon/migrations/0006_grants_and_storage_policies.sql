-- Final Neon Data API grants. RLS remains enabled on all 26 public tables.
-- Grants expose operations to API roles; policies remain the row-level boundary.
GRANT USAGE ON SCHEMA public TO authenticated, anonymous;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, anonymous;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
REVOKE ALL ON TABLE public.auth_users FROM anon, anonymous, authenticated, service_role;
REVOKE ALL ON TABLE public.payment_webhook_events FROM anon, anonymous, authenticated;
GRANT SELECT ON TABLE public.ops_alerts TO authenticated;

-- Keep external-camera records strictly owner-scoped.
DROP POLICY IF EXISTS "Users can view own external cameras" ON public.external_cameras;
DROP POLICY IF EXISTS "Users can insert own external cameras" ON public.external_cameras;
DROP POLICY IF EXISTS "Users can update own external cameras" ON public.external_cameras;
DROP POLICY IF EXISTS "Users can delete own external cameras" ON public.external_cameras;
CREATE POLICY "Users can view own external cameras" ON public.external_cameras
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own external cameras" ON public.external_cameras
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own external cameras" ON public.external_cameras
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own external cameras" ON public.external_cameras
  FOR DELETE TO authenticated USING (auth.uid() = user_id);
