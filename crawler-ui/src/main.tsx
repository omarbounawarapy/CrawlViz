import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./global.css";
import Root from "./Root";
import { ErrorBoundary } from "./features/errors";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");
createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </StrictMode>,
);
