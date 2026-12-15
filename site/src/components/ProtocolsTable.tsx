import { sampleTag, type Venue } from "../lib/data";
import { arrow, fmtFee, fmtM } from "../lib/format";
import { navigate } from "../lib/app";
import { Dash, Fresh, Link, VenueName } from "./ui";

const Badge = ({ v }: { v: Venue }) => (
  <span className={`badge ${v.type === "Hybrid" ? "hybrid" : ""}`} title={v.type === "Hybrid" ? "Offchain matching, onchain settlement" : "Matching and settlement onchain"}>{v.type}</span>
);

export function ProtocolsTable({ venues, compact = false }: { venues: Venue[]; compact?: boolean }) {
  if (compact) {
    return (
      <div>
        {venues.map((v) => (
          <Link key={v.id} href={`/venues/${v.id}`} className="row"
            style={{ justifyContent: "space-between", gap: 12, minHeight: 64, padding: "10px 22px", borderTop: "1px solid var(--hair)", textDecoration: "none", color: "var(--text)" }}>
            <span style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <span style={{ fontSize: 15, fontWeight: 500 }}><VenueName id={v.id} name={v.name} size={18} /></span>
              <span className="row muted" style={{ gap: 8, fontSize: 12 }}>
                <span className={`badge ${v.type === "Hybrid" ? "hybrid" : ""}`} style={{ padding: "2px 8px" }}>{v.type}</span>
                <span>Taker {fmtFee(v.takerFee)}</span>
              </span>
            </span>
            <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 5 }}>
              <span style={{ fontSize: 15, fontWeight: 500 }}>{fmtM(v.vol24h)}</span>
              <Fresh f={v.fresh} style={{ fontSize: 11, gap: 5 }} />
            </span>
          </Link>
        ))}
      </div>
    );
  }
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="tbl" style={{ minWidth: 860 }}>
        <caption className="sr-only">Solana perps venues by 24h volume</caption>
        <thead>
          <tr>
            <th scope="col">Venue</th>
            <th scope="col" className="l">Type</th>
            <th scope="col">24h volume</th>
            <th scope="col">7d change{sampleTag("venue7d") && <span style={{ opacity: 0.8 }}> · sample</span>}</th>
            <th scope="col">Open interest</th>
            <th scope="col">Taker fee</th>
            <th scope="col">Updated</th>
          </tr>
        </thead>
        <tbody>
          {venues.map((v) => (
            <tr key={v.id} onClick={() => navigate(`/venues/${v.id}`)}>
              <td style={{ fontWeight: 500 }}><Link href={`/venues/${v.id}`} style={{ textDecoration: "none" }} onClick={(e) => e.stopPropagation()}><VenueName id={v.id} name={v.name} size={20} gap={10} /></Link></td>
              <td className="l"><Badge v={v} /></td>
              <td style={{ fontWeight: 500 }}>{fmtM(v.vol24h)}</td>
              <td className={v.chg7d == null ? "" : v.chg7d >= 0 ? "up" : "down"}>{v.chg7d == null ? <Dash why="Not enough daily history yet" /> : arrow(v.chg7d)}</td>
              <td>{v.oi == null ? <Dash why="Open interest not published by this venue" /> : fmtM(v.oi)}</td>
              <td>{v.takerFee ? fmtFee(v.takerFee) : <Dash why="Fee schedule not published" />}</td>
              <td><Fresh f={v.fresh} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
