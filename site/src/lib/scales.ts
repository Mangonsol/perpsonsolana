// Fixed color scales from the handoff. The market map sits on a dark inset in every theme,
// so these do not change with the theme.

export const MAP_BG = "#0F0907";
export const MAP_TEXT = "#F7F5F1";
export const MAP_MUTED = "#A2968C";

/** Diverging tile scale, red → neutral → green. */
export const DIVERGING = ["#9A2F33", "#6E2629", "#45201F", "#2B2320", "#1F3B2C", "#245A3C", "#2B7D50"] as const;
/** Orange day-grid scale (log). */
export const ORANGE_SEQ = ["#2A1D19", "#45251A", "#6B2F1A", "#97401C", "#C74F21", "#FA5F29"] as const;
export const SPIKE = "#ECAA0B";

export type ColorBy = "change" | "funding";
export const THRESHOLDS: Record<ColorBy, [number, number, number]> = { change: [1, 3, 6], funding: [0.0005, 0.002, 0.004] };
export const LEGEND: Record<ColorBy, { lo: string; hi: string }> = {
  change: { lo: "≤ −6%", hi: "≥ +6%" },
  funding: { lo: "≤ −0.004%", hi: "≥ +0.004%" },
};

export function divergingBin(v: number, th: [number, number, number]): number {
  if (v <= -th[2]) return 0;
  if (v <= -th[1]) return 1;
  if (v <= -th[0]) return 2;
  if (v < th[0]) return 3;
  if (v < th[1]) return 4;
  if (v < th[2]) return 5;
  return 6;
}
