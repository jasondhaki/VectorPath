import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { ONET_FILES, OnetFormatError, type OnetFiles } from "./release";

// Reads an extracted O*NET text release from the git-ignored data/raw/ directory (never a deployment input).
// Decodes strict UTF-8 and records a SHA-256 for every file in the directory, imported or not.

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const utf8 = new TextDecoder("utf-8", { fatal: true });

export interface LoadedRelease {
  files: OnetFiles;
  /** Every file in the release directory → sha256 and data-row count (lines after the header). */
  inventory: Record<string, { sha256: string; rows: number; imported: boolean }>;
}

export function loadReleaseDir(dir: string): LoadedRelease {
  const names = new Set(readdirSync(dir).filter((n) => statSync(path.join(dir, n)).isFile()));
  const wanted = new Set<string>(Object.values(ONET_FILES).map((spec) => spec.name));
  const missing = [...wanted].filter((n) => !names.has(n));
  if (missing.length > 0) throw new OnetFormatError(`O*NET release at ${dir} is missing: ${missing.join(", ")}`);

  const texts = new Map<string, string>();
  const inventory: LoadedRelease["inventory"] = {};
  for (const name of [...names].sort()) {
    const bytes = readFileSync(path.join(dir, name));
    let rows = 0;
    if (name.endsWith(".txt")) {
      const text = utf8.decode(bytes);
      rows = Math.max(0, text.split(/\r?\n/).filter((l) => l !== "").length - 1);
      if (wanted.has(name)) texts.set(name, text);
    }
    inventory[name] = { sha256: sha256(bytes), rows, imported: wanted.has(name) && name !== ONET_FILES.readMe.name };
  }
  const files: OnetFiles = (key) => {
    const text = texts.get(ONET_FILES[key].name);
    if (text === undefined) throw new OnetFormatError(`O*NET release at ${dir} has no readable ${ONET_FILES[key].name}`);
    return text;
  };
  return { files, inventory };
}

export function fileSha256(file: string): string {
  return sha256(readFileSync(file));
}
