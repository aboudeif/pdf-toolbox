import { describe, expect, it, vi } from "vitest";
import { act } from "@testing-library/react";
import {
  buildMergeJob,
  effectivePages,
  movePageInOrder,
  reorderPageOrder,
  useFiles,
  type FilesContextValue,
  type FilesState,
} from "./store";
import {
  createMockClient,
  createMockEngine,
  mockParsePageRange,
  pdfFile,
  renderWithProviders,
} from "../../test/test-utils";
import type { PdfWorkerClient, SourceFile } from "./engine";

function makeFile(id: string, name: string, pageCount: number): SourceFile {
  return {
    bytes: new ArrayBuffer(8),
    encrypted: false,
    id,
    name,
    pageCount,
    size: 1000,
  };
}

function makeState(overrides: Partial<FilesState> = {}): FilesState {
  return {
    anchor: null,
    compressPreset: null,
    compressResult: null,
    currentTool: "merge",
    fileErrors: [],
    files: [],
    jobErrorKey: null,
    jobStatus: "idle",
    pageEdits: new Map(),
    pageOrder: new Map(),
    passwordError: false,
    passwordRequest: null,
    past: [],
    preview: null,
    progress: null,
    ranges: {},
    result: null,
    resultKind: null,
    resultZipName: null,
    selection: new Set(),
    splitFileId: null,
    warnings: {},
    ...overrides,
  };
}

describe("effectivePages", () => {
  it("returns all pages in order by default", () => {
    const file = makeFile("f1", "a.pdf", 3);
    expect(effectivePages(file, [0, 1, 2], new Map(), null)).toEqual([0, 1, 2]);
  });

  it("applies the range selection", () => {
    const file = makeFile("f1", "a.pdf", 5);
    expect(effectivePages(file, [0, 1, 2, 3, 4], new Map(), [1, 2])).toEqual([
      1, 2,
    ]);
  });

  it("applies the page order and drops deleted pages", () => {
    const file = makeFile("f1", "a.pdf", 3);
    const edits = new Map([["f1:1", { deleted: true, rotate: 0 as const }]]);
    expect(effectivePages(file, [2, 0, 1], edits, null)).toEqual([2, 0]);
  });

  it("keeps duplicated pages", () => {
    const file = makeFile("f1", "a.pdf", 3);
    expect(effectivePages(file, [0, 1, 1, 2], new Map(), null)).toEqual([
      0, 1, 1, 2,
    ]);
  });
});

describe("reorderPageOrder", () => {
  it("moves a page to the target position", () => {
    expect(reorderPageOrder([0, 1, 2], [2], 0)).toEqual([2, 0, 1]);
  });

  it("keeps every copy when dragging a duplicated page", () => {
    expect(reorderPageOrder([0, 1, 1, 2], [1], 0)).toEqual([1, 1, 0, 2]);
    expect(reorderPageOrder([2, 0, 1, 1], [1], 3)).toEqual([2, 0, 1, 1]);
  });

  it("drags a multi-page selection in visual order", () => {
    expect(reorderPageOrder([0, 1, 2, 3], [3, 1], 0)).toEqual([1, 3, 0, 2]);
  });
});

describe("movePageInOrder", () => {
  it("moves a page one step left and right", () => {
    expect(movePageInOrder([0, 1, 2], 1, 1)).toEqual([0, 2, 1]);
    expect(movePageInOrder([0, 1, 2], 1, -1)).toEqual([1, 0, 2]);
  });

  it("stays put at the edges", () => {
    expect(movePageInOrder([0, 1, 2], 0, -1)).toEqual([0, 1, 2]);
    expect(movePageInOrder([0, 1, 2], 2, 1)).toEqual([0, 1, 2]);
  });

  it("moves all copies of a duplicated page together", () => {
    expect(movePageInOrder([0, 1, 1, 2], 1, 1)).toEqual([0, 2, 1, 1]);
    expect(movePageInOrder([0, 1, 1, 2], 1, -1)).toEqual([1, 1, 0, 2]);
  });
});

describe("undo (FR-D6)", () => {
  let latest: FilesContextValue | null = null;

  function Probe() {
    latest = useFiles();
    return null;
  }

  async function addThreePageFile() {
    renderWithProviders(<Probe />);
    await act(async () => {
      await latest?.addFiles([pdfFile("a.pdf")]);
    });
    const file = latest?.state.files[0];
    if (!file) {
      throw new Error("test setup: file was not added");
    }
    return file;
  }

  it("undoes a rotate, then a duplicate and a reorder, step by step", async () => {
    const file = await addThreePageFile();
    const id = file.id;
    expect(latest?.state.pageOrder.get(id)).toEqual([0, 1, 2]);
    expect(latest?.canUndo).toBe(false);

    act(() => {
      latest?.rotatePage(id, 1);
    });
    expect(latest?.state.pageEdits.get(`${id}:1`)?.rotate).toBe(90);
    expect(latest?.canUndo).toBe(true);
    act(() => {
      latest?.undo();
    });
    expect(latest?.state.pageEdits.get(`${id}:1`)).toBeUndefined();
    expect(latest?.canUndo).toBe(false);

    act(() => {
      latest?.duplicatePage(id, 1);
    });
    expect(latest?.state.pageOrder.get(id)).toEqual([0, 1, 1, 2]);
    act(() => {
      latest?.reorderPages(id, [1], 0);
    });
    expect(latest?.state.pageOrder.get(id)).toEqual([1, 1, 0, 2]);
    act(() => {
      latest?.undo();
    });
    expect(latest?.state.pageOrder.get(id)).toEqual([0, 1, 1, 2]);
    act(() => {
      latest?.undo();
    });
    expect(latest?.state.pageOrder.get(id)).toEqual([0, 1, 2]);
    // Empty history: undo is a no-op, not a crash.
    act(() => {
      latest?.undo();
    });
    expect(latest?.state.pageOrder.get(id)).toEqual([0, 1, 2]);
    expect(latest?.canUndo).toBe(false);
  });
});

describe("buildMergeJob", () => {
  it("uses the typed range when pages are in natural order", () => {
    const file = makeFile("f1", "a.pdf", 5);
    const state = makeState({
      files: [file],
      pageOrder: new Map([["f1", [0, 1, 2, 3, 4]]]),
      ranges: { f1: "2-3" },
    });
    const job = buildMergeJob(state, "out.pdf", mockParsePageRange);
    expect(job).toEqual({
      files: [{ fileId: "f1", range: "2-3" }],
      outputName: "out.pdf",
      pageEdits: new Map(),
    });
  });

  it("uses the full range when no range is typed", () => {
    const file = makeFile("f1", "a.pdf", 2);
    const state = makeState({
      files: [file],
      pageOrder: new Map([["f1", [0, 1]]]),
    });
    const job = buildMergeJob(state, "out.pdf", mockParsePageRange);
    expect(job?.files).toEqual([{ fileId: "f1", range: "1-2" }]);
  });

  it("expands reordered pages into single-page entries in order", () => {
    const file = makeFile("f1", "a.pdf", 3);
    const state = makeState({
      files: [file],
      pageOrder: new Map([["f1", [2, 0, 1]]]),
    });
    const job = buildMergeJob(state, "out.pdf", mockParsePageRange);
    expect(job?.files).toEqual([
      { fileId: "f1", range: "3" },
      { fileId: "f1", range: "1" },
      { fileId: "f1", range: "2" },
    ]);
  });

  it("excludes deleted pages", () => {
    const file = makeFile("f1", "a.pdf", 3);
    const state = makeState({
      files: [file],
      pageEdits: new Map([["f1:1", { deleted: true, rotate: 0 as const }]]),
      pageOrder: new Map([["f1", [0, 1, 2]]]),
    });
    const job = buildMergeJob(state, "out.pdf", mockParsePageRange);
    expect(job?.files).toEqual([
      { fileId: "f1", range: "1" },
      { fileId: "f1", range: "3" },
    ]);
  });

  it("returns null when a range is invalid", () => {
    const file = makeFile("f1", "a.pdf", 3);
    const state = makeState({
      files: [file],
      pageOrder: new Map([["f1", [0, 1, 2]]]),
      ranges: { f1: "1-99" },
    });
    expect(buildMergeJob(state, "out.pdf", mockParsePageRange)).toBeNull();
  });

  it("returns null when nothing is selected", () => {
    const state = makeState({ files: [] });
    expect(buildMergeJob(state, "out.pdf", mockParsePageRange)).toBeNull();
  });
});

describe("save failure banner (doc 08 §12 risk #2)", () => {
  let latest: FilesContextValue | null = null;

  function Probe() {
    latest = useFiles();
    return null;
  }

  async function addOneFile() {
    await act(async () => {
      await latest?.addFiles([pdfFile("a.pdf")]);
    });
    const file = latest?.state.files[0];
    if (!file) {
      throw new Error("test setup: file was not added");
    }
    return file;
  }

  it("merge download failure adds a SAVE_FAILED file error (and does not throw)", async () => {
    const engine = createMockEngine({
      downloadBlob: vi.fn(async () => {
        throw new Error('Could not save "a-merged.pdf": write failed');
      }),
    });
    renderWithProviders(<Probe />, engine);
    await addOneFile();
    await act(async () => {
      await latest?.runMerge("merged.pdf");
    });
    expect(latest?.state.jobStatus).toBe("done");
    await expect(
      act(async () => {
        await latest?.downloadResult();
      }),
    ).resolves.toBeUndefined();
    expect(latest?.state.fileErrors).toEqual([
      { code: "SAVE_FAILED", name: "a-merged.pdf" },
    ]);
  });

  it("split ZIP download failure adds a SAVE_FAILED file error named for the ZIP", async () => {
    const client = createMockClient({
      split: vi.fn(async () => ({
        outputs: [
          { bytes: new Uint8Array([1]), name: "a-p1.pdf" },
          { bytes: new Uint8Array([2]), name: "a-p2.pdf" },
        ],
      })),
    });
    const engine = createMockEngine({
      client: client as unknown as PdfWorkerClient,
      downloadBlob: vi.fn(async () => {
        throw new Error('Could not save "split.zip": write failed');
      }),
    });
    renderWithProviders(<Probe />, engine);
    const file = await addOneFile();
    await act(async () => {
      await latest?.runSplit(
        { fileId: file.id, mode: "perPage" },
        "a-split.zip",
      );
    });
    expect(latest?.state.result?.outputs).toHaveLength(2);
    await act(async () => {
      await latest?.downloadResult();
    });
    expect(latest?.state.fileErrors).toEqual([
      { code: "SAVE_FAILED", name: "split.zip" },
    ]);
  });

  it("compress original download failure adds a SAVE_FAILED file error", async () => {
    const engine = createMockEngine({
      downloadBlob: vi.fn(async () => {
        throw new Error('Could not save "a.pdf": write failed');
      }),
    });
    renderWithProviders(<Probe />, engine);
    const file = await addOneFile();
    await act(async () => {
      await latest?.downloadOriginalForCompress(file.id);
    });
    expect(latest?.state.fileErrors).toEqual([
      { code: "SAVE_FAILED", name: "a.pdf" },
    ]);
  });

  it("a resolving download (success, or a cancelled native dialog) adds no error", async () => {
    const engine = createMockEngine({
      downloadBlob: vi.fn(async () => undefined),
    });
    renderWithProviders(<Probe />, engine);
    const file = await addOneFile();
    await act(async () => {
      await latest?.runMerge("merged.pdf");
    });
    await act(async () => {
      await latest?.downloadResult();
    });
    await act(async () => {
      await latest?.downloadOriginalForCompress(file.id);
    });
    expect(latest?.state.fileErrors).toEqual([]);
  });
});
