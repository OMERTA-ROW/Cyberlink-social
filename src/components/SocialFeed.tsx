import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import FeedShopTab from "@/components/feed/FeedShopTab";
import FeedMarketTab from "@/components/feed/FeedMarketTab";

import { PostCardSkeleton } from "@/components/PostCardSkeleton";
import PostCard from "@/components/PostCard";
import FollowButton from "@/components/FollowButton";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { resolvePaidAccess } from "@/lib/paymentAccess";
import SponsoredCard from "@/components/ads/SponsoredCard";
import { useAdSlot, useAdsSuppressed, type AdPlacement } from "@/hooks/useAdSlot";
import { reportIssue } from "@/lib/monitoring";
import { feedErrorMessage, feedLoadAction } from "@/lib/authSession";
import { fetchPostProducts, type StoreProduct } from "@/lib/commerce";
import {
  SocialPost,
  displayNameOf,
  fetchDiscoverFeed,
  fetchFollowingFeed,
  fetchFollowingIds,
  fetchFeedRows,
  fetchRepostedIds,
  formatTimestamp,
} from "@/lib/social";
import { forgetFeed, mergeFeedRows, recalledFeed, recalledFeedTab, rememberFeed } from "@/lib/feedNavigation";
import { fetchDiscoveries, hideDiscovery, muteDiscovery, shareDiscovery, type DiscoveryItem } from "@/lib/discovery";
import DiscoveryCard from "@/components/discovery/DiscoveryCard";
import DiscoverySources from "@/components/discovery/DiscoverySources";
import { useIsCeo } from "@/hooks/useIsCeo";

type FeedTab = "for-you" | "following" | "discover" | "shop" | "market";

interface SocialFeedProps {
  refreshKey?: number;
}

const SocialFeed = ({ refreshKey = 0 }: SocialFeedProps) => {
  const [tab, setTab] = useState<FeedTab>("for-you");
  const [userId, setUserId] = useState<string | null>(null);
  // True once the auth session has been restored (or confirmed absent).
  // Wait for identity before choosing account-scoped feed queries/snapshots.
  const [authReady, setAuthReady] = useState(false);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [unlockedIds, setUnlockedIds] = useState<Set<string>>(new Set());
  const cursorRef = useRef<string | null>(null);
  const offsetRef = useRef(0);
  const [repostedIds, setRepostedIds] = useState<Set<string>>(new Set());
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadVersion = useRef(0);
  const loadedContext = useRef("");
  const initialAuth = useRef(true);
  const previousViewer = useRef<string | null | undefined>(undefined);
  const previousRefreshKey = useRef(refreshKey);
  const invalidateLoads = useCallback(() => { loadVersion.current++; }, []);
  const [discoveries, setDiscoveries] = useState<DiscoveryItem[]>([]);
  const [discoveryError, setDiscoveryError] = useState(false);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [discoveryRefresh, setDiscoveryRefresh] = useState(0);
  const { isCeo } = useIsCeo();
  const refreshDiscoveries = () => setDiscoveryRefresh((value) => value + 1);
  // Shoppable posts: the inline cart lives on the home feed only.
  const [postProducts, setPostProducts] = useState<Map<string, StoreProduct[]>>(new Map());
  // Native ad slots: real running campaigns only, hidden for paid tiers.
  const adsSuppressed = useAdsSuppressed();
  const { data: ads } = useAdSlot(tab === "discover" ? "discovery" : tab === "shop" ? "shop" : tab === "market" ? "market" : "feed");

  useEffect(() => {
    let notified = false;
    const restoreIdentity = (viewer: string | null) => {
      if (previousViewer.current !== undefined && previousViewer.current !== viewer) {
        forgetFeed();
        invalidateLoads();
        setPosts([]);
        setLoading(true);
        initialAuth.current = true;
      }
      previousViewer.current = viewer;
      setAuthReady(true);
      setUserId(viewer);
      if (!viewer) forgetFeed();
      if (initialAuth.current) {
        initialAuth.current = false;
        setTab((recalledFeedTab(viewer ?? "anonymous") as FeedTab | undefined) ?? "for-you");
      }
    };
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      // Sign-in, sign-out and session restore all resolve auth; a changed
      // user id re-runs the feed effect, so the feed loads automatically.
      // Token refreshes keep the same id and don't trigger a reload.
      notified = true;
      restoreIdentity(session?.user?.id ?? null);
    });
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!notified) restoreIdentity(session?.user?.id ?? null);
    });
    return () => subscription.unsubscribe();
  }, [invalidateLoads]);

  const isPostTab = tab === "for-you" || tab === "following" || tab === "discover";

  useEffect(() => {
    if (!authReady || (tab !== "for-you" && tab !== "discover")) return;
    let alive = true;
    const refresh = async () => {
      setDiscoveryLoading(true);
      try {
        const items = await fetchDiscoveries();
        if (alive) { setDiscoveries(items); setDiscoveryError(false); }
      } catch {
        if (alive) { setDiscoveries([]); setDiscoveryError(true); }
      } finally { if (alive) setDiscoveryLoading(false); }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60_000);
    window.addEventListener("focus", refresh);
    return () => { alive = false; window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [authReady, userId, tab, discoveryRefresh]);

  /** One batched paid-access lookup per page of posts (no per-post queries). */
  const applyAccess = useCallback(async (batch: SocialPost[], version = loadVersion.current) => {
    const { unlocked } = await resolvePaidAccess(batch, userId);
    if (version !== loadVersion.current) return;
    setUnlockedIds((prev) => new Set([...prev, ...unlocked]));
  }, [userId]);

  const applyProducts = useCallback(async (batch: SocialPost[], version = loadVersion.current) => {
    if (batch.length === 0) return;
    const map = await fetchPostProducts(batch.map((p) => p.id));
    if (version !== loadVersion.current) return;
    if (map.size === 0) return;
    setPostProducts((prev) => new Map([...prev, ...map]));
  }, []);

  const applyReposts = useCallback(async (batch: SocialPost[], version = loadVersion.current) => {
    if (!userId || batch.length === 0) return;
    const ids = await fetchRepostedIds(batch.map((p) => p.id), userId);
    if (version !== loadVersion.current) return;
    setRepostedIds((prev) => new Set([...prev, ...ids]));
  }, [userId]);

  const load = useCallback(async () => {
    if (tab === "shop" || tab === "market") return;
    const version = ++loadVersion.current;
    setLoading(true);
    setLoadingMore(false);
    setLoadError(false);
    cursorRef.current = null;
    offsetRef.current = 0;
    try {
      let page: { posts: SocialPost[]; nextCursor?: string | null; hasMore: boolean };
      const saved = recalledFeed(userId ?? "anonymous", tab);
      if (saved) {
        let authors: string[] | undefined;
        if ((tab === "for-you" || tab === "following") && userId) {
          const following = await fetchFollowingIds(userId);
          authors = tab === "for-you" ? [...following, userId] : following;
        }
        page = { posts: await fetchFeedRows(saved.ids, authors), nextCursor: saved.cursor, hasMore: saved.hasMore };
        offsetRef.current = saved.offset;
      } else if ((tab === "for-you" || tab === "following") && userId) {
        page = await fetchFollowingFeed(userId, undefined, undefined, undefined, tab === "for-you");
      } else {
        page = await fetchDiscoverFeed();
      }
      if (version !== loadVersion.current) return;
      loadedContext.current = `${userId ?? "anonymous"}:${tab}`;
      setPosts(mergeFeedRows([], page.posts));
      setUnlockedIds(new Set());
      setPostProducts(new Map());
      setRepostedIds(new Set());
      cursorRef.current = page.nextCursor ?? null;
      setHasMore(page.hasMore);
      await applyAccess(page.posts, version);
      await applyReposts(page.posts, version);
      await applyProducts(page.posts, version);
    } catch (error) {
      if (version !== loadVersion.current) return;
      reportIssue("feed_load_failed", error, { surface: "social_feed", tab });
      setPosts([]);
      setHasMore(false);
      setLoadError(true);
      toast.error(feedErrorMessage());
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [applyAccess, applyProducts, applyReposts, tab, userId]);


  useEffect(() => {
    const action = feedLoadAction(authReady, userId, tab);
    if (action === "wait" || action === "skip") return;
    if (action === "prompt-sign-in") {
      invalidateLoads();
      setPosts([]);
      setHasMore(false);
      setLoadError(false);
      setLoading(false);
      return;
    }
    if (previousRefreshKey.current !== refreshKey) {
      forgetFeed(userId ?? "anonymous", tab);
      previousRefreshKey.current = refreshKey;
    }
    void load();
    return invalidateLoads;
  }, [authReady, userId, tab, load, refreshKey, invalidateLoads]);

  useEffect(() => {
    if (loading || loadError || loadedContext.current !== `${userId ?? "anonymous"}:${tab}`) return;
    rememberFeed(userId ?? "anonymous", {
      tab, ids: posts.map((post) => post.id), cursor: cursorRef.current,
      offset: offsetRef.current, hasMore,
    });
  }, [userId, tab, posts, hasMore, loading, loadError]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore || !isPostTab || (!userId && tab !== "discover")) return;
    const version = loadVersion.current;
    setLoadingMore(true);
    try {
      let page: { posts: SocialPost[]; nextCursor?: string | null; hasMore: boolean };
      if ((tab === "for-you" || tab === "following") && userId) {
        page = await fetchFollowingFeed(userId, undefined, cursorRef.current, undefined, tab === "for-you");
      } else {
        page = await fetchDiscoverFeed(undefined, cursorRef.current);
      }
      if (version !== loadVersion.current) return;
      setPosts((prev) => mergeFeedRows(prev, page.posts));
      cursorRef.current = page.nextCursor ?? null;
      setHasMore(page.hasMore);
      await applyAccess(page.posts, version);
      await applyReposts(page.posts, version);
      await applyProducts(page.posts, version);
    } catch (error) {
      if (version !== loadVersion.current) return;
      reportIssue("feed_load_failed", error, { surface: "social_feed", tab, paging: true });
      toast.error(feedErrorMessage(true));
    } finally {
      if (version === loadVersion.current) setLoadingMore(false);
    }
  }, [applyAccess, applyProducts, applyReposts, hasMore, isPostTab, loading, loadingMore, tab, userId]);

  // Infinite scroll is the default behaviour everywhere — no toggle, no button.
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore();
      },
      { root: node.closest("[data-app-scroll]"), rootMargin: "800px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMore, hasMore, loading, posts.length, tab]);

  const handlePaymentRequired = async (post: SocialPost) => {
    try {
      const { data, error } = await supabase.functions.invoke("create-post-payment", {
        body: { postId: post.id, paymentType: post.monetization_type },
      });
      if (error) throw error;
      if (data?.url) window.open(data.url, "_blank");
    } catch (error: any) {
      toast.error(error.message || "Failed to start payment");
    }
  };


  const renderList = () => {
    if (loading) {
      return (
        <div className="space-y-4">
          <PostCardSkeleton />
          <PostCardSkeleton />
          <PostCardSkeleton />
        </div>
      );
    }
    if (!userId && tab !== "discover") {
      return (
        <div className="text-center py-12 space-y-3 border border-dashed border-border rounded-lg">
          <p className="text-muted-foreground">Sign in to see posts.</p>
          <Button asChild size="sm">
            <Link to="/login">Sign in</Link>
          </Button>
        </div>
      );
    }
    if (loadError) {
      return (
        <div role="alert" className="text-center py-12 space-y-3 border border-dashed border-border rounded-lg">
          <p className="text-muted-foreground">{feedErrorMessage()}</p>
          <Button size="sm" onClick={load}>Try again</Button>
        </div>
      );
    }
    if (posts.length === 0) {
      return (
        <div className="text-center py-12 text-muted-foreground border border-dashed border-border rounded-lg">
          {tab === "following"
            ? "Your signal is quiet. Follow creators from Discovery to see their posts here."
            : "No transmissions yet. Be the first to post."}
        </div>
      );
    }
    const placement: AdPlacement = tab === "discover" ? "discovery" : "feed";
    const slotCreatives = adsSuppressed ? [] : (ads ?? []);
    return (
      <div className="space-y-4">
        {posts.map((post, index) => (
          <div key={post.id} className="relative">
            {slotCreatives.length > 0 && index > 0 && index % 7 === 0 && (
              <div className="mb-4">
                <SponsoredCard
                  creative={slotCreatives[Math.floor(index / 7 - 1) % slotCreatives.length]}
                  placement={placement}
                />
              </div>
            )}
            {post.is_sponsored && (
              <div className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">
                Sponsored{post.sponsor_name ? ` · ${post.sponsor_name}` : ""}
              </div>
            )}
            {tab !== "following" && post.user_id !== userId && (
              <div className="absolute right-4 top-4 z-10">
                <FollowButton targetUserId={post.user_id} />
              </div>
            )}
            <PostCard
              postId={post.id}
              authorId={post.user_id}
              author={displayNameOf(post.profile)}
              handle={post.profile?.username}
              avatar={post.profile?.avatar_url || undefined}
              content={post.content}
              liveStreamId={post.subject_type === "live_stream" ? post.subject_id : null}
              timestamp={formatTimestamp(post.created_at)}
              likes={post.like_count}
              comments={post.reply_count}
              replyCount={post.reply_count}
              reposts={post.repost_count}
              isReposted={repostedIds.has(post.id)}
              isVerified={!!post.profile?.is_verified}
              monetizationType={post.monetization_type}
              price={post.price}
              isPaid={post.monetization_type === "free" || post.user_id === userId || unlockedIds.has(post.id)}
              media={post.media}
              isDemo={post.is_demo}
              linkToThread
              products={postProducts.get(post.id) ?? []}
              shoppable
              onPaymentRequired={() => handlePaymentRequired(post)}
            />
            {tab === "for-you" && !discoveryError && [3, 11, 19].includes(index)
              && discoveries[[3, 11, 19].indexOf(index)] && <div className="mt-4">
                {discoveryCard(discoveries[[3, 11, 19].indexOf(index)])}
              </div>}
          </div>
        ))}
        {hasMore && (
          <div ref={sentinelRef} className="py-4 space-y-4">
            <PostCardSkeleton />
          </div>
        )}
      </div>
    );
  };

  const discoveryCard = (item: DiscoveryItem) => <DiscoveryCard key={item.id} item={item}
    onHide={userId ? async () => { await hideDiscovery(item); setDiscoveries((rows) => rows.filter((row) => row.id !== item.id)); } : undefined}
    onMute={userId ? async () => { await muteDiscovery(item); setDiscoveries((rows) => rows.filter((row) => row.source_id !== item.source_id)); } : undefined}
    onShare={userId ? async (comment, requestId) => {
      await shareDiscovery(item, comment, requestId);
      forgetFeed(userId, "for-you");
      forgetFeed(userId, tab); await load();
    } : undefined}
    onRemove={isCeo ? async () => {
      const { error } = await supabase.rpc("remove_discovery_item", { item_uuid: item.id });
      if (error) throw error;
      refreshDiscoveries();
    } : undefined} />;


  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as FeedTab)}>
      <TabsList className="mb-4 w-full justify-start overflow-x-auto">
        <TabsTrigger value="for-you">Home</TabsTrigger>
        <TabsTrigger value="following">Following</TabsTrigger>
        <TabsTrigger value="discover">Discover</TabsTrigger>
        <TabsTrigger value="shop">Shop</TabsTrigger>
        <TabsTrigger value="market">Market</TabsTrigger>
      </TabsList>
      {isPostTab && <div className="mb-2 flex justify-end">
        <Button size="sm" variant="ghost" disabled={loading} onClick={() => {
          forgetFeed(userId ?? "anonymous", tab);
          void load();
        }}>Refresh feed</Button>
      </div>}
      <TabsContent value="for-you">
        {renderList()}
        {discoveryError && <p role="alert" className="mt-4 text-sm text-muted-foreground">
          Discoveries are unavailable; native posts are unaffected. <Button variant="ghost" onClick={refreshDiscoveries}>Retry discoveries</Button>
        </p>}
        {!loading && posts.length < 4 && !discoveryLoading && !discoveryError && discoveries.length > 0 && <div className="mt-4 space-y-4">
          <p className="text-sm text-muted-foreground">Discover something new</p>
          {discoveries.slice(0, posts.length ? 1 : 3).map(discoveryCard)}
        </div>}
      </TabsContent>
      <TabsContent value="following">{renderList()}</TabsContent>
      <TabsContent value="discover" className="space-y-4">
        <DiscoverySources onChanged={refreshDiscoveries} />
        {discoveryError ? <Card className="p-4 text-sm" role="alert">
          Discovery imports are unavailable. Native posts still work.
          <Button variant="ghost" onClick={refreshDiscoveries}>Retry discoveries</Button>
        </Card> : discoveryLoading ? <p role="status" className="text-sm text-muted-foreground">Loading discoveries…</p>
          : discoveries.length ? discoveries.map(discoveryCard)
            : <p className="text-sm text-muted-foreground">No approved discoveries yet. Live imports remain disabled until the owner configures sources.</p>}
        {renderList()}
      </TabsContent>
      <TabsContent value="shop" className="space-y-4">
        {!adsSuppressed && ads?.[0] && <SponsoredCard creative={ads[0]} placement="shop" />}
        <FeedShopTab />
      </TabsContent>
      <TabsContent value="market" className="space-y-4">
        {!adsSuppressed && ads?.[0] && <SponsoredCard creative={ads[0]} placement="market" />}
        <FeedMarketTab />
      </TabsContent>
    </Tabs>
  );
};

export default SocialFeed;
