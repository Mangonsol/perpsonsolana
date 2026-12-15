import { useEffect, useState } from "react";
import { App } from "./App";
import { AppProvider } from "./lib/app";
import { useLiveData } from "./lib/live";

// How long to wait for the live feeds before falling back to the labelled sample data.
const FALLBACK_MS = 8000;

function Live() {
  const { connected } = useLiveData();
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => { const t = setTimeout(() => setTimedOut(true), FALLBACK_MS); return () => clearTimeout(t); }, []);
  // Never flash sample figures as if they were live: show a loading state until the feeds answer.
  return <App loading={!connected && !timedOut} />;
}

export function Root() {
  return <AppProvider><Live /></AppProvider>;
}
