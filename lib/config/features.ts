// Unfinished P1/P2 features default off until verified (CLAUDE.md §6).
// paths, marketPulse and jobCompare were enabled 2026-12-24 for the browser-local demo slice (tracker §13).
// advisor answers general questions on the free Gemini tier (D32). outlook has no sources behind it yet and says so (D30).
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
