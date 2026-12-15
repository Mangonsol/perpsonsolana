import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Root } from "./Root";
import "./styles.css";

// Data comes from static JSON snapshots (see lib/feed.ts); no backend SDK is needed.
createRoot(document.getElementById("root")!).render(<StrictMode><Root /></StrictMode>);
