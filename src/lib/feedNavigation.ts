export interface FeedSnapshot {
  tab: string;
  ids: string[];
  cursor: string | null;
  offset: number;
  hasMore: boolean;
}
const snapshots = new Map<string, FeedSnapshot & { savedAt: number }>();
const lastTabs = new Map<string, string>();
const key = (viewer: string, tab: string) => `${viewer}:${tab}`;

export function mergeFeedRows<T extends { id: string }>(previous: T[], next: T[]): T[] {
  const seen = new Set<string>();
  return [...previous, ...next].filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}
export function rememberFeed(viewer: string, snapshot: FeedSnapshot) {
  snapshots.set(key(viewer, snapshot.tab), { ...snapshot, ids: [...new Set(snapshot.ids)], savedAt: Date.now() });
  lastTabs.set(viewer, snapshot.tab);
}
export function recalledFeed(viewer: string, tab: string): FeedSnapshot | undefined {
  const snapshot = snapshots.get(key(viewer, tab));
  if (!snapshot || Date.now() - snapshot.savedAt > 10 * 60_000) return undefined;
  return snapshot;
}
export function recalledFeedTab(viewer: string) { return lastTabs.get(viewer); }
export function forgetFeed(viewer?: string, tab?: string) {
  if (viewer && tab) snapshots.delete(key(viewer, tab));
  else { snapshots.clear(); lastTabs.clear(); }
}

export function feedCursor(row: { created_at: string; id: string }): string {
  return `${row.created_at}|${row.id}`;
}
export function feedCursorFilter(cursor: string): string {
  const parts = cursor.split("|");
  const [createdAt, id] = parts;
  if (!/^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)$/.test(createdAt)
    || !Number.isFinite(Date.parse(createdAt))
    || parts.length > 2 || (parts.length === 2 && !id)
    || (id && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) throw new Error("Invalid feed cursor");
  return id
    ? `created_at.lt.${createdAt},and(created_at.eq.${createdAt},id.lt.${id})`
    : `created_at.lt.${createdAt}`;
}
