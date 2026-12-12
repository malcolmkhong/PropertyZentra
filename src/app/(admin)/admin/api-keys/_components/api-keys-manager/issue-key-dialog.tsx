"use client";

/** API keys manager — Issue API Key dialog (form step and the one-time plaintext key step). */
import { Copy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { OwnerType, ScopeOption } from "./api-keys-types";

export function IssueKeyDialog({
  open,
  onOpenChange,
  issuedPlaintext,
  keyName,
  onKeyNameChange,
  ownerType,
  onOwnerTypeChange,
  ownerEmail,
  onOwnerEmailChange,
  selectedScopes,
  allScopes,
  scopeOptions,
  onToggleAllScopes,
  onToggleScope,
  issuePending,
  onCopyKey,
  onDone,
  onCancel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issuedPlaintext: string | null;
  keyName: string;
  onKeyNameChange: (value: string) => void;
  ownerType: OwnerType;
  onOwnerTypeChange: (value: OwnerType) => void;
  ownerEmail: string;
  onOwnerEmailChange: (value: string) => void;
  selectedScopes: string[];
  allScopes: boolean;
  scopeOptions: ScopeOption[];
  onToggleAllScopes: () => void;
  onToggleScope: (scope: string) => void;
  issuePending: boolean;
  onCopyKey: () => void;
  onDone: () => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        {issuedPlaintext ? (
          <>
            <DialogHeader>
              <DialogTitle>API key issued</DialogTitle>
              <DialogDescription>
                The key was created for {ownerEmail.trim() || "the account"}. Store it in your
                secret manager now.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-3">
              <div className="flex items-start gap-2">
                <code className="min-w-0 flex-1 break-all rounded-md border bg-muted px-3 py-2.5 font-mono text-xs leading-relaxed">
                  {issuedPlaintext}
                </code>
                <Button variant="outline" size="sm" className="shrink-0" onClick={onCopyKey}>
                  <Copy className="h-4 w-4" aria-hidden="true" /> Copy
                </Button>
              </div>
              <p className="text-xs font-medium text-destructive">
                Copy this key now. It is stored hashed and cannot be shown again.
              </p>
            </div>
            <DialogFooter>
              <Button onClick={onDone}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Issue API Key</DialogTitle>
              <DialogDescription>
                Creates a bearer token for an existing account. The owner email must already have
                the selected role.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="api-key-name">Key name</Label>
                <Input
                  id="api-key-name"
                  value={keyName}
                  onChange={(e) => onKeyNameChange(e.target.value)}
                  placeholder="e.g. Valuation bot"
                  autoComplete="off"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="api-key-owner-type">Owner type</Label>
                  <Select value={ownerType} onValueChange={(value) => onOwnerTypeChange(value as OwnerType)}>
                    <SelectTrigger id="api-key-owner-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="USER">USER</SelectItem>
                      <SelectItem value="AGENT">AGENT</SelectItem>
                      <SelectItem value="ADMIN">ADMIN</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="api-key-owner-email">Owner email</Label>
                  <Input
                    id="api-key-owner-email"
                    type="email"
                    value={ownerEmail}
                    onChange={(e) => onOwnerEmailChange(e.target.value)}
                    placeholder="account@example.com"
                    autoComplete="off"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <Label>Scopes</Label>
                <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-3">
                  <label
                    htmlFor="api-key-scope-all"
                    className="flex items-start gap-2.5 rounded-md p-1 hover:bg-muted/50"
                  >
                    <Checkbox
                      id="api-key-scope-all"
                      className="mt-0.5"
                      checked={allScopes}
                      onCheckedChange={onToggleAllScopes}
                    />
                    <span className="flex flex-col">
                      <span className="text-sm font-medium">All scopes</span>
                      <span className="text-xs text-muted-foreground">
                        Unrestricted read and write access to every API resource.
                      </span>
                    </span>
                  </label>
                  <div className="my-1 border-t" role="separator" />
                  {scopeOptions.map((opt) => (
                    <label
                      key={opt.value}
                      htmlFor={`api-key-scope-${opt.value.replace(/[^a-zA-Z0-9-]/g, "_")}`}
                      className="flex items-start gap-2.5 rounded-md p-1 hover:bg-muted/50"
                    >
                      <Checkbox
                        id={`api-key-scope-${opt.value.replace(/[^a-zA-Z0-9-]/g, "_")}`}
                        className="mt-0.5"
                        checked={!allScopes && selectedScopes.includes(opt.value)}
                        disabled={allScopes}
                        onCheckedChange={() => onToggleScope(opt.value)}
                      />
                      <span className="flex flex-col">
                        <span className="font-mono text-xs">{opt.value}</span>
                        <span className="text-xs text-muted-foreground">{opt.description}</span>
                      </span>
                    </label>
                  ))}
                  {scopeOptions.length === 0 && (
                    <p className="p-1 text-xs text-muted-foreground">
                      No API resources are defined yet.
                    </p>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {allScopes
                    ? "All scopes grants full access — individual scopes are disabled."
                    : "Select the individual scopes this key may use."}
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onCancel}>
                Cancel
              </Button>
              <Button
                className="bg-bronze text-white hover:bg-bronze-dark"
                disabled={issuePending || !keyName.trim() || !ownerEmail.trim() || selectedScopes.length === 0}
                onClick={onSubmit}
              >
                {issuePending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                Issue key
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
