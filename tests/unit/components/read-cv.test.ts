import { zipSync, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { CvReadError, docxText, MAX_FILE_BYTES, readCv } from "@/components/upload/read-cv";
import { docx } from "../../fixtures/synthetic/cv-files";

const file = (name: string, data: Uint8Array | string) => new File([typeof data === "string" ? data : new Uint8Array(data)], name);

describe("reading a CV file", () => {
  it("keeps Word paragraphs, tabs, breaks and escaped characters", () => {
    expect(docxText(docx(["R&amp;D &lt;lead&gt; &#233;", "Python"]))).toBe("R&D <lead> \u00e9\nPython\n");
    const xml = "<w:p><w:r><w:t>a</w:t><w:tab/><w:t>b</w:t><w:br/><w:t>c</w:t></w:r></w:p>";
    expect(docxText(zipSync({ "word/document.xml": strToU8(xml) }))).toBe("a\tb\nc\n");
  });
  it("reads plain text and normalises line endings", async () => {
    expect(await readCv(file("cv.TXT", "One\r\nTwo\r\n\r\n\r\n\r\nThree "))).toBe("One\nTwo\n\nThree");
  });
  it.each([
    ["wrong type", file("cv.png", "x"), /PDF, Word/],
    ["empty", file("cv.txt", "  "), /empty/],
    ["damaged Word", file("cv.docx", "not a zip"), /could not be opened/],
    ["zip that is not Word", file("cv.docx", zipSync({ "a.txt": strToU8("x") })), /no readable Word text/],
    ["too much text", file("cv.txt", "word ".repeat(20_000)), /more text/],
    ["too large", file("cv.pdf", new Uint8Array(MAX_FILE_BYTES + 1)), /4 MB/],
  ])("explains a %s file", async (_name, f, message) => {
    await expect(readCv(f)).rejects.toThrow(CvReadError);
    await expect(readCv(f)).rejects.toThrow(message);
  });
  it("refuses a Word file that unpacks to far more than its size", () => {
    const bomb = zipSync({ "word/document.xml": new Uint8Array(20_000_001) });
    expect(bomb.length).toBeLessThan(100_000);
    expect(() => docxText(bomb)).toThrow(CvReadError);
  });
});
