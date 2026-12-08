/**
 * File store — React context + reducer holding all UI state for the session.
 *
 * - SourceFile[] (bytes stay in memory for the session; closing the tab
 *   drops them — that is the privacy model).
 * - pageEdits Map<string, PageEdit>, pageOrder Map<string, number[]>
 *   (non-destructive until export; duplicates are repeated indices).
 * - selection Set<string> keyed `${fileId}:${pageIndex}`.
 * - One PdfWorkerClient instance, created lazily on first use, living for
 *   the app lifetime. The client is reached only through the engine bridge
 *   (dynamic import) so this module loads even before the engine files
 *   exist; tests inject a client through the `engine` prop instead.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  CompressJob,
  CompressResult,
  JobResult,
  MergeJob,
  PageEdit,
  SourceFile,
  SplitJob,
} from "./engine";
import {
  loadDownload,
  loadParsePageRange,
  loadWorkerClient,
  loadZipOutputs,
  pageEditKey,
  type EngineOverrides,
  type ParsePageRangeFn,
} from "./engine";
import type { JobProgress, PdfWorkerClient } from "../../lib/worker/client";
import { checkFileSize, checkPdfMagicBytes } from "./validate";

export type ToolId = "merge" | "split" | "compress";
export type JobStatus = "idle" | "running" | "done" | "error";

export interface FileError {
  name: string;
  code: string;
}

export interface PasswordRequest {
  name: string;
  size: number;
  bytes: ArrayBuffer;
}

export interface FileWarnings {
  hasForm: boolean;
  hasOutline: boolean;
}

export type CompressPreset = CompressJob["preset"];

export const pageKey = pageEditKey;

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `file-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Extract an engine error code (never show raw codes to the user). */
export function getErrorCode(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && code.length > 0) {
      return code;
    }
  }
  return null;
}

export function isKnownErrorCode(
  code: string | null,
): code is
  | "NOT_A_PDF"
  | "FILE_TOO_LARGE"
  | "TOTAL_TOO_LARGE"
  | "ENCRYPTED_NO_PASSWORD"
  | "WRONG_PASSWORD"
  | "CORRUPT_PDF" {
  return (
    code === "NOT_A_PDF" ||
    code === "FILE_TOO_LARGE" ||
    code === "TOTAL_TOO_LARGE" ||
    code === "ENCRYPTED_NO_PASSWORD" ||
    code === "WRONG_PASSWORD" ||
    code === "CORRUPT_PDF"
  );
}

export const COMPRESS_PRESETS: Record<
  CompressPreset,
  { mode: CompressJob["mode"]; jpegQuality: number; downsampleDpi: number }
> = {
  extreme: { downsampleDpi: 72, jpegQuality: 0.7, mode: "smart" },
  low: { downsampleDpi: 150, jpegQuality: 0.85, mode: "quick" },
  recommended: { downsampleDpi: 150, jpegQuality: 0.85, mode: "smart" },
};

export interface FilesState {
  files: SourceFile[];
  ranges: Record<string, string>;
  pageEdits: Map<string, PageEdit>;
  pageOrder: Map<string, number[]>;
  /**
   * Undo history (FR-D6): snapshots of the page-organization state taken
   * before each page edit / page reorder. Only page edits and page order
   * are undoable — file adds/removes, ranges, and selection are not.
   */
  past: PageSnapshot[];
  selection: Set<string>;
  anchor: string | null;
  currentTool: ToolId;
  jobStatus: JobStatus;
  jobErrorKey: string | null;
  progress: JobProgress | null;
  result: JobResult | null;
  resultKind: "merge" | "split" | "compress" | null;
  resultZipName: string | null;
  compressResult: CompressResult | null;
  compressPreset: CompressPreset | null;
  fileErrors: FileError[];
  warnings: Record<string, FileWarnings>;
  passwordRequest: PasswordRequest | null;
  passwordError: boolean;
  splitFileId: string | null;
  preview: { fileId: string; pageIndex: number } | null;
}

/** One undo step: the page-organization state before an edit. */
export interface PageSnapshot {
  pageEdits: Map<string, PageEdit>;
  pageOrder: Map<string, number[]>;
}

type FilesAction =
  | { type: "add-file"; file: SourceFile; warnings: FileWarnings }
  | { type: "remove-file"; fileId: string }
  | { type: "move-file"; from: number; to: number }
  | { type: "sort-files-az" }
  | { type: "set-range"; fileId: string; range: string }
  | { type: "set-tool"; tool: ToolId }
  | { type: "set-selection"; selection: Set<string>; anchor: string | null }
  | { type: "set-page-edit"; key: string; edit: PageEdit }
  | { type: "set-page-order"; fileId: string; order: number[] }
  | { type: "undo" }
  | { type: "set-job"; status: JobStatus; errorKey?: string | null }
  | { type: "set-progress"; progress: JobProgress | null }
  | {
      type: "set-result";
      result: JobResult | null;
      kind: FilesState["resultKind"];
      zipName?: string | null;
    }
  | {
      type: "set-compress-result";
      result: FilesState["compressResult"];
      preset: CompressPreset;
    }
  | { type: "add-file-error"; error: FileError }
  | { type: "clear-file-errors" }
  | {
      type: "set-password-request";
      request: PasswordRequest | null;
      error?: boolean;
    }
  | { type: "set-split-file"; fileId: string | null }
  | { type: "set-preview"; preview: FilesState["preview"] };

const initialState: FilesState = {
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
};

function resetJobState(state: FilesState): FilesState {
  return {
    ...state,
    compressPreset: null,
    compressResult: null,
    jobErrorKey: null,
    jobStatus: "idle",
    progress: null,
    result: null,
    resultKind: null,
    resultZipName: null,
  };
}

/** Deepest undo stack kept; older page-organization steps drop off. */
const MAX_UNDO_DEPTH = 50;

/** Snapshot the page-organization state before a mutating edit. */
function pushSnapshot(state: FilesState): PageSnapshot[] {
  const snapshot: PageSnapshot = {
    pageEdits: new Map(state.pageEdits),
    pageOrder: new Map(
      [...state.pageOrder.entries()].map(([id, order]) => [id, [...order]]),
    ),
  };
  return [...state.past, snapshot].slice(-MAX_UNDO_DEPTH);
}

function filesReducer(state: FilesState, action: FilesAction): FilesState {
  switch (action.type) {
    case "add-file": {
      const order = new Map(state.pageOrder);
      order.set(
        action.file.id,
        Array.from({ length: action.file.pageCount }, (_, i) => i),
      );
      return {
        ...state,
        files: [...state.files, action.file],
        pageOrder: order,
        splitFileId: state.splitFileId ?? action.file.id,
        warnings: { ...state.warnings, [action.file.id]: action.warnings },
      };
    }
    case "remove-file": {
      const files = state.files.filter((f) => f.id !== action.fileId);
      const pageEdits = new Map(state.pageEdits);
      const pageOrder = new Map(state.pageOrder);
      for (const key of [...pageEdits.keys()]) {
        if (key.startsWith(`${action.fileId}:`)) {
          pageEdits.delete(key);
        }
      }
      pageOrder.delete(action.fileId);
      const selection = new Set(
        [...state.selection].filter(
          (key) => !key.startsWith(`${action.fileId}:`),
        ),
      );
      const ranges = { ...state.ranges };
      delete ranges[action.fileId];
      const warnings = { ...state.warnings };
      delete warnings[action.fileId];
      return {
        ...state,
        files,
        pageEdits,
        pageOrder,
        ranges,
        selection,
        splitFileId:
          state.splitFileId === action.fileId
            ? (files[0]?.id ?? null)
            : state.splitFileId,
        warnings,
      };
    }
    case "move-file": {
      const files = [...state.files];
      const [moved] = files.splice(action.from, 1);
      if (!moved) {
        return state;
      }
      files.splice(action.to, 0, moved);
      return { ...state, files };
    }
    case "sort-files-az":
      return {
        ...state,
        files: [...state.files].sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
        ),
      };
    case "set-range":
      return {
        ...state,
        ranges: { ...state.ranges, [action.fileId]: action.range },
      };
    case "set-tool":
      return resetJobState({ ...state, currentTool: action.tool });
    case "set-selection":
      return { ...state, anchor: action.anchor, selection: action.selection };
    case "set-page-edit": {
      const pageEdits = new Map(state.pageEdits);
      pageEdits.set(action.key, action.edit);
      return { ...state, pageEdits, past: pushSnapshot(state) };
    }
    case "set-page-order": {
      const pageOrder = new Map(state.pageOrder);
      pageOrder.set(action.fileId, action.order);
      return { ...state, pageOrder, past: pushSnapshot(state) };
    }
    case "undo": {
      const last = state.past[state.past.length - 1];
      if (!last) {
        return state;
      }
      // Heal: a file added after the snapshot was taken keeps a natural
      // order instead of vanishing from the grid.
      const pageOrder = new Map(last.pageOrder);
      for (const file of state.files) {
        if (!pageOrder.has(file.id)) {
          pageOrder.set(
            file.id,
            Array.from({ length: file.pageCount }, (_, i) => i),
          );
        }
      }
      return {
        ...state,
        pageEdits: new Map(last.pageEdits),
        pageOrder,
        past: state.past.slice(0, -1),
      };
    }
    case "set-job":
      return {
        ...state,
        jobErrorKey: action.errorKey ?? null,
        jobStatus: action.status,
        progress: action.status === "running" ? state.progress : null,
      };
    case "set-progress":
      return { ...state, progress: action.progress };
    case "set-result":
      return {
        ...state,
        jobStatus: "done",
        progress: null,
        result: action.result,
        resultKind: action.kind,
        resultZipName: action.zipName ?? null,
      };
    case "set-compress-result":
      return {
        ...state,
        compressPreset: action.preset,
        compressResult: action.result,
        jobStatus: "done",
        progress: null,
        result: action.result,
        resultKind: "compress",
      };
    case "add-file-error":
      return { ...state, fileErrors: [...state.fileErrors, action.error] };
    case "clear-file-errors":
      return { ...state, fileErrors: [] };
    case "set-password-request":
      return {
        ...state,
        passwordError: action.error ?? false,
        passwordRequest: action.request,
      };
    case "set-split-file":
      return { ...state, splitFileId: action.fileId };
    case "set-preview":
      return { ...state, preview: action.preview };
    default:
      return state;
  }
}

/** Pages of a file after range selection, page order, and deletions. */
export function effectivePages(
  file: SourceFile,
  order: number[] | undefined,
  pageEdits: Map<string, PageEdit>,
  selectedPages: number[] | null,
): number[] {
  const all = Array.from({ length: file.pageCount }, (_, i) => i);
  const selected = selectedPages ?? all;
  const selectedSet = new Set(selected);
  const ordered = order ?? all;
  return ordered.filter((pageIndex) => {
    if (!selectedSet.has(pageIndex)) {
      return false;
    }
    const edit = pageEdits.get(pageKey(file.id, pageIndex));
    return !edit?.deleted;
  });
}

/**
 * Reorder pages: remove the dragged pages and re-insert them at the target
 * position. The dragged group is taken from the current order in visual
 * order, so a duplicated page drags as a group and keeps all of its copies
 * (removing by value and re-inserting once would collapse the duplicate).
 */
export function reorderPageOrder(
  order: number[],
  dragged: number[],
  targetIndex: number,
): number[] {
  const draggedSet = new Set(dragged);
  const withoutDragged = order.filter((p) => !draggedSet.has(p));
  // The dragged pages in visual order, with duplicates preserved.
  const reinsert = order.filter((p) => draggedSet.has(p));
  const insertAt = Math.max(0, Math.min(targetIndex, withoutDragged.length));
  const next = [...withoutDragged];
  next.splice(insertAt, 0, ...reinsert);
  return next;
}

/**
 * Move one page one step left/right. All copies of a duplicated page move
 * together as a group; a group already at the edge stays put.
 */
export function movePageInOrder(
  order: number[],
  pageIndex: number,
  direction: -1 | 1,
): number[] {
  const first = order.indexOf(pageIndex);
  if (first === -1) {
    return order;
  }
  const count = order.filter((p) => p === pageIndex).length;
  const without = order.filter((p) => p !== pageIndex);
  const insertAt =
    direction === -1
      ? Math.max(0, first - 1)
      : Math.min(without.length, first + 1);
  if (insertAt === first) {
    return order;
  }
  const next = [...without];
  next.splice(insertAt, 0, ...Array.from({ length: count }, () => pageIndex));
  return next;
}

/**
 * Build a MergeJob. When the effective page list matches the range in
 * natural order, the user's range string is used as-is; otherwise the job
 * is expressed as one single-page range entry per page, in order — this is
 * how reordering and duplication are conveyed through the MergeJob
 * contract, which has no explicit page-order field.
 */
export function buildMergeJob(
  state: FilesState,
  outputName: string,
  parseRange: ParsePageRangeFn,
): MergeJob | null {
  const entries: MergeJob["files"] = [];
  for (const file of state.files) {
    const rawRange = state.ranges[file.id] ?? "";
    let selectedPages: number[] | null = null;
    if (rawRange.trim() !== "") {
      const parsed = parseRange(rawRange, file.pageCount);
      if (!parsed.ok) {
        return null;
      }
      selectedPages = parsed.pages;
    }
    const effective = effectivePages(
      file,
      state.pageOrder.get(file.id),
      state.pageEdits,
      selectedPages,
    );
    if (effective.length === 0) {
      continue;
    }
    const natural =
      selectedPages ?? Array.from({ length: file.pageCount }, (_, i) => i);
    const isNatural =
      effective.length === natural.length &&
      effective.every((page, i) => page === natural[i]);
    if (isNatural) {
      entries.push({
        fileId: file.id,
        range: rawRange.trim() === "" ? `1-${file.pageCount}` : rawRange,
      });
    } else {
      for (const page of effective) {
        entries.push({ fileId: file.id, range: String(page + 1) });
      }
    }
  }
  if (entries.length === 0) {
    return null;
  }
  return { files: entries, outputName, pageEdits: state.pageEdits };
}

export interface FilesContextValue {
  state: FilesState;
  parseRange: ParsePageRangeFn | null;
  addFiles: (files: File[]) => Promise<void>;
  submitPassword: (password: string) => Promise<void>;
  dismissPasswordRequest: () => void;
  removeFile: (fileId: string) => void;
  moveFile: (from: number, to: number) => void;
  sortFilesAZ: () => void;
  setRange: (fileId: string, range: string) => void;
  setTool: (tool: ToolId) => void;
  togglePageSelection: (
    fileId: string,
    pageIndex: number,
    event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean },
  ) => void;
  clearSelection: () => void;
  rotatePage: (fileId: string, pageIndex: number) => void;
  deletePage: (fileId: string, pageIndex: number) => void;
  restorePage: (fileId: string, pageIndex: number) => void;
  duplicatePage: (fileId: string, pageIndex: number) => void;
  reorderPages: (
    fileId: string,
    dragged: number[],
    targetIndex: number,
  ) => void;
  movePage: (fileId: string, pageIndex: number, direction: -1 | 1) => void;
  /** Undo the last page edit / reorder (FR-D6). */
  undo: () => void;
  canUndo: boolean;
  setSplitFile: (fileId: string | null) => void;
  setPreview: (preview: FilesState["preview"]) => void;
  runMerge: (outputName: string) => Promise<void>;
  runSplit: (job: SplitJob, zipName: string) => Promise<void>;
  runCompress: (fileId: string, preset: CompressPreset) => Promise<void>;
  cancelJob: () => void;
  downloadResult: () => Promise<void>;
  downloadOriginalForCompress: (fileId: string) => Promise<void>;
  clearFileErrors: () => void;
}

const FilesContext = createContext<FilesContextValue | null>(null);

export function useFiles(): FilesContextValue {
  const value = useContext(FilesContext);
  if (!value) {
    throw new Error("useFiles must be used inside <FilesProvider>");
  }
  return value;
}

interface FilesProviderProps {
  children: ReactNode;
  engine?: EngineOverrides;
}

export function FilesProvider({
  children,
  engine,
}: FilesProviderProps): ReactNode {
  const [state, dispatch] = useReducer(filesReducer, initialState);
  const [parseRange, setParseRange] = useState<ParsePageRangeFn | null>(
    () => engine?.parsePageRange ?? null,
  );
  const clientRef = useRef<PdfWorkerClient | null>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  useEffect(() => {
    if (parseRange) {
      return;
    }
    let alive = true;
    void loadParsePageRange().then((fn) => {
      if (alive) {
        setParseRange(() => fn);
      }
    });
    return () => {
      alive = false;
    };
  }, [parseRange]);

  const getClient = useCallback(async (): Promise<PdfWorkerClient> => {
    if (engine?.client) {
      return engine.client;
    }
    if (!clientRef.current) {
      clientRef.current = await loadWorkerClient((p: JobProgress) =>
        dispatch({ type: "set-progress", progress: p }),
      );
    }
    return clientRef.current;
  }, [engine]);

  const addOneFile = useCallback(
    async (file: File, bytes: ArrayBuffer): Promise<void> => {
      const client = await getClient();
      let meta: Awaited<ReturnType<PdfWorkerClient["loadFile"]>>;
      try {
        meta = await client.loadFile(bytes);
      } catch (error) {
        const code = getErrorCode(error);
        if (code === "ENCRYPTED_NO_PASSWORD") {
          dispatch({
            type: "set-password-request",
            request: { bytes, name: file.name, size: file.size },
          });
          return;
        }
        dispatch({
          type: "add-file-error",
          error: {
            code: isKnownErrorCode(code) ? code : "CORRUPT_PDF",
            name: file.name,
          },
        });
        return;
      }
      if (meta.encrypted) {
        dispatch({
          type: "set-password-request",
          request: { bytes, name: file.name, size: file.size },
        });
        return;
      }
      dispatch({
        type: "add-file",
        file: {
          bytes,
          encrypted: false,
          id: newId(),
          name: file.name,
          pageCount: meta.pageCount,
          size: file.size,
        },
        warnings: { hasForm: meta.hasForm, hasOutline: meta.hasOutline },
      });
    },
    [getClient],
  );

  const addFiles = useCallback(
    async (files: File[]): Promise<void> => {
      for (const file of files) {
        const currentTotal = stateRef.current.files.reduce(
          (sum, f) => sum + f.size,
          0,
        );
        const sizeError = checkFileSize(file.size, currentTotal);
        if (sizeError) {
          dispatch({
            type: "add-file-error",
            error: { code: sizeError, name: file.name },
          });
          continue;
        }
        const isPdf = await checkPdfMagicBytes(file);
        if (!isPdf) {
          dispatch({
            type: "add-file-error",
            error: { code: "NOT_A_PDF", name: file.name },
          });
          continue;
        }
        const bytes = await file.arrayBuffer();
        await addOneFile(file, bytes);
      }
    },
    [addOneFile],
  );

  const submitPassword = useCallback(
    async (password: string): Promise<void> => {
      const request = stateRef.current.passwordRequest;
      if (!request) {
        return;
      }
      const client = await getClient();
      let meta: Awaited<ReturnType<PdfWorkerClient["loadFile"]>>;
      try {
        meta = await client.loadFile(request.bytes, { password });
      } catch (error) {
        const code = getErrorCode(error);
        if (code === "WRONG_PASSWORD" || code === "ENCRYPTED_NO_PASSWORD") {
          dispatch({ type: "set-password-request", error: true, request });
          return;
        }
        dispatch({
          type: "add-file-error",
          error: {
            code: isKnownErrorCode(code) ? code : "CORRUPT_PDF",
            name: request.name,
          },
        });
        dispatch({ type: "set-password-request", request: null });
        return;
      }
      dispatch({ type: "set-password-request", request: null });
      dispatch({
        type: "add-file",
        file: {
          bytes: request.bytes,
          encrypted: true,
          id: newId(),
          name: request.name,
          pageCount: meta.pageCount,
          password,
          size: request.size,
        },
        warnings: { hasForm: meta.hasForm, hasOutline: meta.hasOutline },
      });
    },
    [getClient],
  );

  const dismissPasswordRequest = useCallback(() => {
    dispatch({ type: "set-password-request", request: null });
  }, []);

  const removeFile = useCallback((fileId: string) => {
    dispatch({ type: "remove-file", fileId });
  }, []);

  const moveFile = useCallback((from: number, to: number) => {
    dispatch({ type: "move-file", from, to });
  }, []);

  const sortFilesAZ = useCallback(() => {
    dispatch({ type: "sort-files-az" });
  }, []);

  const setRange = useCallback((fileId: string, range: string) => {
    dispatch({ type: "set-range", fileId, range });
  }, []);

  const setTool = useCallback((tool: ToolId) => {
    dispatch({ type: "set-tool", tool });
  }, []);

  const togglePageSelection = useCallback(
    (
      fileId: string,
      pageIndex: number,
      event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean },
    ) => {
      const current = stateRef.current;
      const key = pageKey(fileId, pageIndex);
      const next = new Set(current.selection);
      if (event.shiftKey && current.anchor) {
        const [anchorFileId, anchorPage] = current.anchor.split(":");
        if (anchorFileId === fileId && anchorPage !== undefined) {
          const from = Number(anchorPage);
          const start = Math.min(from, pageIndex);
          const end = Math.max(from, pageIndex);
          const ordered = current.pageOrder.get(fileId) ?? [];
          const inRange = ordered.filter((p) => p >= start && p <= end);
          for (const p of inRange) {
            next.add(pageKey(fileId, p));
          }
          dispatch({
            type: "set-selection",
            anchor: current.anchor,
            selection: next,
          });
          return;
        }
      }
      if (event.ctrlKey || event.metaKey) {
        if (next.has(key)) {
          next.delete(key);
        } else {
          next.add(key);
        }
        dispatch({ type: "set-selection", anchor: key, selection: next });
        return;
      }
      if (next.size === 1 && next.has(key)) {
        next.clear();
        dispatch({ type: "set-selection", anchor: null, selection: next });
        return;
      }
      dispatch({
        type: "set-selection",
        anchor: key,
        selection: new Set([key]),
      });
    },
    [],
  );

  const clearSelection = useCallback(() => {
    dispatch({ type: "set-selection", anchor: null, selection: new Set() });
  }, []);

  const updatePageEdit = useCallback(
    (fileId: string, pageIndex: number, edit: PageEdit) => {
      dispatch({
        type: "set-page-edit",
        edit,
        key: pageKey(fileId, pageIndex),
      });
    },
    [],
  );

  const rotatePage = useCallback(
    (fileId: string, pageIndex: number) => {
      const current = stateRef.current.pageEdits.get(
        pageKey(fileId, pageIndex),
      ) ?? {
        deleted: false,
        rotate: 0 as const,
      };
      const next = ((current.rotate + 90) % 360) as PageEdit["rotate"];
      updatePageEdit(fileId, pageIndex, {
        deleted: current.deleted,
        rotate: next,
      });
    },
    [updatePageEdit],
  );

  const deletePage = useCallback(
    (fileId: string, pageIndex: number) => {
      const current = stateRef.current.pageEdits.get(
        pageKey(fileId, pageIndex),
      ) ?? {
        deleted: false,
        rotate: 0 as const,
      };
      updatePageEdit(fileId, pageIndex, {
        deleted: true,
        rotate: current.rotate,
      });
    },
    [updatePageEdit],
  );

  const restorePage = useCallback(
    (fileId: string, pageIndex: number) => {
      const current = stateRef.current.pageEdits.get(
        pageKey(fileId, pageIndex),
      ) ?? {
        deleted: false,
        rotate: 0 as const,
      };
      updatePageEdit(fileId, pageIndex, {
        deleted: false,
        rotate: current.rotate,
      });
    },
    [updatePageEdit],
  );

  const duplicatePage = useCallback((fileId: string, pageIndex: number) => {
    const current = stateRef.current;
    const order = current.pageOrder.get(fileId) ?? [];
    const position = order.indexOf(pageIndex);
    if (position === -1) {
      return;
    }
    const next = [...order];
    next.splice(position + 1, 0, pageIndex);
    dispatch({ type: "set-page-order", fileId, order: next });
  }, []);

  const reorderPages = useCallback(
    (fileId: string, dragged: number[], targetIndex: number) => {
      const current = stateRef.current;
      const order = current.pageOrder.get(fileId) ?? [];
      dispatch({
        type: "set-page-order",
        fileId,
        order: reorderPageOrder(order, dragged, targetIndex),
      });
    },
    [],
  );

  const movePage = useCallback(
    (fileId: string, pageIndex: number, direction: -1 | 1) => {
      const current = stateRef.current;
      const order = current.pageOrder.get(fileId) ?? [];
      dispatch({
        type: "set-page-order",
        fileId,
        order: movePageInOrder(order, pageIndex, direction),
      });
    },
    [],
  );

  const undo = useCallback(() => {
    dispatch({ type: "undo" });
  }, []);

  const setSplitFile = useCallback((fileId: string | null) => {
    dispatch({ type: "set-split-file", fileId });
  }, []);

  const setPreview = useCallback((preview: FilesState["preview"]) => {
    dispatch({ type: "set-preview", preview });
  }, []);

  const runMerge = useCallback(
    async (outputName: string): Promise<void> => {
      const current = stateRef.current;
      if (current.files.length === 0 || !parseRange) {
        dispatch({
          type: "set-job",
          errorKey: "errors.noFiles",
          status: "error",
        });
        return;
      }
      const job = buildMergeJob(current, outputName, parseRange);
      if (!job) {
        dispatch({
          type: "set-job",
          errorKey: "errors.invalidRange",
          status: "error",
        });
        return;
      }
      dispatch({ type: "set-job", status: "running" });
      try {
        const client = await getClient();
        const result = await client.merge(job, current.files);
        dispatch({ type: "set-result", kind: "merge", result });
      } catch (error) {
        const code = getErrorCode(error);
        dispatch({
          type: "set-job",
          errorKey: isKnownErrorCode(code)
            ? `errors.${code}`
            : "errors.generic",
          status: "error",
        });
      }
    },
    [getClient, parseRange],
  );

  const runSplit = useCallback(
    async (job: SplitJob, zipName: string): Promise<void> => {
      const current = stateRef.current;
      const file = current.files.find((f) => f.id === job.fileId);
      if (!file) {
        dispatch({
          type: "set-job",
          errorKey: "errors.noFiles",
          status: "error",
        });
        return;
      }
      dispatch({ type: "set-job", status: "running" });
      try {
        const client = await getClient();
        // Grid edits travel with the job so split honours the same
        // rotate/delete the merge path already applies (FR-D5).
        const jobWithEdits: SplitJob = {
          ...job,
          pageEdits: current.pageEdits,
        };
        const result = await client.split(jobWithEdits, file);
        dispatch({ type: "set-result", kind: "split", result, zipName });
      } catch (error) {
        const code = getErrorCode(error);
        dispatch({
          type: "set-job",
          errorKey: isKnownErrorCode(code)
            ? `errors.${code}`
            : "errors.generic",
          status: "error",
        });
      }
    },
    [getClient],
  );

  const runCompress = useCallback(
    async (fileId: string, preset: CompressPreset): Promise<void> => {
      const current = stateRef.current;
      const file = current.files.find((f) => f.id === fileId);
      if (!file) {
        dispatch({
          type: "set-job",
          errorKey: "errors.noFiles",
          status: "error",
        });
        return;
      }
      const mapping = COMPRESS_PRESETS[preset];
      const job: CompressJob = {
        downsampleDpi: mapping.downsampleDpi,
        fileId,
        jpegQuality: mapping.jpegQuality,
        mode: mapping.mode,
        preset,
      };
      dispatch({ type: "set-job", status: "running" });
      try {
        const client = await getClient();
        const result = await client.compress(job, file);
        dispatch({ type: "set-compress-result", preset, result });
      } catch (error) {
        const code = getErrorCode(error);
        dispatch({
          type: "set-job",
          errorKey: isKnownErrorCode(code)
            ? `errors.${code}`
            : "errors.generic",
          status: "error",
        });
      }
    },
    [getClient],
  );

  const cancelJob = useCallback(() => {
    const client = engine?.client ?? clientRef.current;
    if (client) {
      client.cancel();
    }
    dispatch({ type: "set-job", status: "idle" });
  }, [engine]);

  const downloadResult = useCallback(async (): Promise<void> => {
    const current = stateRef.current;
    if (!current.result) {
      return;
    }
    const downloadBlob =
      engine?.downloadBlob ?? (await loadDownload()).downloadBlob;
    const sanitize =
      engine?.sanitizeFilename ?? (await loadDownload()).sanitizeFilename;
    const outputs = current.result.outputs;
    if (outputs.length === 1) {
      const output = outputs[0];
      if (output) {
        // A failed save (native dialog write failure under Tauri, or a
        // browser download error) must be visible: surface it through the
        // same file-error banner as a failed intake (doc 08 §12 risk #2).
        // A cancelled native dialog resolves normally — no error.
        const name = sanitize(output.name, "output.pdf");
        try {
          await downloadBlob(output.bytes, name, "application/pdf");
        } catch {
          dispatch({
            type: "add-file-error",
            error: { code: "SAVE_FAILED", name },
          });
        }
      }
      return;
    }
    const zip = engine?.zipOutputs ?? (await loadZipOutputs());
    const zipName = sanitize(
      current.resultZipName ?? "split-output.zip",
      "split-output.zip",
    );
    const zipped = zip(outputs, zipName);
    try {
      await downloadBlob(
        zipped.bytes,
        sanitize(zipped.name, zipName),
        "application/zip",
      );
    } catch {
      dispatch({
        type: "add-file-error",
        error: { code: "SAVE_FAILED", name: sanitize(zipped.name, zipName) },
      });
    }
  }, [engine]);

  const downloadOriginalForCompress = useCallback(
    async (fileId: string): Promise<void> => {
      const current = stateRef.current;
      const file = current.files.find((f) => f.id === fileId);
      if (!file) {
        return;
      }
      const downloadBlob =
        engine?.downloadBlob ?? (await loadDownload()).downloadBlob;
      const sanitize =
        engine?.sanitizeFilename ?? (await loadDownload()).sanitizeFilename;
      // Same banner as downloadResult: a failed native save is visible,
      // a cancelled dialog (resolves normally) is not an error.
      const name = sanitize(file.name, "original.pdf");
      try {
        await downloadBlob(new Uint8Array(file.bytes), name, "application/pdf");
      } catch {
        dispatch({
          type: "add-file-error",
          error: { code: "SAVE_FAILED", name },
        });
      }
    },
    [engine],
  );

  const clearFileErrors = useCallback(() => {
    dispatch({ type: "clear-file-errors" });
  }, []);

  const value = useMemo<FilesContextValue>(
    () => ({
      addFiles,
      canUndo: state.past.length > 0,
      cancelJob,
      clearFileErrors,
      clearSelection,
      deletePage,
      dismissPasswordRequest,
      downloadOriginalForCompress,
      downloadResult,
      duplicatePage,
      moveFile,
      movePage,
      parseRange,
      removeFile,
      reorderPages,
      restorePage,
      rotatePage,
      runCompress,
      runMerge,
      runSplit,
      setPreview,
      setRange,
      setSplitFile,
      setTool,
      sortFilesAZ,
      state,
      submitPassword,
      togglePageSelection,
      undo,
    }),
    [
      addFiles,
      cancelJob,
      clearFileErrors,
      clearSelection,
      deletePage,
      dismissPasswordRequest,
      downloadOriginalForCompress,
      downloadResult,
      duplicatePage,
      moveFile,
      movePage,
      parseRange,
      removeFile,
      reorderPages,
      restorePage,
      rotatePage,
      runCompress,
      runMerge,
      runSplit,
      setPreview,
      setRange,
      setSplitFile,
      setTool,
      sortFilesAZ,
      state,
      submitPassword,
      togglePageSelection,
      undo,
    ],
  );

  return (
    <FilesContext.Provider value={value}>{children}</FilesContext.Provider>
  );
}
