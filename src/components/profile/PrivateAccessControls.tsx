import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

type Viewer = { id: string; name: string; pending: boolean };

export default function PrivateAccessControls({ ownerId }: { ownerId: string }) {
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const [grants, requests] = await Promise.all([
        supabase.from("profile_viewer_grants").select("viewer_id").eq("owner_id", ownerId),
        supabase.from("private_follow_requests").select("requester_id").eq("owner_id", ownerId),
      ]);
      if (grants.error) throw grants.error;
      if (requests.error) throw requests.error;
      const approved = new Set((grants.data ?? []).map((row) => row.viewer_id));
      const ids = [...new Set([...approved, ...(requests.data ?? []).map((row) => row.requester_id)])];
      if (!ids.length) { setViewers([]); return; }
      const { data, error: profileError } = await supabase.from("profiles")
        .select("id, username, display_name").in("id", ids);
      if (profileError) throw profileError;
      setViewers((data ?? []).map((profile) => ({
        id: profile.id, name: profile.username ? `@${profile.username}` : profile.display_name || "Viewer",
        pending: !approved.has(profile.id),
      })));
    } catch {
      setError(true);
      toast.error("Could not load private follow requests");
    } finally { setLoading(false); }
  }, [ownerId]);
  useEffect(() => { void load(); }, [load]);

  const update = async (viewer: Viewer, action: "approve" | "remove") => {
    setBusy(true);
    try {
      const result = action === "approve"
        ? await supabase.rpc("approve_private_follow", { requester_uuid: viewer.id })
        : viewer.pending
          ? await supabase.from("private_follow_requests").delete().eq("owner_id", ownerId).eq("requester_id", viewer.id)
          : await supabase.from("profile_viewer_grants").delete().eq("owner_id", ownerId).eq("viewer_id", viewer.id);
      if (result.error) throw result.error;
      toast.success(action === "approve" ? "Private follow approved" : viewer.pending ? "Request declined" : "Private access revoked");
      await load();
    } catch { toast.error("Could not update private access"); }
    finally { setBusy(false); }
  };

  return (
    <div className="border-t pt-4 space-y-3">
      <h3 className="text-sm font-medium">Private follow requests and allowed viewers</h3>
      <p className="text-xs text-muted-foreground">
        Approve once to allow this viewer to read your private posts and media. Follows and purchases alone do not grant access.
        Revocation stops new links immediately; existing media links expire within 60 seconds.
      </p>
      {loading ? <p role="status" className="text-sm">Loading requests...</p> : error
        ? <Button variant="outline" onClick={load}>Retry loading requests</Button>
        : viewers.length === 0 ? <p className="text-sm text-muted-foreground">No pending requests or approved viewers.</p>
        : viewers.map((viewer) => (
          <div key={viewer.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm">{viewer.name} · {viewer.pending ? "Requested" : "Approved"}</span>
            <div className="flex gap-2">
              {viewer.pending && <Button size="sm" disabled={busy} onClick={() => update(viewer, "approve")}>Approve</Button>}
              <Button size="sm" variant="outline" disabled={busy} onClick={() => update(viewer, "remove")}>
                {viewer.pending ? "Decline" : "Revoke"}
              </Button>
            </div>
          </div>
        ))}
    </div>
  );
}
