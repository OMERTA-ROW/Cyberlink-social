-- Included inside private_social_content.sql's disposable transaction.
-- The admin-role stand-in implements the repository's has_role signature.
CREATE TYPE public.app_role AS ENUM ('admin', 'user');
CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
LANGUAGE sql STABLE AS $$ SELECT _role = 'admin' AND _user_id = '20000000-0000-0000-0000-000000000002'::uuid $$;
\ir ../migrations/20261206010000_discovery_pilot.sql

INSERT INTO public.discovery_sources(id, name, feed_url, permission_reference, approved, paused) VALUES
 ('40000000-0000-0000-0000-000000000004', 'TEST permitted source', 'https://publisher.example/rss', 'Local fixture - not a live permission', true, false),
 ('50000000-0000-0000-0000-000000000005', 'TEST unapproved source', 'https://other.example/rss', 'Local fixture only', false, true);
INSERT INTO public.discovery_items(id, source_id, canonical_url, title, publisher) VALUES
 ('44000000-0000-0000-0000-000000000004', '40000000-0000-0000-0000-000000000004', 'https://publisher.example/story', 'TEST story', 'TEST permitted source'),
 ('55000000-0000-0000-0000-000000000005', '50000000-0000-0000-0000-000000000005', 'https://other.example/story', 'TEST unapproved', 'TEST unapproved source');
DO $$ BEGIN
  BEGIN
    INSERT INTO public.discovery_items(source_id, canonical_url, title, publisher)
      VALUES('40000000-0000-0000-0000-000000000004', 'https://publisher.example/story', 'Duplicate', 'TEST');
    RAISE EXCEPTION 'duplicate canonical import accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END $$;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.discovery_items) <> 1 THEN RAISE EXCEPTION 'unapproved discovery leaked'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000003', true);
DO $$ BEGIN
  BEGIN
    INSERT INTO public.discovery_sources(name, feed_url, permission_reference)
      VALUES('Unauthorized', 'https://unauthorized.example/feed', 'no permission');
    RAISE EXCEPTION 'member created source';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.discovery_hides(user_id, item_id)
      VALUES('20000000-0000-0000-0000-000000000002', '44000000-0000-0000-0000-000000000004');
    RAISE EXCEPTION 'cross-account hide accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.remove_discovery_item('44000000-0000-0000-0000-000000000004');
    RAISE EXCEPTION 'member moderated an import';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SELECT public.share_discovery('44000000-0000-0000-0000-000000000004', 'My perspective', '77000000-0000-0000-0000-000000000007');
SELECT public.share_discovery('44000000-0000-0000-0000-000000000004', 'My perspective', '77000000-0000-0000-0000-000000000007');
DO $$ BEGIN
  IF (SELECT count(*) FROM public.posts WHERE id = '77000000-0000-0000-0000-000000000007'
    AND user_id = auth.uid() AND content LIKE '%TEST permitted source%https://publisher.example/story') <> 1 THEN
    RAISE EXCEPTION 'share attribution, ownership or idempotency failed';
  END IF;
END $$;
DO $$ BEGIN
  BEGIN
    PERFORM public.share_discovery('44000000-0000-0000-0000-000000000004', 'Changed retry', '77000000-0000-0000-0000-000000000007');
    RAISE EXCEPTION 'retry key accepted changed share';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Retry key already used for another post' THEN RAISE; END IF;
  END;
END $$;
INSERT INTO public.discovery_hides VALUES(auth.uid(), '44000000-0000-0000-0000-000000000004');
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM public.discovery_items) THEN RAISE EXCEPTION 'hidden discovery returned'; END IF;
END $$;
DELETE FROM public.discovery_hides WHERE user_id = auth.uid();
INSERT INTO public.discovery_mutes VALUES(auth.uid(), '40000000-0000-0000-0000-000000000004');
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM public.discovery_items) THEN RAISE EXCEPTION 'muted source returned'; END IF;
END $$;
DELETE FROM public.discovery_mutes WHERE user_id = auth.uid();
SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
SELECT public.share_discovery('44000000-0000-0000-0000-000000000004', 'Private author share', '88000000-0000-0000-0000-000000000008');
SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000003', true);
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM public.posts WHERE id = '88000000-0000-0000-0000-000000000008') THEN
    RAISE EXCEPTION 'discovery sharing bypassed private native post policy';
  END IF;
END $$;
SELECT set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-000000000002', true);
SELECT public.remove_discovery_item('44000000-0000-0000-0000-000000000004');
SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000003', true);
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM public.discovery_items) THEN RAISE EXCEPTION 'moderated item still circulating'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-000000000002', true);
INSERT INTO public.discovery_items(id, source_id, canonical_url, title, publisher) VALUES
 ('66000000-0000-0000-0000-000000000006', '40000000-0000-0000-0000-000000000004', 'https://publisher.example/second-story', 'TEST replacement', 'TEST permitted source');
UPDATE public.discovery_sources SET paused = true WHERE id = '40000000-0000-0000-0000-000000000004';
DO $$ BEGIN
  IF (SELECT count(*) FROM public.discovery_items) <> 1 THEN RAISE EXCEPTION 'pausing erased published discoveries'; END IF;
END $$;
UPDATE public.discovery_sources SET removed_at = now(), approved = false
  WHERE id = '40000000-0000-0000-0000-000000000004';
SELECT set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000003', true);
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM public.discovery_items) THEN RAISE EXCEPTION 'removed source still circulating'; END IF;
  BEGIN
    PERFORM public.share_discovery('44000000-0000-0000-0000-000000000004', 'removed', gen_random_uuid());
    RAISE EXCEPTION 'removed source shared';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Discovery is unavailable' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE;
