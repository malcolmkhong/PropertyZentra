"use client";

import {useState, useEffect} from "react";
import Image from "next/image";
import { toast } from "sonner";
import {
  BadgeCheck,
  CalendarDays,
  Flag,
  Link2,
  Loader2,
  MessageCircle,
  Phone,
  Send,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type AgentCardInfo = {
  propertyId: string;
  propertyTitle: string;
  listingType: string;
  name: string;
  agency?: string | null;
  license?: string | null;
  phone?: string | null;
  email?: string | null;
  avatar?: string | null;
};

/** Malaysia wa.me number: keep 60 prefix, or add 6 in front of local 01x numbers. */
function waNumber(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("60")) return digits;
  if (digits.startsWith("0")) return `6${digits}`;
  return `6${digits}`;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

async function postInquiry(body: Record<string, unknown>) {
  const res = await fetch("/api/inquiries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let message = "Please try again shortly.";
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      // ignore body parse errors
    }
    throw new Error(message);
  }
}

export function AgentCard({ info }: { info: AgentCardInfo }) {
  const isRent = info.listingType === "RENT";

  const [viewingOpen, setViewingOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [sending, setSending] = useState(false);

  // Viewing form
  const [vName, setVName] = useState("");
  const [vEmail, setVEmail] = useState("");
  const [vPhone, setVPhone] = useState("");
  const [vDate, setVDate] = useState("");
  const [vTime, setVTime] = useState("10:00");
  const [vMessage, setVMessage] = useState("");

  // Report form
  const [rName, setRName] = useState("");
  const [rEmail, setREmail] = useState("");
  const [rMessage, setRMessage] = useState("");

  const submitViewing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vName.trim() || !vEmail.trim() || !vDate) {
      toast.error("Please fill in your name, email and preferred date");
      return;
    }
    setSending(true);
    try {
      // creates a real viewing appointment owned by the listing's agent
      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId: info.propertyId,
          name: vName.trim(),
          email: vEmail.trim(),
          phone: vPhone.trim() || undefined,
          preferredAt: new Date(`${vDate}T${vTime || "10:00"}:00`).toISOString(),
          note: vMessage.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || "Please try again shortly.");
      }
      toast.success("Viewing request sent", {
        description: `${info.name} will confirm your slot shortly.`,
      });
      setViewingOpen(false);
      setVName("");
      setVEmail("");
      setVPhone("");
      setVDate("");
      setVTime("10:00");
      setVMessage("");
    } catch (err) {
      toast.error("Could not send your request", {
        description: err instanceof Error ? err.message : "Please try again or call the agent directly.",
      });
    } finally {
      setSending(false);
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rMessage.trim()) {
      toast.error("Please describe the issue with this listing");
      return;
    }
    setSending(true);
    try {
      await postInquiry({
        type: "REPORT",
        propertyId: info.propertyId,
        name: rName.trim() || "Anonymous",
        email: rEmail.trim() || "report@rumahiq.my",
        message: rMessage.trim(),
      });
      toast.success("Report submitted", {
        description: "Our moderation team will review this listing.",
      });
      setReportOpen(false);
      setRMessage("");
    } catch (err) {
      toast.error("Could not submit report", {
        description: err instanceof Error ? err.message : "Please try again later.",
      });
    } finally {
      setSending(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied to clipboard");
    } catch {
      toast.error("Could not copy the link");
    }
  };

  // resolve the current URL after mount to avoid a server/client hydration mismatch
  const [currentUrl, setCurrentUrl] = useState("");
  useEffect(() => {
    setCurrentUrl(window.location.href);
  }, []);

  const wa = waNumber(info.phone);
  const waChat = wa
    ? `https://wa.me/${wa}?text=${encodeURIComponent(
        `Hi ${info.name}, I found your listing "${info.propertyTitle}" on RumahIQ and would like to know more.` + (isRent ? " Is it still available for rent?" : " Is it still available for sale?")
      )}`
    : null;
  const waShare = `https://wa.me/?text=${encodeURIComponent(
    `${info.propertyTitle} — RumahIQ ${currentUrl}`
  )}`;

  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Listed by
      </h2>
      <div className="mt-3 flex items-center gap-3">
        {info.avatar ? (
          <Image
            src={info.avatar}
            alt={info.name}
            width={52}
            height={52}
            className="h-13 w-13 rounded-full border object-cover"
          />
        ) : (
          <div
            aria-hidden
            className="flex h-13 w-13 shrink-0 items-center justify-center rounded-full bg-bronze-50 font-serif text-sm font-semibold text-bronze-dark"
          >
            {initials(info.name)}
          </div>
        )}
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-medium leading-tight text-foreground">
            <span className="truncate">{info.name}</span>
          </p>
          {info.agency && <p className="truncate text-xs text-muted-foreground">{info.agency}</p>}
          {info.license && (
            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-bronze-dark">
              <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
              {info.license}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <Button className="w-full bg-bronze text-white hover:bg-bronze-dark" onClick={() => setViewingOpen(true)}>
          <CalendarDays className="mr-2 h-4 w-4" aria-hidden />
          Request viewing
        </Button>
        <div className="grid grid-cols-2 gap-2">
          {info.phone && (
            <Button variant="outline" asChild>
              <a href={`tel:${info.phone.replace(/\s+/g, "")}`}>
                <Phone className="mr-2 h-4 w-4" aria-hidden />
                Call
              </a>
            </Button>
          )}
          {waChat && (
            <Button variant="outline" asChild>
              <a href={waChat} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="mr-2 h-4 w-4" aria-hidden />
                WhatsApp
              </a>
            </Button>
          )}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t pt-3">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" onClick={copyLink}>
            <Link2 className="h-3.5 w-3.5" aria-hidden />
            Copy link
          </Button>
          <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" asChild>
            <a href={waShare} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="h-3.5 w-3.5" aria-hidden />
              Share
            </a>
          </Button>
        </div>
        <button
          type="button"
          onClick={() => setReportOpen(true)}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <Flag className="h-3.5 w-3.5" aria-hidden />
          Report listing
        </button>
      </div>

      {/* Request viewing */}
      <Dialog open={viewingOpen} onOpenChange={setViewingOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Request a viewing</DialogTitle>
            <DialogDescription>
              Send your details to {info.name} for {info.propertyTitle}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitViewing} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="v-name">Name *</Label>
                <Input id="v-name" value={vName} onChange={(e) => setVName(e.target.value)} required placeholder="Your name" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="v-phone">Phone</Label>
                <Input id="v-phone" type="tel" value={vPhone} onChange={(e) => setVPhone(e.target.value)} placeholder="01X-XXX XXXX" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="v-email">Email *</Label>
              <Input id="v-email" type="email" value={vEmail} onChange={(e) => setVEmail(e.target.value)} required placeholder="you@example.com" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="v-date">Preferred date *</Label>
                <Input id="v-date" type="date" value={vDate} onChange={(e) => setVDate(e.target.value)} required min={new Date().toISOString().slice(0, 10)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="v-time">Preferred time</Label>
                <Input id="v-time" type="time" value={vTime} onChange={(e) => setVTime(e.target.value)} min="07:00" max="21:00" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="v-message">Message</Label>
              <Textarea id="v-message" rows={3} value={vMessage} onChange={(e) => setVMessage(e.target.value)} placeholder="Anything the agent should know? (optional)" />
            </div>
            <Button type="submit" className="w-full bg-bronze text-white hover:bg-bronze-dark" disabled={sending}>
              {sending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="mr-2 h-4 w-4" aria-hidden />
                  Send request
                </>
              )}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Report listing */}
      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Report this listing</DialogTitle>
            <DialogDescription>
              Flag inaccurate or suspicious content — our team reviews every report.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitReport} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="r-name">Name</Label>
                <Input id="r-name" value={rName} onChange={(e) => setRName(e.target.value)} placeholder="Optional" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="r-email">Email</Label>
                <Input id="r-email" type="email" value={rEmail} onChange={(e) => setREmail(e.target.value)} placeholder="Optional" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="r-message">What is wrong with this listing? *</Label>
              <Textarea
                id="r-message"
                rows={4}
                value={rMessage}
                onChange={(e) => setRMessage(e.target.value)}
                required
                placeholder="e.g. incorrect price, already sold, suspicious photos..."
              />
            </div>
            <Button type="submit" variant="outline" className="w-full" disabled={sending}>
              {sending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                  Submitting...
                </>
              ) : (
                "Submit report"
              )}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
