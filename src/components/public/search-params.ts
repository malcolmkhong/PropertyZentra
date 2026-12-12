/** `searchParams` of a public listing page (Next.js gives repeated keys as arrays). */
export type PageSearchParams = Record<string, string | string[] | undefined>;

/** First value of a URL search param, or "" when it is missing. */
export function searchParamValue(params: PageSearchParams, key: string): string {
  const value = params[key];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}
