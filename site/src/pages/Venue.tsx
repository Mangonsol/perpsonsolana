import { useState } from "react";
import { MARKETS, VENUE_BY_ID, VENUE_DAILY, VENUE_MARKETS, sampleTag, scopedTotals, type VenueId } from "../lib/data";
import { ago, arrow, dayLabel, fmtM, fmtPrice, freshLabel, signed, tone } from "../lib/format";
import { navigate, useApp, useMobile } from "../lib/app";
import { DIVERGING, LEGEND, THRESHOLDS } from "../lib/scales";
import { MarketMap, SPEC_VENUE } from "../components/MarketMap";
import { BigNum, ChangePill, Dash, Dot, Fresh, Legend, LineChart, Link, Segmented, SectionCard, VenueLogo } from "../components/ui";

const unitNum = (unit: string) => (v: number) => ({ main: String(+v.toFixed(1)), unit });

export function VenuePage({ id }: { id: VenueId }) {
  const v = VENUE_BY_ID[id];
  const { scope } = useApp();
  const mobile = useMobile();
  const [range, setRange] = useState<"7" | "30" | "90">("30");
  const [copied, setCopied] = useState(false);
  const markets = VENUE_MARKETS.filter((m) => m.venueId === id);
  const daily = VENUE_DAILY[id].slice(-Math.min(Number(range), VENUE_DAILY[id].length));
  const vols = daily.map((d) => d.volume ?? 0);
  const hi = Math.max(...vols, 1) * 1.15;
  const totals = scopedTotals("all");
  const share = (v.vol24h / totals.vol24h) * 100;
  const outOfScope = scope === "onchain" && v.type !== "Onchain";
  const step = hi > 200 ? 100 : hi > 100 ? 50 : hi > 20 ? 10 : hi > 4 ? 2 : 0.5;
  const grid = [step, step * 2].filter((g) => g < hi);

  // Healthy only when the feed is fresh and every cross-check passes.
  const failed = (v.checks ?? []).filter((c) => !c.ok);
  const status = v.fresh.kind !== "live" ? { cls: "flat", label: "Daily updates", why: "This venue updates once a day" }
    : v.fresh.agoSec > 900 ? { cls: "down", label: "Stale", why: `No update for ${ago(v.fresh.agoSec)}` }
    : failed.length ? { cls: "down", label: "Check failed", why: "Open interest differs from DefiLlama by more than 15%" }
    : { cls: "up", label: "Healthy", why: "Fresh feed; cross-checks pass" };
  const tiles = markets.map((m) => ({
    key: m.sym, sym: m.sym, v: m.vol24h, colorValue: MARKETS[m.sym].chg24h,
    sub: `${fmtM(m.vol24h)} · ${signed(MARKETS[m.sym].chg24h, 1)}`, aria: `${m.sym}, ${fmtM(m.vol24h)}, ${signed(MARKETS[m.sym].chg24h, 1)}`,
  }));

  return (
    <>
      <section style={{ display: "flex", flexDirection: "column", gap: 16, paddingTop: 16 }}>
        <nav aria-label="Breadcrumb" className="row muted" style={{ gap: 8, fontSize: 14 }}>
          <Link href="/protocols" style={{ color: "var(--muted)", textDecoration: "none" }}>Protocols</Link><span aria-hidden>/</span><span style={{ color: "var(--text)" }} aria-current="page">{v.name}</span>
        </nav>
        <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
          <h1 style={{ margin: 0, fontSize: mobile ? 44 : 64, lineHeight: 1, fontWeight: 500, letterSpacing: "-0.045em", display: "flex", alignItems: "center", gap: mobile ? 12 : 18 }}><VenueLogo id={v.id} size={mobile ? 40 : 56} />{v.name}</h1>
          <span className={`badge ${v.type === "Hybrid" ? "hybrid" : ""}`} style={{ padding: "6px 12px", fontSize: 13 }}>{v.type}</span>
        </div>
        <div className="row muted" style={{ gap: 12, flexWrap: "wrap", fontSize: 13 }}>
          <span>Program ID</span>
          <span className="row" style={{ gap: 8, padding: "6px 8px 6px 12px", borderRadius: 999, border: "1px solid var(--hair)", fontFamily: "'Geist Mono', ui-monospace, Menlo, monospace", fontSize: 13, color: "var(--text)", maxWidth: "100%" }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{v.programId ?? <span className="muted" title="Program ID not confirmed yet">[PROGRAM ID] · sample</span>}</span>
            {v.programId && (
              <button type="button" aria-label="Copy program ID" title={copied ? "Copied" : "Copy"}
                onClick={() => { navigator.clipboard?.writeText(v.programId!); setCopied(true); setTimeout(() => setCopied(false), 1400); }}
                style={{ width: 24, height: 24, border: 0, borderRadius: "50%", background: "var(--active)", color: copied ? "var(--up)" : "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flex: "none" }}>
                <svg aria-hidden width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{copied ? <path d="M5 12l5 5 9-10" /> : <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>}</svg>
              </button>
            )}
          </span>
          <span className="row" style={{ gap: 6 }}><Dot live={v.fresh.kind === "live"} />Updated {freshLabel(v.fresh)}</span>
          {outOfScope && <span style={{ color: "var(--text)" }}>Hybrid venue · hidden from totals while "Onchain" is selected</span>}
        </div>
      </section>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: mobile ? 12 : 20 }}>
        <KeyNum label="24h volume" foot={<ChangePill v={v.chg7d} suffix={` 7d${sampleTag("venue7d", " · sample")}`} why="Not enough daily history yet" />}>
          <BigNum value={v.vol24h} format={(x) => ({ main: fmtM(x).slice(0, -1), unit: fmtM(x).slice(-1) })} size={52} unitSize={28} />
        </KeyNum>
        <KeyNum label="Open interest" foot={<span className="cap">{v.oi == null ? "not published" : freshLabel(v.fresh)}</span>}>
          <BigNum value={v.oi} format={(x) => ({ main: fmtM(x).slice(0, -1), unit: fmtM(x).slice(-1) })} size={52} unitSize={28} why="Open interest not published by this venue" />
        </KeyNum>
        <KeyNum label="Taker fee" foot={<span className="cap">daily</span>}>
          {v.takerFee
            ? v.takerFee.lo === v.takerFee.hi
              ? <BigNum value={v.takerFee.lo} format={unitNum("bps")} size={52} unitSize={28} unitGap={6} />
              : <span className="big"><span className="v" style={{ fontSize: 52, letterSpacing: "-0.04em" }}>{v.takerFee.lo}–{v.takerFee.hi}</span><span className="u" style={{ fontSize: 28, marginLeft: 6 }}>bps</span></span>
            : <span style={{ fontSize: 52, lineHeight: 1 }}><Dash why="Fee schedule not published" /></span>}
        </KeyNum>
        <KeyNum label="Share of Solana perps" foot={<span className="cap">24h · {freshLabel(v.fresh)}</span>}>
          <BigNum value={share} format={(x) => ({ main: x < 0.1 ? "<0.1" : x.toFixed(1), unit: "%" })} size={52} unitSize={28} />
        </KeyNum>
      </section>

      <SectionCard pad={mobile ? "22px" : "28px 36px 24px"} gap={18}>
        <div className="row" style={{ justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div className="row" style={{ alignItems: "baseline", gap: 12 }}><h2 className="h2">Daily volume</h2><span className="cap">{sampleTag("daily", "Sample data · ")}daily, UTC{daily.some((d) => d.volume == null) ? " · gaps not reported yet" : ""}</span></div>
          <Segmented label="Range" className="on-page" value={range} onChange={setRange}
            options={[{ id: "7", label: "7D" }, { id: "30", label: "30D" }, { id: "90", label: "90D", disabled: true, title: "Only 30 days of history so far" }]} />
        </div>
        <LineChart values={vols} height={220} lo={0} hi={hi} grid={grid} label={`${v.name} daily volume over ${daily.length} days`} />
        <div className="row cap" style={{ justifyContent: "space-between" }}>
          <span>{dayLabel(daily[0].date)}</span>{daily.length > 7 && <span>{dayLabel(daily[Math.floor((daily.length - 1) / 2)].date)}</span>}<span>{dayLabel(daily.at(-1)!.date)}</span>
        </div>
      </SectionCard>

      {tiles.length > 0 && (
        <SectionCard pad={mobile ? "20px 12px 16px" : "28px 28px 24px"} gap={18}>
          <div className="between" style={{ padding: "0 8px" }}>
            <div className="row" style={{ alignItems: "baseline", gap: 12, flexWrap: "wrap" }}><h2 className="h2">{v.name} market map</h2><span className="cap">Size: 24h volume · Color: 24h change{sampleTag("venueMarkets")}</span></div>
            <Legend steps={DIVERGING} lo={LEGEND.change.lo} hi={LEGEND.change.hi} w={18} />
          </div>
          <MarketMap flat={tiles} spec={SPEC_VENUE} thresholds={THRESHOLDS.change} />
        </SectionCard>
      )}

      <SectionCard pad="28px 0 12px" gap={12}>
        <div className="between" style={{ padding: "0 36px" }}>
          <h2 className="h2">Markets</h2>
          <span className="cap">{markets.length} market{markets.length === 1 ? "" : "s"}{sampleTag("venueMarkets")}</span>
        </div>
        {markets.length === 0 ? (
          <p className="muted" style={{ margin: 0, padding: "12px 36px 20px", fontSize: 14 }}>Per-market data is not published by {v.name} yet. Venue totals above are tracked daily.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="tbl" style={{ minWidth: 860 }}>
              <caption className="sr-only">{v.name} markets</caption>
              <thead><tr><th scope="col">Market</th><th scope="col">Price</th><th scope="col">24h change</th><th scope="col">24h volume</th><th scope="col">Open interest</th><th scope="col">Funding 1h</th><th scope="col">Updated</th></tr></thead>
              <tbody>
                {markets.map((m) => {
                  const mk = MARKETS[m.sym];
                  return (
                    <tr key={m.sym} onClick={() => navigate(`/assets/${m.sym}`)}>
                      <td style={{ fontWeight: 500 }}><Link href={`/assets/${m.sym}`} style={{ textDecoration: "none" }} onClick={(e) => e.stopPropagation()}>{m.sym}<span className="muted" style={{ fontWeight: 400 }}>-PERP</span></Link></td>
                      <td>{fmtPrice(mk)}</td>
                      <td className={mk.chg24h >= 0 ? "up" : "down"}>{arrow(mk.chg24h)}</td>
                      <td style={{ fontWeight: 500 }}>{fmtM(m.vol24h)}</td>
                      <td>{m.oi == null ? <Dash why="Per-market open interest not available yet" /> : fmtM(m.oi)}</td>
                      <td className={tone(m.funding1h)}>{m.funding1h == null ? <Dash why="Funding not published for this market" /> : signed(m.funding1h, 4)}</td>
                      <td><Fresh f={v.fresh} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard pad={mobile ? "22px" : "28px 36px 32px"} gap={22}>
        <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
          <h2 className="h2">Data health</h2>
          <span className={`pill ${status.cls}`} style={{ display: "inline-flex", alignItems: "center", gap: 6 }} title={status.why}><Dot live={status.cls === "up"} />{status.label}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 1, background: "var(--hair)", border: "1px solid var(--hair)", borderRadius: 18, overflow: "hidden" }}>
          {[
            { l: "Source", v: v.source },
            { l: "Last update", v: freshLabel(v.fresh) },
            { l: "Coverage", v: markets.length ? `${markets.length} of ${markets.length} markets` : "Venue totals only" },
            { l: "Fees", v: v.feeSource },
            ...(v.checks ?? []).map((c) => ({
              l: "Open interest vs DefiLlama",
              v: c.diffPct == null ? "No reference value" : `${c.ok ? "Within" : "Off by"} ${Math.abs(c.diffPct).toFixed(1)}% · ${fmtM(c.ours)} vs ${fmtM(c.ref)}`,
              sub: `${c.refSource.replace("DefiLlama open-interest ", "DefiLlama day ")} · checked ${ago(c.agoSec)} · passes within 15%`,
              bad: !c.ok,
            })),
          ].map((c: { l: string; v: string; sub?: string; bad?: boolean }) => (
            <div key={c.l} style={{ background: "var(--card)", padding: "18px 20px", display: "flex", flexDirection: "column", gap: 8 }}>
              <span className="cap">{c.l}</span><span className={c.bad ? "down" : undefined} style={{ fontSize: 16, fontWeight: 500 }}>{c.v}</span>
              {c.sub && <span className="cap">{c.sub}</span>}
            </div>
          ))}
        </div>
      </SectionCard>
    </>
  );
}

function KeyNum({ label, foot, children }: { label: string; foot: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="card" style={{ padding: "26px 28px", display: "flex", flexDirection: "column", gap: 18, minWidth: 0 }}>
      <span style={{ fontSize: 14, fontWeight: 500, color: "var(--muted)" }}>{label}</span>
      {children}
      <div style={{ display: "flex" }}>{foot}</div>
    </div>
  );
}
