import { BYTES_PER_KIB } from "./config";

/** Human-readable byte size, always with Western digits. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return "0 B";
  }
  if (bytes < BYTES_PER_KIB) {
    return `${bytes} B`;
  }
  const units = ["KB", "MB", "GB"];
  let value = bytes / BYTES_PER_KIB;
  let unitIndex = 0;
  while (value >= BYTES_PER_KIB && unitIndex < units.length - 1) {
    value /= BYTES_PER_KIB;
    unitIndex++;
  }
  const formatted = value >= 100 ? value.toFixed(0) : value.toFixed(1);
  return `${formatted} ${units[unitIndex] as string}`;
}

/** Percentage saved from before → after (0 when not smaller). */
export function percentSaved(beforeBytes: number, afterBytes: number): number {
  if (beforeBytes <= 0 || afterBytes >= beforeBytes) {
    return 0;
  }
  return Math.round(((beforeBytes - afterBytes) / beforeBytes) * 100);
}
