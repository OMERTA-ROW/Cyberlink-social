import { afterEach, describe, expect, it, vi } from "vitest";
import { feedCursor, feedCursorFilter, forgetFeed, mergeFeedRows, recalledFeed, rememberFeed } from "./feedNavigation";
afterEach(() => { forgetFeed(); vi.useRealTimers(); });

describe("feed navigation", () => {
  it("deduplicates within and across pages while retaining feed order", () => {
    expect(mergeFeedRows([{ id: "a" }], [{ id: "a" }, { id: "b" }, { id: "b" }])).toEqual([{ id: "a" }, { id: "b" }]);
  });
  it("remembers only identifiers and paging, scoped to the account and tab", () => {
    rememberFeed("viewer-a", { tab: "following", ids: ["a", "a", "b"], cursor: "last", offset: 40, hasMore: true });
    expect(recalledFeed("viewer-a", "following")?.ids).toEqual(["a", "b"]);
    expect(recalledFeed("viewer-b", "following")).toBeUndefined();
    expect(recalledFeed("viewer-a", "discover")).toBeUndefined();
    forgetFeed();
    expect(recalledFeed("viewer-a", "following")).toBeUndefined();
  });
  it("expires navigation identifiers rather than retaining stale pages indefinitely", () => {
    vi.useFakeTimers();
    rememberFeed("a", { tab: "following", ids: ["p"], cursor: null, offset: 0, hasMore: false });
    vi.advanceTimersByTime(600_001);
    expect(recalledFeed("a", "following")).toBeUndefined();
  });
  it("uses the ID to avoid losing posts with the same publication timestamp", () => {
    const row = { created_at: "2026-12-05T05:00:00.000Z", id: "10000000-0000-0000-0000-000000000001" };
    expect(feedCursorFilter(feedCursor(row))).toContain(`and(created_at.eq.${row.created_at},id.lt.${row.id})`);
    expect(() => feedCursorFilter("bad,filter")).toThrow("Invalid feed cursor");
  });
});
