-- Run only against a disposable PostgreSQL database, never a project database.
\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE social_test_user;
CREATE ROLE social_test_anon;
CREATE TABLE public.posts (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  content text NOT NULL,
  monetization_type text NOT NULL,
  parent_post_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  like_count integer DEFAULT 0,
  reply_count integer DEFAULT 0,
  repost_count integer DEFAULT 0,
  view_count integer DEFAULT 0
);
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.posts TO social_test_user;
CREATE POLICY post_visibility ON public.posts FOR SELECT TO social_test_user
  USING (monetization_type = 'free' OR user_id = current_setting('social_test.user_id')::uuid);

-- A definer-owned fixture with the same signature demonstrates the privilege
-- change in the real migration independently of a live Supabase project.
CREATE FUNCTION public.get_ranked_feed(integer DEFAULT 20, integer DEFAULT 0)
RETURNS TABLE(post_id uuid, score numeric)
LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT id, 1::numeric FROM public.posts ORDER BY id LIMIT $1 OFFSET $2
$$;
REVOKE ALL ON FUNCTION public.get_ranked_feed(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_ranked_feed(integer, integer) TO social_test_user;
\ir ../migrations/20261205051000_ranked_feed_invoker.sql

DO $$
BEGIN
  IF has_function_privilege('social_test_anon', 'public.get_ranked_feed(integer,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anonymous role can execute ranked feed';
  END IF;
END $$;
INSERT INTO public.posts (id, user_id, content, monetization_type) VALUES
  ('00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'public', 'free'),
  ('00000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'owner only', 'paid'),
  ('00000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'other owner only', 'paid');
SET LOCAL ROLE social_test_user;
SELECT set_config('social_test.user_id', '10000000-0000-0000-0000-000000000001', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.get_ranked_feed()) <> 2
    OR EXISTS (SELECT 1 FROM public.get_ranked_feed()
               WHERE post_id = '00000000-0000-0000-0000-000000000003') THEN
    RAISE EXCEPTION 'ranked feed did not respect caller visibility';
  END IF;
END $$;
SELECT set_config('social_test.user_id', '10000000-0000-0000-0000-000000000002', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.get_ranked_feed()) <> 2
    OR EXISTS (SELECT 1 FROM public.get_ranked_feed()
               WHERE post_id = '00000000-0000-0000-0000-000000000002') THEN
    RAISE EXCEPTION 'ranked feed leaked another account''s post';
  END IF;
END $$;
RESET ROLE;
ROLLBACK;
