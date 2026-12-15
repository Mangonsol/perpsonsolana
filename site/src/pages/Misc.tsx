import { scopedVenues } from "../lib/data";
import { useApp } from "../lib/app";
import { ProtocolsTable } from "../components/ProtocolsTable";
import { Link, SectionCard } from "../components/ui";

export function PageHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "24px 0 8px" }}>
      <h1 style={{ margin: 0, fontSize: "clamp(40px, 6vw, 56px)", lineHeight: 1.05, fontWeight: 500, letterSpacing: "-0.04em" }}>{title}</h1>
      {sub && <p className="muted" style={{ margin: 0, fontSize: 18, letterSpacing: "-0.01em" }}>{sub}</p>}
    </div>
  );
}

export function Protocols() {
  const { scope } = useApp();
  return (
    <>
      <PageHead title="Protocols" sub="Every active Solana perps venue, by 24h volume." />
      <SectionCard pad="20px 0 12px" gap={0}><ProtocolsTable venues={scopedVenues(scope)} /></SectionCard>
    </>
  );
}

export function NotFound() {
  return (
    <>
      <PageHead title="Page not found" />
      <Link href="/" className="ghost-btn" style={{ alignSelf: "flex-start" }}>Back to Overview</Link>
    </>
  );
}
