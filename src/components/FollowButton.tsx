import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { UserMinus, UserPlus, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface FollowButtonProps {
  targetUserId: string;
  size?: "sm" | "default";
  onChange?: (following: boolean) => void;
}

const FollowButton = ({ targetUserId, size = "sm", onChange }: FollowButtonProps) => {
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [following, setFollowing] = useState(false);
  const [privateAccount, setPrivateAccount] = useState(false);
  const [approved, setApproved] = useState(false);
  const [requested, setRequested] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => setRevision((value) => value + 1));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setLoadError(false);
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      setCurrentUserId(user?.id ?? null);
      if (user && user.id !== targetUserId) {
        const [follow, profile, grant, request] = await Promise.all([
          supabase.from("followers").select("id").eq("follower_id", user.id).eq("following_id", targetUserId).maybeSingle(),
          supabase.from("profiles").select("is_private").eq("id", targetUserId).single(),
          supabase.from("profile_viewer_grants").select("viewer_id").eq("owner_id", targetUserId).eq("viewer_id", user.id).maybeSingle(),
          supabase.from("private_follow_requests").select("requester_id").eq("owner_id", targetUserId).eq("requester_id", user.id).maybeSingle(),
        ]);
        if (follow.error || profile.error || grant.error || request.error) {
          if (active) {
            setLoadError(true);
            setLoading(false);
            toast.error("Could not load follow status");
          }
          return;
        }
        if (active) {
          setFollowing(!!follow.data);
          setPrivateAccount(!!profile.data?.is_private);
          setApproved(!!grant.data);
          setRequested(!!request.data);
        }
      }
      if (active) setLoading(false);
    };
    void load();
    return () => { active = false; };
  }, [targetUserId, revision]);

  if (loading || !currentUserId || currentUserId === targetUserId) return null;
  if (loadError) return <Button size={size} variant="outline" onClick={() => setRevision((value) => value + 1)}>Retry follow status</Button>;

  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setLoading(true);
    if (privateAccount && !approved) {
      const { error } = requested
        ? await supabase.from("private_follow_requests").delete().eq("owner_id", targetUserId).eq("requester_id", currentUserId)
        : await supabase.from("private_follow_requests").upsert(
          { owner_id: targetUserId, requester_id: currentUserId }, { onConflict: "owner_id,requester_id", ignoreDuplicates: true });
      setLoading(false);
      if (error) { toast.error("Could not update private follow request"); return; }
      setRequested(!requested);
      toast.success(requested ? "Request cancelled" : "Private follow requested");
      return;
    }
    const next = !following;
    const { error } = next
      ? await supabase.from("followers").insert({ follower_id: currentUserId, following_id: targetUserId })
      : await supabase.from("followers").delete().eq("follower_id", currentUserId).eq("following_id", targetUserId);
    setLoading(false);
    if (error) {
      toast.error("Could not update follow");
      return;
    }
    setFollowing(next);
    onChange?.(next);
    toast.success(next ? "Following" : "Unfollowed");
  };

  return (
    <Button
      size={size}
      variant={following ? "outline" : "default"}
      onClick={toggle}
      disabled={loading}
      className="gap-1"
    >
      {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : following ? <UserMinus className="w-3 h-3" /> : <UserPlus className="w-3 h-3" />}
      {privateAccount && !approved ? requested ? "Requested · cancel" : "Request follow" : following ? "Following" : "Follow"}
    </Button>
  );
};

export default FollowButton;
