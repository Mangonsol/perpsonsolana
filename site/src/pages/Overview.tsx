import { useMemo, useState } from "react";
import { FRESH, MARKETS, VENUE_BY_ID, VENUE_MARKETS, getDataVersion, inScope, sampleTag, scopedClassVolume, scopedShare, scopedTotals, scopedVenues, type ShareSlice, type Venue } from "../lib/data";
import { usePriceSeries, type PriceSource } from "../lib/prices";

const SOURCE_LABEL: Record<PriceSource, string> = { phoenix: "Phoenix candles", coingecko: "CoinGecko", sample: "sample path" };
import { arrow, fmtFee, fmtM, fmtPrice, freshLabel, pctLabel, signedOr, splitM, tone } from "../lib/format";
import { useApp, useMobile } from "../lib/app";
import { LEGEND, THRESHOLDS, DIVERGING, type ColorBy } from "../lib/scales";
import { buildGroups, hiddenVenues, symOfKey, venueOfKey, type GroupBy } from "../lib/mapdata";
import { MarketMap, SPEC_MOBILE, SPEC_OVERVIEW } from "../components/MarketMap";
import { BigNum, ChangePill, Dash, Fresh, Kpi, Legend, Link, Segmented, SectionCard, SEG_COLORS, ShareBar, Sparkline, Swatch, VenueName } from "../components/ui";
import { ProtocolsTable } from "../components/ProtocolsTable";

export function Overview() {
  const { scope } = useApp();
  const mobile = useMobile();
  const dv = getDataVersion();
  const totals = useMemo(() => scopedTotals(scope), [scope, dv]);
  const share = useMemo(() => scopedShare(scope).map((s, i) => ({ ...s, color: SEG_COLORS[Math.min(i, 4)], ...(s.id === "other" ? { color: SEG_COLORS[5] } : {}) })), [scope, dv]);

  return (
    <>
      <Hero totals={totals} share={share} mobile={mobile} />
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

function Hero({ totals, share, mobile }: { totals: ReturnType<typeof scopedTotals>; share: (ShareSlice & { color: string })[]; mobile: boolean }) {
  const { scope } = useApp();
  const venues = scopedVenues(scope);
  const week = totals.weekChange;
  const weekPill = week == null ? null
    : <span className={`pill ${week >= 0 ? "up" : "down"}`} style={{ padding: mobile ? "5px 11px" : "6px 12px", fontSize: mobile ? 13 : 14, alignSelf: mobile ? "flex-start" : undefined }}>{arrow(week)} this week</span>;

  const classes = scopedClassVolume(scope);
  const classTotal = classes.reduce((a, c) => a + c.vol, 0);
  // Name the venue behind most FX volume, so the headline isn't read as crypto-only.
  const fx = classes.find((c) => c.cls === "FX");
  const gmFx = fx && fx.vol / classTotal > 0.25 ? `FX pairs${fx.top ? `, mostly on ${fx.top},` : ""} are ${pctLabel((fx.vol / classTotal) * 100)} of it` : "";
  // 24h volume by venue: exact rolling-24h figures, Jupiter included.
  const byVenue = (
    <div style={{ display: "flex", flexDirection: "column", gap: mobile ? 10 : 12, marginTop: mobile ? 16 : 26 }}>
      {mobile && <ShareBar slices={share} height={mobile ? 10 : 12} label={`Share of 24h volume: ${share.map((s) => `${s.name} ${pctLabel(s.pct)}`).join(", ")}`} />}
      <div style={{ display: "flex", flexDirection: "column", gap: mobile ? 4 : 10, marginTop: 6 }}>
        {share.map((s) => (
          <div key={s.name} style={{ display: "grid", gridTemplateColumns: mobile ? "minmax(0,1fr) auto auto" : "150px minmax(0,1fr) 90px 56px", alignItems: "center", gap: mobile ? 12 : 18, minHeight: mobile ? 32 : 34, fontSize: mobile ? 14 : 15 }}>
            <span className="row" style={{ gap: 10, minWidth: 0 }}>{mobile && <Swatch color={s.color} />}{s.name.includes(" + ") ? <span>{s.name}</span> : <VenueName id={s.id} name={s.name} size={18} />}</span>
            {!mobile && <span style={{ height: 6, borderRadius: 999, background: "var(--hair)", overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: `${Math.max(s.pct, 0.5)}%`, background: s.color, borderRadius: 999 }} /></span>}
            <span style={{ fontVariantNumeric: "tabular-nums", textAlign: "right" }}>{fmtM((s.pct / 100) * totals.vol24h)}</span>
            <span className="muted" style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{pctLabel(s.pct)}</span>
          </div>
        ))}
      </div>
      {classes.length > 1 && (
        <div className="row" style={{ flexWrap: "wrap", gap: mobile ? "6px 14px" : "6px 22px", marginTop: mobile ? 8 : 12, paddingTop: mobile ? 12 : 14, borderTop: "1px solid var(--hair)", fontSize: mobile ? 13 : 14 }}>
          <span className="muted">By asset class</span>
          {classes.map((c) => (
            <span key={c.cls} className="row" style={{ gap: 6 }}><span>{c.cls}</span><span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtM(c.vol)}</span><span className="muted">{pctLabel((c.vol / classTotal) * 100)}</span></span>
          ))}
        </div>
      )}
      <span className="cap" style={{ marginTop: 2 }}>Rolling 24h volume reported by each venue{gmFx ? `. ${gmFx}` : ""}</span>
    </div>
  );

  // Open interest by venue.
  const oiRows = venues.filter((v) => v.oi != null).sort((a, b) => (b.oi ?? 0) - (a.oi ?? 0));
  const oiList = (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {oiRows.map((v) => (
        <div key={v.id} className="row" style={{ justifyContent: "space-between", fontSize: 13 }}>
          <span className="muted"><VenueName id={v.id} name={v.name} size={14} /></span><span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtM(v.oi)}</span>
        </div>
      ))}
    </div>
  );

  // Long vs short: only pool venues report a split; order books are always 50/50.
  const split = venues.filter((v) => v.oiLong != null && v.oiShort != null);
  const long = split.reduce((a, v) => a + (v.oiLong ?? 0), 0);
  const short = split.reduce((a, v) => a + (v.oiShort ?? 0), 0);
  const longPct = long + short > 0 ? (long / (long + short)) * 100 : null;
  const books = venues.filter((v) => v.oiLong == null && v.oi != null).map((v) => v.name);
  const lsBody = longPct == null ? <Dash why="No venue in scope reports long and short open interest" /> : (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="row" style={{ alignItems: "baseline", gap: 10 }}>
        <span style={{ fontSize: mobile ? 30 : 44, fontWeight: 500, letterSpacing: "-0.03em", lineHeight: 1 }}>{longPct.toFixed(0)}%</span>
        <span className="muted" style={{ fontSize: mobile ? 13 : 15 }}>long</span>
      </div>
      <div role="img" aria-label={`${longPct.toFixed(0)}% long, ${(100 - longPct).toFixed(0)}% short`} style={{ display: "flex", height: 8, borderRadius: 999, overflow: "hidden", gap: 2 }}>
        <span style={{ width: `${longPct}%`, background: "var(--up)" }} /><span style={{ flex: 1, background: "var(--down)" }} />
      </div>
      <div className="row" style={{ justifyContent: "space-between", fontSize: 13 }}>
        <span className="muted">Long {fmtM(long)}</span><span className="muted">Short {fmtM(short)}</span>
      </div>
      <span className="cap">{split.map((v) => v.name).join(", ")}{books.length ? `. ${books.join(" and ")} ${books.length > 1 ? "are order books" : "is an order book"}: every long has a short` : ""}</span>
    </div>
  );

  if (mobile) {
    return (
      <>
        <section className="card" style={{ padding: "24px 22px 18px", display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h1 style={{ margin: 0, fontSize: 14, fontWeight: 500, color: "var(--muted)" }}>Solana perps · 24h volume</h1>
            <Fresh f={FRESH.totals} />
          </div>
          <div style={{ marginTop: 8 }}><BigNum value={totals.vol24h} format={splitM} size={68} unitSize={36} /></div>
          {weekPill && <div style={{ marginTop: 10, display: "flex" }}>{weekPill}</div>}
          {byVenue}
        </section>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
          <div className="card" style={{ borderRadius: 20, padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
            <span style={{ fontSize: 13, fontWeight: 500, color: "var(--muted)" }}>Open interest</span>
            <BigNum value={totals.oi} format={splitM} size={30} unitSize={18} unitGap={2} />
            {oiList}
          </div>
          <div className="card" style={{ borderRadius: 20, padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
            <span style={{ fontSize: 13, fontWeight: 500, color: "var(--muted)" }}>Long vs short</span>
            {lsBody}
          </div>
        </div>
      </>
    );
  }

  return (
    <section style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
      <div className="card" style={{ flex: "2 1 620px", minWidth: 0, padding: "32px 36px 28px", display: "flex", flexDirection: "column", gap: 6 }}>
        <div className="row" style={{ justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <h1 style={{ margin: 0, fontSize: 15, fontWeight: 500, color: "var(--muted)", letterSpacing: "-0.005em" }}>Solana perps · 24h volume</h1>
          <Fresh f={FRESH.totals} />
        </div>
        <div className="row" style={{ alignItems: "baseline", gap: 18, flexWrap: "wrap", marginTop: 6 }}>
          <BigNum value={totals.vol24h} format={splitM} size={104} unitSize={52} unitGap={4} />
          {weekPill}
        </div>
        {byVenue}
      </div>
      <div style={{ flex: "1 1 280px", minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>
        <Kpi label="Open interest" right={<Fresh f={FRESH.totals} />}>
          <BigNum value={totals.oi} format={splitM} size={52} unitSize={28} />
          {oiList}
        </Kpi>
        <Kpi label="Long vs short" right={<span className="cap">pool venues</span>}>{lsBody}</Kpi>
      </div>
    </section>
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
