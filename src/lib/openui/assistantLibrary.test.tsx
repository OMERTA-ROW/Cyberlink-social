import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { buildAssistantOpenUIPrompt, isRenderableOpenUI } from "./assistantLibrary";
import { AssistantOpenUIMessage } from "@/components/AssistantOpenUIMessage";

const valid = `root = Stack([s, l])\ns = StatusCard("Profile", "ok", "Your profile is set up.")\nl = InfoList("Next steps", ["Add a bio", "Follow a creator"])`;

describe("assistant OpenUI", () => {
  it("renders a valid allowlisted payload as cards", () => {
    expect(isRenderableOpenUI(valid)).toBe(true);
    const html = renderToStaticMarkup(<AssistantOpenUIMessage content={valid} isStreaming={false} />);
    expect(html).toContain("Profile");
    expect(html).toContain("<li>Follow a creator</li>");
  });

  it("falls back to plain text for normal chat replies", () => {
    expect(isRenderableOpenUI("Hello! How can I help?")).toBe(false);
    const html = renderToStaticMarkup(<AssistantOpenUIMessage content="Hello! How can I help?" isStreaming={false} />);
    expect(html).toContain("Hello! How can I help?");
  });

  it("rejects unknown components and HTML", () => {
    const bad = `root = Stack([x])\nx = Script("<img src=x onerror=alert(1)>")`;
    expect(isRenderableOpenUI(bad)).toBe(false);
    const html = renderToStaticMarkup(<AssistantOpenUIMessage content={bad} isStreaming={false} />);
    expect(html).not.toMatch(/<img|<script/);
    expect(html).toContain("Script(");
  });

  it("rejects a payload with the wrong root or invalid status", () => {
    expect(isRenderableOpenUI(`root = StatusCard("A", "ok")`)).toBe(false);
    expect(isRenderableOpenUI(`root = Stack([s])\ns = StatusCard("A", "hacked")`)).toBe(false);
  });

  it("server prompt copy matches the library prompt", () => {
    const file = readFileSync("supabase/functions/_shared/openuiAssistantPrompt.ts", "utf8");
    expect(file).toContain(JSON.stringify(buildAssistantOpenUIPrompt()));
  });
});
