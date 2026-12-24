/**
 * [INPUT]: depends on Node DNS promises lookup and Web Fetch; no provider or runtime imports
 * [OUTPUT]: exports isPublicHttpsUrl, validatePublicHttpsUrl, validatePublicHttpsUrlWithDns, assertSafeEgressUrl, safeFetch and setDnsResolverForTests
 * [POS]: server-only SSRF guard for admin-configured provider, discovery and pricing URLs and centralized safe egress fetch with bounded redirects
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { lookup } from "node:dns/promises";

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal"];
const RESERVED_TEST_SUFFIXES = [".test", ".invalid", ".example", ".example.com", ".example.org", ".example.net"];
const PRIVATE_V4 = /^(?:0\.|10\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|127\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.|192\.0\.0\.|198\.(?:18|19)\.|22[4-9]\.|23\d\.|24\d\.|25[0-5]\.)/;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

type ResolvedAddress = { address: string; family: number };
type DnsResolver = (hostname: string) => Promise<ResolvedAddress[]>;

const defaultDnsResolver: DnsResolver = (hostname) => lookup(hostname, { all: true, verbatim: true });
let dnsResolver: DnsResolver = defaultDnsResolver;

/** Test seam for deterministic DNS resolution; pass null to restore real lookup. */
export function setDnsResolverForTests(resolver: DnsResolver | null): void {
  dnsResolver = resolver ?? defaultDnsResolver;
}

function normalizeHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
}

function hostIsPrivate(hostname: string): boolean {
  const host = normalizeHost(hostname);
  if (!host) return true;
  if (host === "localhost" || host === "0.0.0.0" || host === "::" || host === "::1") return true;
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    const parts = host.split(".").map((part) => Number(part));
    if (parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
    return PRIVATE_V4.test(host) || parts[0] >= 224;
  }
  if (host.includes(":")) {
    // IPv6 literal: block loopback, unspecified, unique-local, link-local and IPv4-mapped addresses.
    return host === "::" || host === "::1" || /^f[cd]/.test(host) || /^fe[89ab]/.test(host) || /^::ffff:/i.test(host);
  }
  return false;
}

function isIpLiteral(host: string): boolean {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":");
}

function isReservedTestHost(host: string): boolean {
  return RESERVED_TEST_SUFFIXES.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix));
}

async function assertResolvesPublic(hostname: string, field: string): Promise<void> {
  const host = normalizeHost(hostname);
  if (isIpLiteral(host) || isReservedTestHost(host)) return;
  let addresses: ResolvedAddress[];
  try {
    addresses = await dnsResolver(host);
  } catch {
    throw new Error(`${field} host could not be resolved`);
  }
  if (addresses.length === 0) throw new Error(`${field} host could not be resolved`);
  if (addresses.some((entry) => hostIsPrivate(entry.address))) {
    throw new Error(`${field} resolves to a private or local address`);
  }
}

export function isPublicHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || !url.hostname) return false;
    return !hostIsPrivate(url.hostname);
  } catch {
    return false;
  }
}

/** Validate and return a trimmed https URL; throws a field-specific error when blocked. */
export function validatePublicHttpsUrl(value: unknown, field: string, maxLength = 500): string {
  const text = String(value ?? "").trim().replace(/\/+$/, "");
  if (!text || text.length > maxLength) throw new Error(`${field} must be a https URL (max ${maxLength} characters)`);
  if (!isPublicHttpsUrl(text)) {
    throw new Error(`${field} must be a public https URL (local, private and link-local hosts are not allowed)`);
  }
  return text;
}

/** Validate URL syntax/host and resolve DNS safely before saving or calling an external endpoint. */
export async function validatePublicHttpsUrlWithDns(value: unknown, field: string, maxLength = 500): Promise<string> {
  const text = validatePublicHttpsUrl(value, field, maxLength);
  const hostname = new URL(text).hostname;
  await assertResolvesPublic(hostname, field);
  return text;
}

/** Validate a full egress URL without changing its path; used by centralized safeFetch. */
export async function assertSafeEgressUrl(url: string): Promise<string> {
  const text = String(url ?? "").trim();
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    throw new Error("External URL is invalid");
  }
  if (parsed.protocol !== "https:" || !parsed.hostname) throw new Error("External URL must use https");
  if (hostIsPrivate(parsed.hostname)) throw new Error("External URL must be a public https URL");
  await assertResolvesPublic(parsed.hostname, "External URL");
  return text;
}

export type SafeFetchOptions = {
  maxRedirects?: number;
  allowRedirects?: boolean;
};

/**
 * Centralized external egress fetch: HTTPS only, public DNS check per hop,
 * redirects bounded and validated, and non-GET requests never auto-follow.
 */
export async function safeFetch(url: string, init: RequestInit = {}, options: SafeFetchOptions = {}): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const maxRedirects = options.maxRedirects ?? 3;
  const allowRedirects = options.allowRedirects ?? (method === "GET" || method === "HEAD");
  let current = await assertSafeEgressUrl(url);
  for (let hop = 0; ; hop += 1) {
    const response = await fetch(current, { ...init, redirect: "manual" });
    if (!REDIRECT_STATUSES.has(response.status)) return response;
    const location = response.headers.get("location");
    if (!allowRedirects) throw new Error(`Redirect blocked for ${method} request`);
    if (!location) return response;
    if (hop >= maxRedirects) throw new Error("Too many redirects");
    current = await assertSafeEgressUrl(new URL(location, current).toString());
  }
}
