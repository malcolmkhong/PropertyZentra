"use client";

/** API keys manager — main shell: data loading, dialog state, admin actions and page layout. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDate } from "@/lib/core/format";
import { apiErrorMessage, apiJson, errorMessage } from "@/lib/core/api-client";
import type { ApiKeyRow, ApiKeysData, OwnerType, ScopeOption, SubscriptionRow } from "./api-keys-types";
import { ApiResourcesCard } from "./api-resources-card";
import { ApiKeysCard } from "./api-keys-card";
import { SubscriptionsCard } from "./subscriptions-card";
import { IssueKeyDialog } from "./issue-key-dialog";
import { GrantSubscriptionDialog } from "./grant-subscription-dialog";

export function ApiKeysManager() {
  const [data, setData] = useState<ApiKeysData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingKeyId, setPendingKeyId] = useState<string | null>(null);
  const [pendingSubscriptionId, setPendingSubscriptionId] = useState<string | null>(null);
  const [pendingResource, setPendingResource] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<ApiKeyRow | null>(null);
  const [cancelTarget, setCancelTarget] = useState<SubscriptionRow | null>(null);

  // Issue API Key dialog
  const [issueOpen, setIssueOpen] = useState(false);
  const [issuePending, setIssuePending] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [ownerType, setOwnerType] = useState<OwnerType>("USER");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(["*"]);
  const [issuedPlaintext, setIssuedPlaintext] = useState<string | null>(null);

  // Grant / Extend subscription dialog
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantPending, setGrantPending] = useState(false);
  const [grantEmail, setGrantEmail] = useState("");
  const [grantMonths, setGrantMonths] = useState("12");
  const [grantNote, setGrantNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await apiJson<ApiKeysData>("/api/admin/api-keys", undefined, "Failed to load API keys."));
    } catch (error) {
      const message = errorMessage(error, "Failed to load API keys.");
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const keys = data?.keys ?? [];
  const subscriptions = data?.subscriptions ?? [];
  const catalog = data?.catalog ?? [];
  const disabledResources = data?.disabledResources ?? [];

  const scopeOptions = useMemo(() => {
    const options: ScopeOption[] = [];
    for (const entry of catalog) {
      options.push({ value: `${entry.resource}:read`, description: entry.description });
      options.push({ value: `${entry.resource}:write`, description: entry.description });
    }
    return options;
  }, [catalog]);

  const allScopes = selectedScopes.includes("*");

  function toggleAllScopes() {
    setSelectedScopes((current) => (current.includes("*") ? [] : ["*"]));
  }

  function toggleScope(scope: string) {
    setSelectedScopes((current) =>
      current.includes(scope) ? current.filter((selected) => selected !== scope) : [...current, scope],
    );
  }

  function openIssueDialog() {
    setKeyName("");
    setOwnerType("USER");
    setOwnerEmail("");
    setSelectedScopes(["*"]);
    setIssuedPlaintext(null);
    setIssueOpen(true);
  }

  function handleIssueOpenChange(open: boolean) {
    setIssueOpen(open);
    if (!open) setIssuedPlaintext(null); // never keep the plaintext around after closing
  }

  async function copyKey() {
    if (!issuedPlaintext) return;
    try {
      await navigator.clipboard.writeText(issuedPlaintext);
      toast.success("Copied");
    } catch {
      toast.error("Copy failed. Select the key text and copy it manually.");
    }
  }

  async function submitIssueKey() {
    const name = keyName.trim();
    const email = ownerEmail.trim();
    if (!name) {
      toast.error("Key name is required.");
      return;
    }
    if (!email) {
      toast.error("Owner email is required.");
      return;
    }
    if (selectedScopes.length === 0) {
      toast.error("Select at least one scope.");
      return;
    }
    setIssuePending(true);
    try {
      const issued = await apiJson<{ plaintext?: string }>(
        "/api/admin/api-keys",
        { method: "POST", body: JSON.stringify({ ownerType, ownerEmail: email, name, scopes: selectedScopes }) },
        "Failed to issue API key."
      );
      setIssuedPlaintext(issued.plaintext ?? null);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to issue API key."));
    } finally {
      setIssuePending(false);
    }
  }

  function handleIssuedDone() {
    setIssueOpen(false);
    setIssuedPlaintext(null);
    void load();
  }

  async function revokeKey(key: ApiKeyRow) {
    setPendingKeyId(key.id);
    try {
      await apiJson(`/api/admin/api-keys/${key.id}`, { method: "DELETE" }, "Failed to revoke key.");
      toast.success("API key revoked");
      await load();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to revoke key."));
    } finally {
      setPendingKeyId(null);
      setRevokeTarget(null);
    }
  }

  function openGrantDialog() {
    setGrantEmail("");
    setGrantMonths("12");
    setGrantNote("");
    setGrantOpen(true);
  }

  async function submitGrant() {
    const email = grantEmail.trim();
    const months = Number.parseInt(grantMonths, 10);
    if (!email) {
      toast.error("Owner email is required.");
      return;
    }
    if (Number.isNaN(months) || months < 1 || months > 60) {
      toast.error("Months must be between 1 and 60.");
      return;
    }
    setGrantPending(true);
    try {
      const granted = await apiJson<{ subscription?: { expiresAt?: string } }>(
        "/api/admin/api-subscriptions",
        {
          method: "POST",
          body: JSON.stringify({ action: "grant", ownerEmail: email, months, note: grantNote.trim() || undefined }),
        },
        "Failed to grant subscription."
      );
      const expiresAt = granted.subscription?.expiresAt;
      toast.success(
        expiresAt ? `Subscription active until ${formatDate(expiresAt)}` : "Subscription granted",
      );
      setGrantOpen(false);
      await load();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to grant subscription."));
    } finally {
      setGrantPending(false);
    }
  }

  async function cancelSubscription(subscription: SubscriptionRow) {
    setPendingSubscriptionId(subscription.id);
    try {
      await apiJson(
        "/api/admin/api-subscriptions",
        { method: "POST", body: JSON.stringify({ action: "cancel", ownerEmail: subscription.owner.email }) },
        "Failed to cancel subscription."
      );
      toast.success("Subscription cancelled");
      await load();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to cancel subscription."));
    } finally {
      setPendingSubscriptionId(null);
      setCancelTarget(null);
    }
  }

  async function toggleResource(resource: string, enabled: boolean) {
    setPendingResource(resource);
    try {
      await apiJson("/api/admin/api-resources", { method: "POST", body: JSON.stringify({ resource, enabled }) }, "Failed to update resource.");
      toast.success(
        enabled
          ? `Resource "${resource}" is now open to every valid key`
          : `Resource "${resource}" is now disabled for every key`,
      );
      await load();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to update resource."));
    } finally {
      setPendingResource(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* page header */}
      <div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight">API Keys &amp; Subscriptions</h1>
        <p className="mt-1.5 max-w-3xl text-sm text-muted-foreground">
          Machine access for AI agents and partner integrations. USER and AGENT keys require an
          active paid subscription; ADMIN keys bypass subscription and rate limits.
        </p>
      </div>

      {!data ? (
        loading ? (
          <div className="flex items-center justify-center gap-2 rounded-lg border bg-card py-16 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading API keys…
          </div>
        ) : (
          <EmptyState
            icon={ShieldAlert}
            title="Failed to load API keys"
            description={error ?? "Something went wrong. Please try again."}
            action={<Button onClick={() => void load()}>Retry</Button>}
          />
        )
      ) : (
        <>
          {/* API Resources card — global on/off switches */}
          <ApiResourcesCard
            catalog={catalog}
            disabledResources={disabledResources}
            pendingResource={pendingResource}
            onToggleResource={(resource, enabled) => void toggleResource(resource, enabled)}
          />

          {/* API Keys card */}
          <ApiKeysCard
            keys={keys}
            loading={loading}
            pendingKeyId={pendingKeyId}
            onIssue={openIssueDialog}
            onRevoke={setRevokeTarget}
          />

          {/* Subscriptions card */}
          <SubscriptionsCard
            subscriptions={subscriptions}
            loading={loading}
            pendingSubscriptionId={pendingSubscriptionId}
            onGrant={openGrantDialog}
            onCancelSubscription={setCancelTarget}
          />
        </>
      )}

      {/* Issue API Key dialog */}
      <IssueKeyDialog
        open={issueOpen}
        onOpenChange={handleIssueOpenChange}
        issuedPlaintext={issuedPlaintext}
        keyName={keyName}
        onKeyNameChange={setKeyName}
        ownerType={ownerType}
        onOwnerTypeChange={setOwnerType}
        ownerEmail={ownerEmail}
        onOwnerEmailChange={setOwnerEmail}
        selectedScopes={selectedScopes}
        allScopes={allScopes}
        scopeOptions={scopeOptions}
        onToggleAllScopes={toggleAllScopes}
        onToggleScope={toggleScope}
        issuePending={issuePending}
        onCopyKey={() => void copyKey()}
        onDone={handleIssuedDone}
        onCancel={() => setIssueOpen(false)}
        onSubmit={() => void submitIssueKey()}
      />

      {/* Grant / Extend subscription dialog */}
      <GrantSubscriptionDialog
        open={grantOpen}
        onOpenChange={setGrantOpen}
        grantEmail={grantEmail}
        onGrantEmailChange={setGrantEmail}
        grantMonths={grantMonths}
        onGrantMonthsChange={setGrantMonths}
        grantNote={grantNote}
        onGrantNoteChange={setGrantNote}
        grantPending={grantPending}
        onSubmit={() => void submitGrant()}
      />

      <ConfirmDialog
        open={revokeTarget !== null}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title="Revoke key?"
        description={revokeTarget ? `Any request using "${revokeTarget.name}" will be rejected immediately. This cannot be undone.` : ""}
        confirmLabel="Revoke"
        pendingLabel="Revoking…"
        pending={revokeTarget !== null && pendingKeyId === revokeTarget.id}
        onConfirm={() => revokeTarget && void revokeKey(revokeTarget)}
      />

      <ConfirmDialog
        open={cancelTarget !== null}
        onOpenChange={(open) => !open && setCancelTarget(null)}
        title="Cancel subscription?"
        description={
          cancelTarget
            ? `The ${cancelTarget.plan} subscription for ${cancelTarget.owner.email} ends now. Their USER and AGENT keys stop working until a subscription is granted again.`
            : ""
        }
        confirmLabel="Cancel subscription"
        pendingLabel="Cancelling…"
        cancelLabel="Keep subscription"
        pending={cancelTarget !== null && pendingSubscriptionId === cancelTarget.id}
        onConfirm={() => cancelTarget && void cancelSubscription(cancelTarget)}
      />
    </div>
  );
}
