import { lazy } from "react";

// Every page but the graph is its own download, fetched when it is first opened.
export const RunPage = lazy(() => import("../features/run/page"));
export const RunsPage = lazy(() => import("../features/runs/page"));
export const BlueprintManager = lazy(() => import("../features/blueprints/page"));
export const DataExplorer = lazy(() => import("../features/data/page"));
export const ConfigPage = lazy(() => import("../features/config/page"));
export const BenchmarkPage = lazy(() => import("../features/benchmark/page"));
