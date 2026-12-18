/**
 * [INPUT]: depends on the shared RouteLoading placeholder
 * [OUTPUT]: provides the route-group Suspense fallback for client-side navigation
 * [POS]: route-group loading boundary; keeps the shared layout visible while the destination page renders on the server
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { RouteLoading } from "@/components/layout/route-loading";

export default function Loading() {
  return <RouteLoading />;
}
