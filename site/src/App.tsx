import { useEffect } from "react";
import { usePath, useMobile } from "./lib/app";
import { DATA_AS_OF, VENUE_BY_ID, MARKETS, type VenueId } from "./lib/data";
import { dayLabel } from "./lib/format";
import { Header } from "./components/Header";
import { Overview } from "./pages/Overview";
import { Heatmaps } from "./pages/Heatmaps";
import { VenuePage } from "./pages/Venue";
import { AssetPage } from "./pages/Asset";
import { Protocols, NotFound } from "./pages/Misc";
import { CexPage } from "./pages/Cex";

function route(path: string): { el: React.ReactNode; title: string } {
  if (path === "/") return { el: <Overview />, title: "Perps on Solana" };
  if (path === "/heatmaps") return { el: <Heatmaps />, title: "Heatmaps · Perps on Solana" };
  if (path === "/cex" || path === "/risk") return { el: <CexPage />, title: "Solana vs CEX · Perps on Solana" };
  if (path === "/protocols") return { el: <Protocols />, title: "Protocols · Perps on Solana" };
  const v = path.match(/^\/venues\/([^/]+)$/);
  if (v && VENUE_BY_ID[v[1] as VenueId]) return { el: <VenuePage id={v[1] as VenueId} />, title: `${VENUE_BY_ID[v[1] as VenueId].name} · Perps on Solana` };
  const a = path.match(/^\/assets\/([^/]+)$/);
  if (a && MARKETS[decodeURIComponent(a[1]).toUpperCase()]) { const s = decodeURIComponent(a[1]).toUpperCase(); return { el: <AssetPage sym={s} />, title: `${s} across venues · Perps on Solana` }; }
  return { el: <NotFound />, title: "Not found · Perps on Solana" };
}

export function App({ loading = false }: { loading?: boolean }) {
  const path = usePath();
  const mobile = useMobile();
  const { el, title } = route(path.replace(/\/+$/, "") || "/");
  useEffect(() => { document.title = title; }, [title]);
  return (
    <div className="wrap">
      <Header />
      <main style={{ display: "flex", flexDirection: "column", gap: mobile ? 16 : 32 }} aria-busy={loading}>{loading ? <Loading mobile={mobile} /> : el}</main>
      <footer className="cap" style={{ display: "flex", justifyContent: mobile ? "center" : "space-between", gap: 12, flexWrap: "wrap", padding: mobile ? "8px 0 0" : "0 8px" }}>
        <span>perpsonsolana.org · Data as of {dayLabel(DATA_AS_OF)}, 2026</span>
        {!mobile && <span>Missing values show —</span>}
      </footer>
    </div>
  );
}

function Loading({ mobile }: { mobile: boolean }) {
  const block = (h: number, flex = "1 1 280px") => <div className="card skel" style={{ flex, minWidth: 0, height: h }} />;
  return (
    <>
      <p role="status" className="muted" style={{ margin: 0, fontSize: 14 }}>Loading live data…</p>
      <section style={{ display: "flex", flexWrap: "wrap", gap: mobile ? 12 : 20 }}>
        {block(mobile ? 300 : 420, "2 1 620px")}
        <div style={{ flex: "1 1 280px", minWidth: 0, display: "flex", flexDirection: mobile ? "row" : "column", gap: mobile ? 12 : 20 }}>{block(mobile ? 130 : 200)}{block(mobile ? 130 : 200)}</div>
      </section>
      {block(mobile ? 160 : 180, "1 1 100%")}
      {block(mobile ? 420 : 560, "1 1 100%")}
    </>
  );
}
