/**
 * "Save this search" on /properties (review issue 4): who sees what, the sign-in link back to the
 * search, the suggested name, and the server's duplicate message. Render tests only (no browser).
 */
import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { SessionProvider, type SessionState } from "@/lib/auth/client/use-session";
import { ApiError } from "@/lib/core/api-client";
import { searchHref } from "@/lib/property/client/saved-search-params";
import { describeSearch, storedFilters } from "@/app/(account)/account/saved-searches/_components/search-row";
import { SaveSearchButton, SEARCH_NAME_MAX, currentSearchUrl, loginToSaveHref, saveErrorText } from "@/app/(public)/properties/_components/save-search-button";

const session = (role: "USER" | "AGENT" | "ADMIN"): SessionState => ({
  data: { user: { id: "u1", name: "Aina", email: "aina@example.test", role } },
  status: "authenticated",
});
const signedOut: SessionState = { data: null, status: "unauthenticated" };
const render = (who: SessionState, values: Record<string, string | undefined>, areaName?: string) =>
  renderToString(
    <SessionProvider session={who}>
      <SaveSearchButton values={values} areaName={areaName} />
    </SessionProvider>,
  );

const search = { area: "cheras", type: "CONDOMINIUM", listingType: "SALE", maxPrice: "500000", sort: "price_asc" };

describe("Saved searches page reads old and new rows", () => {
  test("parking (new) and carParks (older rows) both give the car-park chip and the right link", () => {
    for (const query of ['{"area":"cheras","parking":2}', '{"area":"cheras","carParks":"2"}']) {
      const filters = storedFilters(query);
      expect(describeSearch(filters)).toContain("2+ car parks");
      expect(searchHref(filters)).toBe("/properties?area=cheras&parking=2");
    }
    // older rows kept prices as text: the chips still show them
    expect(describeSearch(storedFilters('{"maxPrice":"500000"}'))).toContain("Max RM 500k");
    expect(storedFilters("not json")).toEqual({});
  });
});

describe("Save this search button", () => {
  test("a member gets the button (dialog on press)", () => {
    const html = render(session("USER"), search, "Cheras");
    expect(html).toContain("Save this search");
    expect(html).not.toContain('disabled=""');
    expect(html).not.toContain("Log in");
  });

  test("agents and admins do not see it", () => {
    expect(render(session("AGENT"), search)).toBe("");
    expect(render(session("ADMIN"), search)).toBe("");
  });

  test("a visitor gets a sign-in link that comes back to this exact search", () => {
    const html = render(signedOut, search);
    expect(html).toContain("Log in to save this search");
    expect(html).toContain(`href="${loginToSaveHref(search).replace(/&/g, "&amp;")}"`);
    expect(currentSearchUrl(search)).toBe("/properties?area=cheras&type=CONDOMINIUM&listingType=SALE&maxPrice=500000&sort=price_asc");
    expect(loginToSaveHref(search)).toBe(`/login?callbackUrl=${encodeURIComponent("/properties?area=cheras&type=CONDOMINIUM&listingType=SALE&maxPrice=500000&sort=price_asc")}`);
  });

  test("without filters (only sort / view) it is disabled with a hint", () => {
    const html = render(session("USER"), { sort: "price_asc", view: "list" });
    expect(html).toContain('disabled=""');
    expect(html).toContain("Pick at least one filter to save this search");
  });

  test("the server's duplicate / limit sentence is shown as it is", () => {
    expect(saveErrorText(new ApiError('You already saved this search as "Cheras condos".', 409))).toBe('You already saved this search as "Cheras condos".');
    expect(saveErrorText(new Error("network"))).toBe("Could not save this search. Please try again.");
    expect(SEARCH_NAME_MAX).toBe(60);
  });
});
