// Unfinished P1/P2 features default off until verified (CLAUDE.md §6).
// paths, marketPulse and jobCompare were enabled 2026-12-24 for the browser-local demo slice (tracker §13).
export const FEATURES = {
  skillsGraph: false,
  paths: true,
  marketPulse: true,
  jobCompare: true,
  outlook: false,
  interests: false,
  advisor: false,
  remoteProxy: false,
  planExport: false,
  accounts: false,
} as const;
