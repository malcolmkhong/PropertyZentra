/**
 * file-download: presenters on executor output (logs_export captured on a DB copy; media_upload in
 * the executor's return shape — it downloads and writes /uploads, so it is not run here), link
 * safety, texts, view.
 */
import { describe, expect, test } from "bun:test";
import { fileDownloadSpec, fileSizeText, systemLogsFileName, type FileDownloadProps } from "@/components/genui/blocks/file-download/spec";
import { Skeleton, View } from "@/components/genui/blocks/file-download/view";
import { GENUI_LIMITS } from "@/lib/genui/types";
import { fixtureInput, presentFixture, renderSkeleton, renderView, testBlock } from "./fixtures/load";

const present = (name: string, over: Record<string, unknown> = {}) => presentFixture<FileDownloadProps>(fileDownloadSpec, { ...fixtureInput(name), ...over });

describe("file-download presenters", () => {
  test("logs_export: the admin CSV route, its row count, admin-only", () => {
    const input = fixtureInput("logs_export");
    const [file] = present("logs_export")!.props.files;
    expect(file.href).toBe(input.result!.link!);
    // the name the route sends: Content-Disposition "system-logs-<Malaysia date of the export>.csv"
    expect(file).toMatchObject({ name: "system-logs-2026-12-07.csv", format: "CSV", adminOnly: true });
    expect(input.result!.summary).toStartWith(`${file.rows} log row`);
    expect(present("logs_export.all")!.props.files[0].name).toBe("system-logs-2026-12-07.csv");
  });

  test("a link without its export date is named by today's Malaysia date (the route's own fallback)", () => {
    expect(systemLogsFileName(null, new Date("2026-12-07T17:30:00Z"))).toBe("system-logs-2026-12-08.csv");
    expect(systemLogsFileName("2026-12-01")).toBe("system-logs-2026-12-01.csv");
    expect(systemLogsFileName("12/01/2026", new Date("2026-12-07T01:00:00Z"))).toBe("system-logs-2026-12-07.csv");
  });

  test("media_upload: the saved WebP with its size and pixels (on request; the gallery is the default)", () => {
    const [file] = present("media_upload")!.props.files;
    expect(file).toMatchObject({ href: "/uploads/ai-klcc-skyline-1796650000000.webp", format: "WEBP", sizeBytes: 291430, width: 1920, height: 1080 });
    expect(fileDownloadSpec.sources.find((source) => source.tool === "media_upload")?.default).toBeUndefined();
  });

  test("only same-site links: other links or no link → no block", () => {
    for (const link of ["https://evil.example/x.csv", "//evil.example/x", "javascript:alert(1)", undefined]) {
      expect(present("logs_export", { result: { summary: "1 log row(s)", link } })).toBeNull();
    }
  });

  test("admin only", () => {
    expect(fileDownloadSpec.roles).toEqual(["ADMIN"]);
  });
});

describe("file-download texts and view", () => {
  const props = present("logs_export")!.props;

  test("fallback in en / zh / ms has the link; replay within budget; sizes", () => {
    for (const lang of ["en", "zh", "ms"] as const) expect(fileDownloadSpec.fallback(props, lang)).toContain(props.files[0].href);
    expect(fileDownloadSpec.replay(props, null).length).toBeLessThanOrEqual(GENUI_LIMITS.replayMaxChars);
    expect([fileSizeText(512), fileSizeText(291430), fileSizeText(5 * 1024 * 1024)]).toEqual(["512 B", "284.6 KB", "5.0 MB"]);
  });

  test("a download link with the file name; skeleton", () => {
    const html = renderView(View, testBlock(fileDownloadSpec, props), { role: "ADMIN" });
    expect(html).toContain(`download="${props.files[0].name}"`);
    expect(html).toContain("Admin sign-in required");
    expect(renderSkeleton(Skeleton, {})).toContain("animate-pulse");
  });
});
