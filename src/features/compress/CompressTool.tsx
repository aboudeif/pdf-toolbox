import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Download } from "lucide-react";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Radio } from "@base-ui/react/radio";
import DropZone from "../../shared/ui/DropZone";
import ProgressBar from "../../shared/ui/ProgressBar";
import FileList from "../files/FileList";
import { useFiles, type CompressPreset } from "../files/store";
import { formatBytes, percentSaved } from "../../shared/format";
import { COMPRESS_PRESET_ORDER } from "../../lib/pdf/presets";
import ThumbnailGrid from "../preview/ThumbnailGrid";
import MainPreview from "../preview/MainPreview";
import type { FontSkipReason, PdfSizeBreakdown } from "../../lib/pdf/types";

const PRESETS: CompressPreset[] = COMPRESS_PRESET_ORDER;

/** "Barely shrank": saved less than this percent — explain why. */
const BARELY_SHRANK_PERCENT = 5;

/** Locale key for a font skip reason (keys live under `compress.*`). */
const FONT_SKIP_KEY: Record<FontSkipReason, string> = {
  "no-unused-glyphs": "compress.fontSkipNoUnusedGlyphs",
  "not-subsettable": "compress.fontSkipNotSubsettable",
  "subset-failed": "compress.fontSkipFailed",
  unused: "compress.fontSkipUnused",
  "unmapped-glyphs": "compress.fontSkipUnmappedGlyphs",
  "cid-map-not-identity": "compress.fontSkipCidMap",
};

function shareOf(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export default function CompressTool() {
  const { t } = useTranslation();
  const {
    state,
    addFiles,
    runCompress,
    downloadResult,
    downloadOriginalForCompress,
    cancelJob,
    setPreview,
  } = useFiles();
  const [preset, setPreset] = useState<CompressPreset>("recommended");
  const [compressFileId, setCompressFileId] = useState<string | null>(null);

  const file =
    state.files.find((f) => f.id === compressFileId) ?? state.files[0] ?? null;
  const result = state.compressResult;
  const notSmaller =
    result !== null &&
    (result.usedOriginal || result.afterBytes >= result.beforeBytes);
  const saved = result
    ? percentSaved(result.beforeBytes, result.afterBytes)
    : 0;
  const breakdown: PdfSizeBreakdown | undefined = result?.breakdownBefore;
  // Defensive: the worker always sends `fonts`, but a stale or mocked
  // result without it must not crash the render.
  const fonts = result?.fonts ?? [];
  // "Barely shrank": smaller, but by less than BARELY_SHRANK_PERCENT —
  // explain why with whichever bucket (fonts / images / other) dominates
  // the input.
  const barelyShrank =
    result !== null &&
    !notSmaller &&
    saved > 0 &&
    saved < BARELY_SHRANK_PERCENT &&
    breakdown !== undefined;
  const dominantBucket: "fonts" | "images" | "other" | undefined =
    breakdown === undefined
      ? undefined
      : breakdown.fontsBytes >= breakdown.imagesBytes &&
          breakdown.fontsBytes >= breakdown.otherBytes
        ? "fonts"
        : breakdown.imagesBytes >= breakdown.otherBytes
          ? "images"
          : "other";
  const previewFile = state.preview
    ? state.files.find((f) => f.id === state.preview?.fileId)
    : undefined;

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {t("compress.description")}
      </p>
      <DropZone
        onFiles={(files) => void addFiles(files)}
        disabled={state.jobStatus === "running"}
      />
      {state.files.length > 1 && (
        <div className="flex flex-col gap-1">
          <label
            htmlFor="compress-file"
            className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
          >
            {t("compress.fileLabel")}
          </label>
          <select
            id="compress-file"
            value={file?.id ?? ""}
            onChange={(event) => setCompressFileId(event.target.value)}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          >
            {state.files.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {state.files.length === 1 && <FileList />}
      {file && (
        <>
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {t("compress.presetLabel")}
            </legend>
            <RadioGroup
              value={preset}
              onValueChange={(value) => setPreset(value as CompressPreset)}
              className="grid gap-3 sm:grid-cols-3"
            >
              {PRESETS.map((p) => (
                <Radio.Root
                  key={p}
                  value={p}
                  className="flex cursor-pointer flex-col gap-1 rounded-xl border border-zinc-300 bg-white p-4 text-start hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 data-[checked]:border-blue-600 data-[checked]:bg-blue-50 data-[checked]:ring-1 data-[checked]:ring-blue-600 dark:border-zinc-600 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:data-[checked]:border-blue-400 dark:data-[checked]:bg-blue-950"
                >
                  <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {t(
                      `compress.preset${p[0]?.toUpperCase()}${p.slice(1)}` as `compress.preset${string}`,
                    )}
                  </span>
                  <span className="text-xs text-zinc-600 dark:text-zinc-400">
                    {t(
                      `compress.preset${p[0]?.toUpperCase()}${p.slice(1)}Desc` as `compress.preset${string}`,
                    )}
                  </span>
                </Radio.Root>
              ))}
            </RadioGroup>
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              {t("compress.presetNote")}
            </p>
          </fieldset>
          <section aria-label={file.name} className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {file.name}
            </h2>
            <ThumbnailGrid file={file} editable={false} />
          </section>
        </>
      )}
      {previewFile && state.preview && (
        <MainPreview
          file={previewFile}
          pageIndex={state.preview.pageIndex}
          onPageChange={(pageIndex) =>
            setPreview({ fileId: previewFile.id, pageIndex })
          }
          onClose={() => setPreview(null)}
        />
      )}
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
        {state.jobStatus === "running" ? (
          <ProgressBar progress={state.progress} onCancel={cancelJob} />
        ) : (
          <button
            type="button"
            disabled={!file}
            onClick={() => file && void runCompress(file.id, preset)}
            className="self-start rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("compress.compressButton")}
          </button>
        )}
        {!file && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {t("compress.emptyHint")}
          </p>
        )}
        {state.jobStatus === "error" && state.jobErrorKey && (
          <p
            role="alert"
            className="text-sm font-medium text-red-600 dark:text-red-400"
          >
            {t(state.jobErrorKey)}
          </p>
        )}
        {state.jobStatus === "done" &&
          result &&
          state.compressPreset &&
          file && (
            <div className="flex flex-col gap-3 rounded-lg bg-zinc-50 p-4 dark:bg-zinc-800">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                {t("compress.resultTitle")}
              </p>
              <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <div className="flex gap-1">
                  <dt className="text-zinc-600 dark:text-zinc-400">
                    {t("common.sizeBefore")}:
                  </dt>
                  <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                    {formatBytes(result.beforeBytes)}
                  </dd>
                </div>
                <div className="flex gap-1">
                  <dt className="text-zinc-600 dark:text-zinc-400">
                    {t("common.sizeAfter")}:
                  </dt>
                  <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                    {formatBytes(result.afterBytes)}
                  </dd>
                </div>
                {!notSmaller && (
                  <div className="flex gap-1">
                    <dt className="sr-only">{t("common.saved")}</dt>
                    <dd className="font-medium text-green-700 dark:text-green-400">
                      {t("common.saved")} {saved}%
                    </dd>
                  </div>
                )}
              </dl>
              {result.skippedImages > 0 && (
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {t("compress.skippedImages", { count: result.skippedImages })}
                </p>
              )}
              {breakdown && (
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {t("compress.sizeBreakdownTitle")}
                  </p>
                  <dl className="flex flex-col gap-1 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-600 dark:text-zinc-400">
                        {t("compress.sizeBreakdownFonts")}
                      </dt>
                      <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                        {formatBytes(breakdown.fontsBytes)} (
                        {shareOf(breakdown.fontsBytes, breakdown.totalBytes)}
                        %)
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-600 dark:text-zinc-400">
                        {t("compress.sizeBreakdownImages")}
                      </dt>
                      <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                        {formatBytes(breakdown.imagesBytes)} (
                        {shareOf(breakdown.imagesBytes, breakdown.totalBytes)}
                        %)
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-600 dark:text-zinc-400">
                        {t("compress.sizeBreakdownOther")}
                      </dt>
                      <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                        {formatBytes(breakdown.otherBytes)} (
                        {shareOf(breakdown.otherBytes, breakdown.totalBytes)}
                        %)
                      </dd>
                    </div>
                  </dl>
                </div>
              )}
              {fonts.length > 0 && (
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {t("compress.fontsTitle")}
                  </p>
                  <ul className="flex flex-col gap-1 text-sm">
                    {fonts.map((font) => (
                      <li
                        key={font.name}
                        className="text-zinc-600 dark:text-zinc-400"
                      >
                        {font.skipped
                          ? t("compress.fontSkipped", { name: font.name })
                          : t("compress.fontSubsetSaved", {
                              name: font.name,
                              before: formatBytes(font.beforeBytes),
                              after: formatBytes(font.afterBytes),
                            })}
                        {font.skipped && font.skipReason && (
                          <>
                            {" — "}
                            {t(FONT_SKIP_KEY[font.skipReason])}
                          </>
                        )}
                        {!font.skipped && font.colorLost && (
                          <>
                            {" — "}
                            {t("compress.fontColorLost")}
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {barelyShrank && breakdown && dominantBucket && (
                <div className="flex flex-col gap-1">
                  <p
                    role="status"
                    className="text-sm font-medium text-amber-700 dark:text-amber-400"
                  >
                    {t("compress.barelyShrank", { percent: saved })}
                  </p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    {dominantBucket === "fonts"
                      ? t("compress.barelyShrankFontsHint", {
                          fonts: formatBytes(breakdown.fontsBytes),
                          total: formatBytes(breakdown.totalBytes),
                        })
                      : dominantBucket === "images"
                        ? t("compress.barelyShrankImagesHint", {
                            images: formatBytes(breakdown.imagesBytes),
                            total: formatBytes(breakdown.totalBytes),
                          })
                        : t("compress.barelyShrankOtherHint", {
                            other: formatBytes(breakdown.otherBytes),
                            total: formatBytes(breakdown.totalBytes),
                          })}
                  </p>
                </div>
              )}
              {notSmaller ? (
                <>
                  <p
                    role="status"
                    className="text-sm font-medium text-amber-700 dark:text-amber-400"
                  >
                    {t("compress.couldNotShrink")}
                  </p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    {t("compress.couldNotShrinkHint")}
                  </p>
                  <button
                    type="button"
                    onClick={() => void downloadOriginalForCompress(file.id)}
                    className="inline-flex w-fit items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {t("compress.useOriginal")}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void downloadResult()}
                  className="inline-flex w-fit items-center gap-2 rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {t("compress.downloadCompressed")}
                </button>
              )}
            </div>
          )}
      </div>
    </div>
  );
}
