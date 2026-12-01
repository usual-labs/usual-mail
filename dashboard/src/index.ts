// @usualmail/dashboard: the web dashboard for setting up a Usual Mail server. The server mounts the handler at its
// root (or under `basePath`); see docs/agents/dashboard.md.
export { createDashboard, type DashboardOptions } from "./app.ts";
export type { ServerWhere } from "./http/address.ts";
