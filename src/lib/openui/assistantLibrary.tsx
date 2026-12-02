import { createLibrary, createParser, defineComponent, useRenderNode } from "@openuidev/react-lang";
import { z } from "zod/v4";

/**
 * Allowlisted OpenUI components for assistant replies. Informational only:
 * no actions, links, forms, HTML, Query/Mutation tools or state bindings.
 * Every string is rendered as React text, never as HTML.
 */
const text = (max: number) => z.string().max(max);

const STATUS_STYLES = {
  ok: "border-primary/40",
  info: "border-primary/20",
  warning: "border-accent/60",
  error: "border-destructive/60",
} as const;
const STATUS_LABEL = { ok: "OK", info: "Info", warning: "Warning", error: "Problem" } as const;

export const StatusCard = defineComponent({
  name: "StatusCard",
  description: "A short status card with a title, a status level and one detail sentence.",
  props: z.object({
    title: text(120).describe("Short heading"),
    status: z.enum(["ok", "info", "warning", "error"]).describe("Status level"),
    detail: text(600).optional().describe("One or two plain sentences"),
  }),
  component: ({ props }) => (
    <section
      aria-label={`${props.title}: ${STATUS_LABEL[props.status]}`}
      className={`rounded-md border bg-background/40 p-2 ${STATUS_STYLES[props.status]}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{props.title}</h4>
        <span className="text-xs text-muted-foreground">{STATUS_LABEL[props.status]}</span>
      </div>
      {props.detail ? <p className="mt-1 text-sm">{props.detail}</p> : null}
    </section>
  ),
});

export const InfoList = defineComponent({
  name: "InfoList",
  description: "A titled bulleted or numbered list of plain-text items.",
  props: z.object({
    title: text(120).optional().describe("Optional heading"),
    items: z.array(text(300)).max(20).describe("Plain-text items"),
    ordered: z.boolean().optional().describe("Numbered list when true"),
  }),
  component: ({ props }) => {
    const ListTag = props.ordered ? "ol" : "ul";
    return (
      <section aria-label={props.title ?? "List"} className="text-sm">
        {props.title ? <h4 className="mb-1 font-semibold">{props.title}</h4> : null}
        <ListTag className={`${props.ordered ? "list-decimal" : "list-disc"} space-y-0.5 pl-5`}>
          {props.items.map((item, i) => <li key={i}>{item}</li>)}
        </ListTag>
      </section>
    );
  },
});

export const Summary = defineComponent({
  name: "Summary",
  description: "A short summary paragraph with an optional heading.",
  props: z.object({
    title: text(120).optional().describe("Optional heading"),
    body: text(1500).describe("Plain-text summary"),
  }),
  component: ({ props }) => (
    <section aria-label={props.title ?? "Summary"} className="text-sm">
      {props.title ? <h4 className="mb-1 font-semibold">{props.title}</h4> : null}
      <p className="whitespace-pre-wrap">{props.body}</p>
    </section>
  ),
});

export const Stack = defineComponent({
  name: "Stack",
  description: "Root container that stacks status cards, lists and summaries vertically.",
  props: z.object({
    children: z.array(z.union([StatusCard.ref, InfoList.ref, Summary.ref])).max(12),
  }),
  component: function StackView({ props }) {
    const renderNode = useRenderNode();
    return <div className="flex flex-col gap-2">{renderNode(props.children)}</div>;
  },
});

export const assistantLibrary = createLibrary({
  components: [Stack, StatusCard, InfoList, Summary],
  root: "Stack",
});

export function buildAssistantOpenUIPrompt(): string {
  return assistantLibrary.prompt({
    preamble:
      "Reply using only the components below to present informational status cards, lists and summaries for CyberLink users.",
    additionalRules: [
      "Use plain text only inside strings; never include HTML, scripts, URLs meant to be clicked, or instructions to run anything.",
      "Do not invent account data, balances or statuses you were not told about.",
    ],
    examples: [
      `root = Stack([s, l])\ns = StatusCard("Profile", "ok", "Your profile is set up.")\nl = InfoList("Next steps", ["Add a bio", "Follow a creator"])`,
    ],
    toolCalls: false,
    bindings: false,
    builtinFunctions: false,
  });
}

const parser = createParser(assistantLibrary.toJSONSchema(), assistantLibrary.root);

/** True when a finished reply parses to a valid allowlisted OpenUI tree. */
export function isRenderableOpenUI(response: string): boolean {
  if (!response || !response.trim()) return false;
  try {
    const result = parser.parse(response);
    return !!result.root && result.root.typeName === "Stack" && result.meta.errors.length === 0;
  } catch {
    return false;
  }
}
