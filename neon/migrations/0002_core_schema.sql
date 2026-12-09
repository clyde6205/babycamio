-- BabyCam schema migrations adapted for Neon. Apply 0001_compatibility.sql first.


-- Source migration: 20260221050215_d5f9dcc1-50be-45b5-97dd-20e1cfc890e4.sql
-- Create profiles table
CREATE TABLE public.profiles (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES public.auth_users(id) ON DELETE CASCADE,
  display_name TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = user_id);
-- Create rooms table for monitoring sessions
CREATE TABLE public.rooms (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  room_name TEXT NOT NULL UNIQUE,
  owner_id UUID NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT false,
  room_type TEXT NOT NULL DEFAULT 'baby' CHECK (room_type IN ('baby', 'home', 'security')),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own rooms" ON public.rooms FOR SELECT USING (auth.uid() = owner_id);
CREATE POLICY "Users can create rooms" ON public.rooms FOR INSERT WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Users can update own rooms" ON public.rooms FOR UPDATE USING (auth.uid() = owner_id);
CREATE POLICY "Users can delete own rooms" ON public.rooms FOR DELETE USING (auth.uid() = owner_id);
-- Create shared_access for viewer invites
CREATE TABLE public.shared_access (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  shared_with_email TEXT NOT NULL,
  access_code TEXT NOT NULL,
  granted_by UUID NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.shared_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners can manage shared access" ON public.shared_access FOR ALL USING (auth.uid() = granted_by);
CREATE POLICY "Viewers can see their access" ON public.shared_access FOR SELECT USING (
  shared_with_email = (SELECT email FROM public.auth_users AS users WHERE id = auth.uid())
);
-- Timestamp trigger
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_rooms_updated_at BEFORE UPDATE ON public.rooms FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (user_id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON public.auth_users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Source migration: 20260221051911_d9195bf5-09e6-4693-8fb0-e2c886d9a962.sql
-- Subscriptions table to track user plans
CREATE TABLE public.subscriptions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trialing', 'past_due', 'canceled', 'incomplete')),
  payment_provider TEXT CHECK (payment_provider IN ('stripe', 'paypal', 'paymongo', 'mpesa')),
  provider_subscription_id TEXT,
  provider_customer_id TEXT,
  current_period_start TIMESTAMP WITH TIME ZONE,
  current_period_end TIMESTAMP WITH TIME ZONE,
  cancel_at_period_end BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own subscription"
  ON public.subscriptions FOR SELECT
  USING (auth.uid() = user_id);
CREATE POLICY "System can insert subscriptions"
  ON public.subscriptions FOR INSERT
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "System can update own subscription"
  ON public.subscriptions FOR UPDATE
  USING (auth.uid() = user_id);
CREATE UNIQUE INDEX idx_subscriptions_user_id ON public.subscriptions(user_id);
CREATE TRIGGER update_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();
-- Payment history for audit trail
CREATE TABLE public.payments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  subscription_id UUID REFERENCES public.subscriptions(id),
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  payment_provider TEXT NOT NULL,
  provider_payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded')),
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own payments"
  ON public.payments FOR SELECT
  USING (auth.uid() = user_id);
-- Auto-create free subscription for new users (update handle_new_user)
CREATE OR REPLACE FUNCTION public.handle_new_user()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (user_id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)));
  
  INSERT INTO public.subscriptions (user_id, plan, status)
  VALUES (NEW.id, 'free', 'active');
  
  RETURN NEW;
END;
$function$;

-- Source migration: 20260221052835_2d74c058-e808-4e77-a425-572823a072c5.sql
-- Table to securely store payment provider API keys
-- Only the owner (first admin user) can read/write their keys
CREATE TABLE public.provider_settings (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL,
  provider text NOT NULL,
  key_name text NOT NULL,
  key_value text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE(user_id, provider, key_name)
);
-- Enable RLS
ALTER TABLE public.provider_settings ENABLE ROW LEVEL SECURITY;
-- Only the key owner can view their own keys
CREATE POLICY "Users can view own provider settings"
ON public.provider_settings FOR SELECT
USING (auth.uid() = user_id);
-- Only the key owner can insert their own keys
CREATE POLICY "Users can insert own provider settings"
ON public.provider_settings FOR INSERT
WITH CHECK (auth.uid() = user_id);
-- Only the key owner can update their own keys
CREATE POLICY "Users can update own provider settings"
ON public.provider_settings FOR UPDATE
USING (auth.uid() = user_id);
-- Only the key owner can delete their own keys
CREATE POLICY "Users can delete own provider settings"
ON public.provider_settings FOR DELETE
USING (auth.uid() = user_id);
-- Trigger for updated_at
CREATE TRIGGER update_provider_settings_updated_at
BEFORE UPDATE ON public.provider_settings
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Source migration: 20260221053907_18349ed0-5ce4-47da-8028-2e78ed094931.sql
-- Create role enum
CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');
-- Create user_roles table
CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.auth_users(id) ON DELETE CASCADE NOT NULL,
  role app_role NOT NULL,
  UNIQUE (user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
-- Security definer function to check roles (avoids RLS recursion)
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;
-- RLS: users can see their own roles
CREATE POLICY "Users can view own roles"
ON public.user_roles
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);
-- RLS: only admins can manage roles
CREATE POLICY "Admins can manage all roles"
ON public.user_roles
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));
-- Allow viewers to also see rooms shared with them (needed for viewer join)
CREATE POLICY "Shared viewers can view rooms"
ON public.rooms
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.shared_access sa
    WHERE sa.room_id = rooms.id
      AND sa.is_active = true
      AND sa.shared_with_email = (SELECT email FROM public.auth_users AS users WHERE id = auth.uid())
  )
);

-- Source migration: 20260221071300_525ec302-304c-4689-ac64-30ef7d0c1f4e.sql
-- Global app settings table (admin-controlled defaults)
CREATE TABLE public.app_settings (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  setting_key text NOT NULL UNIQUE,
  setting_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
-- Anyone authenticated can read settings
CREATE POLICY "Authenticated users can read app settings"
ON public.app_settings FOR SELECT
TO authenticated
USING (true);
-- Only admins can modify
CREATE POLICY "Admins can manage app settings"
ON public.app_settings FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));
-- Insert default motion settings
INSERT INTO public.app_settings (setting_key, setting_value) VALUES
('motion_recording', '{"default_duration_minutes": 5, "max_duration_minutes": 60, "min_duration_minutes": 1, "motion_sensitivity": 25, "motion_min_percent": 1.5, "cooldown_seconds": 3}'::jsonb);
-- User-level camera preferences table
CREATE TABLE public.user_camera_settings (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL,
  recording_duration_minutes integer NOT NULL DEFAULT 5,
  motion_enabled boolean NOT NULL DEFAULT true,
  motion_sensitivity integer NOT NULL DEFAULT 25,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE(user_id)
);
ALTER TABLE public.user_camera_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own camera settings"
ON public.user_camera_settings FOR SELECT
TO authenticated
USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own camera settings"
ON public.user_camera_settings FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own camera settings"
ON public.user_camera_settings FOR UPDATE
TO authenticated
USING (auth.uid() = user_id);
-- Trigger for updated_at
CREATE TRIGGER update_user_camera_settings_updated_at
BEFORE UPDATE ON public.user_camera_settings
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_app_settings_updated_at
BEFORE UPDATE ON public.app_settings
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Source migration: 20260221073154_5f88d227-41fa-44b9-b81d-1b7a56982e34.sql
-- RLS: Users can upload to their own folder
CREATE POLICY "Users can upload own recordings"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'recordings'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
-- RLS: Users can view their own recordings
CREATE POLICY "Users can view own recordings"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'recordings'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
-- RLS: Users can delete their own recordings
CREATE POLICY "Users can delete own recordings"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'recordings'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
-- Create recordings metadata table
CREATE TABLE public.recordings (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  room_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL DEFAULT 0,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  mime_type TEXT NOT NULL DEFAULT 'video/webm',
  trigger_type TEXT NOT NULL DEFAULT 'motion',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.recordings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own recordings"
ON public.recordings FOR SELECT
USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own recordings"
ON public.recordings FOR INSERT
WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own recordings"
ON public.recordings FOR DELETE
USING (auth.uid() = user_id);
-- Index for fast lookups
CREATE INDEX idx_recordings_user_id ON public.recordings(user_id);
CREATE INDEX idx_recordings_created_at ON public.recordings(created_at DESC);

-- Source migration: 20260221074125_f620ab15-60bb-471f-8884-0130ed40ad95.sql
-- Push notification subscriptions table
CREATE TABLE public.push_subscriptions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'web',  -- 'web' or 'fcm'
  fcm_token TEXT,  -- For FCM native push
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(user_id, endpoint)
);
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own push subscriptions"
ON public.push_subscriptions FOR SELECT
USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own push subscriptions"
ON public.push_subscriptions FOR INSERT
WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own push subscriptions"
ON public.push_subscriptions FOR UPDATE
USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own push subscriptions"
ON public.push_subscriptions FOR DELETE
USING (auth.uid() = user_id);
-- Trigger for updated_at
CREATE TRIGGER update_push_subscriptions_updated_at
BEFORE UPDATE ON public.push_subscriptions
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();
-- Index for fast lookups by user
CREATE INDEX idx_push_subscriptions_user_id ON public.push_subscriptions(user_id);

-- Source migration: 20260221075840_54ac7002-a0f0-480b-9cc0-a1a410916c0e.sql
-- Sleep analytics: store motion events for tracking sleep patterns
CREATE TABLE public.sleep_events (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  room_name TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'motion', -- motion, cry, quiet
  intensity REAL NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.sleep_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own sleep events" ON public.sleep_events FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own sleep events" ON public.sleep_events FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own sleep events" ON public.sleep_events FOR DELETE USING (auth.uid() = user_id);
CREATE INDEX idx_sleep_events_user_created ON public.sleep_events (user_id, created_at DESC);
-- Referrals table
CREATE TABLE public.referrals (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  referrer_id UUID NOT NULL,
  referral_code TEXT NOT NULL UNIQUE,
  referred_email TEXT,
  referred_user_id UUID,
  status TEXT NOT NULL DEFAULT 'pending', -- pending, completed, rewarded
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  completed_at TIMESTAMP WITH TIME ZONE
);
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own referrals" ON public.referrals FOR SELECT USING (auth.uid() = referrer_id);
CREATE POLICY "Users can insert own referrals" ON public.referrals FOR INSERT WITH CHECK (auth.uid() = referrer_id);
CREATE POLICY "Users can update own referrals" ON public.referrals FOR UPDATE USING (auth.uid() = referrer_id);
CREATE INDEX idx_referrals_code ON public.referrals (referral_code);
-- Shared recordings table for family/friends sharing
CREATE TABLE public.shared_recordings (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  recording_id UUID NOT NULL REFERENCES public.recordings(id) ON DELETE CASCADE,
  shared_by UUID NOT NULL,
  shared_with_email TEXT NOT NULL,
  access_token TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (now() + interval '7 days'),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.shared_recordings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners can manage shared recordings" ON public.shared_recordings FOR ALL USING (auth.uid() = shared_by);
CREATE POLICY "Recipients can view shared recordings" ON public.shared_recordings FOR SELECT USING (
  shared_with_email = (SELECT email FROM public.auth_users AS users WHERE id = auth.uid())::text
);
CREATE INDEX idx_shared_recordings_token ON public.shared_recordings (access_token);

-- Source migration: 20260221080653_463ca837-5f02-425a-8bec-80218db853b2.sql
-- Fix all 15 anonymous access policy warnings by restricting to authenticated role
-- Drop and recreate all policies with TO authenticated

-- app_settings
DROP POLICY IF EXISTS "Admins can manage app settings" ON public.app_settings;
DROP POLICY IF EXISTS "Authenticated users can read app settings" ON public.app_settings;
CREATE POLICY "Admins can manage app settings" ON public.app_settings FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Authenticated users can read app settings" ON public.app_settings FOR SELECT TO authenticated USING (true);
-- payments
DROP POLICY IF EXISTS "Users can view their own payments" ON public.payments;
CREATE POLICY "Users can view their own payments" ON public.payments FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- profiles
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- provider_settings
DROP POLICY IF EXISTS "Users can delete own provider settings" ON public.provider_settings;
DROP POLICY IF EXISTS "Users can insert own provider settings" ON public.provider_settings;
DROP POLICY IF EXISTS "Users can update own provider settings" ON public.provider_settings;
DROP POLICY IF EXISTS "Users can view own provider settings" ON public.provider_settings;
CREATE POLICY "Users can delete own provider settings" ON public.provider_settings FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own provider settings" ON public.provider_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own provider settings" ON public.provider_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own provider settings" ON public.provider_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- push_subscriptions
DROP POLICY IF EXISTS "Users can delete own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can insert own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can update own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can view own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users can delete own push subscriptions" ON public.push_subscriptions FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own push subscriptions" ON public.push_subscriptions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own push subscriptions" ON public.push_subscriptions FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own push subscriptions" ON public.push_subscriptions FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- recordings
DROP POLICY IF EXISTS "Users can delete own recordings" ON public.recordings;
DROP POLICY IF EXISTS "Users can insert own recordings" ON public.recordings;
DROP POLICY IF EXISTS "Users can view own recordings" ON public.recordings;
CREATE POLICY "Users can delete own recordings" ON public.recordings FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own recordings" ON public.recordings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own recordings" ON public.recordings FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- referrals
DROP POLICY IF EXISTS "Users can insert own referrals" ON public.referrals;
DROP POLICY IF EXISTS "Users can update own referrals" ON public.referrals;
DROP POLICY IF EXISTS "Users can view own referrals" ON public.referrals;
CREATE POLICY "Users can insert own referrals" ON public.referrals FOR INSERT TO authenticated WITH CHECK (auth.uid() = referrer_id);
CREATE POLICY "Users can update own referrals" ON public.referrals FOR UPDATE TO authenticated USING (auth.uid() = referrer_id);
CREATE POLICY "Users can view own referrals" ON public.referrals FOR SELECT TO authenticated USING (auth.uid() = referrer_id);
-- rooms
DROP POLICY IF EXISTS "Shared viewers can view rooms" ON public.rooms;
DROP POLICY IF EXISTS "Users can create rooms" ON public.rooms;
DROP POLICY IF EXISTS "Users can delete own rooms" ON public.rooms;
DROP POLICY IF EXISTS "Users can update own rooms" ON public.rooms;
DROP POLICY IF EXISTS "Users can view own rooms" ON public.rooms;
CREATE POLICY "Shared viewers can view rooms" ON public.rooms FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM shared_access sa WHERE sa.room_id = rooms.id AND sa.is_active = true AND sa.shared_with_email = (SELECT users.email FROM public.auth_users AS users WHERE users.id = auth.uid())::text));
CREATE POLICY "Users can create rooms" ON public.rooms FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Users can delete own rooms" ON public.rooms FOR DELETE TO authenticated USING (auth.uid() = owner_id);
CREATE POLICY "Users can update own rooms" ON public.rooms FOR UPDATE TO authenticated USING (auth.uid() = owner_id);
CREATE POLICY "Users can view own rooms" ON public.rooms FOR SELECT TO authenticated USING (auth.uid() = owner_id);
-- shared_access
DROP POLICY IF EXISTS "Owners can manage shared access" ON public.shared_access;
DROP POLICY IF EXISTS "Viewers can see their access" ON public.shared_access;
CREATE POLICY "Owners can manage shared access" ON public.shared_access FOR ALL TO authenticated USING (auth.uid() = granted_by);
CREATE POLICY "Viewers can see their access" ON public.shared_access FOR SELECT TO authenticated USING (shared_with_email = (SELECT users.email FROM public.auth_users AS users WHERE users.id = auth.uid())::text);
-- shared_recordings
DROP POLICY IF EXISTS "Owners can manage shared recordings" ON public.shared_recordings;
DROP POLICY IF EXISTS "Recipients can view shared recordings" ON public.shared_recordings;
CREATE POLICY "Owners can manage shared recordings" ON public.shared_recordings FOR ALL TO authenticated USING (auth.uid() = shared_by);
CREATE POLICY "Recipients can view shared recordings" ON public.shared_recordings FOR SELECT TO authenticated USING (shared_with_email = (SELECT users.email FROM public.auth_users AS users WHERE users.id = auth.uid())::text);
-- sleep_events
DROP POLICY IF EXISTS "Users can delete own sleep events" ON public.sleep_events;
DROP POLICY IF EXISTS "Users can insert own sleep events" ON public.sleep_events;
DROP POLICY IF EXISTS "Users can view own sleep events" ON public.sleep_events;
CREATE POLICY "Users can delete own sleep events" ON public.sleep_events FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own sleep events" ON public.sleep_events FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own sleep events" ON public.sleep_events FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- subscriptions
DROP POLICY IF EXISTS "System can insert subscriptions" ON public.subscriptions;
DROP POLICY IF EXISTS "System can update own subscription" ON public.subscriptions;
DROP POLICY IF EXISTS "Users can view their own subscription" ON public.subscriptions;
CREATE POLICY "System can insert subscriptions" ON public.subscriptions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "System can update own subscription" ON public.subscriptions FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view their own subscription" ON public.subscriptions FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- user_camera_settings
DROP POLICY IF EXISTS "Users can insert own camera settings" ON public.user_camera_settings;
DROP POLICY IF EXISTS "Users can update own camera settings" ON public.user_camera_settings;
DROP POLICY IF EXISTS "Users can view own camera settings" ON public.user_camera_settings;
CREATE POLICY "Users can insert own camera settings" ON public.user_camera_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own camera settings" ON public.user_camera_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own camera settings" ON public.user_camera_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- user_roles
DROP POLICY IF EXISTS "Admins can manage all roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users can view own roles" ON public.user_roles;
CREATE POLICY "Admins can manage all roles" ON public.user_roles FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Users can view own roles" ON public.user_roles FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- Storage policies
DROP POLICY IF EXISTS "Users can delete own recordings" ON storage.objects;
DROP POLICY IF EXISTS "Users can view own recordings" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload recordings" ON storage.objects;
CREATE POLICY "Users can delete own recordings" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'recordings' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can view own recordings" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'recordings' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can upload recordings" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'recordings' AND auth.uid()::text = (storage.foldername(name))[1]);
-- Add missing trigger for handle_new_user
DROP TRIGGER IF EXISTS on_auth_user_created ON public.auth_users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON public.auth_users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
-- Add missing updated_at triggers
DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
DROP TRIGGER IF EXISTS update_rooms_updated_at ON public.rooms;
CREATE TRIGGER update_rooms_updated_at BEFORE UPDATE ON public.rooms FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
DROP TRIGGER IF EXISTS update_user_camera_settings_updated_at ON public.user_camera_settings;
CREATE TRIGGER update_user_camera_settings_updated_at BEFORE UPDATE ON public.user_camera_settings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
DROP TRIGGER IF EXISTS update_subscriptions_updated_at ON public.subscriptions;
CREATE TRIGGER update_subscriptions_updated_at BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
DROP TRIGGER IF EXISTS update_provider_settings_updated_at ON public.provider_settings;
CREATE TRIGGER update_provider_settings_updated_at BEFORE UPDATE ON public.provider_settings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
DROP TRIGGER IF EXISTS update_push_subscriptions_updated_at ON public.push_subscriptions;
CREATE TRIGGER update_push_subscriptions_updated_at BEFORE UPDATE ON public.push_subscriptions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Source migration: 20260221081143_b24d6932-a50e-4376-9cbc-3415f05d3fc1.sql
-- Fix ALL policies to be PERMISSIVE (default) instead of RESTRICTIVE
-- The issue: all policies were created as RESTRICTIVE, meaning ALL must pass
-- Fix: recreate as PERMISSIVE so ANY matching policy grants access

-- rooms (critical - has the shared viewers subquery issue)
DROP POLICY IF EXISTS "Shared viewers can view rooms" ON public.rooms;
DROP POLICY IF EXISTS "Users can create rooms" ON public.rooms;
DROP POLICY IF EXISTS "Users can delete own rooms" ON public.rooms;
DROP POLICY IF EXISTS "Users can update own rooms" ON public.rooms;
DROP POLICY IF EXISTS "Users can view own rooms" ON public.rooms;
CREATE POLICY "Users can view own rooms" ON public.rooms FOR SELECT TO authenticated USING (auth.uid() = owner_id);
CREATE POLICY "Users can create rooms" ON public.rooms FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Users can update own rooms" ON public.rooms FOR UPDATE TO authenticated USING (auth.uid() = owner_id);
CREATE POLICY "Users can delete own rooms" ON public.rooms FOR DELETE TO authenticated USING (auth.uid() = owner_id);
-- Shared viewers: use a simpler approach that doesn't query public.auth_users
CREATE POLICY "Shared viewers can view rooms" ON public.rooms FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM shared_access sa
    WHERE sa.room_id = rooms.id
      AND sa.is_active = true
      AND sa.shared_with_email = (auth.jwt() ->> 'email')
  ));
-- app_settings
DROP POLICY IF EXISTS "Admins can manage app settings" ON public.app_settings;
DROP POLICY IF EXISTS "Authenticated users can read app settings" ON public.app_settings;
CREATE POLICY "Admins can manage app settings" ON public.app_settings FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Authenticated users can read app settings" ON public.app_settings FOR SELECT TO authenticated USING (true);
-- payments
DROP POLICY IF EXISTS "Users can view their own payments" ON public.payments;
CREATE POLICY "Users can view their own payments" ON public.payments FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- profiles
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- provider_settings
DROP POLICY IF EXISTS "Users can delete own provider settings" ON public.provider_settings;
DROP POLICY IF EXISTS "Users can insert own provider settings" ON public.provider_settings;
DROP POLICY IF EXISTS "Users can update own provider settings" ON public.provider_settings;
DROP POLICY IF EXISTS "Users can view own provider settings" ON public.provider_settings;
CREATE POLICY "Users can delete own provider settings" ON public.provider_settings FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own provider settings" ON public.provider_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own provider settings" ON public.provider_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own provider settings" ON public.provider_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- push_subscriptions
DROP POLICY IF EXISTS "Users can delete own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can insert own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can update own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can view own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users can delete own push subscriptions" ON public.push_subscriptions FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own push subscriptions" ON public.push_subscriptions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own push subscriptions" ON public.push_subscriptions FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own push subscriptions" ON public.push_subscriptions FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- recordings
DROP POLICY IF EXISTS "Users can delete own recordings" ON public.recordings;
DROP POLICY IF EXISTS "Users can insert own recordings" ON public.recordings;
DROP POLICY IF EXISTS "Users can view own recordings" ON public.recordings;
CREATE POLICY "Users can delete own recordings" ON public.recordings FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own recordings" ON public.recordings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own recordings" ON public.recordings FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- referrals
DROP POLICY IF EXISTS "Users can insert own referrals" ON public.referrals;
DROP POLICY IF EXISTS "Users can update own referrals" ON public.referrals;
DROP POLICY IF EXISTS "Users can view own referrals" ON public.referrals;
CREATE POLICY "Users can insert own referrals" ON public.referrals FOR INSERT TO authenticated WITH CHECK (auth.uid() = referrer_id);
CREATE POLICY "Users can update own referrals" ON public.referrals FOR UPDATE TO authenticated USING (auth.uid() = referrer_id);
CREATE POLICY "Users can view own referrals" ON public.referrals FOR SELECT TO authenticated USING (auth.uid() = referrer_id);
-- shared_access
DROP POLICY IF EXISTS "Owners can manage shared access" ON public.shared_access;
DROP POLICY IF EXISTS "Viewers can see their access" ON public.shared_access;
CREATE POLICY "Owners can manage shared access" ON public.shared_access FOR ALL TO authenticated USING (auth.uid() = granted_by);
CREATE POLICY "Viewers can see their access" ON public.shared_access FOR SELECT TO authenticated
  USING (shared_with_email = (auth.jwt() ->> 'email'));
-- shared_recordings
DROP POLICY IF EXISTS "Owners can manage shared recordings" ON public.shared_recordings;
DROP POLICY IF EXISTS "Recipients can view shared recordings" ON public.shared_recordings;
CREATE POLICY "Owners can manage shared recordings" ON public.shared_recordings FOR ALL TO authenticated USING (auth.uid() = shared_by);
CREATE POLICY "Recipients can view shared recordings" ON public.shared_recordings FOR SELECT TO authenticated
  USING (shared_with_email = (auth.jwt() ->> 'email'));
-- sleep_events
DROP POLICY IF EXISTS "Users can delete own sleep events" ON public.sleep_events;
DROP POLICY IF EXISTS "Users can insert own sleep events" ON public.sleep_events;
DROP POLICY IF EXISTS "Users can view own sleep events" ON public.sleep_events;
CREATE POLICY "Users can delete own sleep events" ON public.sleep_events FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own sleep events" ON public.sleep_events FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own sleep events" ON public.sleep_events FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- subscriptions
DROP POLICY IF EXISTS "System can insert subscriptions" ON public.subscriptions;
DROP POLICY IF EXISTS "System can update own subscription" ON public.subscriptions;
DROP POLICY IF EXISTS "Users can view their own subscription" ON public.subscriptions;
CREATE POLICY "System can insert subscriptions" ON public.subscriptions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "System can update own subscription" ON public.subscriptions FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view their own subscription" ON public.subscriptions FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- user_camera_settings
DROP POLICY IF EXISTS "Users can insert own camera settings" ON public.user_camera_settings;
DROP POLICY IF EXISTS "Users can update own camera settings" ON public.user_camera_settings;
DROP POLICY IF EXISTS "Users can view own camera settings" ON public.user_camera_settings;
CREATE POLICY "Users can insert own camera settings" ON public.user_camera_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own camera settings" ON public.user_camera_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can view own camera settings" ON public.user_camera_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- user_roles
DROP POLICY IF EXISTS "Admins can manage all roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users can view own roles" ON public.user_roles;
CREATE POLICY "Admins can manage all roles" ON public.user_roles FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Users can view own roles" ON public.user_roles FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- Storage policies
DROP POLICY IF EXISTS "Users can delete own recordings" ON storage.objects;
DROP POLICY IF EXISTS "Users can view own recordings" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload recordings" ON storage.objects;
CREATE POLICY "Users can delete own recordings" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'recordings' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can view own recordings" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'recordings' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can upload recordings" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'recordings' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Source migration: 20260221084243_be175b35-c623-4e53-819f-eef44a80b563.sql
-- Baby care logs (feeding, diaper, temperature)
CREATE TABLE public.baby_care_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  log_type TEXT NOT NULL DEFAULT 'feeding', -- feeding, diaper, temperature, note
  subtype TEXT, -- breast_left, breast_right, bottle, formula, wet, dirty, mixed
  value TEXT, -- amount in ml/oz, temperature value, or free text note
  duration_minutes INTEGER, -- for feeding duration
  notes TEXT,
  logged_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.baby_care_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own care logs" ON public.baby_care_logs FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own care logs" ON public.baby_care_logs FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own care logs" ON public.baby_care_logs FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own care logs" ON public.baby_care_logs FOR DELETE USING (auth.uid() = user_id);
CREATE INDEX idx_baby_care_logs_user_date ON public.baby_care_logs (user_id, logged_at DESC);
-- Baby profiles (for milestones + growth tracking per child)
CREATE TABLE public.baby_profiles (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  name TEXT NOT NULL,
  date_of_birth DATE,
  gender TEXT, -- male, female, other
  photo_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.baby_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own baby profiles" ON public.baby_profiles FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own baby profiles" ON public.baby_profiles FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own baby profiles" ON public.baby_profiles FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own baby profiles" ON public.baby_profiles FOR DELETE USING (auth.uid() = user_id);
-- Growth measurements
CREATE TABLE public.growth_measurements (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  baby_id UUID NOT NULL REFERENCES public.baby_profiles(id) ON DELETE CASCADE,
  weight_kg REAL,
  height_cm REAL,
  head_cm REAL,
  measured_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.growth_measurements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own growth data" ON public.growth_measurements FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own growth data" ON public.growth_measurements FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own growth data" ON public.growth_measurements FOR DELETE USING (auth.uid() = user_id);
CREATE INDEX idx_growth_user_baby ON public.growth_measurements (user_id, baby_id, measured_at DESC);
-- Milestones tracking
CREATE TABLE public.milestones (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  baby_id UUID NOT NULL REFERENCES public.baby_profiles(id) ON DELETE CASCADE,
  milestone_key TEXT NOT NULL, -- first_smile, first_roll, first_crawl, first_steps, first_word, etc.
  achieved_at DATE,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.milestones ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own milestones" ON public.milestones FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own milestones" ON public.milestones FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own milestones" ON public.milestones FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own milestones" ON public.milestones FOR DELETE USING (auth.uid() = user_id);
-- Caregiver temporary access
CREATE TABLE public.caregiver_access (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id UUID NOT NULL,
  caregiver_email TEXT NOT NULL,
  caregiver_name TEXT,
  access_level TEXT NOT NULL DEFAULT 'view', -- view, view_talk, full
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.caregiver_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners can manage caregiver access" ON public.caregiver_access FOR ALL USING (auth.uid() = owner_id);
CREATE POLICY "Caregivers can see their access" ON public.caregiver_access FOR SELECT USING (caregiver_email = (auth.jwt() ->> 'email'));

-- Source migration: 20260221090416_92f6920b-f8b7-44f3-9855-7caea51dd31d.sql
-- Fix all RLS policies to restrict to authenticated users only
-- This prevents anonymous access to all user-specific tables

-- baby_care_logs
DROP POLICY IF EXISTS "Users can insert own care logs" ON public.baby_care_logs;
DROP POLICY IF EXISTS "Users can view own care logs" ON public.baby_care_logs;
DROP POLICY IF EXISTS "Users can update own care logs" ON public.baby_care_logs;
DROP POLICY IF EXISTS "Users can delete own care logs" ON public.baby_care_logs;
CREATE POLICY "Users can insert own care logs" ON public.baby_care_logs FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own care logs" ON public.baby_care_logs FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own care logs" ON public.baby_care_logs FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own care logs" ON public.baby_care_logs FOR DELETE TO authenticated USING (auth.uid() = user_id);
-- baby_profiles
DROP POLICY IF EXISTS "Users can insert own baby profiles" ON public.baby_profiles;
DROP POLICY IF EXISTS "Users can view own baby profiles" ON public.baby_profiles;
DROP POLICY IF EXISTS "Users can update own baby profiles" ON public.baby_profiles;
DROP POLICY IF EXISTS "Users can delete own baby profiles" ON public.baby_profiles;
CREATE POLICY "Users can insert own baby profiles" ON public.baby_profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own baby profiles" ON public.baby_profiles FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own baby profiles" ON public.baby_profiles FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own baby profiles" ON public.baby_profiles FOR DELETE TO authenticated USING (auth.uid() = user_id);
-- caregiver_access
DROP POLICY IF EXISTS "Owners can manage caregiver access" ON public.caregiver_access;
DROP POLICY IF EXISTS "Caregivers can see their access" ON public.caregiver_access;
CREATE POLICY "Owners can manage caregiver access" ON public.caregiver_access FOR ALL TO authenticated USING (auth.uid() = owner_id);
CREATE POLICY "Caregivers can see their access" ON public.caregiver_access FOR SELECT TO authenticated USING (caregiver_email = (auth.jwt() ->> 'email'::text));
-- growth_measurements
DROP POLICY IF EXISTS "Users can insert own growth data" ON public.growth_measurements;
DROP POLICY IF EXISTS "Users can view own growth data" ON public.growth_measurements;
DROP POLICY IF EXISTS "Users can delete own growth data" ON public.growth_measurements;
CREATE POLICY "Users can insert own growth data" ON public.growth_measurements FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own growth data" ON public.growth_measurements FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own growth data" ON public.growth_measurements FOR DELETE TO authenticated USING (auth.uid() = user_id);
-- milestones
DROP POLICY IF EXISTS "Users can insert own milestones" ON public.milestones;
DROP POLICY IF EXISTS "Users can view own milestones" ON public.milestones;
DROP POLICY IF EXISTS "Users can update own milestones" ON public.milestones;
DROP POLICY IF EXISTS "Users can delete own milestones" ON public.milestones;
CREATE POLICY "Users can insert own milestones" ON public.milestones FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own milestones" ON public.milestones FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own milestones" ON public.milestones FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own milestones" ON public.milestones FOR DELETE TO authenticated USING (auth.uid() = user_id);
-- payments
DROP POLICY IF EXISTS "Users can view their own payments" ON public.payments;
CREATE POLICY "Users can view their own payments" ON public.payments FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- profiles
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = user_id);
-- provider_settings
DROP POLICY IF EXISTS "Users can insert own provider settings" ON public.provider_settings;
DROP POLICY IF EXISTS "Users can view own provider settings" ON public.provider_settings;
DROP POLICY IF EXISTS "Users can update own provider settings" ON public.provider_settings;
DROP POLICY IF EXISTS "Users can delete own provider settings" ON public.provider_settings;
CREATE POLICY "Users can insert own provider settings" ON public.provider_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own provider settings" ON public.provider_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own provider settings" ON public.provider_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own provider settings" ON public.provider_settings FOR DELETE TO authenticated USING (auth.uid() = user_id);
-- push_subscriptions
DROP POLICY IF EXISTS "Users can insert own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can view own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can update own push subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can delete own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users can insert own push subscriptions" ON public.push_subscriptions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own push subscriptions" ON public.push_subscriptions FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own push subscriptions" ON public.push_subscriptions FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own push subscriptions" ON public.push_subscriptions FOR DELETE TO authenticated USING (auth.uid() = user_id);
-- recordings
DROP POLICY IF EXISTS "Users can insert own recordings" ON public.recordings;
DROP POLICY IF EXISTS "Users can view own recordings" ON public.recordings;
DROP POLICY IF EXISTS "Users can delete own recordings" ON public.recordings;
CREATE POLICY "Users can insert own recordings" ON public.recordings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own recordings" ON public.recordings FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own recordings" ON public.recordings FOR DELETE TO authenticated USING (auth.uid() = user_id);
-- referrals
DROP POLICY IF EXISTS "Users can insert own referrals" ON public.referrals;
DROP POLICY IF EXISTS "Users can view own referrals" ON public.referrals;
DROP POLICY IF EXISTS "Users can update own referrals" ON public.referrals;
CREATE POLICY "Users can insert own referrals" ON public.referrals FOR INSERT TO authenticated WITH CHECK (auth.uid() = referrer_id);
CREATE POLICY "Users can view own referrals" ON public.referrals FOR SELECT TO authenticated USING (auth.uid() = referrer_id);
CREATE POLICY "Users can update own referrals" ON public.referrals FOR UPDATE TO authenticated USING (auth.uid() = referrer_id);
-- rooms
DROP POLICY IF EXISTS "Users can create rooms" ON public.rooms;
DROP POLICY IF EXISTS "Users can view own rooms" ON public.rooms;
DROP POLICY IF EXISTS "Users can update own rooms" ON public.rooms;
DROP POLICY IF EXISTS "Users can delete own rooms" ON public.rooms;
DROP POLICY IF EXISTS "Shared viewers can view rooms" ON public.rooms;
CREATE POLICY "Users can create rooms" ON public.rooms FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Users can view own rooms" ON public.rooms FOR SELECT TO authenticated USING (auth.uid() = owner_id);
CREATE POLICY "Users can update own rooms" ON public.rooms FOR UPDATE TO authenticated USING (auth.uid() = owner_id);
CREATE POLICY "Users can delete own rooms" ON public.rooms FOR DELETE TO authenticated USING (auth.uid() = owner_id);
CREATE POLICY "Shared viewers can view rooms" ON public.rooms FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM shared_access sa WHERE sa.room_id = rooms.id AND sa.is_active = true AND sa.shared_with_email = (auth.jwt() ->> 'email'::text)));
-- shared_access
DROP POLICY IF EXISTS "Owners can manage shared access" ON public.shared_access;
DROP POLICY IF EXISTS "Viewers can see their access" ON public.shared_access;
CREATE POLICY "Owners can manage shared access" ON public.shared_access FOR ALL TO authenticated USING (auth.uid() = granted_by);
CREATE POLICY "Viewers can see their access" ON public.shared_access FOR SELECT TO authenticated USING (shared_with_email = (auth.jwt() ->> 'email'::text));
-- shared_recordings
DROP POLICY IF EXISTS "Owners can manage shared recordings" ON public.shared_recordings;
DROP POLICY IF EXISTS "Recipients can view shared recordings" ON public.shared_recordings;
CREATE POLICY "Owners can manage shared recordings" ON public.shared_recordings FOR ALL TO authenticated USING (auth.uid() = shared_by);
CREATE POLICY "Recipients can view shared recordings" ON public.shared_recordings FOR SELECT TO authenticated USING (shared_with_email = (auth.jwt() ->> 'email'::text));
-- sleep_events
DROP POLICY IF EXISTS "Users can insert own sleep events" ON public.sleep_events;
DROP POLICY IF EXISTS "Users can view own sleep events" ON public.sleep_events;
DROP POLICY IF EXISTS "Users can delete own sleep events" ON public.sleep_events;
CREATE POLICY "Users can insert own sleep events" ON public.sleep_events FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own sleep events" ON public.sleep_events FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own sleep events" ON public.sleep_events FOR DELETE TO authenticated USING (auth.uid() = user_id);
-- subscriptions
DROP POLICY IF EXISTS "System can insert subscriptions" ON public.subscriptions;
DROP POLICY IF EXISTS "Users can view their own subscription" ON public.subscriptions;
DROP POLICY IF EXISTS "System can update own subscription" ON public.subscriptions;
CREATE POLICY "System can insert subscriptions" ON public.subscriptions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view their own subscription" ON public.subscriptions FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "System can update own subscription" ON public.subscriptions FOR UPDATE TO authenticated USING (auth.uid() = user_id);
-- user_camera_settings
DROP POLICY IF EXISTS "Users can insert own camera settings" ON public.user_camera_settings;
DROP POLICY IF EXISTS "Users can view own camera settings" ON public.user_camera_settings;
DROP POLICY IF EXISTS "Users can update own camera settings" ON public.user_camera_settings;
CREATE POLICY "Users can insert own camera settings" ON public.user_camera_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can view own camera settings" ON public.user_camera_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can update own camera settings" ON public.user_camera_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id);
-- user_roles
DROP POLICY IF EXISTS "Admins can manage all roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users can view own roles" ON public.user_roles;
CREATE POLICY "Admins can manage all roles" ON public.user_roles FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Users can view own roles" ON public.user_roles FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- app_settings
DROP POLICY IF EXISTS "Admins can manage app settings" ON public.app_settings;
DROP POLICY IF EXISTS "Authenticated users can read app settings" ON public.app_settings;
CREATE POLICY "Admins can manage app settings" ON public.app_settings FOR ALL TO authenticated USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Authenticated users can read app settings" ON public.app_settings FOR SELECT TO authenticated USING (true);
-- storage.objects - recordings bucket
DROP POLICY IF EXISTS "Users can delete own recordings" ON storage.objects;
DROP POLICY IF EXISTS "Users can view own recordings" ON storage.objects;
CREATE POLICY "Users can view own recordings" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'recordings' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users can delete own recordings" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'recordings' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Source migration: 20260222030729_3dbbf038-1f20-47e6-8636-bb04d5667c60.sql
-- Drop ALL existing policies on rooms
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE tablename = 'rooms' AND schemaname = 'public'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.rooms', pol.policyname);
  END LOOP;
END $$;
-- Recreate as PERMISSIVE (default) policies
CREATE POLICY "Anyone authenticated can view own rooms"
ON public.rooms
AS PERMISSIVE
FOR SELECT
TO authenticated
USING (auth.uid() = owner_id);
CREATE POLICY "Shared viewers can view rooms"
ON public.rooms
AS PERMISSIVE
FOR SELECT
TO authenticated
USING (EXISTS (
  SELECT 1 FROM shared_access sa
  WHERE sa.room_id = rooms.id
    AND sa.is_active = true
    AND sa.shared_with_email = (auth.jwt() ->> 'email'::text)
));
CREATE POLICY "Anyone authenticated can create rooms"
ON public.rooms
AS PERMISSIVE
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Owners can update own rooms"
ON public.rooms
AS PERMISSIVE
FOR UPDATE
TO authenticated
USING (auth.uid() = owner_id);
CREATE POLICY "Owners can delete own rooms"
ON public.rooms
AS PERMISSIVE
FOR DELETE
TO authenticated
USING (auth.uid() = owner_id);

-- Source migration: 20260222045845_5b9eff96-2ad0-4826-a2a7-4239d0ddba09.sql
-- Open up rooms table for all access (anon + authenticated)
DROP POLICY IF EXISTS "Anyone authenticated can create rooms" ON public.rooms;
DROP POLICY IF EXISTS "Anyone authenticated can view own rooms" ON public.rooms;
DROP POLICY IF EXISTS "Owners can delete own rooms" ON public.rooms;
DROP POLICY IF EXISTS "Owners can update own rooms" ON public.rooms;
DROP POLICY IF EXISTS "Shared viewers can view rooms" ON public.rooms;
CREATE POLICY "Anyone can view all rooms" ON public.rooms FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Anyone can create rooms" ON public.rooms FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Anyone can update rooms" ON public.rooms FOR UPDATE TO anon, authenticated USING (true);
CREATE POLICY "Anyone can delete rooms" ON public.rooms FOR DELETE TO anon, authenticated USING (true);
-- Open up profiles for reading
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Anyone can view profiles" ON public.profiles FOR SELECT TO anon, authenticated USING (true);
-- Open up app_settings for anon reading
DROP POLICY IF EXISTS "Authenticated users can read app settings" ON public.app_settings;
CREATE POLICY "Anyone can read app settings" ON public.app_settings FOR SELECT TO anon, authenticated USING (true);
-- Open up recordings for anon access
DROP POLICY IF EXISTS "Users can view own recordings" ON public.recordings;
DROP POLICY IF EXISTS "Users can insert own recordings" ON public.recordings;
DROP POLICY IF EXISTS "Users can delete own recordings" ON public.recordings;
CREATE POLICY "Anyone can view recordings" ON public.recordings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Anyone can insert recordings" ON public.recordings FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Anyone can delete recordings" ON public.recordings FOR DELETE TO anon, authenticated USING (true);
-- Open up sleep_events
DROP POLICY IF EXISTS "Users can view own sleep events" ON public.sleep_events;
DROP POLICY IF EXISTS "Users can insert own sleep events" ON public.sleep_events;
DROP POLICY IF EXISTS "Users can delete own sleep events" ON public.sleep_events;
CREATE POLICY "Anyone can view sleep events" ON public.sleep_events FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Anyone can insert sleep events" ON public.sleep_events FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Anyone can delete sleep events" ON public.sleep_events FOR DELETE TO anon, authenticated USING (true);
-- Open up user_camera_settings
DROP POLICY IF EXISTS "Users can view own camera settings" ON public.user_camera_settings;
DROP POLICY IF EXISTS "Users can insert own camera settings" ON public.user_camera_settings;
DROP POLICY IF EXISTS "Users can update own camera settings" ON public.user_camera_settings;
CREATE POLICY "Anyone can view camera settings" ON public.user_camera_settings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Anyone can insert camera settings" ON public.user_camera_settings FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Anyone can update camera settings" ON public.user_camera_settings FOR UPDATE TO anon, authenticated USING (true);

-- Source migration: 20260222054211_1ce48541-9758-4f31-b37d-3901cf552fd1.sql
-- Drop existing permissive user-level policies on provider_settings
DROP POLICY IF EXISTS "Users can delete own provider settings" ON public.provider_settings;
DROP POLICY IF EXISTS "Users can insert own provider settings" ON public.provider_settings;
DROP POLICY IF EXISTS "Users can update own provider settings" ON public.provider_settings;
DROP POLICY IF EXISTS "Users can view own provider settings" ON public.provider_settings;
-- Create admin-only policies
CREATE POLICY "Admins can manage provider settings"
ON public.provider_settings
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Source migration: 20260222054942_330c22ea-5ec6-45f7-821a-288ac7107be5.sql
-- Auto-assign admin role to founder emails on signup
CREATE OR REPLACE FUNCTION public.auto_assign_founder_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email IN ('clydeusa@zohomail.com', 'admin@babycam.io') THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
-- Attach trigger to public.auth_users (fires after insert)
CREATE TRIGGER assign_founder_admin
AFTER INSERT ON public.auth_users
FOR EACH ROW
EXECUTE FUNCTION public.auto_assign_founder_admin();

-- Source migration: 20260222060906_4730ede9-fb45-4903-8af1-480c87c8f572.sql
-- 1. Sanitize handle_new_user with input validation
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  safe_display_name TEXT;
BEGIN
  safe_display_name := substring(
    regexp_replace(
      COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
      '[^a-zA-Z0-9\s\-_]', '', 'g'
    ),
    1, 100
  );

  INSERT INTO public.profiles (user_id, display_name)
  VALUES (NEW.id, safe_display_name);

  INSERT INTO public.subscriptions (user_id, plan, status)
  VALUES (NEW.id, 'free', 'active');

  RETURN NEW;
END;
$$;
-- 2. Fix open RLS on rooms (keep SELECT open for viewers, restrict write to owner)
DROP POLICY IF EXISTS "Anyone can create rooms" ON public.rooms;
DROP POLICY IF EXISTS "Anyone can delete rooms" ON public.rooms;
DROP POLICY IF EXISTS "Anyone can update rooms" ON public.rooms;
CREATE POLICY "Owners can create rooms" ON public.rooms FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Owners can update rooms" ON public.rooms FOR UPDATE TO authenticated USING (auth.uid() = owner_id);
CREATE POLICY "Owners can delete rooms" ON public.rooms FOR DELETE TO authenticated USING (auth.uid() = owner_id);
-- 3. Fix open RLS on recordings (keep SELECT open, restrict write to owner)
DROP POLICY IF EXISTS "Anyone can delete recordings" ON public.recordings;
DROP POLICY IF EXISTS "Anyone can insert recordings" ON public.recordings;
CREATE POLICY "Owners can insert recordings" ON public.recordings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Owners can delete recordings" ON public.recordings FOR DELETE TO authenticated USING (auth.uid() = user_id);
-- 4. Fix open RLS on sleep_events (keep SELECT open, restrict write to owner)
DROP POLICY IF EXISTS "Anyone can delete sleep events" ON public.sleep_events;
DROP POLICY IF EXISTS "Anyone can insert sleep events" ON public.sleep_events;
CREATE POLICY "Owners can insert sleep events" ON public.sleep_events FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Owners can delete sleep events" ON public.sleep_events FOR DELETE TO authenticated USING (auth.uid() = user_id);
-- 5. Fix open RLS on user_camera_settings (restrict write to owner)
DROP POLICY IF EXISTS "Anyone can insert camera settings" ON public.user_camera_settings;
DROP POLICY IF EXISTS "Anyone can update camera settings" ON public.user_camera_settings;
CREATE POLICY "Owners can insert camera settings" ON public.user_camera_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Owners can update camera settings" ON public.user_camera_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id);

-- Source migration: 20260222093158_b5b78838-297b-4732-86b3-42a1ab7c6fd9.sql
-- Camera heartbeat tracking for health monitoring
CREATE TABLE public.camera_heartbeats (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  room_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'healthy', -- healthy, degraded, disconnected
  battery_level NUMERIC,
  network_type TEXT,
  network_quality TEXT,
  stream_active BOOLEAN DEFAULT true,
  last_heartbeat TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(user_id, room_name)
);
-- Enable RLS
ALTER TABLE public.camera_heartbeats ENABLE ROW LEVEL SECURITY;
-- Users can manage their own heartbeats
CREATE POLICY "Users can upsert own heartbeats"
ON public.camera_heartbeats FOR ALL
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);
-- Viewers can read heartbeats for rooms they have access to
CREATE POLICY "Viewers can read heartbeats via shared access"
ON public.camera_heartbeats FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.shared_access sa
    JOIN public.rooms r ON r.id = sa.room_id
    WHERE r.room_name = camera_heartbeats.room_name
    AND sa.is_active = true
  )
  OR EXISTS (
    SELECT 1 FROM public.rooms r
    WHERE r.room_name = camera_heartbeats.room_name
    AND r.owner_id = auth.uid()
  )
);
-- Trigger for updated_at
CREATE TRIGGER update_camera_heartbeats_updated_at
BEFORE UPDATE ON public.camera_heartbeats
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Source migration: 20260222093450_4c9d51f2-4877-485b-a887-8ebe76c6cf36.sql
