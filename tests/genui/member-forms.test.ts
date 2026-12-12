/**
 * Member write forms (viewing_request_create L6, enquiry_create K6): the action-form field catalog,
 * the shared ToolForm (date-time window, counters) and listing-cards' inline "Book a viewing" /
 * "Enquire" (propose, agents / admins open the listing page).
 */
import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { actionFormSpec, fieldValueFor, missingField, submitArgs, formValues, type ActionFormProps } from "@/components/genui/blocks/action-form/spec";
import { FORM_TOOLS, dateTimeWindow, malaysiaInputValue, type FormField } from "@/components/genui/blocks/action-form/fields";
import { ToolForm } from "@/components/genui/blocks/action-form/form";
import { View as ActionFormView } from "@/components/genui/blocks/action-form/view";
import { listingCardsSpec, type ListingCardsProps } from "@/components/genui/blocks/listing-cards/spec";
import { View as ListingView } from "@/components/genui/blocks/listing-cards/view";
import { toolByName } from "@/lib/ai/tools/catalog";
import { fixtureInput, presentFixture, renderView, testBlock } from "./fixtures/load";

const viewingFields = FORM_TOOLS.viewing_request_create.fields as readonly FormField[];
const enquiryFields = FORM_TOOLS.enquiry_create.fields as readonly FormField[];
const field = (fields: readonly FormField[], name: string) => fields.find((one) => one.name === name)!;

describe("field catalog of the member tools", () => {
  test("viewing request: hidden listing, preferredAt picker limited to 120 days, optional note", () => {
    expect(toolByName("viewing_request_create")!.roles).toEqual(["USER"]);
    expect(field(viewingFields, "listing")).toMatchObject({ type: "hidden", required: true });
    expect(field(viewingFields, "preferredAt")).toMatchObject({ type: "datetime", required: true, daysAhead: 120 });
    expect(field(viewingFields, "note")).toMatchObject({ type: "textarea", maxLength: 1000 });
    expect(field(viewingFields, "note").required).toBeUndefined();
  });

  test("enquiry: hidden listing, message 10–5000, optional phone", () => {
    expect(field(enquiryFields, "message")).toMatchObject({ type: "textarea", required: true, minLength: 10, maxLength: 5000 });
    expect(field(enquiryFields, "phone")).toMatchObject({ type: "tel", maxLength: 40 });
    expect(field(enquiryFields, "phone").required).toBeUndefined();
    for (const one of [...viewingFields, ...enquiryFields]) for (const lang of ["en", "zh", "ms"] as const) expect(one.label[lang].trim()).not.toBe("");
  });

  test("the date-time window is Malaysia time: from the next minute to 120 days ahead", () => {
    const now = Date.UTC(2026, 11, 7, 13, 52, 10); // 21:52 in Kuala Lumpur
    expect(malaysiaInputValue(now)).toBe("2026-12-07T21:52");
    expect(dateTimeWindow(field(viewingFields, "preferredAt"), now)).toEqual({ min: "2026-12-07T21:53", max: "2027-04-06T21:52" });
    expect(dateTimeWindow(field(viewingFields, "note"), now)).toBeNull();
    expect(dateTimeWindow(FORM_TOOLS.appointment_create.fields[1] as FormField, now)).toBeNull();
  });

  test("values: date-times in the picker's form, the message minimum gates the submit", () => {
    const at = field(viewingFields, "preferredAt");
    expect(fieldValueFor(at, "2026-12-10 15:00")).toBe("2026-12-10T15:00");
    expect(fieldValueFor(at, "2026-12-10T15:00:00")).toBe("2026-12-10T15:00");
    expect(fieldValueFor(at, "next Tuesday")).toBeUndefined();
    expect(submitArgs("viewing_request_create", { listing: "a-slug", preferredAt: "2026-12-10T15:00" })).toEqual({ listing: "a-slug", preferredAt: "2026-12-10T15:00" });
    expect(submitArgs("viewing_request_create", { listing: "a-slug" })).toBeNull();
    expect(submitArgs("enquiry_create", { listing: "a-slug", message: "Too short" })).toBeNull();
    expect(missingField("enquiry_create", formValues("enquiry_create", { listing: "a-slug", message: "Too short" }))).toMatchObject({ reason: "tooShort" });
    expect(submitArgs("enquiry_create", { listing: "a-slug", message: "Is it still available?", phone: "" })).toEqual({ listing: "a-slug", message: "Is it still available?" });
  });

  test("ui_show prepares them for members only", () => {
    const input = { ...fixtureInput("ui_show.action-form"), role: "USER" as const };
    const out = presentFixture<ActionFormProps>(actionFormSpec, input, { tool: "viewing_request_create", values: { listing: "a-slug", preferredAt: "2026-12-10 15:00", colour: "red" } })!;
    expect(out.props.values).toEqual({ listing: "a-slug", preferredAt: "2026-12-10T15:00" });
    expect(presentFixture<ActionFormProps>(actionFormSpec, { ...input, role: "AGENT" }, { tool: "enquiry_create" })).toBeNull();
    expect(actionFormSpec.whenToUse).toContain("viewing_*");
  });
});

describe("ToolForm (shared by action-form and listing-cards)", () => {
  const render = (props: Partial<Parameters<typeof ToolForm>[0]> & Pick<Parameters<typeof ToolForm>[0], "tool">) =>
    renderToString(createElement(ToolForm, { initial: {}, lang: "en", onSubmit: async () => ({ ok: true as const }), ...props }));

  test("viewing request: a datetime-local picker with the window, note counter, no listing input", () => {
    const html = render({ tool: "viewing_request_create", initial: { listing: "a-slug" } });
    expect(html).toContain('type="datetime-local"');
    expect(html).toMatch(/min="\d{4}-\d{2}-\d{2}T\d{2}:\d{2}"/);
    expect(html).toMatch(/max="\d{4}-\d{2}-\d{2}T\d{2}:\d{2}"/);
    expect(html).toContain("0<!-- --> / <!-- -->1000");
    expect(html).not.toContain('name="listing"');
    expect(html).toContain("Review change");
  });

  test("enquiry: message counter with its minimum, optional phone, zh / ms labels, Cancel in compact mode", () => {
    const html = render({ tool: "enquiry_create", initial: { listing: "a-slug" }, compact: true, onCancel: () => {}, cancelLabel: "Cancel", title: "Enquire" });
    expect(html).toContain("at least 10");
    expect(html).toContain("/ <!-- -->5000");
    expect(html).toContain('type="tel"');
    expect(html).toContain('minLength="10"');
    expect(html).toContain("Cancel");
    expect(render({ tool: "enquiry_create", lang: "zh" })).toContain("您想问经纪人的问题");
    expect(render({ tool: "viewing_request_create", lang: "ms" })).toContain("Tarikh dan masa pilihan");
  });

  test("the action-form block draws the same form", () => {
    const props: ActionFormProps = { tool: "enquiry_create", values: { listing: "a-slug", message: "Is the unit still available?" } };
    const html = renderView(ActionFormView, testBlock(actionFormSpec, props));
    expect(html).toContain("Enquire about the listing");
    expect(html).toContain("Is the unit still available?");
    expect(html).toContain("28<!-- --> / <!-- -->5000");
  });
});

describe("listing-cards: member forms on the card", () => {
  const search = presentFixture<ListingCardsProps>(listingCardsSpec, fixtureInput("property_search"))!.props;

  test("spec: Book a viewing / Enquire propose the member tools", () => {
    expect(listingCardsSpec.actions.bookViewing).toEqual({ kind: "propose", tool: "viewing_request_create" });
    expect(listingCardsSpec.actions.enquire).toEqual({ kind: "propose", tool: "enquiry_create" });
    expect(listingCardsSpec.actions.open).toEqual({ kind: "navigate" });
  });

  test("members get the toggles (form closed until pressed); agents and admins open the listing in a new tab", () => {
    const member = renderView(ListingView, testBlock(listingCardsSpec, search));
    expect(member).toContain('aria-expanded="false"');
    expect(member).toContain("Book a viewing");
    expect(member).not.toContain("datetime-local");
    for (const role of ["AGENT", "ADMIN"] as const) {
      const html = renderView(ListingView, testBlock(listingCardsSpec, search), { role });
      expect(html).not.toContain("Book a viewing");
      expect(html).not.toContain("Enquire");
      expect(html).toContain("Open listing");
      expect(html).toContain(`href="/property/${search.items[0].slug}" target="_blank" rel="noopener noreferrer"`);
    }
  });

  test("a card whose request was prepared shows the card's status, not the buttons", () => {
    const html = renderView(ListingView, testBlock(listingCardsSpec, search), { state: { proposed: { [search.items[0].slug]: "ap1" }, submitted: "ap1" } });
    expect(html).toContain("Prepared — confirm it on the card in this chat.");
    expect(html).not.toContain("Sent for review");
  });
});
