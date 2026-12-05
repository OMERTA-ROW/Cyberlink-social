-- Disposable PostgreSQL fixture: real migration/policies, synthetic identities.
-- This does not replace a Supabase Auth/Storage HTTP staging test.
\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
GRANT USAGE ON SCHEMA auth, storage TO anon, authenticated, service_role;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY, is_private boolean DEFAULT false,
  avatar_url text, avatar_original_url text, avatar_standing_url text
);
CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
\ir ../migrations/20251111002555_a5c9e5df-07c9-4a69-8bf2-9605a9be9d15.sql
\ir ../migrations/20251111223656_5dd96bad-5909-4b1d-934d-9693217d7cd2.sql
\ir ../migrations/20251111034406_9bf504ba-7583-4e9a-b72a-50dcf186a0db.sql
\ir ../migrations/20260901164826_3846d159-ae39-4d88-afbb-20f14a069074.sql
\ir ../migrations/20260911025427_2611ff68-7762-4357-af92-66c816cf5c98.sql
CREATE TABLE public.post_reposts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), post_id uuid REFERENCES public.posts(id),
  user_id uuid, UNIQUE (post_id, user_id)
);
ALTER TABLE public.post_reposts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Reposts are viewable by everyone" ON public.post_reposts FOR SELECT USING (true);
CREATE POLICY "Users can repost" ON public.post_reposts FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean);
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT string_to_array(name, '/')
$$;
\ir ../migrations/20251111224358_1c9d1b6e-706e-4709-867e-41d3b7989647.sql
CREATE POLICY "Owners and paying viewers can read paid media" ON storage.objects FOR SELECT
  TO authenticated USING (bucket_id = 'paid-media');
DROP POLICY "Anyone can view post media" ON public.post_media;
CREATE POLICY "Viewable post media" ON public.post_media FOR SELECT USING (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT SELECT ON public.posts, public.post_media, public.post_reposts, public.profiles TO anon;
GRANT SELECT, INSERT, DELETE ON storage.objects TO authenticated;
GRANT SELECT ON storage.objects TO anon;
\ir ../migrations/20261205060000_private_social_content.sql
CREATE FUNCTION public.get_ranked_feed(integer DEFAULT 20, integer DEFAULT 0)
RETURNS TABLE(post_id uuid, score numeric) LANGUAGE sql SECURITY INVOKER AS $$
  SELECT id, 1::numeric FROM public.posts ORDER BY created_at LIMIT $1 OFFSET $2
$$;

INSERT INTO auth.users VALUES
  ('10000000-0000-0000-0000-000000000001'), ('20000000-0000-0000-0000-000000000002'),
  ('30000000-0000-0000-0000-000000000003');
INSERT INTO public.profiles (id, is_private) VALUES
  ('10000000-0000-0000-0000-000000000001', true),
  ('20000000-0000-0000-0000-000000000002', false),
  ('30000000-0000-0000-0000-000000000003', false);
INSERT INTO public.posts (id, user_id, content) VALUES
  ('11000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'private'),
  ('22000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'public');
INSERT INTO public.posts (id, user_id, content, parent_post_id) VALUES
  ('33000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', 'public author reply to private',
   '11000000-0000-0000-0000-000000000001');
INSERT INTO public.post_media (post_id, media_url, media_type) VALUES
  ('11000000-0000-0000-0000-000000000001', 'post-media/10000000-0000-0000-0000-000000000001/private.png', 'image');
INSERT INTO storage.objects (bucket_id, name)
  VALUES ('post-media', '10000000-0000-0000-0000-000000000001/private.png');
INSERT INTO public.post_payments (post_id, payer_id, amount, stripe_payment_id, payment_type, status)
  VALUES ('11000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003',
          1, 'local-fixture-only', 'pay_per_view', 'completed');

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.posts) <> 1 THEN RAISE EXCEPTION 'anonymous private post leak'; END IF;
  IF (SELECT count(*) FROM storage.objects) <> 0 THEN RAISE EXCEPTION 'anonymous private media leak'; END IF;
  IF public.can_read_social_media('post-media', '10000000-0000-0000-0000-000000000001/private.png') THEN
    RAISE EXCEPTION 'anonymous signing allowed';
  END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000003', true);
-- Ordinary follows do not approve access.
INSERT INTO public.followers (follower_id, following_id) VALUES
  (auth.uid(), '10000000-0000-0000-0000-000000000001');
INSERT INTO public.followers (follower_id, following_id) VALUES (auth.uid(), auth.uid());
DO $$ BEGIN
  IF (SELECT count(*) FROM public.posts) <> 1 OR (SELECT count(*) FROM public.get_ranked_feed()) <> 1 THEN
    RAISE EXCEPTION 'stranger private post or thread leak';
  END IF;
  IF (SELECT count(*) FROM public.post_media) <> 0 OR (SELECT count(*) FROM storage.objects) <> 0
    OR public.can_read_social_media('post-media', '10000000-0000-0000-0000-000000000001/private.png') THEN
    RAISE EXCEPTION 'stranger private media leak';
  END IF;
  BEGIN
    INSERT INTO public.profile_viewer_grants (owner_id, viewer_id)
      VALUES ('10000000-0000-0000-0000-000000000001', auth.uid());
    RAISE EXCEPTION 'stranger self-approved';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.posts (user_id, content) VALUES ('10000000-0000-0000-0000-000000000001', 'forged');
    RAISE EXCEPTION 'cross-account post inserted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- A public alias cannot be used to sign someone else's private upload.
INSERT INTO public.profile_media (user_id, media_url)
  VALUES (auth.uid(), 'post-media/10000000-0000-0000-0000-000000000001/private.png');
DO $$ BEGIN
  IF public.can_read_social_media('post-media', '10000000-0000-0000-0000-000000000001/private.png') THEN
    RAISE EXCEPTION 'public alias bypassed private access';
  END IF;
END $$;
INSERT INTO public.private_follow_requests (owner_id, requester_id)
  VALUES ('10000000-0000-0000-0000-000000000001', auth.uid());

SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
SELECT public.approve_private_follow('30000000-0000-0000-0000-000000000003');
SELECT public.approve_private_follow('30000000-0000-0000-0000-000000000003');
DO $$ BEGIN
  IF (SELECT count(*) FROM public.profile_viewer_grants) <> 1 THEN RAISE EXCEPTION 'duplicate approval'; END IF;
  IF NOT public.can_read_social_media('post-media', '10000000-0000-0000-0000-000000000001/private.png') THEN
    RAISE EXCEPTION 'author cannot sign own media';
  END IF;
  IF (SELECT count(*) FROM storage.objects) <> 0 THEN RAISE EXCEPTION 'owner can bypass bounded signer'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000003', true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.posts) <> 3 OR NOT public.can_read_social_media(
    'post-media', '10000000-0000-0000-0000-000000000001/private.png') THEN RAISE EXCEPTION 'approved access denied'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
DELETE FROM public.profile_viewer_grants WHERE viewer_id = '30000000-0000-0000-0000-000000000003';
SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000003', true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.posts) <> 1 OR public.can_read_social_media(
    'post-media', '10000000-0000-0000-0000-000000000001/private.png') THEN RAISE EXCEPTION 'revoked viewer retained access'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-000000000002', true);
INSERT INTO public.posts (user_id, content) VALUES (auth.uid(), 'persisted public posting fixture');
SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000003', true);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.posts WHERE content = 'persisted public posting fixture'
      AND user_id = '20000000-0000-0000-0000-000000000002') THEN
    RAISE EXCEPTION 'public post was not persisted under the correct author';
  END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id IN ('post-media', 'paid-media') AND public) THEN
    RAISE EXCEPTION 'social media bucket is public';
  END IF;
END $$;
\ir ../migrations/20261206000000_post_returning_rls.sql
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-000000000002', true);
INSERT INTO public.posts(id, user_id, content) VALUES
 ('99000000-0000-0000-0000-000000000009', auth.uid(), 'composer INSERT RETURNING fixture') RETURNING id;
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
INSERT INTO public.posts(id, user_id, content) VALUES
 ('aa000000-0000-0000-0000-00000000000a', auth.uid(), 'private composer INSERT RETURNING fixture') RETURNING id;
SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000003', true);
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.posts WHERE id = '99000000-0000-0000-0000-000000000009')
    OR EXISTS(SELECT 1 FROM public.posts WHERE id = 'aa000000-0000-0000-0000-00000000000a') THEN
    RAISE EXCEPTION 'INSERT RETURNING visibility regression';
  END IF;
  BEGIN
    INSERT INTO public.posts(user_id, content)
      VALUES('10000000-0000-0000-0000-000000000001', 'forged returning') RETURNING id;
    RAISE EXCEPTION 'cross-account INSERT RETURNING accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
\ir discovery_pilot.sql
ROLLBACK;
