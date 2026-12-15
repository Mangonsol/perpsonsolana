import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Scope } from "./data";

export type ThemeId = "black" | "white" | "orange";
export const THEMES: { id: ThemeId; label: string; swatch: string }[] = [
  { id: "black", label: "Black theme", swatch: "#130B09" },
  { id: "white", label: "White theme", swatch: "#F7F5F1" },
  { id: "orange", label: "Orange theme", swatch: "#FA5F29" },
];

// ── Router (history API, no dependency) ───────────────────────────────────────
function currentPath() { return window.location.pathname || "/"; }
export function navigate(to: string) {
  if (to === currentPath()) return;
  window.history.pushState(null, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}
export function usePath() {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const on = () => setPath(currentPath());
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  return path;
}

// ── App state: theme + data scope ─────────────────────────────────────────────
interface AppState { theme: ThemeId; setTheme: (t: ThemeId) => void; scope: Scope; setScope: (s: Scope) => void }
const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(() => (document.documentElement.dataset.theme as ThemeId) || "black");
  const [scope, setScopeState] = useState<Scope>(() => (localStorage.getItem("pos-scope") === "onchain" ? "onchain" : "all"));
  const setTheme = (t: ThemeId) => {
    setThemeState(t);
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("pos-theme", t); } catch { /* private mode */ }
  };
  const setScope = (s: Scope) => {
    setScopeState(s);
    try { localStorage.setItem("pos-scope", s); } catch { /* private mode */ }
  };
  return <Ctx.Provider value={{ theme, setTheme, scope, setScope }}>{children}</Ctx.Provider>;
}
export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}

export function useMedia(query: string) {
  const [m, setM] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setM(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return m;
}
export const useMobile = () => useMedia("(max-width: 640px)");

/** Short ease-out tween toward a number when it changes (no bounce). */
export function useTween(target: number | null, ms = 320): number | null {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    // Hidden tabs get no animation frames, so a tween there would freeze mid-way: jump instead.
    if (target == null || from.current == null || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = target; setV(target); return;
    }
    const start = performance.now(), a = from.current, b = target;
    if (a === b) return;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms), e = 1 - Math.pow(1 - k, 3);
      const cur = a + (b - a) * e;
      from.current = cur; setV(cur);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}
