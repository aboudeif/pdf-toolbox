/**
 * Test-only cmap reader: Unicode code point -> glyph ID for an sfnt
 * font. Supports cmap format 4 (BMP) and format 12 (full Unicode);
 * throws on anything else — the fixture fonts carry one of these two.
 * Used to assert subsetting keeps glyphs at their original IDs (CID
 * fonts) without depending on the code under test.
 */

function u16(font: Uint8Array, off: number): number {
  return (font[off] << 8) | font[off + 1];
}

function u32(font: Uint8Array, off: number): number {
  return (
    font[off] * 0x1000000 +
    ((font[off + 1] << 16) | (font[off + 2] << 8) | font[off + 3])
  );
}

export function readCmapCodePointToGlyphId(
  fontBytes: Uint8Array,
): Map<number, number> {
  const numTables = u16(fontBytes, 4);
  let cmapOffset = -1;
  for (let i = 0; i < numTables; i++) {
    const off = 12 + i * 16;
    const tag = String.fromCharCode(
      fontBytes[off],
      fontBytes[off + 1],
      fontBytes[off + 2],
      fontBytes[off + 3],
    );
    if (tag === "cmap") {
      cmapOffset = u32(fontBytes, off + 8);
      break;
    }
  }
  if (cmapOffset < 0) throw new Error("font has no cmap table");
  const count = u16(fontBytes, cmapOffset + 2);
  const subtables: { platform: number; encoding: number; offset: number }[] =
    [];
  for (let i = 0; i < count; i++) {
    subtables.push({
      platform: u16(fontBytes, cmapOffset + 4 + i * 8),
      encoding: u16(fontBytes, cmapOffset + 6 + i * 8),
      offset: u32(fontBytes, cmapOffset + 8 + i * 8),
    });
  }
  // Pick the first subtable we can parse (formats 4 and 12), preferring
  // Unicode tables: Windows BMP (3, 1) and full (3, 10) first, then the
  // symbol table (3, 0), then Unicode platform-0 tables, then anything.
  // A Macintosh format-0 table (1, 0) is not a Unicode mapping and is
  // never picked while a format-4/12 table exists.
  const preference: [number, number][] = [
    [3, 1],
    [3, 10],
    [3, 0],
    [0, 3],
    [0, 4],
    [0, 6],
    [0, 5],
    [0, 0],
    [1, 0],
  ];
  const ordered = [
    ...preference.flatMap(([platform, encoding]) =>
      subtables.filter(
        (s) => s.platform === platform && s.encoding === encoding,
      ),
    ),
    ...subtables,
  ];
  const pick = ordered.find((s) => {
    const format = u16(fontBytes, cmapOffset + s.offset);
    return format === 4 || format === 12;
  });
  if (!pick) throw new Error("cmap has no format-4/12 subtable");
  const o = cmapOffset + pick.offset;
  const format = u16(fontBytes, o);
  const map = new Map<number, number>();
  if (format === 4) {
    const segCount = u16(fontBytes, o + 6) / 2;
    const endOff = o + 14;
    const startOff = endOff + segCount * 2 + 2;
    const deltaOff = startOff + segCount * 2;
    const rangeOff = deltaOff + segCount * 2;
    for (let s = 0; s < segCount; s++) {
      const end = u16(fontBytes, endOff + s * 2);
      const start = u16(fontBytes, startOff + s * 2);
      let delta = u16(fontBytes, deltaOff + s * 2);
      if (delta >= 0x8000) delta -= 0x10000;
      const rangeOffset = u16(fontBytes, rangeOff + s * 2);
      for (let cp = start; cp <= end; cp++) {
        if (cp === 0xffff) continue;
        let gid: number;
        if (rangeOffset === 0) {
          gid = (cp + delta) & 0xffff;
        } else {
          const glyph = u16(
            fontBytes,
            rangeOff + s * 2 + rangeOffset + (cp - start) * 2,
          );
          gid = glyph === 0 ? 0 : (glyph + delta) & 0xffff;
        }
        map.set(cp, gid);
      }
    }
    return map;
  }
  if (format === 12) {
    const groups = u32(fontBytes, o + 12);
    for (let g = 0; g < groups; g++) {
      const start = u32(fontBytes, o + 16 + g * 12);
      const end = u32(fontBytes, o + 20 + g * 12);
      const gid0 = u32(fontBytes, o + 24 + g * 12);
      for (let cp = start; cp <= end; cp++) map.set(cp, gid0 + (cp - start));
    }
    return map;
  }
  throw new Error(`unsupported cmap format ${format}`);
}
