/**
 * [INPUT]: depends on contact form API, UI primitives, toast and the client analytics gateway
 * [OUTPUT]: exports ContactForm with validation, submission and consent-gated topic-only analytics event
 * [POS]: public contact page client island; sends messages without putting contact details in analytics
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useState } from "react";
import {
  BadgeCheck,
  CheckCircle2,
  Loader2,
  Mail,
  MessageSquare,
  Send,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { captureClientEvent } from "@/lib/analytics/client";
import { toast } from "sonner";

const TOPICS = [
  "General enquiry",
  "Buying guidance",
  "Selling & listing",
  "Data corrections",
  "Partnerships",
] as const;

type Topic = (typeof TOPICS)[number];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MESSAGE_MAX = 2000;

export function ContactForm({ agentName, agentId }: { agentName?: string; agentId?: string }) {
  const agentPrefill = agentName
    ? `Hi ${agentName}, I found your agent profile on PropertyZentra and would like to get in touch about `
    : "";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [topic, setTopic] = useState<Topic>("General enquiry");
  const [message, setMessage] = useState(agentPrefill);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const validate = (): string | null => {
    if (name.trim().length < 2) return "Please enter your name (at least 2 characters).";
    if (!EMAIL_RE.test(email.trim())) return "Please enter a valid email address.";
    if (message.trim().length < 10) return "Please write a message of at least 10 characters.";
    return null;
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const error = validate();
    if (error) {
      toast.error(error);
      return;
    }

    setSending(true);
    try {
      const res = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: agentId ? "AGENT_CONTACT" : "GENERAL",
          ...(agentId ? { agentId } : {}),
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          message: `[${topic}] ${message.trim()}`,
        }),
      });
      const data = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;

      if (!res.ok) {
        toast.error(data?.error || "Something went wrong. Please try again.");
        return;
      }

      void captureClientEvent("contact_form_submitted", { topic, is_agent_contact: Boolean(agentId) });
      toast.success("Message sent — the team will get back to you within one business day.");
      setSent(true);
      setName("");
      setEmail("");
      setPhone("");
      setTopic("General enquiry");
      setMessage("");
    } catch {
      toast.error("Network error. Please check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed bg-bronze-50 px-6 py-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-bronze-100">
          <CheckCircle2 className="h-6 w-6 text-bronze-dark" aria-hidden="true" />
        </div>
        <h3 className="mt-4 font-serif text-base font-semibold text-foreground">Message received</h3>
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
          Thank you for reaching out. Our team aims to respond within one business day. A copy of your enquiry has
          been recorded with reference to this conversation.
        </p>
        <Button variant="outline" className="mt-5 min-h-11 sm:min-h-9" onClick={() => setSent(false)}>
          Send another message
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {agentName && (
        <div className="flex items-center gap-2 rounded-lg border border-bronze/30 bg-bronze-50 px-3 py-2.5 text-[13px] text-bronze-dark">
          <BadgeCheck className="size-4 shrink-0" aria-hidden="true" />
          <span>
            Contacting agent <strong className="font-semibold">{agentName}</strong> — your enquiry is routed through the PropertyZentra team.
          </span>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contact-name">
            Name <span className="text-destructive" aria-hidden="true">*</span>
          </Label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              id="contact-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your full name"
              autoComplete="name"
              required
              className="min-h-11 pl-9 sm:min-h-10"
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="contact-email">
            Email <span className="text-destructive" aria-hidden="true">*</span>
          </Label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              id="contact-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
              className="min-h-11 pl-9 sm:min-h-10"
            />
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contact-phone">
            Phone <span className="text-xs font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id="contact-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+60 12-345 6789"
            autoComplete="tel"
            className="min-h-11 sm:min-h-10"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="contact-topic">Topic</Label>
          <Select value={topic} onValueChange={(v) => setTopic(v as Topic)}>
            <SelectTrigger id="contact-topic" className="min-h-11 w-full sm:min-h-10">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TOPICS.map((topicOption) => (
                <SelectItem key={topicOption} value={topicOption}>
                  {topicOption}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="contact-message" className="flex items-center justify-between">
          <span>
            Message <span className="text-destructive" aria-hidden="true">*</span>
          </span>
          <span className="text-xs font-normal text-muted-foreground tabular-nums">
            {message.length}/{MESSAGE_MAX}
          </span>
        </Label>
        <div className="relative">
          <MessageSquare className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <Textarea
            id="contact-message"
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, MESSAGE_MAX))}
            placeholder="Tell us what you need — a listing question, data correction, partnership idea..."
            rows={6}
            required
            className="min-h-11 resize-y pl-9"
          />
        </div>
        {message.trim().length > 0 && message.trim().length < 10 && (
          <p className="text-xs text-destructive">Message must be at least 10 characters.</p>
        )}
      </div>

      <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed text-muted-foreground">
          By submitting you agree to PropertyZentra contacting you about this enquiry. We collect only what this form asks
          for.
        </p>
        <Button type="submit" disabled={sending} className="min-h-11 shrink-0 sm:min-h-10">
          {sending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Sending...
            </>
          ) : (
            <>
              <Send className="h-4 w-4" aria-hidden="true" />
              Send message
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
