import { Component, type ReactNode } from "react";
import { Renderer } from "@openuidev/react-lang";
import { assistantLibrary, isRenderableOpenUI } from "@/lib/openui/assistantLibrary";

/** Readable fallback: the existing plain-text assistant bubble content. */
const PlainText = ({ content }: { content: string }) => (
  <p className="text-sm whitespace-pre-wrap">{content}</p>
);

class OpenUIBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const noop = () => {};

/**
 * Renders an assistant reply that was requested as OpenUI. Generated UI is
 * untrusted: only allowlisted components render, no tool provider or action
 * handler is wired, and anything invalid falls back to plain text.
 */
export function AssistantOpenUIMessage({ content, isStreaming }: { content: string; isStreaming: boolean }) {
  if (isStreaming) {
    return (
      <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
        Preparing summary…
      </p>
    );
  }
  if (!isRenderableOpenUI(content)) return <PlainText content={content} />;
  return (
    <OpenUIBoundary fallback={<PlainText content={content} />}>
      <div className="text-sm" aria-label="Assistant summary">
        <Renderer response={content} library={assistantLibrary} isStreaming={false} onAction={noop} />
      </div>
    </OpenUIBoundary>
  );
}

export default AssistantOpenUIMessage;
