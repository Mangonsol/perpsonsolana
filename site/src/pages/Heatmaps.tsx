import { useMemo, useState } from "react";
import { ASSET_CLASSES, FRESH, VENUE_DAILY, getDataVersion, sampleTag, scopedTotals, scopedVenues, type AssetClass, type DayPoint, type Venue } from "../lib/data";
import { dayLabel, fmtM, freshLabel } from "../lib/format";
import { useApp, useMobile } from "../lib/app";
import { DIVERGING, LEGEND, ORANGE_SEQ, SPIKE, THRESHOLDS, type ColorBy } from "../lib/scales";
import { buildGroups, type GroupBy } from "../lib/mapdata";
import { MarketMap, SPEC_HEATMAPS, SPEC_MOBILE } from "../components/MarketMap";
import { Legend, Segmented, SectionCard, VenueName } from "../components/ui";
import { PageHead } from "./Misc";

type Metric = "Volume" | "OI" | "Turnover";

export function Heatmaps() {
  return (
    <>
      <PageHead title="Heatmaps" sub="Where Solana perps volume concentrates, by market and by day." />
      <MapCard />
      <VenueDays />
    </>
  );
}

function MapCard() {
  const { scope } = useApp();
  const mobile = useMobile();
  const [groupBy, setGroupBy] = useState<GroupBy>("venue");
  const [colorBy, setColorBy] = useState<ColorBy>("change");
  const [cls, setCls] = useState<AssetClass | "All">("All");
  const [q, setQ] = useState("");
  const dv = getDataVersion();
  const groups = useMemo(() => buildGroups(scope, groupBy, colorBy, { cls, q }), [scope, groupBy, colorBy, cls, q, dv]);

  return (
    <SectionCard pad={mobile ? "20px 12px 16px" : "28px 28px 24px"} gap={20}>
      <div className="row" style={{ justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "0 8px" }}>
        <div className="row" style={{ alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <h2 className="h2">Market map</h2>
          <span className="cap">Size: 24h volume · Color: {colorBy === "change" ? "24h change" : "funding"}{sampleTag("venueMarkets")} · {freshLabel(FRESH.price)}</span>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <Segmented label="Group tiles" className="on-page" value={groupBy} onChange={setGroupBy} options={[{ id: "venue", label: "By venue" }, { id: "asset", label: "By asset class" }]} />
          <Segmented label="Tile color" className="on-page" value={colorBy} onChange={setColorBy} options={[{ id: "change", label: "24h change" }, { id: "funding", label: "Funding" }]} />
        </div>
      </div>
      <div className="row" style={{ justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "0 8px" }}>
        <div role="group" aria-label="Asset class" className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {(["All", ...ASSET_CLASSES] as const).map((c) => (
            <button key={c} type="button" className="chip" aria-pressed={cls === c} onClick={() => setCls(c)}>{c}</button>
          ))}
        </div>
        <label className="filter">
          <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <span className="sr-only">Filter by symbol</span>
          <input type="text" placeholder="Filter symbol, e.g. SOL" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      <MarketMap groups={groups} spec={mobile ? SPEC_MOBILE : SPEC_HEATMAPS} thresholds={THRESHOLDS[colorBy]} empty="No markets match this filter" />
      <div style={{ padding: "0 8px" }}><Legend steps={DIVERGING} lo={LEGEND[colorBy].lo} hi={LEGEND[colorBy].hi} /></div>
    </SectionCard>
  );
}

function valueOf(p: DayPoint, metric: Metric): number | null {
  if (metric === "Volume") return p.volume;
  if (metric === "OI") return p.oi;
  return p.volume != null && p.oi ? p.volume / p.oi : null;
}

function bin(x: number | null, metric: Metric): number {
  if (x == null) return -1;
  if (metric === "Turnover") return Math.max(0, Math.min(5, Math.floor(x / 4)));
  const l = Math.log10(Math.max(x, 0.01));
  return Math.max(0, Math.min(5, Math.floor(((l + 1) / 4) * 6)));
}

/** Weekly ticks plus the last day, skipping a tick that would collide with it. */
const showDay = (i: number, n: number) => i === n - 1 || (i % 7 === 0 && n - 1 - i >= 3);

const fmtVal = (x: number | null, metric: Metric) => (x == null ? "—" : metric === "Turnover" ? `${x.toFixed(1)}×` : fmtM(x));

interface GridRow { venue: Venue; vals: (number | null)[]; total: number | null; spikes: boolean[] }

function buildRows(venues: Venue[], metric: Metric): GridRow[] {
  return venues.map((v) => {
    const vals = VENUE_DAILY[v.id].map((p) => valueOf(p, metric));
    const known = vals.filter((x): x is number => x != null);
    const sorted = [...known].sort((a, b) => a - b);
    const med = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
    const partial = known.length < vals.length;
    const total = !known.length || partial ? null : metric === "Volume" ? known.reduce((a, x) => a + x, 0) : known.reduce((a, x) => a + x, 0) / known.length;
    return { venue: v, vals, total, spikes: vals.map((x) => metric === "Volume" && x != null && x > med * 1.6) };
  });
}

function VenueDays() {
  const { scope } = useApp();
  const [metric, setMetric] = useState<Metric>("Volume");
  const venues = scopedVenues(scope);
  const rows = buildRows(venues, metric);
  const partial = rows.filter((r) => r.total == null).map((r) => r.venue.name);
  const dates = VENUE_DAILY.gmtrade.map((p) => p.date);
  const totals = scopedTotals(scope);

  const withOi = venues.filter((v) => v.oi != null);
  const headline = metric === "Volume"
    ? { v: fmtM(rows.reduce((a, r) => a + (r.total ?? 0), 0)), l: `${dates.length}d volume across venues${partial.length ? ` (excl. ${partial.join(", ")}: incomplete history)` : ""} · daily` }
    : metric === "OI" ? { v: fmtM(totals.oi), l: "Open interest today · daily" }
    : { v: `${(withOi.reduce((a, v) => a + v.vol24h, 0) / withOi.reduce((a, v) => a + (v.oi ?? 0), 0)).toFixed(1)}×`, l: "Turnover today, 24h volume ÷ OI (venues with OI) · daily" };
  const range = metric === "Turnover" ? { lo: "0×", hi: "20×" } : { lo: "$0.1M", hi: "$1B" };
  const cols = `120px repeat(${dates.length}, minmax(0, 1fr)) 96px`;

  const csv = () => {
    const head = ["venue", ...dates].join(",");
    const body = rows.map((r) => [r.venue.name, ...r.vals.map((x) => (x == null ? "" : x.toFixed(4)))].join(",")).join("\n");
    save(`solana-perps-${metric.toLowerCase()}-${dates[0]}_${dates.at(-1)}.csv`, URL.createObjectURL(new Blob([`${head}\n${body}\n`], { type: "text/csv" })));
  };
  const png = () => save(`solana-perps-${metric.toLowerCase()}.png`, drawPng(rows, dates, metric));

  return (
    <SectionCard pad="28px 36px 28px" gap={22}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h2 className="h2">Venues × days</h2>
          <div className="row" style={{ alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 40, lineHeight: 1, fontWeight: 500, letterSpacing: "-0.035em" }}>{headline.v}</span>
            <span className="muted" style={{ fontSize: 14 }}>{headline.l}</span>
          </div>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <Segmented label="Metric" className="on-page" value={metric} onChange={setMetric} options={[{ id: "Volume", label: "Volume" }, { id: "OI", label: "OI" }, { id: "Turnover", label: "Turnover" }]} />
          <button type="button" className="ghost-btn" onClick={csv}><DownloadIcon />CSV</button>
          <button type="button" className="ghost-btn" onClick={png}><DownloadIcon />PNG</button>
        </div>
      </div>
      <div style={{ overflowX: "auto" }}>
        <div role="table" aria-label={`Daily ${metric.toLowerCase()} by venue`} style={{ minWidth: 900, display: "flex", flexDirection: "column", gap: 6 }}>
          <div role="row" style={{ display: "grid", gridTemplateColumns: cols, gap: 4, alignItems: "end", fontSize: 11, color: "var(--muted)" }}>
            <span role="columnheader" />
            {dates.map((d, i) => (
              <span key={d} role="columnheader" aria-label={dayLabel(d)} style={{ textAlign: "center", whiteSpace: "nowrap", overflow: "visible" }}>{showDay(i, dates.length) ? dayLabel(d) : ""}</span>
            ))}
            <span role="columnheader" style={{ textAlign: "right" }}>{metric === "Volume" ? `${dates.length}d total` : "Avg"}</span>
          </div>
          {rows.map((r) => {
            const known = r.vals.filter((x) => x != null).length;
            return (
              <div key={r.venue.id} role="row" style={{ display: "grid", gridTemplateColumns: cols, gap: 4, alignItems: "center" }}>
                <span role="rowheader" style={{ fontSize: 14, fontWeight: 500, whiteSpace: "nowrap" }}><VenueName id={r.venue.id} name={r.venue.name} size={16} /></span>
                {r.vals.map((x, i) => {
                  const b = bin(x, metric);
                  const label = `${r.venue.name}, ${dayLabel(dates[i])}: ${fmtVal(x, metric)}${r.spikes[i] ? ", flagged spike" : ""}`;
                  return (
                    <span key={i} role="cell" title={label} aria-label={label}
                      style={{ position: "relative", display: "block", aspectRatio: "1", borderRadius: 6, background: b < 0 ? "transparent" : ORANGE_SEQ[b], boxShadow: b < 0 ? "inset 0 0 0 1px var(--hair)" : "none" }}>
                      {r.spikes[i] && <span aria-hidden style={{ position: "absolute", top: 3, right: 3, width: 5, height: 5, borderRadius: "50%", background: SPIKE, display: "block", boxShadow: "0 0 0 1.5px var(--card)" }} />}
                    </span>
                  );
                })}
                <span role="cell" style={{ textAlign: "right", fontSize: 14, fontWeight: 500, color: r.total == null ? "var(--muted)" : "var(--text)" }}
                  title={r.total == null ? (known ? `Only ${known} of ${dates.length} days have data` : "Not reported by this venue") : undefined}>
                  {r.total == null ? "—" : metric === "Turnover" ? `${r.total.toFixed(1)}×` : metric === "OI" ? `${fmtM(r.total)} avg` : fmtM(r.total)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="row cap" style={{ justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <span>{range.lo}</span>
          <div aria-hidden className="row" style={{ gap: 3 }}>{ORANGE_SEQ.map((c) => <span key={c} style={{ width: 16, height: 16, borderRadius: 5, display: "block", background: c }} />)}</div>
          <span>{range.hi}</span>
          <span className="row" style={{ gap: 6, marginLeft: 16 }}><span aria-hidden className="dot" style={{ background: SPIKE }} />Spike: over 1.6× the venue's 30d median</span>
        </div>
        <span>Daily, UTC{sampleTag("daily")} · — not reported</span>
      </div>
    </SectionCard>
  );
}

const DownloadIcon = () => (
  <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
);

function save(name: string, href: string) {
  const a = document.createElement("a");
  a.href = href; a.download = name; a.click();
}

/** Draws the grid straight from the data, in the current theme's colors. */
function drawPng(rows: GridRow[], dates: string[], metric: Metric): string {
  const css = getComputedStyle(document.documentElement);
  const card = css.getPropertyValue("--card").trim(), text = css.getPropertyValue("--text").trim(), muted = css.getPropertyValue("--muted").trim(), hair = css.getPropertyValue("--hair").trim();
  const cell = 22, gap = 4, left = 130, top = 56, right = 110, scale = 2;
  const W = left + dates.length * (cell + gap) + right, H = top + rows.length * (cell + gap) + 40;
  const c = document.createElement("canvas");
  c.width = W * scale; c.height = H * scale;
  const g = c.getContext("2d")!;
  g.scale(scale, scale);
  g.fillStyle = card; g.fillRect(0, 0, W, H);
  g.font = "500 15px Inter, sans-serif"; g.fillStyle = text;
  g.fillText(`Solana perps · daily ${metric.toLowerCase()} by venue${sampleTag("daily", " · sample data")}`, 16, 26);
  g.font = "400 11px Inter, sans-serif"; g.fillStyle = muted;
  dates.forEach((d, i) => { if (showDay(i, dates.length)) g.fillText(dayLabel(d), left + i * (cell + gap), top - 8); });
  rows.forEach((r, ri) => {
    const y = top + ri * (cell + gap);
    g.font = "500 13px Inter, sans-serif"; g.fillStyle = text; g.fillText(r.venue.name, 16, y + 15);
    r.vals.forEach((x, i) => {
      const b = bin(x, metric), xx = left + i * (cell + gap);
      g.beginPath(); g.roundRect(xx, y, cell, cell, 5);
      if (b < 0) { g.strokeStyle = hair; g.stroke(); } else { g.fillStyle = ORANGE_SEQ[b]; g.fill(); }
      if (r.spikes[i]) { g.beginPath(); g.arc(xx + cell - 5, y + 5, 2.5, 0, Math.PI * 2); g.fillStyle = SPIKE; g.fill(); }
    });
    g.textAlign = "right"; g.fillStyle = r.total == null ? muted : text;
    g.fillText(r.total == null ? "—" : metric === "Turnover" ? `${r.total.toFixed(1)}×` : fmtM(r.total), W - 16, y + 15);
    g.textAlign = "left";
  });
  g.font = "400 11px Inter, sans-serif"; g.fillStyle = muted;
  g.fillText("perpsonsolana.org · Daily, UTC", 16, H - 14);
  return c.toDataURL("image/png");
}
