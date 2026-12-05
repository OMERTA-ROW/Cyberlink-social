import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { resolveMediaUrl } from "@/lib/media";
import { mediaReference } from "@/lib/mediaReference";
import { reportIssue } from "@/lib/monitoring";

export function useMediaUrl(source?: string | null) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ source, revision: -1, url: "", error: false });
  let protectedMedia = false;
  let invalidSource = false;
  try { protectedMedia = !!source && !!mediaReference(source, import.meta.env.VITE_SUPABASE_URL); }
  catch { invalidSource = true; }
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => setRevision((value) => value + 1));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (invalidSource) {
      reportIssue("media_load_failed", new Error("Invalid media reference"));
      return;
    }
    if (!source || !protectedMedia) return;
    let active = true;
    const load = async () => {
      try {
        const url = await resolveMediaUrl(source);
        if (active) setState({ source, revision, url, error: false });
      } catch {
        if (active) {
          setState({ source, revision, url: "", error: true });
          reportIssue("media_load_failed", new Error("Media unavailable or access changed"));
        }
      }
    };
    void load();
    const timer = window.setInterval(load, 45_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [source, protectedMedia, invalidSource, revision]);
  if (invalidSource) return { url: undefined, error: true, loading: false };
  if (!protectedMedia) return { url: source || undefined, error: false, loading: false };
  const current = state.source === source && state.revision === revision;
  return { url: current ? state.url || undefined : undefined, error: current && state.error, loading: !current };
}
