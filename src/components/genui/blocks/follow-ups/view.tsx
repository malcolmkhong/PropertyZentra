"use client";

/**
 * follow-ups view: the suggested questions as prompt-kit chips (PromptSuggestion). A chip sends its
 * text as the next message; in a reply that is still being written or an old one, the chips are
 * shown but disabled (the dock decides `readOnly`).
 */
import { useState } from "react";
import { PromptSuggestion } from "@/components/ui/prompt-suggestion";
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import { FOLLOW_UPS_TEXT, type FollowUpsProps } from "./spec";

export function View({ props, lang, readOnly, onAction }: BlockViewProps<FollowUpsProps>) {
  const [sending, setSending] = useState<string | null>(null);
  const ask = async (text: string) => {
    setSending(text);
    try {
      await onAction("ask", { text });
    } finally {
      setSending(null);
    }
  };
  return (
    <div role="group" aria-label={FOLLOW_UPS_TEXT.heading[lang]} className="flex flex-wrap gap-1.5 pr-9 max-sm:pr-12">
      {props.chips.map((text) => (
        <PromptSuggestion
          key={text}
          size="sm"
          disabled={readOnly || sending !== null}
          aria-busy={sending === text}
          onClick={() => void ask(text)}
          className="h-auto min-h-8 max-w-full whitespace-normal px-3 py-1 text-left text-xs font-normal max-sm:min-h-11"
        >
          {text}
        </PromptSuggestion>
      ))}
    </div>
  );
}

export function Skeleton(_: BlockSkeletonProps<FollowUpsProps>) {
  return (
    <div aria-busy className="flex flex-wrap gap-1.5">
      {[36, 44, 28].map((width) => <div key={width} className="h-8 animate-pulse rounded-full bg-muted" style={{ width: `${width}%` }} />)}
    </div>
  );
}
