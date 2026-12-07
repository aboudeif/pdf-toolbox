/**
 * Shared helpers for the engine unit tests (test code only).
 */

/// <reference types="node" />

import { readFileSync } from "node:fs";

import type { SourceFile } from "../../lib/pdf/types";

export function makeSourceFile(
  bytes: Uint8Array,
  name: string,
  pageCount: number,
  overrides: Partial<SourceFile> = {},
): SourceFile {
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  return {
    id: globalThis.crypto.randomUUID(),
    name,
    size: bytes.byteLength,
    bytes: buffer,
    pageCount,
    encrypted: false,
    ...overrides,
  };
}

export function readBinaryFixture(name: string): Uint8Array {
  return new Uint8Array(
    readFileSync(new URL(`./binary/${name}`, import.meta.url)),
  );
}
