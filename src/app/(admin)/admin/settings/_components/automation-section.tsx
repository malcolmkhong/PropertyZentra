"use client";

import { Bot, FileCheck2, Rocket, TriangleAlert } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/**
 * Content automation section — one policy dropdown that keeps the two
 * underlying settings (aiAutoPublish + approvalPolicy) consistent instead of
 * exposing two free-form fields that can contradict each other.
 */
export function AutomationSection({
  values,
  setValue,
}: {
  values: Record<string, string>;
  setValue: (key: string, v: string) => void;
}) {
  const autoPublish = values["aiAutoPublish"] === "true";
  const storedApprovalPolicy = (values["approvalPolicy"] ?? "").trim();
  // The policy follows aiAutoPublish; any other aiAutoPublish value is treated as approval-required.
  const policy: "approval" | "auto" = autoPublish ? "auto" : "approval";
  const normalisedApprovalPolicy = policy === "auto" ? "AUTO_PUBLISH" : "ALL_AI_CONTENT";

  function onPolicyChange(nextPolicy: string) {
    if (nextPolicy === "auto") {
      setValue("aiAutoPublish", "true");
      setValue("approvalPolicy", "AUTO_PUBLISH");
    } else {
      setValue("aiAutoPublish", "false");
      setValue("approvalPolicy", "ALL_AI_CONTENT");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="set-approvalPolicy">Publishing policy</Label>
        <Select value={policy} onValueChange={onPolicyChange}>
          <SelectTrigger id="set-approvalPolicy" className="w-full md:w-96" aria-label="Publishing policy">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="approval">
              <span className="flex flex-col">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <FileCheck2 className="h-3.5 w-3.5" /> Every item waits for approval (recommended)
                </span>
                <span className="text-[11px] text-muted-foreground">
                  AI output queues in the Approval Center; nothing goes live until a human approves it
                </span>
              </span>
            </SelectItem>
            <SelectItem value="auto">
              <span className="flex flex-col">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <Rocket className="h-3.5 w-3.5" /> Auto-publish without review
                </span>
                <span className="text-[11px] text-muted-foreground">
                  AI output goes live immediately — use only while you trust the configured sources and models
                </span>
              </span>
            </SelectItem>
          </SelectContent>
        </Select>
        <p className="font-mono text-[11px] text-muted-foreground">
          aiAutoPublish = {String(autoPublish)} · approvalPolicy = {normalisedApprovalPolicy}
          {storedApprovalPolicy && storedApprovalPolicy !== normalisedApprovalPolicy && " (saving normalises the previously saved value)"}
        </p>
      </div>

      <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
        <p className="flex items-start gap-1.5">
          <Bot className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bronze-dark" />
          <span>
            <span className="font-semibold text-foreground">Copilots always draft, never decide. </span>
            This policy only controls what happens to their output. In approval mode every draft appears in{" "}
            <a href="/admin/approvals" className="underline">the Approval Center</a> where you can edit, approve or reject it — even with
            auto-publish enabled, rejected items never go live.
          </span>
        </p>
        {policy === "auto" && (
          <p className="mt-2 flex items-start gap-1.5 text-amber-800">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>Auto-publish is ON — new AI drafts are published to the public site without human review. Switch back to approval mode to re-enable the queue.</span>
          </p>
        )}
      </div>
    </div>
  );
}
