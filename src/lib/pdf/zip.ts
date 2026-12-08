/**
 * ZIP output (fflate) — used for one-file-per-page splits, which must be
 * delivered as a single ZIP download, never as several simultaneous
 * downloads (browsers block those).
 */

import { zipSync } from "fflate";

import type { JobOutput } from "./types";

/** fflate ZIP compression level (0–9); 6 is fflate's default. */
const ZIP_COMPRESSION_LEVEL = 6;

export function ensureZipSuffix(name: string): string {
  return name.toLowerCase().endsWith(".zip") ? name : `${name}.zip`;
}

function uniqueName(name: string, used: Set<string>): string {
  if (!used.has(name)) return name;
  const dot = name.lastIndexOf(".");
  const stem = dot === -1 ? name : name.slice(0, dot);
  const ext = dot === -1 ? "" : name.slice(dot);
  let n = 2;
  while (used.has(`${stem}-${n}${ext}`)) n++;
  return `${stem}-${n}${ext}`;
}

/**
 * Pack several outputs into one ZIP archive. Returns the ZIP as a single
 * `{ name, bytes }` output; duplicate entry names are disambiguated
 * (`report-p2.pdf`, `report-p2-2.pdf`, …) so no file is silently lost.
 */
export function zipOutputs(outputs: JobOutput[], zipName: string): JobOutput {
  if (outputs.length === 0) {
    throw new Error("Cannot create a ZIP: no files were provided.");
  }
  const entries: Record<string, Uint8Array> = {};
  const used = new Set<string>();
  for (const output of outputs) {
    const name = uniqueName(output.name, used);
    used.add(name);
    entries[name] = output.bytes;
  }
  return {
    name: ensureZipSuffix(zipName),
    bytes: zipSync(entries, { level: ZIP_COMPRESSION_LEVEL }),
  };
}
