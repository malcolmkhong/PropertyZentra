/**
 * [INPUT]: depends on Node crypto and server env PROVIDER_KEY_ENCRYPTION_SECRET
 * [OUTPUT]: exports encryptProviderSecret, decryptProviderSecret, isEncryptedProviderSecret, maskProviderSecret
 * [POS]: server-only AES-256-GCM box for provider credentials; shared by provider config and custom providers; caches the derived key per secret so AI steps never block the event loop with repeated scrypt
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

const PREFIX = "enc:v1:";
const KEY_SALT = "propertyzentra-provider-key-v1";

let cachedSecret = "";
let cachedKey: Buffer | null = null;

function requireKey(): Buffer {
  const secret = (process.env.PROVIDER_KEY_ENCRYPTION_SECRET ?? "").trim();
  if (secret.length < 16) throw new Error("PROVIDER_KEY_ENCRYPTION_SECRET must be at least 16 characters");
  if (cachedKey && cachedSecret === secret) return cachedKey;
  cachedKey = scryptSync(secret, KEY_SALT, 32);
  cachedSecret = secret;
  return cachedKey;
}

export function isEncryptedProviderSecret(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(PREFIX);
}

export function encryptProviderSecret(plain: string): string {
  const value = plain.trim();
  if (!value) return "";
  if (isEncryptedProviderSecret(value)) return value;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", requireKey(), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}.${tag.toString("base64")}.${data.toString("base64")}`;
}

export function decryptProviderSecret(stored: string | null | undefined): string {
  const value = (stored ?? "").trim();
  if (!value) return "";
  if (!isEncryptedProviderSecret(value)) return value; // legacy plaintext until next save
  const parts = value.slice(PREFIX.length).split(".");
  if (parts.length !== 3) throw new Error("Provider secret is malformed");
  const [iv, tag, data] = parts.map((part) => Buffer.from(part, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", requireKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export function maskProviderSecret(secret: string): string {
  const value = secret.trim();
  if (!value) return "";
  if (value.length <= 8) return "••••";
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}
