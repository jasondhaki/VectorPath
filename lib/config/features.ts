// Unfinished P1/P2 features default off until verified (CLAUDE.md §6).
// paths, marketPulse and jobCompare were enabled 2026-12-24 for the browser-local demo slice (tracker §13).
// advisor and outlook are shown without a model or sources behind them, and say so (owner decision D30).
export const FEATURES = {
  skillsGraph: false,
  paths: true,
  marketPulse: true,
  jobCompare: true,
  outlook: true,
  interests: false,
  advisor: true,
  remoteProxy: false,
  planExport: false,
  accounts: false,
} as const;
