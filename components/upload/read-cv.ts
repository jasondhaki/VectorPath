import { strFromU8, unzipSync } from "fflate";
import { TEXT_LIMITS } from "@/lib/domain/redaction/limits";

// Reads a CV on the visitor's own device. The file is never uploaded: only text the person confirms is kept.

export const MAX_FILE_BYTES = 4_000_000;
const MAX_PAGES = 30;
const MAX_XML_BYTES = 20_000_000;

/** A problem the person can act on; its message is shown as written. */
export class CvReadError extends Error {}

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decodeXml = (s: string) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (whole, hex?: string, dec?: string, name?: string) => {
  if (name) return ENTITIES[name.toLowerCase()] ?? whole;
  const code = hex ? parseInt(hex, 16) : Number(dec);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});

/** Paragraphs, tabs and line breaks of a Word document's main text. */
export function docxText(bytes: Uint8Array): string {
  let xml: Uint8Array | undefined;
  try {
    // The declared size is checked before anything is decompressed, so a small file cannot expand without limit.
    xml = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" && f.originalSize <= MAX_XML_BYTES })["word/document.xml"];
  } catch {
    throw new CvReadError("This Word file could not be opened. It may be damaged or password protected. Paste its text below instead.");
  }
  if (!xml) throw new CvReadError("This file has no readable Word text. Save it as .docx or PDF, or paste its text below.");
  let out = "";
  for (const m of strFromU8(xml).matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr)(?:\s[^>]*)?\/>|<\/w:p>/g)) {
    out += m[1] !== undefined ? decodeXml(m[1]) : m[2] === "tab" ? "\t" : "\n";
  }
  return out;
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerPort ??= new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  const task = pdfjs.getDocument({ data: bytes });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > MAX_PAGES) throw new CvReadError(`This PDF has ${pdf.numPages} pages. Use one with ${MAX_PAGES} or fewer.`);
    let out = "";
    for (let n = 1; n <= pdf.numPages; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      for (const item of content.items) if ("str" in item) out += item.str + (item.hasEOL ? "\n" : "");
      out += "\n";
    }
    return out;
  } catch (e) {
    if (e instanceof CvReadError) throw e;
    if (e instanceof Error && e.name === "PasswordException") throw new CvReadError("This PDF is password protected. Save a copy without the password, or paste its text below.");
    throw new CvReadError("This PDF could not be read. It may be damaged. Paste its text below instead.");
  } finally {
    await task.destroy();
  }
}

export async function readCv(file: File): Promise<string> {
  const kind = /\.(pdf|docx|txt)$/i.exec(file.name)?.[1]?.toLowerCase();
  if (!kind) throw new CvReadError("Choose a PDF, Word (.docx) or .txt file.");
  if (file.size > MAX_FILE_BYTES) throw new CvReadError("This file is larger than 4 MB. Choose a smaller one, or paste its text below.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const raw = kind === "pdf" ? await pdfText(bytes) : kind === "docx" ? docxText(bytes) : new TextDecoder().decode(bytes);
  const text = raw.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length === 0) throw new CvReadError(kind === "pdf" ? "No text was found in this PDF. It is probably a scan, which cannot be read here. Paste your text below, or add your skills by hand." : "This file is empty.");
  if (text.length > TEXT_LIMITS.extractedCv) throw new CvReadError("This file has more text than a CV should. Paste the relevant part below instead.");
  return text;
}
