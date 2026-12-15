import { useEffect, useMemo, useRef, useState } from "react";
import { MARKETS, PROVENANCE, VENUES, getDataVersion } from "../lib/data";
import { fmtM } from "../lib/format";
import { navigate, useMobile, usePath } from "../lib/app";
import { Dot, Link, ScopeToggle, ThemeSwatches } from "./ui";

export const NAV: { href: string; label: string; match: (p: string) => boolean }[] = [
  { href: "/", label: "Overview", match: (p) => p === "/" },
  { href: "/protocols", label: "Protocols", match: (p) => p.startsWith("/protocols") || p.startsWith("/venues") },
  { href: "/heatmaps", label: "Heatmaps", match: (p) => p.startsWith("/heatmaps") },
  { href: "/assets/BTC", label: "Compare", match: (p) => p.startsWith("/assets") },
  { href: "/cex", label: "vs CEX", match: (p) => p.startsWith("/cex") || p.startsWith("/risk") },
];

const SearchIcon = ({ size = 13, stroke = 2 }: { size?: number; stroke?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
);

export function Header() {
  const path = usePath();
  const mobile = useMobile();
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((o) => !o); } };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  useEffect(() => setMenu(false), [path]);

  if (mobile) {
    return (
      <>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 64 }}>
          <Link href="/" className="logo" style={{ minHeight: 44 }} aria-label="Perps on Solana, home">
            <img src="/logo-128.png" alt="" className="logo-mark" width={26} height={26} /><span className="logo-text">Perps on Solana</span>
          </Link>
          <div className="row" style={{ gap: 4 }}>
            <button type="button" aria-label="Search" onClick={() => setPalette(true)}
              style={{ width: 44, height: 44, borderRadius: "50%", border: 0, background: "transparent", color: "var(--text)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
              <SearchIcon size={20} stroke={1.8} />
            </button>
            <button type="button" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}
              style={{ width: 44, height: 44, borderRadius: "50%", border: 0, background: "var(--card)", color: "var(--text)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
              <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">{menu ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 8h16M4 16h16" />}</svg>
            </button>
          </div>
        </header>
        {menu && (
          <nav aria-label="Main" className="card" style={{ display: "flex", flexDirection: "column", padding: 8, borderRadius: 20 }}>
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={n.match(path) ? "page" : undefined}
                style={{ minHeight: 48, display: "flex", alignItems: "center", padding: "0 14px", borderRadius: 14, textDecoration: "none", fontSize: 16, fontWeight: 500, color: n.match(path) ? "var(--text)" : "var(--muted)", background: n.match(path) ? "var(--active)" : "transparent" }}>{n.label}</Link>
            ))}
          </nav>
        )}
        <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
          <ScopeToggle className="lg" />
          <ThemeSwatches large />
        </div>
        {palette && <CommandPalette onClose={() => setPalette(false)} />}
      </>
    );
  }

  return (
    <>
      <header className="hdr">
        <div className="row" style={{ gap: 36, flexWrap: "wrap" }}>
          <Link href="/" className="logo" aria-label="Perps on Solana, home"><img src="/logo-128.png" alt="" className="logo-mark" width={28} height={28} /><span className="logo-text">Perps on Solana</span></Link>
          <nav aria-label="Main" className="nav">
            {NAV.map((n) => <Link key={n.href} href={n.href} aria-current={n.match(path) ? "page" : undefined}>{n.label}</Link>)}
          </nav>
        </div>
        <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
          <span className="row" style={{ gap: 7, fontSize: 13, color: "var(--muted)" }} title={PROVENANCE.venueMarkets === "real" ? "Connected to the live feeds" : "Sample data: live feeds are not connected yet"}>
            <Dot size={7} live={PROVENANCE.venueMarkets === "real"} /><span>{PROVENANCE.venueMarkets === "real" ? "Live" : "Sample"}</span>
          </span>
          <ScopeToggle />
          <ThemeSwatches />
          <button type="button" className="search-btn" aria-label="Search markets and venues (Command K)" onClick={() => setPalette(true)}>
            <SearchIcon /><span>⌘K</span>
          </button>
        </div>
      </header>
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
    </>
  );
}

type Item = { id: string; label: string; hint: string; href: string };

function CommandPalette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);

  const items = useMemo<Item[]>(() => [
    ...NAV.map((n) => ({ id: `p${n.href}`, label: n.label, hint: "Page", href: n.href })),
    ...VENUES.map((v) => ({ id: `v${v.id}`, label: v.name, hint: `${fmtM(v.vol24h)} 24h`, href: `/venues/${v.id}` })),
    ...Object.keys(MARKETS).map((s) => ({ id: `a${s}`, label: s, hint: "Compare venues", href: `/assets/${s}` })),
  ], [getDataVersion()]);
  const shown = items.filter((x) => x.label.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 30);
  const pick = (x?: Item) => { if (!x) return; onClose(); navigate(x.href); };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Search" className="dialog" onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); onClose(); }
          else if (e.key === "ArrowDown") { e.preventDefault(); setI((n) => Math.min(shown.length - 1, n + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setI((n) => Math.max(0, n - 1)); }
          else if (e.key === "Enter") { e.preventDefault(); pick(shown[i]); }
        }}>
        <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setI(0); }} placeholder="Search markets, venues, pages…"
          role="combobox" aria-expanded="true" aria-controls="cmdk" aria-activedescendant={shown[i] ? `cmdk-${i}` : undefined} />
        <ul id="cmdk" role="listbox">
          {shown.length === 0 && <li className="muted" style={{ padding: "18px 14px", fontSize: 14 }}>No matches</li>}
          {shown.map((x, n) => (
            <li key={x.id}>
              <button type="button" id={`cmdk-${n}`} role="option" aria-selected={n === i} onMouseMove={() => setI(n)} onClick={() => pick(x)}>
                <span>{x.label}</span><span className="muted" style={{ fontSize: 12 }}>{x.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
