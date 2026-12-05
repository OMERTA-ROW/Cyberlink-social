-- Rank only rows the caller is allowed to read, rather than bypassing RLS.
ALTER FUNCTION public.get_ranked_feed(integer, integer) SECURITY INVOKER;
