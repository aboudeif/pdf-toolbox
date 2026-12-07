// @vitest-environment node
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { zipOutputs } from "./zip";

describe("zipOutputs", () => {
  it("packs outputs into a ZIP that unzips to the same names and bytes", () => {
    const a = new TextEncoder().encode("first file");
    const b = new TextEncoder().encode("second file");
    const zip = zipOutputs(
      [
        { name: "five-p1.pdf", bytes: a },
        { name: "five-p2.pdf", bytes: b },
      ],
      "five-pages.zip",
    );
    expect(zip.name).toBe("five-pages.zip");
    const entries = unzipSync(zip.bytes);
    expect(Object.keys(entries).sort()).toEqual(["five-p1.pdf", "five-p2.pdf"]);
    expect(entries["five-p1.pdf"]).toEqual(a);
    expect(entries["five-p2.pdf"]).toEqual(b);
  });

  it("adds the .zip suffix when missing", () => {
    const zip = zipOutputs(
      [{ name: "a.pdf", bytes: new Uint8Array([1]) }],
      "pages",
    );
    expect(zip.name).toBe("pages.zip");
  });

  it("disambiguates duplicate entry names instead of dropping a file", () => {
    const zip = zipOutputs(
      [
        { name: "a.pdf", bytes: new Uint8Array([1]) },
        { name: "a.pdf", bytes: new Uint8Array([2]) },
      ],
      "out.zip",
    );
    const entries = unzipSync(zip.bytes);
    expect(Object.keys(entries).sort()).toEqual(["a-2.pdf", "a.pdf"]);
  });

  it("rejects an empty output list", () => {
    expect(() => zipOutputs([], "out.zip")).toThrow(/no files/);
  });
});
