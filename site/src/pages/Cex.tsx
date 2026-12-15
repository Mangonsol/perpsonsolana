import { useMemo, useState } from "react";
import { useFeed } from "../lib/feed";
import { MARKETS } from "../lib/data";
import { ago, fmtM } from "../lib/format";
import { navigate, useMobile } from "../lib/app";
import { Dash, Dot, Link, Segmented, SectionCard } from "../components/ui";
import { PageHead } from "./Misc";

// Solana vs CEX perps (backend: functions/ingestCex.ts, CoinGecko derivatives data).
interface CexDoc {
  symbol: string; cgId: string; onSolana: boolean;
  solOi?: number; solVol?: number; solVenues: number; solFunding1h?: number; solPremBps?: number;
  binOi?: number; okxOi?: number; bybOi?: number; hlOi?: number;
  cexOi: number; cexVol: number; hlVol?: number;
  cexBasisBps?: number; hlBasisBps?: number; cexFunding8h?: number; hlFunding1h?: number;
  solShareOi?: number; exchanges: number; updatedAt: number;
}
interface VenueDoc { id: string; name: string; kind: "solana" | "cex" | "onchain" | "all"; oiUsd?: number; vol24hUsd?: number; pairs?: number; updatedAt: number }

const MAX_AGE_S = 3 * 3600;
const M = (usd?: number | null) => (usd == null ? null : usd / 1e6);
const money = (usd?: number | null) => {
  if (usd == null) return "—";
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(usd >= 1e10 ? 1 : 2)}B`;
  return fmtM(M(usd));
};
const pct = (x?: number | null, d = 1) => (x == null ? null : `${(x * 100).toFixed(x * 100 < 0.1 ? 2 : d)}%`);
const bps = (x?: number | null) => (x == null ? null : `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(1)}`);
/** Annualized funding, % per year, from a fraction per hour. */
const apr1h = (f?: number | null) => (f == null ? null : f * 24 * 365 * 100);
const aprLabel = (a: number | null) => (a == null ? null : `${a > 0 ? "+" : a < 0 ? "−" : ""}${Math.abs(a).toFixed(1)}%`);
const tone = (x: number | null | undefined, dead = 0) => (x == null || Math.abs(x) <= dead ? "" : x > 0 ? "up" : "down");

function useCex() {
  const docs = useFeed("cex"), venues = useFeed("cexvenues");
  const now = Math.floor(Date.now() / 1000);
  const all = Array.isArray(docs.data) ? (docs.data as CexDoc[]) : [];
  const at = all.length ? Math.max(...all.map((d) => d.updatedAt)) : null;
  const fresh = at == null ? [] : all.filter((d) => at - d.updatedAt < MAX_AGE_S);
  const vs = Array.isArray(venues.data) ? (venues.data as VenueDoc[]) : [];
  return { docs: fresh, venues: vs, at, now, loading: docs.data === undefined && !docs.error };
}

export function CexPage() {
  const { docs, venues, at, now, loading } = useCex();
  const sol = docs.filter((d) => d.onSolana);
  const missing = docs.filter((d) => !d.onSolana);
  return (
    <>
      <PageHead title="Solana vs CEX" sub="How Solana perps compare with Binance, OKX, Bybit and Hyperliquid: share of the market, price and funding gaps, and the big markets Solana doesn't list yet." />
      {loading ? <p className="muted">Loading…</p> : docs.length === 0 ? (
        <SectionCard><p className="muted" style={{ margin: 0 }}>The comparison hasn't been published yet. It refreshes hourly from CoinGecko's derivatives data.</p></SectionCard>
      ) : (
        <>
          <Headline venues={venues} missing={missing.length} />
          <ShareCard venues={venues} at={at} now={now} />
          <MarketsCard rows={sol} at={at} now={now} />
          <MissingCard rows={missing} at={at} now={now} />
        </>
      )}
    </>
  );
}

function Headline({ venues, missing }: { venues: VenueDoc[]; missing: number }) {
  const mobile = useMobile();
  const v = (id: string) => venues.find((x) => x.id === id);
  const sol = v("solana"), hl = v("hl");
  const big = ["bin", "okx", "byb", "hl"].map(v).filter((x): x is VenueDoc => !!x);
  const bigOi = big.reduce((a, x) => a + (x.oiUsd ?? 0), 0);
  const share = sol?.oiUsd != null && bigOi ? sol.oiUsd / (sol.oiUsd + bigOi) : null;
  const vsHl = sol?.oiUsd != null && hl?.oiUsd ? sol.oiUsd / hl.oiUsd : null;
  const stat = (label: string, value: string, note: string) => (
    <div className="card" style={{ flex: "1 1 240px", padding: mobile ? 18 : "24px 28px", display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
      <span className="cap">{label}</span>
      <span style={{ fontSize: mobile ? 28 : 38, fontWeight: 500, letterSpacing: "-0.03em", lineHeight: 1.1 }}>{value}</span>
      <span className="cap">{note}</span>
    </div>
  );
  return (
    <section style={{ display: "flex", flexWrap: "wrap", gap: mobile ? 12 : 20 }} aria-label="Summary">
      {stat("Solana's share of crypto perps OI", pct(share, 2) ?? "—", "vs Binance, OKX, Bybit and Hyperliquid combined")}
      {stat("Solana vs Hyperliquid", vsHl == null ? "—" : `${(vsHl * 100).toFixed(1)}%`, `Solana perps open interest as a share of Hyperliquid's (${money(hl?.oiUsd)})`)}
      {stat("Big markets missing on Solana", String(missing), "Coins with $1M+ open interest elsewhere and no Solana perp")}
    </section>
  );
}

function CardHead({ title, sub, at, now, right }: { title: string; sub: string; at: number | null; now: number; right?: React.ReactNode }) {
  return (
    <div className="between" style={{ padding: "0 8px", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: "1 1 360px", minWidth: 0 }}>
        <h2 className="h2">{title}</h2>
        <span className="cap">{sub}</span>
      </div>
      <div className="row" style={{ gap: 12 }}>
        {right}
        {at && <span className="fresh"><Dot live={now - at < 2 * 3600} />{ago(now - at)}</span>}
      </div>
    </div>
  );
}

function Attribution({ extra }: { extra?: string }) {
  return (
    <p className="cap" style={{ margin: 0, padding: "0 8px" }}>
      Exchange open interest, volume, basis and CEX funding: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">Data provided by CoinGecko</a>.{extra ? ` ${extra}` : ""}
    </p>
  );
}

function ShareCard({ venues, at, now }: { venues: VenueDoc[]; at: number | null; now: number }) {
  const mobile = useMobile();
  const [metric, setMetric] = useState<"oi" | "vol">("oi");
  const order = ["bin", "okx", "hl", "byb", "solana"];
  const rows = order.map((id) => venues.find((v) => v.id === id)).filter((v): v is VenueDoc => !!v);
  const val = (v: VenueDoc) => (metric === "oi" ? v.oiUsd : v.vol24hUsd) ?? 0;
  const max = Math.max(1, ...rows.map(val));
  const total = rows.reduce((a, v) => a + val(v), 0);
  const all = venues.find((v) => v.id === "all");
  const sol = venues.find((v) => v.id === "solana");
  return (
    <SectionCard pad={mobile ? "22px 14px" : "28px 28px 24px"} gap={18}>
      <CardHead title="Where perps trade" at={at} now={now}
        sub="Crypto perps only: Solana's FX, stock and commodity markets are left out so it compares like for like."
        right={<Segmented label="Metric" className="on-page" value={metric} onChange={setMetric} options={[{ id: "oi", label: "Open interest" }, { id: "vol", label: "24h volume" }]} />} />
      <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "0 8px" }}>
        {rows.map((v) => {
          const x = val(v);
          const isSol = v.id === "solana";
          return (
            <div key={v.id} style={{ display: "grid", gridTemplateColumns: mobile ? "92px minmax(0,1fr) 70px" : "170px minmax(0,1fr) 90px 64px", alignItems: "center", gap: mobile ? 10 : 18, minHeight: 32, fontSize: mobile ? 14 : 15 }}>
              <span style={{ fontWeight: isSol ? 600 : 400 }}>{isSol ? "Solana" : v.name}{v.kind === "onchain" && !mobile ? <span className="cap"> · onchain</span> : null}</span>
              <span style={{ height: 8, borderRadius: 999, background: "var(--hair)", overflow: "hidden" }}>
                <span style={{ display: "block", height: "100%", width: `${Math.max((x / max) * 100, 0.6)}%`, background: isSol ? "var(--accent)" : "var(--muted)", borderRadius: 999 }} />
              </span>
              <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: isSol ? 600 : 400 }}>{money(x)}</span>
              {!mobile && <span className="muted" style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{pct(total ? x / total : null, 1)}</span>}
            </div>
          );
        })}
      </div>
      {all && sol && (
        <p className="cap" style={{ margin: 0, padding: "0 8px" }}>
          Across all {all.pairs} derivatives exchanges CoinGecko tracks ({money(metric === "oi" ? all.oiUsd : all.vol24hUsd)}), Solana is {pct(((metric === "oi" ? sol.oiUsd : sol.vol24hUsd) ?? 0) / ((metric === "oi" ? all.oiUsd : all.vol24hUsd) || 1), 3)}. Exchange-reported volume includes wash trading on some smaller exchanges.
        </p>
      )}
      <Attribution extra="Solana: venue APIs, crypto markets only." />
    </SectionCard>
  );
}

function SymbolCell({ d }: { d: CexDoc }) {
  return MARKETS[d.symbol] ? <Link href={`/assets/${d.symbol}`} style={{ fontWeight: 500, textDecoration: "none" }}>{d.symbol}</Link> : <span style={{ fontWeight: 500 }}>{d.symbol}</span>;
}

function MarketsCard({ rows, at, now }: { rows: CexDoc[]; at: number | null; now: number }) {
  const [view, setView] = useState<"price" | "funding">("price");
  const sorted = useMemo(() => [...rows].sort((a, b) => (b.solOi ?? 0) - (a.solOi ?? 0)).slice(0, 40), [rows]);
  const elsewhere = (d: CexDoc) => d.cexOi + (d.hlOi ?? 0);
  return (
    <SectionCard pad="28px 28px 24px" gap={18}>
      <CardHead title="Solana markets vs the rest" at={at} now={now}
        sub={view === "price"
          ? "Premium: perp price over spot, in basis points (1 bp = 0.01%). Solana is measured against CoinGecko spot, each exchange against its own index. A gap means Solana traders pay up (or get paid) more than elsewhere."
          : "Funding, annualized. Hyperliquid settles hourly, so every market compares. CEX funding is shown only for BTC, ETH and SOL: CoinGecko doesn't publish each market's settlement period, and Binance settles many altcoins every 4h."}
        right={<Segmented label="Compare" className="on-page" value={view} onChange={setView} options={[{ id: "price", label: "Premium" }, { id: "funding", label: "Funding" }]} />} />
      <div style={{ overflowX: "auto" }}>
        <table className="tbl" style={{ minWidth: 820 }}>
          <caption className="sr-only">Solana perps markets compared with Binance, OKX, Bybit and Hyperliquid</caption>
          <thead><tr>
            <th scope="col">Token</th><th scope="col">Solana OI</th><th scope="col">OI elsewhere</th><th scope="col">Solana share</th>
            {view === "price" ? <>
              <th scope="col">Solana premium</th><th scope="col">CEX premium</th><th scope="col">Hyperliquid premium</th><th scope="col">Gap vs CEX</th>
            </> : <>
              <th scope="col">Solana funding</th><th scope="col">Hyperliquid funding</th><th scope="col">CEX funding</th><th scope="col">Gap vs Hyperliquid</th>
            </>}
          </tr></thead>
          <tbody>
            {sorted.map((d) => {
              const gapCex = d.solPremBps != null && d.cexBasisBps != null ? d.solPremBps - d.cexBasisBps : null;
              const sF = apr1h(d.solFunding1h), hF = apr1h(d.hlFunding1h);
              const cF = d.cexFunding8h == null ? null : d.cexFunding8h * 3 * 365 * 100;
              const gapHl = sF != null && hF != null ? sF - hF : null;
              return (
                <tr key={d.cgId} onClick={() => MARKETS[d.symbol] && navigate(`/assets/${d.symbol}`)}>
                  <td><SymbolCell d={d} /></td>
                  <td>{money(d.solOi)}</td>
                  <td>{elsewhere(d) ? money(elsewhere(d)) : <Dash why="Not listed on Binance, OKX, Bybit or Hyperliquid" />}</td>
                  <td style={{ fontWeight: 500 }}>{pct(d.solShareOi) ?? <Dash />}</td>
                  {view === "price" ? <>
                    <td className={tone(d.solPremBps, 5)}>{bps(d.solPremBps) ?? <Dash why="No usable Solana mark or CoinGecko spot" />}</td>
                    <td className={tone(d.cexBasisBps, 5)}>{bps(d.cexBasisBps) ?? <Dash why="Not listed on Binance, OKX or Bybit" />}</td>
                    <td className={tone(d.hlBasisBps, 5)}>{bps(d.hlBasisBps) ?? <Dash why="Not listed on Hyperliquid" />}</td>
                    <td style={{ fontWeight: 500 }} className={tone(gapCex, 5)}>{bps(gapCex) ?? <Dash why="Needs both a Solana and a CEX premium" />}</td>
                  </> : <>
                    <td className={tone(sF)}>{aprLabel(sF) ?? <Dash why="No Solana venue publishes funding for this market (Jupiter charges a borrow fee instead)" />}</td>
                    <td className={tone(hF)}>{aprLabel(hF) ?? <Dash why="Not listed on Hyperliquid" />}</td>
                    <td className={tone(cF)}>{aprLabel(cF) ?? <Dash why="Shown for BTC, ETH and SOL only: settlement period not published for other CEX markets" />}</td>
                    <td style={{ fontWeight: 500 }} className={tone(gapHl, 0.5)}>{aprLabel(gapHl) ?? <Dash why="Needs both Solana and Hyperliquid funding" />}</td>
                  </>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Attribution extra={view === "funding" ? "Hyperliquid funding: Hyperliquid's public API (CoinGecko rounds it to 0.001%). Solana funding: OI-weighted across Phoenix, GM Trade, Imperial and Fermi." : "Solana marks: venue APIs, OI-weighted across venues."} />
    </SectionCard>
  );
}

function MissingCard({ rows, at, now }: { rows: CexDoc[]; at: number | null; now: number }) {
  const mobile = useMobile();
  const sorted = useMemo(() => [...rows].sort((a, b) => b.cexOi + (b.hlOi ?? 0) - (a.cexOi + (a.hlOi ?? 0))).slice(0, 25), [rows]);
  return (
    <SectionCard pad={mobile ? "22px 14px" : "28px 28px 24px"} gap={18}>
      <CardHead title="Big elsewhere, missing on Solana" at={at} now={now}
        sub="The largest perps markets on Binance, OKX, Bybit and Hyperliquid that no Solana venue lists: where Solana perps could grow next." />
      <div style={{ overflowX: "auto" }}>
        <table className="tbl" style={{ minWidth: 640 }}>
          <caption className="sr-only">Perps markets with large open interest elsewhere and no Solana listing</caption>
          <thead><tr>
            <th scope="col">Token</th><th scope="col">Open interest</th><th scope="col">24h volume</th><th scope="col">Listed on</th><th scope="col">Hyperliquid</th>
          </tr></thead>
          <tbody>
            {sorted.map((d) => (
              <tr key={d.cgId}>
                <td><a href={`https://www.coingecko.com/en/coins/${d.cgId}`} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 500, textDecoration: "none" }}>{d.symbol}</a></td>
                <td>{money(d.cexOi + (d.hlOi ?? 0))}</td>
                <td>{money(d.cexVol + (d.hlVol ?? 0))}</td>
                <td>{d.exchanges} of 4</td>
                <td>{d.hlOi ? money(d.hlOi) : <span className="muted">Not listed</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Attribution />
    </SectionCard>
  );
}
