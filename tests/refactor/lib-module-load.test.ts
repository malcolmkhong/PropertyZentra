/// <reference types="bun-types" />
/**
 * Module-load smoke test for the refactored lib folders.
 * Catches missing exports, wrong import paths, circular-import failures and
 * client/server boundary mistakes without exercising business logic.
 */
import { describe, expect, test } from "bun:test";

const MODULES = [
  "@/lib/core/api-client", "@/lib/core/audit", "@/lib/core/db", "@/lib/core/format",
  "@/lib/core/pagination", "@/lib/core/status-badges", "@/lib/core/utils",
  "@/lib/auth/permissions", "@/lib/auth/server/auth", "@/lib/auth/server/auth-google",
  "@/lib/auth/server/session", "@/lib/auth/server/user-accounts", "@/lib/auth/client/use-signout",
  "@/lib/settings/default-settings", "@/lib/settings/settings-validation",
  "@/lib/property/client/property-filters", "@/lib/property/client/saved-search-params",
  "@/lib/property/server/listing-fields", "@/lib/appointments/appointment-rules",
  "@/lib/payments/credits", "@/lib/payments/payments", "@/lib/notifications/notify",
  "@/lib/media/media", "@/lib/media/media-rules", "@/lib/media/webp-client",
  "@/lib/map/map-providers", "@/lib/chat/chat-i18n", "@/lib/approvals/approvals",
  "@/lib/ai/prompts",
];

describe("lib module load after folder refactor", () => {
  for (const spec of MODULES) {
    test(`imports ${spec}`, async () => {
      const mod = await import(spec);
      expect(mod).toBeObject();
    });
  }
});
