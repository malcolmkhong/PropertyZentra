"use client";

/**
 * API keys manager — "API Resources" card with the global per-resource on/off switches. A switch
 * affects every key at once, so each change is confirmed first (Q13).
 */
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import type { CatalogEntry } from "./api-keys-types";

/** A switch the admin flipped, waiting for the confirmation. */
type ResourceChange = { resource: string; enabled: boolean };

export function ApiResourcesCard({
  catalog,
  disabledResources,
  pendingResource,
  onToggleResource,
}: {
  catalog: CatalogEntry[];
  disabledResources: string[];
  pendingResource: string | null;
  onToggleResource: (resource: string, enabled: boolean) => void;
}) {
  const [change, setChange] = useState<ResourceChange | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>API Resources</CardTitle>
        <CardDescription>
          Globally open or close each API resource. Disabled resources are rejected for every
          key (ADMIN included) with 403 RESOURCE_DISABLED and hidden from the /api/v1
          discovery listing.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col divide-y rounded-lg border">
          {catalog.map((entry) => {
            const enabled = !disabledResources.includes(entry.resource);
            return (
              <div
                key={entry.resource}
                className="flex items-center justify-between gap-4 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                      {entry.resource}
                    </code>
                    <Badge variant={enabled ? "secondary" : "destructive"}>
                      {enabled ? "Open" : "Closed"}
                    </Badge>
                  </p>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {entry.description} — scopes {entry.resource}:read / {entry.resource}:write
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="hidden text-xs text-muted-foreground sm:inline">
                    {enabled ? "Enabled" : "Disabled"}
                  </span>
                  <Switch
                    checked={enabled}
                    disabled={pendingResource === entry.resource}
                    onCheckedChange={(checked) => setChange({ resource: entry.resource, enabled: checked })}
                    aria-label={`${enabled ? "Disable" : "Enable"} API resource ${entry.resource}`}
                  />
                </div>
              </div>
            );
          })}
          {catalog.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              No API resources registered.
            </p>
          )}
        </div>
      </CardContent>
      <ConfirmDialog
        open={change !== null}
        onOpenChange={(open) => { if (!open) setChange(null); }}
        title={change?.enabled ? `Open the ${change.resource} API?` : `Close the ${change?.resource ?? ""} API?`}
        description={
          change?.enabled
            ? "Every API key with a scope for this resource can use it again right away."
            : "Every API key — admin keys included — is refused for this resource right away (403 RESOURCE_DISABLED), and it disappears from the /api/v1 listing until you open it again."
        }
        confirmLabel={change?.enabled ? "Open resource" : "Close resource"}
        destructive={!change?.enabled}
        onConfirm={() => {
          if (change) onToggleResource(change.resource, change.enabled);
          setChange(null);
        }}
      />
    </Card>
  );
}
