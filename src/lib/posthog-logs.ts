import { BatchLogRecordProcessor, LoggerProvider } from "@opentelemetry/sdk-logs";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { SeverityNumber, type Logger } from "@opentelemetry/api-logs";
import { resourceFromAttributes } from "@opentelemetry/resources";

/**
 * Dedicated PostHog log exporter (OTLP over HTTP). Server-only: import it from Node.js code
 * (route handlers, server modules, instrumentation register()), never from client components.
 *
 * Only lines emitted through `postHogLog` are exported. The app's existing console/logger output is
 * not routed here. To export more, call `postHogLog` where those lines are written.
 */

const SERVICE_NAME = "propertyzentra";

let loggerProvider: LoggerProvider | null = null;
let logger: Logger | null = null;
let hasWarnedMissingConfig = false;

function warnMissing(name: string): void {
  if (hasWarnedMissingConfig || process.env.NODE_ENV === "production") return;
  hasWarnedMissingConfig = true;
  console.warn(
    `${name} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${name} is configured`,
  );
}

function getLogger(): Logger | null {
  if (logger) return logger;

  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim().replace(/\/+$/, "");
  if (!token) return warnMissing("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN"), null;
  if (!host) return warnMissing("NEXT_PUBLIC_POSTHOG_HOST"), null;

  try {
    // Logger comes from the provider we construct (not the global `logs` API), so it never depends on
    // the global being registered or on matching OpenTelemetry package versions.
    loggerProvider = new LoggerProvider({
      resource: resourceFromAttributes({
        "service.name": SERVICE_NAME,
        "deployment.environment": process.env.NODE_ENV ?? "development",
      }),
      processors: [
        new BatchLogRecordProcessor(
          new OTLPLogExporter({
            url: `${host}/i/v1/logs`,
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          }),
        ),
      ],
    });
    logger = loggerProvider.getLogger(SERVICE_NAME);
    return logger;
  } catch {
    return null;
  }
}

type LogLevel = "info" | "warn" | "error";

const SEVERITY: Record<LogLevel, SeverityNumber> = {
  info: SeverityNumber.INFO,
  warn: SeverityNumber.WARN,
  error: SeverityNumber.ERROR,
};

/**
 * Emits one structured log line to PostHog Logs and returns immediately (batched in the background).
 * Never throws. Do not pass secrets, request bodies or user data in `attributes`.
 */
export function postHogLog(
  level: LogLevel,
  body: string,
  attributes?: Record<string, string | number | boolean>,
): void {
  try {
    getLogger()?.emit({
      body,
      severityNumber: SEVERITY[level],
      severityText: level.toUpperCase(),
      attributes,
    });
  } catch {
    // Logging must never affect the app's own work.
  }
}

/** Flushes and closes the exporter with a bounded wait. Call only at shutdown. */
export async function shutdownPostHogLogs(timeoutMs = 3000): Promise<void> {
  if (!loggerProvider) return;
  try {
    await Promise.race([loggerProvider.shutdown(), new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))]);
  } catch {
    // Ignore delivery failures at shutdown.
  }
}
