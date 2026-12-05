import { expect, it, vi } from "vitest";
vi.mock("@/lib/media", () => ({ resolvePostsMedia: async (rows: unknown[]) => rows }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const rows = [
        { id: "one", user_id: "still-followed", content: "Native post", post_media: [] },
        { id: "two", user_id: "unfollowed", content: "Previously followed", post_media: [] },
      ];
      let authors: string[] | undefined;
      return {
        select() { return this; },
        in(column: string, values: string[]) { if (column === "user_id") authors = values; return this; },
        then(resolve: (value: { data: typeof rows; error: null }) => unknown) {
          return Promise.resolve({ data: rows.filter((row) => !authors || authors.includes(row.user_id)), error: null }).then(resolve);
        },
      };
    },
  },
}));
import { fetchFeedRows } from "./social";
it("rechecks following membership while restoring previously loaded IDs", async () => {
  expect((await fetchFeedRows(["one", "two"], ["still-followed"])).map((row) => row.id)).toEqual(["one"]);
  expect(await fetchFeedRows(["one", "two"], [])).toEqual([]);
});
