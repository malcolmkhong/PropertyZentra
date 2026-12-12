"use client";

/**
 * "Thought process" panel of a reply (label shows the number of tool steps, if any): a collapsible Reasoning panel holding a ChainOfThought
 * with one step per tool call (status icon, title, the AI's reason; details on expand) and, when
 * the provider returned reasoning for the final answer, a last "Wrote the answer" step.
 * In a live reply the reasoning streams in: the step being decided shows as an open "Thinking…"
 * step (it becomes the tool step, keeping its place), and a step stays open while it is decided or
 * running, its reasoning revealed like typing. Stored replies show their reasoning at once.
 */
import { useEffect, useRef, useState } from "react";
import { Ban, Brain, CheckCircle2, Clock, Hourglass, PenLine, ShieldCheck, ShieldX, XCircle } from "lucide-react";
import { Reasoning, ReasoningContent, ReasoningTrigger } from "@/components/ui/reasoning";
import { ChainOfThought, ChainOfThoughtContent, ChainOfThoughtItem, ChainOfThoughtStep, ChainOfThoughtTrigger } from "@/components/ui/chain-of-thought";
import { Tool } from "@/components/ui/tool";
import { CircularLoader } from "@/components/ui/loader";
import { Badge } from "@/components/ui/badge";
import type { ChatStrings } from "@/lib/chat/chat-i18n";
import type { ApprovalOutcomes, LiveStepReasoning, ToolRecord } from "./chat-types";
import { useRevealedText } from "./use-revealed-text";

type StepStatus = "working" | "proposed" | "done" | "failed" | "refused" | "awaiting" | "background" | "approved" | "approvedButFailed" | "rejected";

/** Where a step stands; an approval request takes the outcome posted later in the chat, when there is one. */
function stepStatus(step: ToolRecord, outcomes: ApprovalOutcomes, isWorking: boolean): StepStatus {
  if (isWorking) return "working";
  // the change waits in its confirmation card, which shows the live status
  if (step.action) return "proposed";
  const decided = step.pending && step.approvalId ? outcomes.get(step.approvalId) : undefined;
  if (step.pending && !decided) return "awaiting";
  const final = decided ?? step;
  if (final.rejected) return "rejected";
  if (final.failed || (final.approved && final.error)) return "approvedButFailed";
  if (final.approved) return "approved";
  if (final.forbidden) return "refused";
  if (final.error) return "failed";
  if (final.running) return "background";
  return "done";
}

const STATUS_ICON: Record<StepStatus, React.ReactNode> = {
  working: <CircularLoader size="sm" className="size-3.5" />,
  proposed: <PenLine className="size-4 text-bronze-dark" />,
  done: <CheckCircle2 className="size-4 text-emerald-700" />,
  failed: <XCircle className="size-4 text-destructive" />,
  refused: <Ban className="size-4 text-amber-700" />,
  awaiting: <Hourglass className="size-4 text-amber-700" />,
  background: <Clock className="size-4 text-sky-700" />,
  approved: <ShieldCheck className="size-4 text-emerald-700" />,
  approvedButFailed: <XCircle className="size-4 text-destructive" />,
  rejected: <ShieldX className="size-4 text-destructive" />,
};

function statusLabel(status: StepStatus, t: ChatStrings): string {
  switch (status) {
    case "working": return t.statusWorking;
    case "proposed": return t.preparedChange;
    case "failed": return t.statusFailed;
    case "refused": return t.statusRefused;
    case "awaiting": return t.awaitingApproval;
    case "background": return t.runningInBackground;
    case "approved": return t.executedByApproval;
    case "approvedButFailed": return t.approvedButFailed;
    case "rejected": return t.rejected;
    default: return t.statusDone;
  }
}

/** Argument names that may carry a secret — masked again here in case an old record kept one (not "key": copilot keys are plain names). */
const SECRET_ARG = /api[_-]?key|token|secret|password/i;

/** "min_price" / "minPrice" → "Min price". */
function readableName(name: string): string {
  const words = name.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function readableValue(name: string, value: unknown): string {
  if (SECRET_ARG.test(name) && typeof value === "string" && value) return "••••";
  if (Array.isArray(value) && value.every((item) => typeof item !== "object" || item === null)) return value.join(", ");
  if (typeof value === "object" && value !== null) return JSON.stringify(value);
  return String(value);
}

export function AiProcess({
  steps,
  answerReasoning,
  outcomes,
  isAdmin,
  isLive = false,
  workingSteps = 0,
  liveReasoning,
  t,
}: {
  steps: ToolRecord[];
  /** the provider's reasoning behind the final answer */
  answerReasoning?: string;
  outcomes: ApprovalOutcomes;
  /** admins see permission-rule ids and the raw technical details */
  isAdmin: boolean;
  /** the reply is still being worked on: the panel opens while it lasts */
  isLive?: boolean;
  /** the last `workingSteps` steps' tools are running right now (parallel reads: up to 3) */
  workingSteps?: number;
  /** live reply: the reasoning received so far, per step index (the one after the last step = being decided now) */
  liveReasoning?: LiveStepReasoning[];
  t: ChatStrings;
}) {
  // the step the model is deciding now (the next tool step or the answer), once its reasoning arrives
  const deciding = liveReasoning?.[steps.length]?.text ? { tool: "", title: t.thinking } : undefined;
  const entries = deciding ? [...steps, deciding] : steps;
  const stepCount = entries.length + (answerReasoning ? 1 : 0);
  if (stepCount === 0) return null;

  return (
    <Reasoning isStreaming={isLive} className="w-full">
      <ReasoningTrigger className="max-w-full">
        <Badge variant="outline" className="gap-1.5 font-normal text-muted-foreground">
          <Brain className="size-3 text-bronze" />
          {t.process}
        </Badge>
      </ReasoningTrigger>
      {/* while reasoning streams in, the panel follows its height at once (an eased height cuts off the line being typed) */}
      <ReasoningContent contentClassName="max-w-none pt-2" className={liveReasoning?.some((step) => step?.text) ? "transition-none" : undefined}>
        <ChainOfThought>
          {entries.map((step, stepIndex) => (
            <ProcessStep
              // by position: the "Thinking…" entry turns into its tool step without starting over
              key={`step-${stepIndex}`}
              step={step}
              status={step === deciding ? "working" : stepStatus(step, outcomes, stepIndex >= steps.length - workingSteps)}
              deciding={step === deciding}
              liveReasoning={liveReasoning ? (liveReasoning[stepIndex] ?? { text: "", round: 0 }) : undefined}
              isLive={isLive}
              outcomes={outcomes}
              isAdmin={isAdmin}
              t={t}
            />
          ))}
          {answerReasoning && (
            <ChainOfThoughtStep>
              <ChainOfThoughtTrigger leftIcon={STATUS_ICON.done}>
                <span className="font-medium text-foreground">{t.answerStep}</span>
              </ChainOfThoughtTrigger>
              <ChainOfThoughtContent>
                <ReasoningText label={t.stepReasoning} text={answerReasoning} />
              </ChainOfThoughtContent>
            </ChainOfThoughtStep>
          )}
        </ChainOfThought>
      </ReasoningContent>
    </Reasoning>
  );
}

function ProcessStep({ step, status, deciding = false, liveReasoning, isLive = false, outcomes, isAdmin, t, ...stepProps }: {
  step: ToolRecord;
  status: StepStatus;
  /** the "Thinking…" entry: the model is deciding this step right now */
  deciding?: boolean;
  /** live reply: this step's reasoning as received so far (revealed like typing) */
  liveReasoning?: LiveStepReasoning;
  /** the reply is still being written: stop the reveal animation when it finishes */
  isLive?: boolean;
  outcomes: ApprovalOutcomes;
  isAdmin: boolean;
  t: ChatStrings;
  isLast?: boolean;
}) {
  // open by itself while the step is decided or running in a live reply; the user's own toggle wins
  const [openedByUser, setOpenedByUser] = useState<boolean>();
  const reasoning = liveReasoning?.text || step.reasoning;
  const open = openedByUser ?? (liveReasoning !== undefined && status === "working" && Boolean(reasoning));
  const label = statusLabel(status, t);
  const inputEntries = Object.entries(step.input ?? {}).filter(([, value]) => value !== undefined && value !== null && value !== "");
  const resultText = step.summary ?? (typeof step.output === "string" ? step.output : undefined);
  const decided = step.approvalId ? outcomes.get(step.approvalId) : undefined;
  const problem = status === "failed" || status === "refused" ? step.error : status === "approvedButFailed" ? (decided ?? step).error : undefined;

  return (
    <ChainOfThoughtStep {...stepProps} open={open} onOpenChange={setOpenedByUser}>
      <ChainOfThoughtTrigger leftIcon={<span role="img" aria-label={label} title={label}>{STATUS_ICON[status]}</span>} className="w-full">
        <span className="block">
          <span className="font-medium text-foreground">{step.title}</span>
          {isAdmin && step.catalogId && (
            <span className="ml-1.5 font-mono text-[10px] text-muted-foreground" title={t.permissionRule}>{step.catalogId}</span>
          )}
        </span>
        {step.thought && <span className="block text-xs text-muted-foreground">{step.thought}</span>}
      </ChainOfThoughtTrigger>
      <ChainOfThoughtContent>
        {!deciding && status !== "done" && status !== "failed" && status !== "refused" && <ChainOfThoughtItem className="text-xs">{label}</ChainOfThoughtItem>}
        {inputEntries.length > 0 && (
          <ChainOfThoughtItem className="text-xs">
            <p className="font-medium text-foreground">{t.stepRequest}</p>
            <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5">
              {inputEntries.map(([name, value]) => (
                <div key={name} className="contents">
                  <dt className="text-muted-foreground">{readableName(name)}:</dt>
                  <dd className="break-words text-foreground">{readableValue(name, value)}</dd>
                </div>
              ))}
            </dl>
          </ChainOfThoughtItem>
        )}
        {resultText && (
          <ChainOfThoughtItem className="text-xs">
            <p className="font-medium text-foreground">{t.stepResult}</p>
            <p className="mt-0.5 max-h-60 overflow-y-auto whitespace-pre-wrap break-words scrollbar-thin">{resultText}</p>
          </ChainOfThoughtItem>
        )}
        {problem && <ChainOfThoughtItem className="whitespace-pre-wrap break-words text-xs text-destructive">{problem}</ChainOfThoughtItem>}
        {reasoning &&
          (liveReasoning ? (
            <LiveReasoningText key={liveReasoning.round} label={t.stepReasoning} text={reasoning} active={isLive} />
          ) : (
            <ReasoningText label={t.stepReasoning} text={reasoning} />
          ))}
        {isAdmin && status !== "working" && (
          <ChainOfThoughtItem className="text-xs">
            <p className="font-medium text-foreground">{t.rawPayload}</p>
            <Tool
              // the kit's header button does not wrap; let name and badge wrap so the chevron stays visible on a phone
              className="mt-1 bg-background [&_button]:whitespace-normal [&_button>div]:min-w-0 [&_button>div]:flex-wrap [&_.font-mono]:break-all"
              toolPart={{
                type: step.tool,
                state: status === "awaiting" || status === "proposed" ? "input-available" : step.error ? "output-error" : "output-available",
                input: step.input ?? {},
                output: typeof step.output === "object" && step.output !== null ? (step.output as Record<string, unknown>) : step.output === undefined ? undefined : { summary: String(step.output) },
                errorText: step.error,
              }}
            />
          </ChainOfThoughtItem>
        )}
      </ChainOfThoughtContent>
    </ChainOfThoughtStep>
  );
}

function ReasoningText({ label, text, boxRef }: { label: string; text: string; boxRef?: React.Ref<HTMLParagraphElement> }) {
  return (
    <ChainOfThoughtItem className="text-xs">
      <p className="font-medium text-foreground">{label}</p>
      <p ref={boxRef} className="mt-0.5 max-h-48 overflow-y-auto whitespace-pre-wrap break-words italic scrollbar-thin">{text}</p>
    </ChainOfThoughtItem>
  );
}

/** Reasoning that is still arriving: revealed like typing, its box kept scrolled to the newest line. */
function LiveReasoningText({ label, text, active }: { label: string; text: string; active: boolean }) {
  const shown = useRevealedText(text, active);
  const box = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [shown]);
  return <ReasoningText label={label} text={shown} boxRef={box} />;
}
