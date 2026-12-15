import { useMemo, useState } from "react";
import { useFeed } from "../lib/feed";
import { MARKETS, VENUE_BY_ID, type VenueId } from "../lib/data";
import { ago, DASH, fmtM } from "../lib/format";
import { navigate, useMobile } from "../lib/app";
import { Dash, Dot, Link, Segmented, SectionCard } from "../components/ui";
import { PageHead } from "./Misc";

// Risk radar: our perps data joined with CoinGecko spot (backend: functions/ingestRisk.ts).
interface RiskDoc {
  symbol: string; cgId: string; home: "solana" | "other"; mint?: string;
  spot?: number; spotChange24h?: number; mcap?: number; oiUsd?: number; venueCount: number;
  dexLiqUsd?: number; dexVol24h?: number; oiToLiq?: number;
  premPhoenix?: number; premJupiter?: number; premGmtrade?: number; premImperial?: number; premFermi?: number;
  maxAbsPremBps?: number; updatedAt: number;
}
const PREM: { venue: VenueId; key: keyof RiskDoc; book: boolean }[] = [
  { venue: "phoenix", key: "premPhoenix", book: true },
  { venue: "imperial", key: "premImperial", book: true },
  { venue: "fermi", key: "premFermi", book: true },
  { venue: "jupiter", key: "premJupiter", book: false },
  { venue: "gmtrade", key: "premGmtrade", book: false },
];
const MAX_AGE_S = 2 * 3600;
const m = (usd?: number) => (usd == null ? null : usd / 1e6);

function useRisk() {
  const q = useFeed("risk");
  const now = Math.floor(Date.now() / 1000);
  // Drop rows left over from markets that vanished (older than the newest run by > 2h). A late
  // pipeline run doesn't blank the page: the whole snapshot just shows its age ("Stale").
  const all = Array.isArray(q.data) ? (q.data as RiskDoc[]) : [];
  const at = all.length ? Math.max(...all.map((d) => d.updatedAt)) : null;
  const docs = at == null ? [] : all.filter((d) => at - d.updatedAt < MAX_AGE_S);
  return { docs, at, loading: q.data === undefined && !q.error, now };
}

export function RiskPage() {
  const { docs, at, loading, now } = useRisk();
  const native = docs.filter((d) => d.home === "solana" && d.dexLiqUsd != null && d.oiUsd != null);
  const over = native.filter((d) => (d.oiToLiq ?? 0) >= 1);
  return (
    <>
      <PageHead title="Risk radar" sub="Solana perps measured against CoinGecko spot data: where open interest outgrows onchain liquidity, and where perps trade away from spot." />
      {loading ? <p role="status" className="muted" style={{ margin: 0 }}>Loading risk data…</p> : docs.length === 0 ? (
        <SectionCard><p className="muted" style={{ margin: 0 }}>No risk data yet. The CoinGecko feed updates every 30 minutes.</p></SectionCard>
      ) : (
        <>
          <Headline native={native} over={over} />
          <LiquidityCard rows={native} at={at} now={now} />
          <PremiumCard rows={docs} at={at} now={now} />
        </>
      )}
    </>
  );
}

function Headline({ native, over }: { native: RiskDoc[]; over: RiskDoc[] }) {
  const mobile = useMobile();
  const top = [...native].sort((a, b) => (b.oiToLiq ?? 0) - (a.oiToLiq ?? 0))[0];
  const stat = (label: string, value: string, note?: string) => (
    <div className="card" style={{ flex: "1 1 220px", padding: mobile ? "18px 20px" : "24px 28px", display: "flex", flexDirection: "column", gap: 8 }}>
      <span className="cap">{label}</span>
      <span style={{ fontSize: mobile ? 30 : 40, fontWeight: 500, letterSpacing: "-0.03em", lineHeight: 1 }}>{value}</span>
      {note && <span className="cap">{note}</span>}
    </div>
  );
  return (
    <section style={{ display: "flex", flexWrap: "wrap", gap: mobile ? 12 : 20 }} aria-label="Summary">
      {stat("Solana-native tokens with perps", native.length ? String(native.length) : DASH, "Home chain Solana per CoinGecko")}
      {stat("Perps bigger than spot", native.length ? String(over.length) : DASH, "Open interest ≥ Solana DEX liquidity")}
      {stat("Most stretched", top ? `${top.symbol} ${ratio(top.oiToLiq)}` : DASH, top ? `${fmtM(m(top.oiUsd))} OI on ${fmtM(m(top.dexLiqUsd))} DEX liquidity` : undefined)}
    </section>
  );
}

const ratio = (r?: number) => (r == null ? DASH : r >= 10 ? `${r.toFixed(0)}×` : r >= 1 ? `${r.toFixed(1)}×` : r < 0.01 ? "<0.01×" : `${r.toFixed(2)}×`);
function Tier({ r }: { r?: number }) {
  if (r == null) return <Dash why="No Solana DEX liquidity from CoinGecko" />;
  const [cls, label] = r >= 1 ? ["down", "Perps > spot"] : r >= 0.25 ? ["flat", "Elevated"] : ["up", "Low"];
  return <span className={`pill ${cls}`}>{label}</span>;
}

function SymbolCell({ d }: { d: RiskDoc }) {
  return MARKETS[d.symbol] ? <Link href={`/assets/${d.symbol}`} style={{ fontWeight: 500, textDecoration: "none" }}>{d.symbol}</Link> : <span style={{ fontWeight: 500 }}>{d.symbol}</span>;
}

function CardHead({ title, sub, at, now }: { title: string; sub: string; at: number | null; now: number }) {
  return (
    <div className="between" style={{ padding: "0 8px" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <h2 className="h2">{title}</h2>
        <span className="cap">{sub}</span>
      </div>
      {at && <span className="fresh"><Dot live={now - at < 3600} />{ago(now - at)}</span>}
    </div>
  );
}

function Attribution({ what }: { what: string }) {
  return (
    <p className="cap" style={{ margin: 0, padding: "0 8px" }}>
      {what}: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer">Data provided by CoinGecko</a>. Open interest and perp prices: venue APIs.
    </p>
  );
}

function LiquidityCard({ rows, at, now }: { rows: RiskDoc[]; at: number | null; now: number }) {
  const sorted = useMemo(() => [...rows].sort((a, b) => (b.oiToLiq ?? 0) - (a.oiToLiq ?? 0)), [rows]);
  return (
    <SectionCard pad="28px 28px 24px" gap={18}>
      <CardHead title="Perps vs Solana spot liquidity" now={now} at={at}
        sub="Open interest across all five venues ÷ the total value locked in the token's Solana DEX pools. Above 1×, a squeeze or liquidation cascade can move spot more than it can absorb. SOL is left out: it is one side of nearly every pool." />
      {sorted.length === 0 ? (
        <p className="muted" style={{ margin: 0, padding: "0 8px" }}>Solana DEX liquidity hasn't loaded yet: it comes from CoinGecko's onchain data, which needs the API key on the backend.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="tbl" style={{ minWidth: 760 }}>
            <caption className="sr-only">Solana-native tokens by perps open interest relative to Solana DEX liquidity</caption>
            <thead><tr>
              <th scope="col">Token</th><th scope="col">Perps OI</th><th scope="col">Solana DEX liquidity</th><th scope="col">OI ÷ liquidity</th>
              <th scope="col">Risk</th><th scope="col">DEX 24h volume</th><th scope="col">Spot 24h</th>
            </tr></thead>
            <tbody>
              {sorted.map((d) => (
                <tr key={d.symbol} onClick={() => MARKETS[d.symbol] && navigate(`/assets/${d.symbol}`)}>
                  <td><SymbolCell d={d} /></td>
                  <td>{fmtM(m(d.oiUsd))}</td>
                  <td>{fmtM(m(d.dexLiqUsd))}</td>
                  <td style={{ fontWeight: 500 }}>{ratio(d.oiToLiq)}</td>
                  <td><Tier r={d.oiToLiq} /></td>
                  <td>{d.dexVol24h == null ? <Dash why="Not reported by CoinGecko" /> : fmtM(m(d.dexVol24h))}</td>
                  <td className={d.spotChange24h == null ? "" : d.spotChange24h >= 0 ? "up" : "down"}>{d.spotChange24h == null ? <Dash why="Not reported by CoinGecko" /> : `${d.spotChange24h >= 0 ? "+" : "−"}${Math.abs(d.spotChange24h).toFixed(1)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Attribution what="Solana DEX liquidity, DEX volume and spot change" />
    </SectionCard>
  );
}

function PremiumCard({ rows, at, now }: { rows: RiskDoc[]; at: number | null; now: number }) {
  const mobile = useMobile();
  const [which, setWhich] = useState<"book" | "all">("book");
  const cols = PREM.filter((p) => which === "all" || p.book);
  const shown = useMemo(() => rows
    .map((d) => ({ d, max: Math.max(-1, ...cols.map((c) => Math.abs((d[c.key] as number | undefined) ?? -1))) }))
    .filter((x) => x.max >= 0)
    .sort((a, b) => b.max - a.max)
    .slice(0, 40), [rows, which]);
  return (
    <SectionCard pad="28px 28px 24px" gap={18}>
      <div className="between" style={{ alignItems: "flex-start" }}>
        <CardHead title="Perp premium vs spot" now={now} at={null}
          sub="Each venue's mark price vs CoinGecko spot, in basis points (1 bp = 0.01%). Positive: perps trade above spot, longs are paying up." />
        <Segmented label="Venues" className="on-page" value={which} onChange={setWhich}
          options={[{ id: "book", label: mobile ? "Order books" : "Order-book venues" }, { id: "all", label: "All venues" }]} />
      </div>
      {which === "all" && <p className="cap" style={{ margin: 0, padding: "0 8px" }}>Jupiter and GM Trade price from oracles, so their gap to CoinGecko mostly reflects oracle timing, not trader demand.</p>}
      <div style={{ overflowX: "auto" }}>
        <table className="tbl" style={{ minWidth: 640 }}>
          <caption className="sr-only">Perp mark price premium to CoinGecko spot by venue</caption>
          <thead><tr>
            <th scope="col">Market</th><th scope="col">Spot (CoinGecko)</th>
            {cols.map((c) => <th key={c.venue} scope="col">{VENUE_BY_ID[c.venue]?.name ?? c.venue}</th>)}
          </tr></thead>
          <tbody>
            {shown.map(({ d }) => (
              <tr key={d.symbol} onClick={() => MARKETS[d.symbol] && navigate(`/assets/${d.symbol}`)}>
                <td><SymbolCell d={d} /></td>
                <td>{d.spot == null ? <Dash /> : `$${fmtSpot(d.spot)}`}</td>
                {cols.map((c) => { const v = d[c.key] as number | undefined; return (
                  <td key={c.venue} className={v == null ? "" : Math.abs(v) < 5 ? "" : v > 0 ? "up" : "down"}>{v == null ? <Dash why={`No ${VENUE_BY_ID[c.venue]?.name ?? c.venue} market`} /> : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}`}</td>
                ); })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Attribution what="Spot prices" />
      {at && <span className="cap" style={{ padding: "0 8px" }}>Updated {ago(now - at)}. Perp marks and CoinGecko prices are read in the same run, seconds apart.</span>}
    </SectionCard>
  );
}

function fmtSpot(p: number) {
  if (p >= 1000) return p.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (p >= 1) return p.toFixed(2);
  return p.toPrecision(3);
}
