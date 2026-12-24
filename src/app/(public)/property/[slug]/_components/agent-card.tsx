/**
 * [INPUT]: depends on inquiry API, dialog primitives and the client analytics gateway
 * [OUTPUT]: exports AgentCard and AgentCardInfo with enquiry, viewing and report actions plus consent-gated listing events
 * [POS]: property-detail agent contact island; never sends names, emails, free text or preferred dates to analytics
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useState, useEffect } from "react";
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
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { captureClientEvent } from "@/lib/analytics/client";
import { malaysiaIsoDate } from "@/lib/core/format";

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
  verified?: boolean;
  verifiedAt?: Date | string | null;
  agentUnavailable?: boolean;
  closed?: boolean;
};

/** Malaysia wa.me number: keep the 60 country prefix, otherwise prepend 6 (local 01x numbers). */
function whatsAppNumber(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("60")) return digits;
  return `6${digits}`;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
export function AgentCard({ info }: { info: AgentCardInfo }) {
  const isRent = info.listingType === "RENT";

  const [viewingOpen, setViewingOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [sending, setSending] = useState(false);

  // Viewing form
  const [viewingName, setViewingName] = useState("");
  const [viewingEmail, setViewingEmail] = useState("");
  const [viewingPhone, setViewingPhone] = useState("");
  const [viewingDate, setViewingDate] = useState("");
  const [viewingTime, setViewingTime] = useState("10:00");
  const [viewingMessage, setViewingMessage] = useState("");

  // Report form
  const [reportName, setReportName] = useState("");
  const [reportEmail, setReportEmail] = useState("");
  const [reportMessage, setReportMessage] = useState("");
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [enquiryName, setEnquiryName] = useState("");
  const [enquiryEmail, setEnquiryEmail] = useState("");
  const [enquiryMessage, setEnquiryMessage] = useState("");

  const submitEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enquiryName.trim() || !enquiryEmail.trim() || enquiryMessage.trim().length < 10) {
      toast.error("Please enter your name, email and a message of at least 10 characters");
      return;
    }
    setSending(true);
    try {
      await apiJson("/api/inquiries", {
        method: "POST",
        body: JSON.stringify({
          type: "GENERAL",
          propertyId: info.propertyId,
          name: enquiryName.trim(),
          email: enquiryEmail.trim(),
          message: enquiryMessage.trim(),
        }),
      }, "Please try again shortly.");
      void captureClientEvent("enquiry_submitted", { property_id: info.propertyId, listing_type: info.listingType, source: "property_agent_card" });
      toast.success("Enquiry sent", { description: `${info.name} will reply to your message.` });
      setEnquiryOpen(false);
      setEnquiryName(""); setEnquiryEmail(""); setEnquiryMessage("");
    } catch (err) {
      toast.error("Could not send your enquiry", { description: errorMessage(err, "Please try again later.") });
    } finally {
      setSending(false);
    }
  };

  const submitViewing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingName.trim() || !viewingEmail.trim() || !viewingDate) {
      toast.error("Please fill in your name, email and preferred date");
      return;
    }
    setSending(true);
    try {
      // creates a real viewing appointment owned by the listing's agent
      await apiJson(
        "/api/appointments",
        {
          method: "POST",
          body: JSON.stringify({
            propertyId: info.propertyId,
            name: viewingName.trim(),
            email: viewingEmail.trim(),
            phone: viewingPhone.trim() || undefined,
            // the slot is Malaysia time (+08:00) whatever the visitor's own time zone
            preferredAt: `${viewingDate}T${viewingTime || "10:00"}:00+08:00`,
            note: viewingMessage.trim() || undefined,
          }),
        },
        "Please try again shortly."
      );
      void captureClientEvent("viewing_requested", { property_id: info.propertyId, listing_type: info.listingType });
      toast.success("Viewing request sent", {
        description: `${info.name} will confirm your slot shortly.`,
      });
      setViewingOpen(false);
      setViewingName("");
      setViewingEmail("");
      setViewingPhone("");
      setViewingDate("");
      setViewingTime("10:00");
      setViewingMessage("");
    } catch (err) {
      toast.error("Could not send your request", {
        description: errorMessage(err, "Please try again or call the agent directly."),
      });
    } finally {
      setSending(false);
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportMessage.trim()) {
      toast.error("Please describe the issue with this listing");
      return;
    }
    setSending(true);
    try {
      await apiJson(
        "/api/inquiries",
        {
          method: "POST",
          body: JSON.stringify({
            type: "REPORT",
            propertyId: info.propertyId,
            name: reportName.trim() || "Anonymous",
            email: reportEmail.trim() || "report@propertyzentra.my",
            message: reportMessage.trim(),
          }),
        },
        "Please try again shortly."
      );
      void captureClientEvent("listing_reported", { property_id: info.propertyId, listing_type: info.listingType });
      toast.success("Report submitted", {
        description: "Our moderation team will review this listing.",
      });
      setReportOpen(false);
      setReportMessage("");
    } catch (err) {
      toast.error("Could not submit report", {
        description: errorMessage(err, "Please try again later."),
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

  const whatsAppPhone = whatsAppNumber(info.phone);
  const whatsAppChatUrl = whatsAppPhone
    ? `https://wa.me/${whatsAppPhone}?text=${encodeURIComponent(
        `Hi ${info.name}, I found your listing "${info.propertyTitle}" on PropertyZentra and would like to know more.` + (isRent ? " Is it still available for rent?" : " Is it still available for sale?")
      )}`
    : null;
  const whatsAppShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `${info.propertyTitle} — PropertyZentra ${currentUrl}`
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
          {info.verified && info.license && (
            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-bronze-dark">
              <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
              {info.license}
            </p>
          )}
          {info.verified && (
            <p className="mt-0.5 text-[11px] text-muted-foreground">LPEPH verification active</p>
          )}
        </div>
      </div>

      {info.closed ? (
        <p className="mt-4 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          This listing is closed ({info.listingType === "RENT" ? "rented" : "sold"}) and no longer accepts viewing or contact requests.
        </p>
      ) : info.agentUnavailable ? (
        <p className="mt-4 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          This agent is not currently accepting enquiries. Use “Report listing” to reach the PropertyZentra team.
        </p>
      ) : (
      <div className="mt-4 space-y-2">
        <Button className="w-full bg-bronze text-white hover:bg-bronze-dark" onClick={() => setViewingOpen(true)}>
          <CalendarDays className="mr-2 h-4 w-4" aria-hidden />
          Request viewing
        </Button>
        <Button variant="outline" className="w-full" onClick={() => setEnquiryOpen(true)}>
          <Send className="mr-2 h-4 w-4" aria-hidden />
          Send enquiry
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
          {whatsAppChatUrl && (
            <Button variant="outline" asChild>
              <a href={whatsAppChatUrl} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="mr-2 h-4 w-4" aria-hidden />
                WhatsApp
              </a>
            </Button>
          )}
        </div>
      </div>
      )}

      <div className="mt-4 flex items-center justify-between border-t pt-3">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" onClick={copyLink}>
            <Link2 className="h-3.5 w-3.5" aria-hidden />
            Copy link
          </Button>
          <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" asChild>
            <a href={whatsAppShareUrl} target="_blank" rel="noopener noreferrer">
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
                <Input id="v-name" value={viewingName} onChange={(e) => setViewingName(e.target.value)} required placeholder="Your name" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="v-phone">Phone</Label>
                <Input id="v-phone" type="tel" value={viewingPhone} onChange={(e) => setViewingPhone(e.target.value)} placeholder="01X-XXX XXXX" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="v-email">Email *</Label>
              <Input id="v-email" type="email" value={viewingEmail} onChange={(e) => setViewingEmail(e.target.value)} required placeholder="you@example.com" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="v-date">Preferred date *</Label>
                <Input id="v-date" type="date" value={viewingDate} onChange={(e) => setViewingDate(e.target.value)} required min={malaysiaIsoDate(new Date())} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="v-time">Preferred time (Malaysia)</Label>
                <Input id="v-time" type="time" value={viewingTime} onChange={(e) => setViewingTime(e.target.value)} min="07:00" max="21:00" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="v-message">Message</Label>
              <Textarea id="v-message" rows={3} value={viewingMessage} onChange={(e) => setViewingMessage(e.target.value)} placeholder="Anything the agent should know? (optional)" />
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

      {/* Enquiry dialog */}
      <Dialog open={enquiryOpen} onOpenChange={setEnquiryOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send an enquiry</DialogTitle>
            <DialogDescription>Ask {info.name} about {info.propertyTitle}.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitEnquiry} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="e-name">Name *</Label>
              <Input id="e-name" value={enquiryName} onChange={(e) => setEnquiryName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="e-email">Email *</Label>
              <Input id="e-email" type="email" value={enquiryEmail} onChange={(e) => setEnquiryEmail(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="e-message">Message *</Label>
              <Textarea id="e-message" rows={4} value={enquiryMessage} onChange={(e) => setEnquiryMessage(e.target.value)} required minLength={10} />
            </div>
            <Button type="submit" className="w-full bg-bronze text-white hover:bg-bronze-dark" disabled={sending}>
              {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />} Send enquiry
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
                <Input id="r-name" value={reportName} onChange={(e) => setReportName(e.target.value)} placeholder="Optional" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="r-email">Email</Label>
                <Input id="r-email" type="email" value={reportEmail} onChange={(e) => setReportEmail(e.target.value)} placeholder="Optional" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="r-message">What is wrong with this listing? *</Label>
              <Textarea
                id="r-message"
                rows={4}
                value={reportMessage}
                onChange={(e) => setReportMessage(e.target.value)}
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
