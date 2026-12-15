import { layout } from "../lib/treemap";
import { DIVERGING, MAP_BG, divergingBin } from "../lib/scales";
import { VenueLogo } from "./ui";

const NO_DATA = "#3A302C";

export interface TileItem {
  key: string;
  sym: string;
  v: number;
  /** Value used for the color (24h change or funding). */
  /** null = not published: drawn in a neutral no-data color. */
  colorValue: number | null;
  sub: string;
  aria: string;
}
export interface TileGroup { id?: string; name: string; v: number; volLabel: string; items: TileItem[] }

/** Sizing rules per screen, copied from each design board. */
export interface MapSpec {
  W: number; H: number;
  inset: number; tilePad: number; groupLabel: { minW: number; minH: number; band: number; offset: number; fontSize: number };
  label: { minW: number; minH: number }; sub: { minW: number; minH: number };
  fs: { min: number; max: number; wDiv: number; hDiv: number };
  sfs: { min: number; max: number; k: number };
  r: { min: number; max: number; k: number };
  pad: { min: number; max: number; k: number };
  padT?: { min: number; max: number; k: number };
  subGap: number;
}

const clampR = (v: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(hi, v)));

export const SPEC_OVERVIEW: MapSpec = {
  W: 1000, H: 560, inset: 3, tilePad: 2, groupLabel: { minW: 120, minH: 80, band: 26, offset: 8, fontSize: 12 },
  label: { minW: 46, minH: 30 }, sub: { minW: 74, minH: 58 }, fs: { min: 11, max: 40, wDiv: 3.6, hDiv: 2.4 },
  sfs: { min: 11, max: 15, k: 0.42 }, r: { min: 5, max: 18, k: 0.09 }, pad: { min: 7, max: 16, k: 0.08 }, padT: { min: 6, max: 14, k: 0.07 }, subGap: 4,
};
export const SPEC_MOBILE: MapSpec = {
  W: 340, H: 440, inset: 2, tilePad: 1.5, groupLabel: { minW: 90, minH: 50, band: 22, offset: 6, fontSize: 11 },
  label: { minW: 34, minH: 24 }, sub: { minW: 54, minH: 48 }, fs: { min: 11, max: 28, wDiv: 3.4, hDiv: 2.4 },
  sfs: { min: 11, max: 11, k: 0 }, r: { min: 4, max: 14, k: 0.1 }, pad: { min: 6, max: 12, k: 0.08 }, subGap: 5,
};
export const SPEC_HEATMAPS: MapSpec = {
  W: 1000, H: 500, inset: 3, tilePad: 2, groupLabel: { minW: 110, minH: 70, band: 26, offset: 8, fontSize: 12 },
  label: { minW: 40, minH: 26 }, sub: { minW: 70, minH: 54 }, fs: { min: 11, max: 46, wDiv: 3.6, hDiv: 2.4 },
  sfs: { min: 11, max: 16, k: 0.42 }, r: { min: 5, max: 20, k: 0.09 }, pad: { min: 7, max: 18, k: 0.08 }, subGap: 5,
};
export const SPEC_VENUE: MapSpec = {
  W: 1000, H: 340, inset: 0, tilePad: 2, groupLabel: { minW: Infinity, minH: Infinity, band: 0, offset: 0, fontSize: 12 },
  label: { minW: 0, minH: 0 }, sub: { minW: 0, minH: 0 }, fs: { min: 13, max: 52, wDiv: 3.6, hDiv: 2.6 },
  sfs: { min: 11, max: 17, k: 0.4 }, r: { min: 6, max: 22, k: 0.09 }, pad: { min: 8, max: 20, k: 0.08 }, subGap: 6,
};

const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;

export function MarketMap({ groups, flat, spec, thresholds, selected, onSelect, empty }: {
  groups?: TileGroup[]; flat?: TileItem[]; spec: MapSpec; thresholds: [number, number, number];
  selected?: string; onSelect?: (key: string) => void; empty?: string;
}) {
  const { W, H } = spec;
  const labels: { id?: string; name: string; vol: string; x: number; y: number; w: number }[] = [];
  const tiles: (TileItem & { x: number; y: number; w: number; h: number })[] = [];

  if (flat) tiles.push(...layout(flat, 0, 0, W, H));
  else if (groups?.length) {
    for (const g of layout(groups, 0, 0, W, H)) {
      const show = g.w > spec.groupLabel.minW && g.h > spec.groupLabel.minH;
      const band = show ? spec.groupLabel.band : 0;
      if (show) labels.push({ id: g.id, name: g.name, vol: g.volLabel, x: g.x + spec.groupLabel.offset, y: g.y + spec.groupLabel.offset, w: g.w - 2 * spec.groupLabel.offset });
      const i = spec.inset;
      tiles.push(...layout(g.items, g.x + i, g.y + i + band, g.w - 2 * i, g.h - 2 * i - band));
    }
  }

  return (
    <div className="map-inset" style={{ background: MAP_BG, padding: spec === SPEC_MOBILE ? 6 : 8 }}>
      <div className="map" style={{ aspectRatio: `${W} / ${H}` }}>
        {labels.map((l) => (
          <div key={l.name} className="map-group" style={{ left: pct(l.x, W), top: pct(l.y, H), maxWidth: pct(l.w, W), overflow: "hidden", fontSize: spec.groupLabel.fontSize }}>
            {l.id && <VenueLogo id={l.id} size={Math.round(spec.groupLabel.fontSize * 1.25)} />}<span>{l.name}</span><span>{l.vol}</span>
          </div>
        ))}
        {tiles.map((n) => {
          const mn = Math.min(n.w, n.h);
          const fs = clampR(Math.min(n.w / spec.fs.wDiv, n.h / spec.fs.hDiv), spec.fs.min, spec.fs.max);
          const sfs = clampR(fs * spec.sfs.k, spec.sfs.min, spec.sfs.max);
          const pad = clampR(mn * spec.pad.k, spec.pad.min, spec.pad.max);
          const padT = spec.padT ? clampR(mn * spec.padT.k, spec.padT.min, spec.padT.max) : pad;
          const showLabel = n.w > spec.label.minW && n.h > spec.label.minH;
          const showSub = n.w > spec.sub.minW && n.h > spec.sub.minH;
          const isSel = selected === n.key;
          const style = {
            borderRadius: clampR(mn * spec.r.k, spec.r.min, spec.r.max),
            background: n.colorValue == null ? NO_DATA : DIVERGING[divergingBin(n.colorValue, thresholds)],
            boxShadow: isSel ? "inset 0 0 0 2px #F7F5F1" : "none",
          };
          const label = showLabel && (
            <span className="tile-label" style={{ left: pad, top: padT }}>
              <span className="tile-sym" style={{ fontSize: fs }}>{n.sym}</span>
              {showSub && <span className="tile-sub" style={{ fontSize: sfs, marginTop: spec.subGap }}>{n.sub}</span>}
            </span>
          );
          return (
            <div key={n.key} className="tile-wrap" style={{ left: pct(n.x, W), top: pct(n.y, H), width: pct(n.w, W), height: pct(n.h, H), padding: spec.tilePad }}>
              {onSelect
                ? <button type="button" className="tile" aria-label={n.aria} aria-pressed={isSel} title={n.aria} style={style} onClick={() => onSelect(n.key)}>{label}</button>
                : <div role="img" className="tile" aria-label={n.aria} title={n.aria} style={style}>{label}</div>}
            </div>
          );
        })}
        {!tiles.length && empty && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, color: "#A2968C" }}>{empty}</div>
        )}
      </div>
    </div>
  );
}
