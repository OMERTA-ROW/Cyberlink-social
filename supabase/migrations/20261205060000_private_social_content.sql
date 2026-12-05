-- Explicit approvals, not follows or purchases, unlock a private account.
CREATE TABLE public.profile_viewer_grants (
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, viewer_id),
  CHECK (owner_id <> viewer_id)
);
ALTER TABLE public.profile_viewer_grants ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.profile_viewer_grants TO authenticated;
GRANT ALL ON public.profile_viewer_grants TO service_role;
CREATE POLICY "Authors read viewer approvals" ON public.profile_viewer_grants
  FOR SELECT TO authenticated USING (owner_id = auth.uid() OR viewer_id = auth.uid());
CREATE POLICY "Authors approve viewers" ON public.profile_viewer_grants
  FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE POLICY "Authors revoke viewers" ON public.profile_viewer_grants
  FOR DELETE TO authenticated USING (owner_id = auth.uid());

CREATE TABLE public.private_follow_requests (
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, requester_id),
  CHECK (owner_id <> requester_id)
);
ALTER TABLE public.private_follow_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.private_follow_requests TO authenticated;
GRANT ALL ON public.private_follow_requests TO service_role;
CREATE POLICY "Participants read private follow requests" ON public.private_follow_requests
  FOR SELECT TO authenticated USING (owner_id = auth.uid() OR requester_id = auth.uid());
CREATE POLICY "Viewers request private follows" ON public.private_follow_requests
  FOR INSERT TO authenticated WITH CHECK (
    requester_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = owner_id AND p.is_private = true)
  );
CREATE POLICY "Participants remove private follow requests" ON public.private_follow_requests
  FOR DELETE TO authenticated USING (owner_id = auth.uid() OR requester_id = auth.uid());

CREATE FUNCTION public.approve_private_follow(requester_uuid uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR requester_uuid = auth.uid() THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.private_follow_requests
    WHERE owner_id = auth.uid() AND requester_id = requester_uuid FOR UPDATE;
  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM public.profile_viewer_grants
               WHERE owner_id = auth.uid() AND viewer_id = requester_uuid) THEN RETURN; END IF;
    RAISE EXCEPTION 'Follow request is not available' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.profile_viewer_grants (owner_id, viewer_id)
    VALUES (auth.uid(), requester_uuid) ON CONFLICT DO NOTHING;
  INSERT INTO public.followers (follower_id, following_id)
    VALUES (requester_uuid, auth.uid()) ON CONFLICT (follower_id, following_id) DO NOTHING;
  DELETE FROM public.private_follow_requests WHERE owner_id = auth.uid() AND requester_id = requester_uuid;
END;
$$;
REVOKE ALL ON FUNCTION public.approve_private_follow(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_private_follow(uuid) TO authenticated;

CREATE FUNCTION public.can_read_profile_content(owner_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = owner_id
      AND (p.id = auth.uid() OR NOT COALESCE(p.is_private, false)
        OR EXISTS (SELECT 1 FROM public.profile_viewer_grants g
                   WHERE g.owner_id = p.id AND g.viewer_id = auth.uid()))
  );
$$;

-- Check every ancestor so a public reply cannot expose a private thread.
CREATE FUNCTION public.can_read_social_post(post_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  current_id uuid := post_id;
  visited uuid[] := '{}';
  post_row public.posts%ROWTYPE;
BEGIN
  WHILE current_id IS NOT NULL LOOP
    IF current_id = ANY(visited) OR cardinality(visited) >= 64 THEN RETURN false; END IF;
    visited := array_append(visited, current_id);
    SELECT * INTO post_row FROM public.posts WHERE id = current_id;
    IF NOT FOUND OR NOT public.can_read_profile_content(post_row.user_id) THEN RETURN false; END IF;
    IF COALESCE(post_row.monetization_type, 'free') <> 'free'
      AND post_row.user_id IS DISTINCT FROM auth.uid()
      AND NOT EXISTS (
        SELECT 1 FROM public.post_payments pp
        WHERE pp.post_id = current_id AND pp.payer_id = auth.uid() AND pp.status = 'completed'
      ) THEN RETURN false; END IF;
    current_id := post_row.parent_post_id;
  END LOOP;
  RETURN cardinality(visited) > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.can_read_profile_content(uuid), public.can_read_social_post(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_profile_content(uuid), public.can_read_social_post(uuid)
  TO anon, authenticated, service_role;

DROP POLICY "Anyone can view free posts" ON public.posts;
CREATE POLICY "Viewers read allowed posts" ON public.posts FOR SELECT
  USING (public.can_read_social_post(id));
-- A restrictive policy also covers updates without weakening the paid-plan
-- and owner checks already present in the existing write policies.
CREATE POLICY "Replies require parent access" ON public.posts AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (parent_post_id IS NULL OR public.can_read_social_post(parent_post_id))
  WITH CHECK (parent_post_id IS NULL OR public.can_read_social_post(parent_post_id));

DROP POLICY "Viewable post media" ON public.post_media;
CREATE POLICY "Viewers read allowed post media" ON public.post_media FOR SELECT
  USING (public.can_read_social_post(post_id));
CREATE POLICY "Authors delete post media" ON public.post_media FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id AND p.user_id = auth.uid()));

DROP POLICY "Authenticated users can view likes" ON public.post_likes;
CREATE POLICY "Viewers read allowed likes" ON public.post_likes FOR SELECT TO authenticated
  USING (public.can_read_social_post(post_id));
CREATE POLICY "Likes require post access" ON public.post_likes AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.can_read_social_post(post_id));
DROP POLICY "Reposts are viewable by everyone" ON public.post_reposts;
CREATE POLICY "Viewers read allowed reposts" ON public.post_reposts FOR SELECT
  USING (public.can_read_social_post(post_id));
CREATE POLICY "Reposts require post access" ON public.post_reposts AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.can_read_social_post(post_id));

DROP POLICY "Albums are viewable on public profiles" ON public.profile_albums;
CREATE POLICY "Viewers read allowed albums" ON public.profile_albums FOR SELECT
  USING (public.can_read_profile_content(user_id));
DROP POLICY "Media is viewable on public profiles" ON public.profile_media;
CREATE POLICY "Viewers read allowed profile media" ON public.profile_media FOR SELECT
  USING (public.can_read_profile_content(user_id));

-- Legacy public URLs are retained as references, never used to serve bytes.
-- Decode getPublicUrl's percent-escaped filenames without moving any objects.
CREATE FUNCTION public.social_media_path(reference text, bucket text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  path text;
  decoded bytea := ''::bytea;
  i integer := 1;
  marker text := '/storage/v1/object/public/' || bucket || '/';
BEGIN
  IF bucket NOT IN ('post-media', 'paid-media') OR reference IS NULL THEN RETURN NULL; END IF;
  IF starts_with(reference, bucket || '/') THEN
    RETURN substr(reference, length(bucket) + 2);
  ELSIF strpos(reference, marker) > 0 AND reference ~ '^https?://' THEN
    path := split_part(split_part(reference, marker, 2), '?', 1);
    WHILE i <= length(path) LOOP
      IF substr(path, i, 1) = '%' THEN
        IF substr(path, i + 1, 2) !~ '^[0-9a-fA-F]{2}$' THEN RETURN NULL; END IF;
        decoded := decoded || decode(substr(path, i + 1, 2), 'hex');
        i := i + 3;
      ELSE
        decoded := decoded || convert_to(substr(path, i, 1), 'UTF8');
        i := i + 1;
      END IF;
    END LOOP;
    RETURN convert_from(decoded, 'UTF8');
  ELSIF bucket = 'paid-media' AND reference !~ '^[a-zA-Z][a-zA-Z0-9+.-]*:' AND reference !~ '^post-media/' THEN
    RETURN reference;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.social_media_path(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.social_media_path(text, text) TO anon, authenticated, service_role;

CREATE FUNCTION public.can_read_social_media(bucket text, object_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT bucket IN ('post-media', 'paid-media')
  AND NOT EXISTS (
    SELECT 1 FROM public.post_media pm
    WHERE public.social_media_path(pm.media_url, bucket) = object_path
      AND NOT public.can_read_social_post(pm.post_id)
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.profile_media pm
    WHERE bucket = 'post-media' AND public.social_media_path(pm.media_url, bucket) = object_path
      AND NOT public.can_read_profile_content(pm.user_id)
  )
  AND (
    -- Authors may preview their own uploads before attaching them.
    split_part(object_path, '/', 1) = auth.uid()::text
    OR EXISTS (
      SELECT 1 FROM public.post_media pm JOIN public.posts p ON p.id = pm.post_id
      WHERE public.social_media_path(pm.media_url, bucket) = object_path
        AND split_part(object_path, '/', 1) = p.user_id::text
        AND public.can_read_social_post(pm.post_id)
    )
    OR (bucket = 'post-media' AND EXISTS (
      SELECT 1 FROM public.profile_media pm
      WHERE public.social_media_path(pm.media_url, bucket) = object_path
        AND split_part(object_path, '/', 1) = pm.user_id::text
        AND public.can_read_profile_content(pm.user_id)
    ))
    OR (bucket = 'post-media' AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE split_part(object_path, '/', 1) = p.id::text AND public.can_read_profile_content(p.id) AND (
        public.social_media_path(p.avatar_url, bucket) = object_path
        OR public.social_media_path(p.avatar_original_url, bucket) = object_path
        OR public.social_media_path(p.avatar_standing_url, bucket) = object_path
      )
    ))
  );
$$;
REVOKE ALL ON FUNCTION public.can_read_social_media(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_social_media(text, text) TO anon, authenticated, service_role;

-- New attachments must be the author's own objects, not external public URLs
-- or another account's storage path. Existing references are preserved.
ALTER TABLE public.post_media ADD CONSTRAINT post_media_owned_storage_reference
  CHECK (media_url ~ '^(post-media|paid-media)/[0-9a-f-]{36}/.+') NOT VALID;
CREATE POLICY "Media attachments use author objects" ON public.post_media AS RESTRICTIVE
  FOR INSERT TO authenticated WITH CHECK (
    split_part(public.social_media_path(media_url, 'post-media'), '/', 1) = auth.uid()::text
    OR split_part(public.social_media_path(media_url, 'paid-media'), '/', 1) = auth.uid()::text
  );

-- Changing bucket visibility blocks old public URLs too. Objects and rows stay
-- in place. The service signs only after the caller-scoped RPC above succeeds.
INSERT INTO storage.buckets (id, name, public) VALUES
  ('post-media', 'post-media', false), ('paid-media', 'paid-media', false)
ON CONFLICT (id) DO UPDATE SET public = false;
DROP POLICY "Anyone can view post media files" ON storage.objects;
DROP POLICY "Owners and paying viewers can read paid media" ON storage.objects;
CREATE POLICY "Social media reads require the signing service" ON storage.objects AS RESTRICTIVE
  FOR SELECT TO anon, authenticated USING (bucket_id NOT IN ('post-media', 'paid-media'));
