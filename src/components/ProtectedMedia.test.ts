import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("@/lib/media", () => ({ resolveMediaUrl: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import ProtectedMedia from "./ProtectedMedia";
afterEach(() => vi.unstubAllEnvs());
it("renders an explicit unavailable state for malformed legacy media instead of crashing or serving a public URL", () => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://backend.example");
  const markup = renderToStaticMarkup(createElement(ProtectedMedia, {
    source: "https://backend.example/storage/v1/object/public/post-media/owner/%zz",
    type: "image", alt: "Private attachment",
  }));
  expect(markup).toContain("Media unavailable");
  expect(markup).not.toContain("<img");
  expect(markup).not.toContain("src=");
});
