"use client";

import { useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

/**
 * Share row: copy link + WhatsApp share. Pure client island.
 */
export function ShareButtons({ title, className }: { title: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast.success("Link copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy the link. Please copy it from the address bar.");
    }
  };

  const shareWhatsApp = () => {
    const url = window.location.href;
    const text = encodeURIComponent(`${title} — ${url}`);
    window.open(`https://wa.me/?text=${text}`, "_blank", "noopener,noreferrer");
  };

  return (
    <div className={className}>
      <p className="mb-2.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Share</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={copyLink} className="min-h-11 sm:min-h-9">
          {copied ? <Check className="h-4 w-4 text-emerald-700" /> : <Copy className="h-4 w-4" />}
          Copy link
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={shareWhatsApp} className="min-h-11 sm:min-h-9">
          <MessageCircle className="h-4 w-4 text-emerald-700" />
          WhatsApp
        </Button>
      </div>
    </div>
  );
}
