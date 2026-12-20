"use client";

/**
 * file-download view: one chip per prepared file — name, facts (format · size · rows), the admin
 * note, and a Download button (a plain same-site link: the admin route checks the sign-in and
 * records the download itself). Narrow: the button goes under the name; 44 px on touch screens.
 */
import { Download, FileText, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/core/utils";
import type { BlockViewProps } from "@/lib/genui/types";
import { FILE_DOWNLOAD_TEXT, fileFacts, type FileDownloadProps } from "./spec";

export function View({ props, lang }: BlockViewProps<FileDownloadProps>) {
  const text = FILE_DOWNLOAD_TEXT[lang];
  return (
    <section aria-label={props.title ?? text.download} className={cn("@container flex w-full min-w-0 flex-col gap-2", !props.title && "max-sm:pt-10")}>
      {props.title && <p className="pr-9 text-xs font-medium max-sm:pr-12">{props.title}</p>}
      {props.files.map((file) => (
        <div key={file.href} className="flex flex-col gap-2 rounded-lg border bg-card p-3 @[420px]:flex-row @[420px]:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-bronze-50 text-bronze-dark">
              <FileText className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="break-all text-sm font-medium leading-snug">{file.name}</p>
              <p className="text-xs text-muted-foreground">{fileFacts(file, lang)}</p>
              {file.adminOnly && (
                <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                  <ShieldCheck className="size-3 shrink-0" aria-hidden /> {text.adminOnly}
                </p>
              )}
            </div>
          </div>
          <a
            href={file.href}
            download={file.name}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md bg-bronze px-3 text-xs font-medium text-white transition-colors hover:bg-bronze-dark max-sm:h-11"
          >
            <Download className="size-3.5" aria-hidden /> {text.download}
          </a>
        </div>
      ))}
    </section>
  );
}

export function Skeleton() {
  return <div aria-busy className="h-16 w-full animate-pulse rounded-lg border bg-muted/60" />;
}
