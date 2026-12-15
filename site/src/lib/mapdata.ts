import type { TileGroup, TileItem } from "../components/MarketMap";
import { ASSET_CLASSES, MARKETS, VENUE_BY_ID, scopedVenueMarkets, scopedVenues, type AssetClass, type Scope } from "./data";
import { fmtM, signed, signedOr } from "./format";
import type { ColorBy } from "./scales";

export type GroupBy = "venue" | "asset";
export interface MapFilter { cls?: AssetClass | "All"; q?: string }

const keep = (sym: string, f: MapFilter) =>
  (!f.cls || f.cls === "All" || MARKETS[sym].cls === f.cls) && (!f.q || sym.includes(f.q.trim().toUpperCase()));

/** Tile groups for the market map. Venues under $1M 24h volume are too small to draw. */
export function buildGroups(scope: Scope, groupBy: GroupBy, colorBy: ColorBy, f: MapFilter = {}, subMode: "color" | "volColor" = "color"): TileGroup[] {
  const sub = (vol: number, cv: number | null) => {
    const c = colorBy === "change" ? signedOr(cv, 1) : signedOr(cv, 4);
    return subMode === "volColor" ? `${fmtM(vol)} · ${c}` : c;
  };
  const vms = scopedVenueMarkets(scope).filter((m) => keep(m.sym, f));
  let groups: TileGroup[];
  if (groupBy === "venue") {
    groups = scopedVenues(scope).map((v) => {
      const items: TileItem[] = vms.filter((m) => m.venueId === v.id).map((m) => {
        const cv = colorBy === "change" ? MARKETS[m.sym].chg24h : m.funding1h;
        return { key: `${v.id}|${m.sym}`, sym: m.sym, v: m.vol24h, colorValue: cv, sub: sub(m.vol24h, cv),
          aria: `${m.sym} on ${v.name}, ${fmtM(m.vol24h)} volume, ${signed(MARKETS[m.sym].chg24h, 1)} 24h, funding ${m.funding1h == null ? "not published" : signed(m.funding1h, 4)}` };
      });
      const total = items.reduce((a, i) => a + i.v, 0);
      return { id: v.id, name: v.name, v: total, volLabel: fmtM(total), items };
    });
  } else {
    const agg = new Map<string, number>();
    for (const m of vms) agg.set(m.sym, (agg.get(m.sym) ?? 0) + m.vol24h);
    groups = ASSET_CLASSES.map((c) => {
      const items: TileItem[] = [...agg].filter(([s]) => MARKETS[s].cls === c).map(([s, vol]) => {
        const cv = colorBy === "change" ? MARKETS[s].chg24h : MARKETS[s].funding1h;
        return { key: `All|${s}`, sym: s, v: vol, colorValue: cv, sub: sub(vol, cv),
          aria: `${s} on all venues, ${fmtM(vol)} volume, ${signed(MARKETS[s].chg24h, 1)} 24h` };
      }).sort((a, b) => b.v - a.v);
      const total = items.reduce((a, i) => a + i.v, 0);
      return { name: c, v: total, volLabel: fmtM(total), items };
    });
  }
  return groups.filter((g) => g.items.length && g.v >= 1).sort((a, b) => b.v - a.v);
}

/** Venues in scope too small to appear on the map. */
export const hiddenVenues = (scope: Scope) => scopedVenues(scope).filter((v) => v.vol24h < 1).map((v) => v.name);

export const venueOfKey = (key: string) => (key.startsWith("All|") ? null : VENUE_BY_ID[key.split("|")[0] as keyof typeof VENUE_BY_ID] ?? null);
export const symOfKey = (key: string) => key.split("|")[1];
