import type { CSSProperties, ReactNode } from "react";
import type { Freshness } from "../lib/data";
import { THEMES, navigate, useApp, useTween } from "../lib/app";
import { DASH, freshLabel } from "../lib/format";

export function Link({ href, children, ...rest }: { href: string; children: ReactNode } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  const external = /^https?:/.test(href);
  return (
    <a href={href} {...rest} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      onClick={(e) => {
        rest.onClick?.(e);
        if (external || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault(); navigate(href);
      }}>
      {children}
    </a>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange, className = "" }: {
  label: string; value: T; options: { id: T; label: string; disabled?: boolean; title?: string }[]; onChange: (v: T) => void; className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`seg ${className}`}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} disabled={o.disabled} title={o.title} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

export function ScopeToggle({ className = "" }: { className?: string }) {
  const { scope, setScope } = useApp();
  return <Segmented label="Data scope" value={scope} onChange={setScope} className={className}
    options={[{ id: "onchain", label: "Onchain" }, { id: "all", label: "All venues" }]} />;
}

export function ThemeSwatches({ large = false }: { large?: boolean }) {
  const { theme, setTheme } = useApp();
  return (
    <div role="group" aria-label="Choose theme" className={`swatches ${large ? "lg" : ""}`}>
      {THEMES.map((t) => (
        <button key={t.id} type="button" aria-label={t.label} aria-pressed={theme === t.id} onClick={() => setTheme(t.id)}>
          <span style={{ background: t.swatch }} />
        </button>
      ))}
    </div>
  );
}

export function Dot({ live = true, size = 6 }: { live?: boolean; size?: number }) {
  return <span aria-hidden className="dot" style={{ width: size, height: size, background: live ? "var(--live)" : "var(--muted)" }} />;
}

export function Fresh({ f, style }: { f: Freshness; style?: CSSProperties }) {
  return <span className="fresh" style={style} title={f.kind === "live" && f.agoSec > 900 ? "Feed is stale: no update in the last 15 minutes" : undefined}><Dot live={f.kind === "live" && f.agoSec <= 900} />{freshLabel(f)}</span>;
}

/** Missing value: "—" with the reason on hover, never $0. */
export function Dash({ why = "Not reported by this venue" }: { why?: string }) {
  return <span className="muted" title={why} aria-label={`Not available: ${why}`} style={{ cursor: "help" }}>{DASH}</span>;
}

/** Big "value + muted unit" number that eases to new values. */
export function BigNum({ value, format, size, unitSize, unitGap = 3, color, why }: {
  value: number | null; format: (v: number) => { main: string; unit: string }; size: number; unitSize: number; unitGap?: number; color?: string; why?: string;
}) {
  const v = useTween(value);
  if (v == null) return <span style={{ fontSize: size, lineHeight: 1 }}><Dash why={why} /></span>;
  const { main, unit } = format(v);
  return (
    <span className="big">
      <span className="v" style={{ fontSize: size, letterSpacing: size >= 80 ? "-0.045em" : "-0.04em", color }}>{main}</span>
      {unit && <span className="u" style={{ fontSize: unitSize, marginLeft: unitGap, lineHeight: 1 }}>{unit}</span>}
    </span>
  );
}

export function ChangePill({ v, suffix = "", why }: { v: number | null; suffix?: string; why?: string }) {
  if (v == null) return <span className="pill flat" title={why}>{DASH}{suffix}</span>;
  return <span className={`pill ${v >= 0 ? "up" : "down"}`}>{v >= 0 ? "▲" : "▼"} {Math.abs(v).toFixed(1)}%{suffix}</span>;
}

/** Line chart drawn in a fixed viewBox, stretched to the container (as in the designs). */
export function LineChart({ values, height, label, lo, hi, grid = [], gridLabels = false, fmtGrid, endDot = false, stroke = "var(--line)", width = 2.25 }: {
  values: number[]; height: number; label: string; lo: number; hi: number; grid?: number[]; gridLabels?: boolean; fmtGrid?: (v: number) => string; endDot?: boolean; stroke?: string; width?: number;
}) {
  const H = 200, top = 10, bottom = 190;
  const y = (v: number) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / Math.max(1, values.length - 1)) * 800).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const last = values.at(-1);
  return (
    <div style={{ position: "relative" }}>
      <svg role="img" aria-label={label} viewBox={`0 0 800 ${H}`} preserveAspectRatio="none" style={{ width: "100%", height, display: "block", overflow: "visible" }}>
        {grid.map((g) => <line key={g} x1="0" y1={y(g)} x2="800" y2={y(g)} stroke="var(--hair)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        <path d={d} fill="none" stroke={stroke} strokeWidth={width} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {endDot && last != null && (
        <span aria-hidden style={{ position: "absolute", right: 0, top: `${(y(last) / H) * 100}%`, width: 10, height: 10, margin: "-5px -5px 0 0", borderRadius: "50%", background: stroke, boxShadow: "0 0 0 4px var(--card)" }} />
      )}
      {gridLabels && fmtGrid && grid.map((g) => (
        <span key={g} className="muted" style={{ position: "absolute", left: 0, top: `${(y(g) / H) * 100}%`, fontSize: 11, transform: "translateY(-120%)" }}>{fmtGrid(g)}</span>
      ))}
    </div>
  );
}

export function Sparkline({ values, color, height, label }: { values: number[]; color: string; height: number; label: string }) {
  const mn = Math.min(...values), mx = Math.max(...values);
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * 300).toFixed(1)} ${(82 - ((v - mn) / (mx - mn || 1)) * 74).toFixed(1)}`).join(" ");
  return (
    <svg role="img" aria-label={label} viewBox="0 0 300 90" preserveAspectRatio="none" style={{ width: "100%", height, display: "block" }}>
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function ShareBar({ slices, height = 12, label }: { slices: { name: string; pct: number; color: string }[]; height?: number; label: string }) {
  return (
    <div role="img" aria-label={label} style={{ display: "flex", height, borderRadius: 999, overflow: "hidden", gap: 2 }}>
      {slices.map((s) => <span key={s.name} style={{ display: "block", height: "100%", width: `${s.pct}%`, minWidth: s.pct > 0 ? 2 : 0, background: s.color, transition: "width 320ms ease" }} />)}
    </div>
  );
}

// Official icons, taken from each venue's own website (public/venues/).
const VENUE_LOGO: Record<string, string> = {
  jupiter: "/venues/jupiter.png", gmtrade: "/venues/gmtrade.svg", phoenix: "/venues/phoenix.png",
  imperial: "/venues/imperial.png", fermi: "/venues/fermi.png",
};

export function VenueLogo({ id, size = 16 }: { id: string; size?: number }) {
  const src = VENUE_LOGO[id];
  if (!src) return null;
  return <img src={src} alt="" aria-hidden width={size} height={size} loading="lazy" decoding="async"
    style={{ width: size, height: size, borderRadius: Math.round(size * 0.28), display: "block", flex: "none", objectFit: "cover",
      // Fermi's icon is a white square: outline it so it holds its shape on the white theme.
      boxShadow: id === "fermi" ? "0 0 0 1px var(--hair)" : undefined }} />;
}

/** Venue logo followed by its name, on one line. */
export function VenueName({ id, name, size = 16, gap = 8 }: { id: string; name: React.ReactNode; size?: number; gap?: number }) {
  return <span style={{ display: "inline-flex", alignItems: "center", gap, minWidth: 0, verticalAlign: "middle" }}><VenueLogo id={id} size={size} /><span>{name}</span></span>;
}

export function Swatch({ color, size = 8 }: { color: string; size?: number }) {
  return <span aria-hidden style={{ width: size, height: size, borderRadius: 3, display: "block", background: color, flex: "none" }} />;
}

export function Legend({ steps, lo, hi, w = 22, h = 10 }: { steps: readonly string[]; lo: string; hi: string; w?: number; h?: number }) {
  return (
    <div className="legend">
      <span>{lo}</span>
      <div aria-hidden className="steps">{steps.map((c) => <span key={c} style={{ background: c, width: w, height: h }} />)}</div>
      <span>{hi}</span>
    </div>
  );
}

export function SectionCard({ children, pad = "28px 36px 30px", gap = 20, style, ...rest }: { children: ReactNode; pad?: string; gap?: number; style?: CSSProperties } & React.HTMLAttributes<HTMLElement>) {
  return <section className="card" style={{ padding: pad, display: "flex", flexDirection: "column", gap, minWidth: 0, ...style }} {...rest}>{children}</section>;
}

export function Kpi({ label, right, children, pad = "28px 30px" }: { label: string; right?: ReactNode; children: ReactNode; pad?: string }) {
  return (
    <div className="card" style={{ flex: 1, padding: pad, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 20, minWidth: 0 }}>
      <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 14, fontWeight: 500, color: "var(--muted)" }}>{label}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

export const SEG_COLORS = ["var(--seg-0)", "var(--seg-1)", "var(--seg-2)", "var(--seg-3)", "var(--seg-4)", "var(--seg-5)"];
