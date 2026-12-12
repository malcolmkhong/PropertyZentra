"use client";

/** API keys manager — "API Keys" card with the issued-keys table and the Issue API Key button. */
import { Ban, KeyRound, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateTime, timeAgo } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";
import { parseScopes, type ApiKeyRow, type OwnerType } from "./api-keys-types";

function OwnerTypeBadge({ type }: { type: OwnerType }) {
  if (type === "USER") return <Badge variant="secondary">{type}</Badge>;
  if (type === "AGENT") return <Badge>{type}</Badge>;
  return (
    <Badge variant="outline" className="border-destructive/40 bg-destructive/10 text-destructive">
      {type}
    </Badge>
  );
}

export function ApiKeysCard({
  keys,
  loading,
  pendingKeyId,
  onIssue,
  onRevoke,
}: {
  keys: ApiKeyRow[];
  loading: boolean;
  pendingKeyId: string | null;
  onIssue: () => void;
  onRevoke: (key: ApiKeyRow) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>API Keys</CardTitle>
        <CardDescription>
          Bearer tokens for machine-to-machine calls. Keys are stored hashed — only the
          prefix is ever shown.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            {keys.length} {keys.length === 1 ? "key" : "keys"}
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          </p>
          <Button className="bg-bronze text-white hover:bg-bronze-dark" onClick={onIssue}>
            <KeyRound className="h-4 w-4" /> Issue API Key
          </Button>
        </div>

        {keys.length === 0 ? (
          <div className="rounded-lg border border-dashed bg-muted/30 px-6 py-10 text-center text-sm text-muted-foreground">
            No API keys issued yet. Use Issue API Key to create the first one.
          </div>
        ) : (
          <div className="max-h-96 overflow-y-auto rounded-lg border">
            <Table className="min-w-[920px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Name</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Key</TableHead>
                  <TableHead>Scopes</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Last used</TableHead>
                  <TableHead className="text-right">Requests</TableHead>
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {keys.map((apiKey) => {
                  const scopes = parseScopes(apiKey.scopes);
                  return (
                    <TableRow key={apiKey.id} className={cn(apiKey.revokedAt && "opacity-60")}>
                      <TableCell className="font-medium">{apiKey.name}</TableCell>
                      <TableCell>
                        <p className="text-sm font-medium">{apiKey.owner.name}</p>
                        <p className="text-xs text-muted-foreground">{apiKey.owner.email}</p>
                      </TableCell>
                      <TableCell>
                        <OwnerTypeBadge type={apiKey.ownerType} />
                      </TableCell>
                      <TableCell>
                        <code className="font-mono text-xs text-muted-foreground">{apiKey.prefix}…</code>
                      </TableCell>
                      <TableCell>
                        {scopes.includes("*") ? (
                          <Badge variant="secondary">All scopes</Badge>
                        ) : scopes.length > 0 ? (
                          <div className="flex max-w-[220px] flex-wrap gap-1">
                            {scopes.map((scope) => (
                              <Badge key={scope} variant="outline" className="font-mono text-[10px]">
                                {scope}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {apiKey.revokedAt ? (
                          <Badge variant="destructive">Revoked</Badge>
                        ) : (
                          <Badge>Active</Badge>
                        )}
                      </TableCell>
                      <TableCell
                        className="text-xs text-muted-foreground"
                        title={apiKey.lastUsedAt ? formatDateTime(apiKey.lastUsedAt) : undefined}
                      >
                        {apiKey.lastUsedAt ? timeAgo(apiKey.lastUsedAt) : "Never"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {apiKey.requestCount.toLocaleString("en-MY")}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:text-destructive"
                          disabled={apiKey.revokedAt != null || pendingKeyId === apiKey.id}
                          onClick={() => onRevoke(apiKey)}
                        >
                          {pendingKeyId === apiKey.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Ban className="h-4 w-4" aria-hidden="true" />
                          )}
                          Revoke
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
