"use client";

/**
 * [INPUT]: reads /api/account/data-export and posts to /api/account/delete
 * [OUTPUT]: exports DataRightsPanel — export button and typed-confirmation deletion request form
 * [POS]: client island of the member data-rights screen; it owns no data of its own
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiJson, errorMessage } from "@/lib/core/api-client";

const CONFIRMATION = "DELETE MY DATA";

export function DataRightsPanel() {
  const [exporting, setExporting] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [request, setRequest] = useState<{ requestId: string; requestedAt: string; note: string } | null>(null);

  async function runExport() {
    setExporting(true);
    try {
      const response = await fetch("/api/account/data-export");
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Could not generate your export");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `propertyzentra-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("Your data export is ready");
    } catch (e) {
      toast.error(errorMessage(e, "Could not generate your export"));
    } finally {
      setExporting(false);
    }
  }

  async function submitDeletion() {
    setRequesting(true);
    try {
      const result = await apiJson<{ requestId: string; requestedAt: string; note: string }>(
        "/api/account/delete",
        { method: "POST", body: JSON.stringify({ confirmation: confirmation.trim() }) },
      );
      setRequest(result);
      setConfirmation("");
      toast.success("Deletion request recorded");
    } catch (e) {
      toast.error(errorMessage(e, "Could not record your deletion request"));
    } finally {
      setRequesting(false);
    }
  }

  const confirmed = confirmation.trim() === CONFIRMATION;

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Download className="size-4" />
            Download your data
          </CardTitle>
          <CardDescription>
            A JSON copy of your profile, saved properties, searches, areas, alerts, chats, remembered facts and consent records.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={() => void runExport()} disabled={exporting}>
            {exporting ? "Preparing…" : "Download JSON export"}
          </Button>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trash2 className="size-4" />
            Request deletion of your data
          </CardTitle>
          <CardDescription>
            Submitting suspends your account and opens an admin-reviewed deletion request. Final removal runs as a reviewed purge, so
            records stay readable until it completes.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {request ? (
            <div className="rounded-md border bg-muted/40 p-3 text-sm">
              <p className="font-medium">Request {request.requestId} recorded</p>
              <p className="text-muted-foreground">{request.note}</p>
              <p className="text-muted-foreground">Requested {new Date(request.requestedAt).toLocaleString()}</p>
            </div>
          ) : null}
          <div className="grid gap-2">
            <Label htmlFor="data-rights-confirmation">
              Type <span className="font-mono font-semibold">{CONFIRMATION}</span> to confirm
            </Label>
            <Input
              id="data-rights-confirmation"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              placeholder={CONFIRMATION}
              autoComplete="off"
            />
          </div>
          <Button variant="destructive" disabled={!confirmed || requesting} onClick={() => void submitDeletion()}>
            {requesting ? "Recording…" : "Request data deletion"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
