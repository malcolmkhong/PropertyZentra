/**
 * file-download (GENUI-DESIGN.md §3.3, phase 3, admin): a file a tool prepared, as a download chip —
 * the system-logs CSV of logs_export (admin-only route, sign-in required, audited) and, on request,
 * the image media_upload saved. Links stay on this site; nothing is generated here (the tool gives
 * the path, the size and the row count). db_backup has no web path, so it has no block.
 * Pure: zod only, no React, no DB.
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { malaysiaIsoDate } from "@/lib/core/format";
import { defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";

const MAX_FILES = 5;

/** Same-site paths only ("/api/admin/logs?…", "/uploads/…"). */
const sitePath = z.string().max(500).regex(/^\/(?!\/)[^\s"'<>]*$/, "site path only");

const fileItem = z.object({
  href: sitePath,
  name: z.string().min(1).max(120),
  /** "CSV", "WEBP" … */
  format: z.string().min(1).max(10),
  sizeBytes: z.number().int().min(0).optional(),
  /** rows in the file (exports) */
  rows: z.number().int().min(0).optional(),
  /** pixel size (images) */
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  /** the download needs an admin sign-in and is recorded in the audit log */
  adminOnly: z.boolean().optional(),
});
export type FileItem = z.infer<typeof fileItem>;

const fileDownloadProps = z.object({
  files: z.array(fileItem).max(MAX_FILES),
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
});
export type FileDownloadProps = z.infer<typeof fileDownloadProps>;

const fileDownloadOptions = z.strictObject({
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
});
export type FileDownloadOptions = z.infer<typeof fileDownloadOptions>;

const withTitle = (options: FileDownloadOptions) => (options.title ? { title: options.title } : {});

/**
 * The file name the logs route sends (Content-Disposition of /api/admin/logs): "system-logs-<date>.csv"
 * with the Malaysia date of the export the link carries (`date=YYYY-MM-DD`), else Malaysia today.
 */
export function systemLogsFileName(date: string | null, now: Date = new Date()): string {
  const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : malaysiaIsoDate(now);
  return `system-logs-${day}.csv`;
}

/** logs_export: the admin CSV route the tool prepared; the row count is the one its summary states. */
function presentLogsExport(input: PresentInput, options: FileDownloadOptions): PresentResult<FileDownloadProps> {
  const link = input.result?.link;
  const href = sitePath.safeParse(link);
  if (!href.success) return null;
  const query = new URLSearchParams(href.data.split("?")[1] ?? "");
  const counted = /^(\d[\d,]*) log row/.exec(input.result?.summary ?? "");
  const file = fileItem.safeParse({
    href: href.data,
    name: systemLogsFileName(query.get("date")),
    format: "CSV",
    ...(counted ? { rows: Number(counted[1].replace(/,/g, "")) } : {}),
    adminOnly: true,
  });
  return file.success ? { props: { files: [file.data], ...withTitle(options) } } : null;
}

/** media_upload: the WebP the tool saved under R2 and exposed at /api/media. */
function presentUpload(input: PresentInput, options: FileDownloadOptions): PresentResult<FileDownloadProps> {
  const item = (input.result?.data as { kind?: string; item?: { url?: unknown; bytes?: unknown; width?: unknown; height?: unknown } } | undefined)?.item;
  if (typeof item?.url !== "string") return null;
  const name = item.url.split("/").pop() ?? item.url;
  const file = fileItem.safeParse({
    href: item.url,
    name,
    format: (name.split(".").pop() ?? "file").toUpperCase().slice(0, 10),
    ...(typeof item.bytes === "number" ? { sizeBytes: item.bytes } : {}),
    ...(typeof item.width === "number" && typeof item.height === "number" ? { width: item.width, height: item.height } : {}),
  });
  return file.success ? { props: { files: [file.data], ...withTitle(options) } } : null;
}

export const FILE_DOWNLOAD_TEXT: Record<ChatLanguage, { download: string; rows: string; adminOnly: string; files: string }> = {
  en: { download: "Download", rows: "{n} rows", adminOnly: "Admin sign-in required · recorded in the audit log", files: "{n} file(s)" },
  zh: { download: "下载", rows: "{n} 行", adminOnly: "需管理员登录 · 下载会记录在审计日志中", files: "{n} 个文件" },
  ms: { download: "Muat turun", rows: "{n} baris", adminOnly: "Perlu log masuk admin · direkod dalam log audit", files: "{n} fail" },
};

/** "12.4 KB" — display only (the byte count is the tool's). */
export function fileSizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** One line per file: format · size · rows · pixel size. */
export function fileFacts(file: FileItem, lang: ChatLanguage): string {
  return [
    file.format,
    ...(file.sizeBytes !== undefined ? [fileSizeText(file.sizeBytes)] : []),
    ...(file.rows !== undefined ? [fillText(FILE_DOWNLOAD_TEXT[lang].rows, { n: file.rows.toLocaleString("en-MY") })] : []),
    ...(file.width && file.height ? [`${file.width}×${file.height}`] : []),
  ].join(" · ");
}

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

export const fileDownloadSpec = defineComponent<FileDownloadProps, FileDownloadOptions>({
  id: "file-download",
  version: 1,
  title: { en: "Download", zh: "下载", ms: "Muat turun" },
  whenToUse: "A download chip for a file a tool prepared: the system-logs CSV (logs_export) or a saved upload (media_upload).",
  props: fileDownloadProps,
  options: fileDownloadOptions,
  roles: ["ADMIN"],
  sources: [
    { tool: "logs_export", default: true, roles: ["ADMIN"], present: presentLogsExport },
    { tool: "media_upload", roles: ["ADMIN"], present: presentUpload },
  ],
  actions: { download: { kind: "navigate" } },
  variants: {
    narrow: "one full-width chip per file: name, facts below, a 44 px download button",
    regular: "chip with name and facts on one line, download button on the right",
    wide: "same chip, wider (Expand adds nothing new)",
  },
  limits: { maxItems: MAX_FILES, maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback(props, lang) {
    const text = FILE_DOWNLOAD_TEXT[lang];
    const head = `${props.title ? `${props.title}: ` : ""}${fillText(text.files, { n: props.files.length })}`;
    return [head, ...props.files.map((file) => `- ${file.name} (${fileFacts(file, lang)}): ${file.href}${file.adminOnly ? ` — ${text.adminOnly}` : ""}`)].join("\n");
  },
  replay(props) {
    return clip(`download ${props.files.map((file) => `${file.name} (${fileFacts(file, "en")})`).join(", ")}`, GENUI_LIMITS.replayMaxChars);
  },
});
