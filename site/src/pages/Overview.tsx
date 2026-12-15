import { useMemo, useState } from "react";
import { FRESH, MARKETS, VENUE_BY_ID, VENUE_MARKETS, getDataVersion, inScope, sampleTag, scopedShare, scopedTotals, scopedVenues, type ShareSlice, type Venue } from "../lib/data";
import { usePriceSeries, type PriceSource } from "../lib/prices";

const SOURCE_LABEL: Record<PriceSource, string> = { phoenix: "Phoenix candles", coingecko: "CoinGecko", sample: "sample path" };
import { arrow, dayLabel, fmtFee, fmtM, fmtPrice, freshLabel, pctLabel, signedOr, splitM, tone } from "../lib/format";
import { useApp, useMobile } from "../lib/app";
import { LEGEND, THRESHOLDS, DIVERGING, type ColorBy } from "../lib/scales";
import { buildGroups, hiddenVenues, symOfKey, venueOfKey, type GroupBy } from "../lib/mapdata";
import { MarketMap, SPEC_MOBILE, SPEC_OVERVIEW } from "../components/MarketMap";
import { BigNum, ChangePill, Dash, Fresh, Kpi, Legend, LineChart, Link, Segmented, SectionCard, SEG_COLORS, ShareBar, Sparkline, Swatch } from "../components/ui";
import { ProtocolsTable } from "../components/ProtocolsTable";

export function Overview() {
  const { scope } = useApp();
  const mobile = useMobile();
  const dv = getDataVersion();
  const totals = useMemo(() => scopedTotals(scope), [scope, dv]);
  const share = useMemo(() => scopedShare(scope).map((s, i) => ({ ...s, color: SEG_COLORS[Math.min(i, 4)], ...(s.id === "other" ? { color: SEG_COLORS[5] } : {}) })), [scope, dv]);

  return (
    <>
      <Hero totals={totals} mobile={mobile} />
      <MarketShare share={share} mobile={mobile} />
      <MapAndDetail mobile={mobile} />
      <SectionCard pad={mobile ? "22px 0 8px" : "28px 0 12px"} gap={12}>
        <div className="between" style={{ padding: mobile ? "0 22px" : "0 36px" }}>
          <h2 className="h2" style={{ fontSize: mobile ? 20 : 22 }}>Protocols</h2>
          {mobile ? <span className="cap">24h volume</span> : <Link href="/protocols" style={{ fontSize: 14, fontWeight: 500, color: "var(--accent-text)", textDecoration: "none" }}>All protocols</Link>}
        </div>
        <ProtocolsTable venues={scopedVenues(scope)} compact={mobile} />
      </SectionCard>
    </>
  );
}

function Hero({ totals, mobile }: { totals: ReturnType<typeof scopedTotals>; mobile: boolean }) {
  const series = totals.daily.map((d) => d.volume);
  const dates = totals.daily;
  const axis = niceAxis(series);
  const chart = (h: number, ticks: number, labels: boolean) => (
    <LineChart values={series} height={h} lo={axis.lo} hi={axis.hi} grid={axis.grid.slice(-ticks)} gridLabels={labels} fmtGrid={(g) => (g >= 1000 ? `$${+(g / 1000).toFixed(2)}B` : `$${+g.toFixed(1)}M`)} endDot={!mobile} width={mobile ? 2 : 2.25}
      label={`Daily volume over the last ${series.length} days, ${fmtM(series.at(-1))} on ${dayLabel(dates.at(-1)!.date)}`} />
  );
  const week = totals.weekChange;
  const why30 = totals.dailyExcludes.length ? `Daily history for ${totals.dailyExcludes.join(" and ")} isn't captured yet` : undefined;
  const excl = totals.dailyExcludes.length ? `Daily chart and 30d total leave out ${totals.dailyExcludes.join(" and ")}: daily history not captured yet` : null;
  const weekPill = week == null ? <span className="pill flat">—</span>
    : <span className={`pill ${week >= 0 ? "up" : "down"}`} style={{ padding: mobile ? "5px 11px" : "6px 12px", fontSize: mobile ? 13 : 14, alignSelf: mobile ? "flex-start" : undefined }}>{arrow(week)} this week</span>;

  if (mobile) {
    return (
      <>
        <section className="card" style={{ padding: "24px 22px 18px", display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h1 style={{ margin: 0, fontSize: 14, fontWeight: 500, color: "var(--muted)" }}>Solana perps · 24h volume</h1>
            <Fresh f={FRESH.totals} />
          </div>
          <div style={{ marginTop: 8 }}><BigNum value={totals.vol24h} format={splitM} size={68} unitSize={36} /></div>
          <div style={{ marginTop: 10, display: "flex" }}>{weekPill}</div>
          <div style={{ marginTop: 18 }}>{chart(120, 1, false)}</div>
          <div className="row muted" style={{ justifyContent: "space-between", fontSize: 11, marginTop: 6 }}><span>{dayLabel(dates[0].date)}</span><span>{dayLabel(dates.at(-1)!.date)}</span></div>
          {excl && <span className="muted" style={{ fontSize: 11, marginTop: 4 }}>{excl}</span>}
        </section>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
          {[{ l: "Open interest", v: totals.oi, f: freshLabel(FRESH.totals) }, { l: "30d volume", v: totals.vol30d, f: "daily" }].map((k) => (
            <div key={k.l} className="card" style={{ borderRadius: 20, padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
              <span style={{ fontSize: 13, fontWeight: 500, color: "var(--muted)" }}>{k.l}</span>
              <BigNum value={k.v} why={why30} format={splitM} size={30} unitSize={18} unitGap={2} />
              <span className="muted" style={{ fontSize: 11 }}>{k.f}</span>
            </div>
          ))}
        </div>
      </>
    );
  }

  return (
    <section style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
      <div className="card" style={{ flex: "2 1 620px", minWidth: 0, padding: "32px 36px 24px", display: "flex", flexDirection: "column", gap: 6 }}>
        <div className="row" style={{ justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <h1 style={{ margin: 0, fontSize: 15, fontWeight: 500, color: "var(--muted)", letterSpacing: "-0.005em" }}>Solana perps · 24h volume</h1>
          <Fresh f={FRESH.totals} />
        </div>
        <div className="row" style={{ alignItems: "baseline", gap: 18, flexWrap: "wrap", marginTop: 6 }}>
          <BigNum value={totals.vol24h} format={splitM} size={104} unitSize={52} unitGap={4} />
          {weekPill}
        </div>
        <div style={{ marginTop: 22 }}>{chart(200, 2, true)}</div>
        <div className="row muted" style={{ justifyContent: "space-between", fontSize: 12, marginTop: 10 }}>
          <span>{dayLabel(dates[0].date)}</span><span>{dayLabel(dates[Math.floor((dates.length - 1) / 2)].date)}</span><span>{dayLabel(dates.at(-1)!.date)}</span>
        </div>
        {excl && <span className="cap" style={{ marginTop: 4 }}>{excl}</span>}
      </div>
      <div style={{ flex: "1 1 280px", minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>
        <Kpi label="Open interest" right={<Fresh f={FRESH.totals} />}><BigNum value={totals.oi} format={splitM} size={52} unitSize={28} /></Kpi>
        <Kpi label="30d volume" right={<span className="cap">daily</span>}><BigNum value={totals.vol30d} why={why30} format={splitM} size={52} unitSize={28} /></Kpi>
      </div>
    </section>
  );
}

function MarketShare({ share, mobile }: { share: (ShareSlice & { color: string })[]; mobile: boolean }) {
  const aria = `Share of 24h volume: ${share.map((s) => `${s.name} ${pctLabel(s.pct)}`).join(", ")}`;
  return (
    <SectionCard pad={mobile ? "22px" : "28px 36px 30px"} gap={mobile ? 16 : 20}>
      <div className="between">
        <h2 className="h2" style={{ fontSize: mobile ? 20 : 22 }}>Market share</h2>
        {!mobile && <span className="cap">24h volume by venue · {freshLabel(FRESH.totals)}</span>}
      </div>
      <ShareBar slices={share} height={mobile ? 10 : 12} label={aria} />
      {mobile ? (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {share.map((s) => (
            <div key={s.name} className="row" style={{ justifyContent: "space-between", minHeight: 36, fontSize: 14 }}>
              <span className="row" style={{ gap: 10 }}><Swatch color={s.color} />{s.name}</span><span className="muted">{pctLabel(s.pct)}</span>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 28px" }}>
          {share.map((s) => (
            <div key={s.name} className="row" style={{ gap: 8, fontSize: 14 }}><Swatch color={s.color} /><span>{s.name}</span><span className="muted">{pctLabel(s.pct)}</span></div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

function MapAndDetail({ mobile }: { mobile: boolean }) {
  const { scope } = useApp();
  const [groupBy, setGroupBy] = useState<GroupBy>("venue");
  const [colorBy, setColorBy] = useState<ColorBy>("change");
  const [sel, setSel] = useState<string | null>(null);
  const dv = getDataVersion();
  const groups = useMemo(() => buildGroups(scope, groupBy, colorBy), [scope, groupBy, colorBy, dv]);
  const allKeys = groups.flatMap((g) => g.items.map((i) => i.key));
  const key = sel && allKeys.includes(sel) ? sel : groups[0]?.items[0]?.key ?? null;
  const hidden = hiddenVenues(scope);

  const controls = (
    <div className="row" style={{ gap: 8, flexWrap: "wrap", padding: mobile ? "0 10px" : undefined }}>
      <Segmented label="Group tiles" className={`on-page ${mobile ? "md" : ""}`} value={groupBy} onChange={setGroupBy}
        options={[{ id: "venue", label: "By venue" }, { id: "asset", label: mobile ? "Asset class" : "By asset class" }]} />
      <Segmented label="Tile color" className={`on-page ${mobile ? "md" : ""}`} value={colorBy} onChange={setColorBy}
        options={[{ id: "change", label: mobile ? "24h" : "24h change" }, { id: "funding", label: "Funding" }]} />
    </div>
  );
  const map = <MarketMap groups={groups} spec={mobile ? SPEC_MOBILE : SPEC_OVERVIEW} thresholds={THRESHOLDS[colorBy]} selected={key ?? undefined} onSelect={setSel} empty="No markets in this scope" />;
  const detail = key ? <Detail tileKey={key} mobile={mobile} groupBy={groupBy} /> : null;

  if (mobile) {
    return (
      <>
        <section className="card" style={{ padding: "20px 12px 16px", display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="between" style={{ padding: "0 10px" }}><h2 className="h2" style={{ fontSize: 20 }}>Market map</h2><span className="muted" style={{ fontSize: 11 }}>{sampleTag("venueMarkets", "Sample data")}</span></div>
          {controls}
          {map}
          <div style={{ display: "flex", justifyContent: "center" }}><Legend steps={DIVERGING} lo={LEGEND[colorBy].lo} hi={LEGEND[colorBy].hi} w={18} h={8} /></div>
        </section>
        {detail}
      </>
    );
  }

  return (
    <section style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "stretch" }}>
      <div className="card" style={{ flex: "3 1 640px", minWidth: 0, padding: "28px 28px 24px", display: "flex", flexDirection: "column", gap: 20 }}>
        <div className="row" style={{ justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "0 8px" }}>
          <div className="row" style={{ alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
            <h2 className="h2">Market map</h2><span className="cap">Size: 24h volume{sampleTag("venueMarkets")}</span>
          </div>
          {controls}
        </div>
        {map}
        <div className="row" style={{ justifyContent: "space-between", gap: 16, flexWrap: "wrap", padding: "0 8px" }}>
          <Legend steps={DIVERGING} lo={LEGEND[colorBy].lo} hi={LEGEND[colorBy].hi} />
          {hidden.length > 0 && <span className="cap">{hidden.join(" and ")} {hidden.length > 1 ? "are" : "is"} under 0.1% of volume, not shown</span>}
        </div>
      </div>
      {detail}
    </section>
  );
}

function feeRange(venues: Venue[]): string {
  const fs = venues.map((v) => v.takerFee).filter((f): f is { lo: number; hi: number } => !!f);
  if (!fs.length) return "—";
  return fmtFee({ lo: Math.min(...fs.map((f) => f.lo)), hi: Math.max(...fs.map((f) => f.hi)) });
}

function Detail({ tileKey, mobile, groupBy }: { tileKey: string; mobile: boolean; groupBy: GroupBy }) {
  const { scope } = useApp();
  const venue = venueOfKey(tileKey);
  const sym = symOfKey(tileKey);
  const mk = MARKETS[sym];
  const listing = VENUE_MARKETS.filter((m) => m.sym === sym && inScope(VENUE_BY_ID[m.venueId], scope));
  const symTotal = listing.reduce((a, m) => a + m.vol24h, 0);
  const allTotal = VENUE_MARKETS.filter((m) => inScope(VENUE_BY_ID[m.venueId], scope)).reduce((a, m) => a + m.vol24h, 0);
  const vm = venue ? listing.find((m) => m.venueId === venue.id) : null;
  const vol = vm ? vm.vol24h : symTotal;
  const funding = vm ? vm.funding1h : mk.funding1h;
  const up = mk.chg24h >= 0;
  const isVenue = groupBy === "venue" && venue;
  const prices = usePriceSeries(sym);

  const stats = [
    { label: "24h volume", value: fmtM(vol), cls: "" },
    { label: isVenue ? `Share of ${sym}` : "Share of total", value: `${(((isVenue ? vol / symTotal : vol / allTotal) || 0) * 100).toFixed(1)}%`, cls: "" },
    { label: "Funding 1h", value: signedOr(funding, 4), cls: tone(funding) },
    { label: "Taker fee", value: isVenue ? fmtFee(venue.takerFee) : feeRange(listing.map((m) => VENUE_BY_ID[m.venueId])), cls: "" },
  ];
  const title = isVenue ? `${sym} on ${venue.name}` : `${sym} · all venues`;
  const cta = isVenue
    ? (venue.tradeUrl ? { href: venue.tradeUrl, label: `Trade on ${venue.name}` } : { href: `/venues/${venue.id}`, label: `View ${venue.name}` })
    : { href: `/assets/${sym}`, label: `Compare ${sym} across venues` };

  return (
    <aside aria-label="Selected market" className="card" style={{ flex: "1 1 320px", minWidth: 0, padding: mobile ? 22 : "28px 30px 30px", display: "flex", flexDirection: "column", gap: mobile ? 16 : 22 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: mobile ? 6 : 8 }}>
          <span className="muted" style={{ fontSize: mobile ? 12 : 13 }}>Selected{sampleTag("markets")}</span>
          <h2 style={{ margin: 0, fontSize: mobile ? 22 : 26, fontWeight: 500, letterSpacing: "-0.025em" }}>{title}</h2>
          {!mobile && (
            <div className="row" style={{ alignItems: "baseline", gap: 10, flexWrap: "wrap", marginTop: 6 }}>
              <span style={{ fontSize: 36, lineHeight: 1, fontWeight: 500, letterSpacing: "-0.035em" }}>{fmtPrice(mk)}</span>
              <ChangePill v={mk.chg24h} suffix=" 24h" />
            </div>
          )}
        </div>
        {mobile && <ChangePill v={mk.chg24h} />}
      </div>
      {mobile && <span style={{ fontSize: 34, lineHeight: 1, fontWeight: 500, letterSpacing: "-0.035em" }}>{fmtPrice(mk)}</span>}
      {prices ? (
        <div title={`24h price · ${SOURCE_LABEL[prices.source]}`}>
          <Sparkline values={prices.pts} color={up ? "var(--up)" : "var(--down)"} height={mobile ? 72 : 96} label={`${sym} price, last 24 hours, from ${SOURCE_LABEL[prices.source]}`} />
        </div>
      ) : (
        <div className="cap" style={{ height: mobile ? 72 : 96, display: "flex", alignItems: "center", justifyContent: "center", border: "1px dashed var(--hair)", borderRadius: 14 }}>
          No free 24h price history for {sym}
        </div>
      )}
      <div className="stats">
        {stats.map((s) => (
          <div key={s.label} style={mobile ? { padding: "12px 14px", gap: 5 } : undefined}>
            <span className="cap">{s.label}</span>
            <span className={s.cls} style={{ fontSize: mobile ? 17 : 18, fontWeight: 500, letterSpacing: "-0.015em" }}>{s.value === "—" ? <Dash why="Not published by this venue" /> : s.value}</span>
          </div>
        ))}
      </div>
      <div style={{ marginTop: mobile ? 0 : "auto", display: "flex", flexDirection: "column", gap: 10 }}>
        <Link href={cta.href} className="cta" style={mobile ? { height: 50, fontSize: 16 } : undefined}>{cta.label}</Link>
        {!mobile && <span className="cap" style={{ textAlign: "center" }}>Price {freshLabel(FRESH.price)} · Funding {freshLabel(FRESH.funding)}</span>}
      </div>
    </aside>
  );
}

/** Axis bounds and up to 3 round grid lines for a volume series (USD millions). */
function niceAxis(values: number[]) {
  const max = Math.max(...values, 1), min = Math.min(...values, max);
  const raw = (max - Math.min(min, max * 0.5)) / 3;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((x) => x >= raw) ?? 10 * mag;
  const lo = Math.max(0, Math.floor((min * 0.9) / step) * step), hi = Math.ceil((max * 1.05) / step) * step;
  const grid: number[] = [];
  for (let g = lo + step; g < hi; g += step) grid.push(g);
  return { lo, hi, grid: grid.slice(-3) };
}
