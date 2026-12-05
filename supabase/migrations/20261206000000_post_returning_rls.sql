-- INSERT RETURNING and ON CONFLICT evaluate SELECT before a stable lookup can
-- see the new row. Ownership is available on the row itself. Existing write
-- ownership and restrictive parent-access policies still apply independently.
ALTER POLICY "Viewers read allowed posts" ON public.posts
  USING (user_id = auth.uid() OR public.can_read_social_post(id));
