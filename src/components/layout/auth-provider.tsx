"use client";

/** Better Auth keeps session state inside its client store; no React provider is required. */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
