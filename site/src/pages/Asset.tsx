import { FRESH, MARKETS, sampleTag, VENUE_BY_ID, VENUE_MARKETS, inScope, scopedVenues } from "../lib/data";
import { fmtFee, fmtM, fmtPrice, freshLabel, pctLabel, signed, splitM, tone } from "../lib/format";
import { useApp, useMobile } from "../lib/app";
import { costWhy, useAllInCost } from "../lib/costs";
import { BigNum, ChangePill, Dash, Link, SectionCard, SEG_COLORS, ShareBar, Swatch, VenueName } from "../components/ui";

export function AssetPage({ sym }: { sym: string }) {
  const { scope } = useApp();
  const mobile = useMobile();
  const mk = MARKETS[sym];
  const est = useAllInCost(sym);
  const rows = VENUE_MARKETS.filter((m) => m.sym === sym && inScope(VENUE_BY_ID[m.venueId], scope)).sort((a, b) => b.vol24h - a.vol24h)
    .map((m) => (est[m.venueId] != null ? { ...m, allInCostBps: est[m.venueId]! } : m));
  const vol = rows.reduce((a, r) => a + r.vol24h, 0);
  const ois = rows.map((r) => r.oi).filter((x): x is number => x != null);
  const oi = ois.length === rows.length && rows.length ? ois.reduce((a, b) => a + b, 0) : null;
  const funded = rows.map((r) => r.funding1h).filter((x): x is number => x != null);
  const avgFunding = funded.length ? funded.reduce((a, b) => a + b, 0) / funded.length : null;
  const costs = rows.filter((r) => r.allInCostBps != null);
  // "Lowest" only means something when at least two venues have an estimate.
  const best = costs.length ? costs.reduce((a, b) => (a.allInCostBps! <= b.allInCostBps! ? a : b)) : null;
  const maxVol = Math.max(...rows.map((r) => r.vol24h), 1);
  const missing = scopedVenues(scope).filter((v) => !rows.some((r) => r.venueId === v.id)).map((v) => v.name);
  const slices = rows.map((r, i) => ({ name: VENUE_BY_ID[r.venueId].name, pct: vol ? (r.vol24h / vol) * 100 : 0, color: SEG_COLORS[Math.min(i, 4)] }));

  return (
    <>
      <section className="row" style={{ justifyContent: "space-between", alignItems: "flex-end", gap: 24, flexWrap: "wrap", paddingTop: 16 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <span className="muted" style={{ fontSize: 15, fontWeight: 500 }}>{sym}-PERP · across {rows.length} venue{rows.length === 1 ? "" : "s"}{sampleTag("venueMarkets")}</span>
          <h1 style={{ margin: 0 }}><BigNum value={rows.length ? vol : null} format={splitM} size={mobile ? 60 : 88} unitSize={mobile ? 30 : 44} unitGap={4} why={`No venue in this scope lists ${sym}`} /></h1>
          <span className="muted" style={{ fontSize: 15 }}>24h {sym} volume on Solana perps · {freshLabel(FRESH.totals)}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: mobile ? "flex-start" : "flex-end", gap: 10 }}>
          <span style={{ fontSize: 36, lineHeight: 1, fontWeight: 500, letterSpacing: "-0.035em" }}>{fmtPrice(mk)}</span>
          <ChangePill v={mk.chg24h} suffix=" 24h" />
        </div>
      </section>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: mobile ? 12 : 20 }}>
        <Total label="Open interest" fresh={freshLabel(FRESH.totals)}>
          <BigNum value={oi} format={splitM} size={48} unitSize={26} why="Not every venue publishes per-market open interest" />
        </Total>
        <Total label="Avg funding 1h" fresh={freshLabel(FRESH.funding)}>
          <BigNum value={avgFunding} why={`No venue publishes funding for ${sym}`} format={(x) => ({ main: signed(x, 4).slice(0, -1), unit: "%" })} size={48} unitSize={26}
            color={avgFunding == null ? undefined : avgFunding >= 0 ? "var(--up)" : "var(--down)"} />
        </Total>
        <Total label={costs.length >= 2 ? "Lowest all-in cost" : "All-in cost, $100k"} fresh={costs.length ? "order book" : freshLabel(FRESH.price)}>
          {best ? (
            <span className="big">
              <span className="v" style={{ fontSize: 48, letterSpacing: "-0.04em" }}>{best.allInCostBps!.toFixed(1)}</span>
              <span className="u" style={{ fontSize: 26, marginLeft: 6 }}>bps</span>
              <span className="muted" style={{ fontSize: 15, marginLeft: 12 }}><VenueName id={best.venueId} name={VENUE_BY_ID[best.venueId].name} size={16} /></span>
            </span>
          ) : <span style={{ fontSize: 48, lineHeight: 1 }}><Dash why="All-in cost not estimated for this market yet" /></span>}
        </Total>
      </section>

      {rows.length > 0 && (
        <SectionCard>
          <div className="between">
            <h2 className="h2">Venue share</h2>
            <span className="cap">24h {sym} volume · {freshLabel(FRESH.totals)}</span>
          </div>
          <ShareBar slices={slices} label={`${sym} volume share: ${slices.map((s) => `${s.name} ${pctLabel(s.pct)}`).join(", ")}`} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 28px", fontSize: 14 }}>
            {slices.map((s) => <span key={s.name} className="row" style={{ gap: 8 }}><Swatch color={s.color} />{s.name}<span className="muted">{pctLabel(s.pct)}</span></span>)}
          </div>
        </SectionCard>
      )}

      <SectionCard pad="28px 0 12px" gap={12}>
        <div className="between" style={{ padding: "0 36px" }}>
          <h2 className="h2">Compare venues</h2>
          <span className="cap">All-in cost = taker fee + est. spread and impact on a $100k market order</span>
        </div>
        {rows.length === 0 ? (
          <p className="muted" style={{ margin: 0, padding: "12px 36px 20px", fontSize: 14 }}>No venue in this scope lists {sym}.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="tbl" style={{ minWidth: 920 }}>
              <caption className="sr-only">{sym} across venues</caption>
              <thead>
                <tr>
                  <th scope="col">Venue</th><th scope="col" className="l" style={{ width: "30%" }}>24h volume</th><th scope="col">Open interest</th>
                  <th scope="col">Funding 1h</th><th scope="col">Taker fee</th><th scope="col">All-in cost</th><th scope="col"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const v = VENUE_BY_ID[r.venueId];
                  const cta = v.tradeUrl ? { href: v.tradeUrl, label: `Trade on ${v.name}` } : { href: `/venues/${v.id}`, label: `View ${v.name}` };
                  return (
                    <tr key={r.venueId} style={{ cursor: "default" }}>
                      <td style={{ fontWeight: 500, padding: "20px 12px 20px 36px" }}><Link href={`/venues/${v.id}`} style={{ textDecoration: "none" }}><VenueName id={v.id} name={v.name} size={20} gap={10} /></Link></td>
                      <td className="l">
                        <div className="row" style={{ gap: 14 }}>
                          <span style={{ width: 84, fontWeight: 500 }}>{fmtM(r.vol24h)}</span>
                          <span aria-hidden style={{ flex: 1, height: 6, borderRadius: 999, background: "var(--active)", overflow: "hidden", display: "block" }}>
                            <span style={{ display: "block", height: "100%", width: `${(r.vol24h / maxVol) * 100}%`, background: "var(--accent)", borderRadius: 999 }} />
                          </span>
                        </div>
                      </td>
                      <td>{r.oi == null ? <Dash why="Per-market open interest not available yet" /> : fmtM(r.oi)}</td>
                      <td className={tone(r.funding1h)}>{r.funding1h == null ? <Dash why="Funding not published by this venue" /> : signed(r.funding1h, 4)}</td>
                      <td>{v.takerFee ? fmtFee(v.takerFee) : <Dash why="Fee schedule not published" />}</td>
                      <td>
                        <span className="row" style={{ gap: 8, justifyContent: "flex-end" }}>
                          {best && costs.length >= 2 && r === best && <span style={{ padding: "3px 9px", borderRadius: 999, fontSize: 12, fontWeight: 500, background: "var(--accent-soft)", color: "var(--accent-text)" }}>Lowest</span>}
                          <span style={{ fontWeight: 500 }}>{r.allInCostBps == null ? <Dash why={costWhy(r.venueId)} /> : `${r.allInCostBps.toFixed(1)} bps`}</span>
                        </span>
                      </td>
                      <td style={{ padding: "20px 36px 20px 12px" }}><Link href={cta.href} className="ghost-btn">{cta.label}</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <div className="cap" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "0 8px" }}>
        <span>{missing.length ? `${missing.join(missing.length > 2 ? ", " : " and ")} ${missing.length > 1 ? "don't" : "doesn't"} list ${sym}` : `Every venue in scope lists ${sym}`}</span>
        <span>{sampleTag("venueMarkets") ? "Per-market figures are sample data" : "All-in cost: order-book venues from their live books; pool venues show — until their impact models ship"}</span>
      </div>
    </>
  );
}

function Total({ label, fresh, children }: { label: string; fresh: string; children: React.ReactNode }) {
  return (
    <div className="card" style={{ padding: "26px 28px", display: "flex", flexDirection: "column", gap: 18, minWidth: 0 }}>
      <div className="row" style={{ justifyContent: "space-between" }}><span style={{ fontSize: 14, fontWeight: 500, color: "var(--muted)" }}>{label}</span><span className="cap">{fresh}</span></div>
      {children}
    </div>
  );
}
