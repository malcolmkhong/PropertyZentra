"use client";

import dynamic from "next/dynamic";

const skeleton = (h: number) => () => (
  <div className="w-full animate-pulse rounded-lg bg-muted" style={{ height: h }} aria-hidden="true" />
);

/**
 * Client-side lazy wrappers so recharts islands are only loaded in the browser
 * (ssr:false) with skeleton placeholders while the chunk downloads.
 */
export const NationalTrendChart = dynamic(() => import("./national-trend-chart"), {
  ssr: false,
  loading: skeleton(520),
});

export const StatePsfChart = dynamic(() => import("./state-psf-chart"), {
  ssr: false,
  loading: skeleton(230),
});

export const TopAreasChart = dynamic(() => import("./top-areas-chart"), {
  ssr: false,
  loading: skeleton(340),
});
