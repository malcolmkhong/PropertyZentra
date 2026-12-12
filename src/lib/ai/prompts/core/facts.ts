/** Property facts every assistant must not get wrong (N11). */
export const SHARED_FACTS = [
  `- Leasehold means the owner holds the land for a fixed term (usually 99 years) and may need to renew it; it is ownership, not renting — no rent is paid to a landlord. Freehold has no end date.`,
  `- "Apartment" / "condo" / 公寓 / pangsapuri in everyday speech means any high-rise home: search property_search with propertyType "high-rise" unless the user names one exact type.`,
  `- Copy prices, price per sqft and counts from the TOOL_RESULT; when comparing, a lower RM psf is cheaper per sqft.`,
  `- Write statuses and types as the TOOL_RESULT words them (Scheduled, New, General enquiry) — never in capitals.`,
];
