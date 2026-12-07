import { useTranslation } from "react-i18next";
import type { JobProgress } from "../../features/files/engine";

const KNOWN_STAGES = [
  "reading",
  "parsing",
  "processing",
  "building",
  "writing",
  "compressing",
] as const;

interface ProgressBarProps {
  progress: JobProgress | null;
  onCancel?: () => void;
}

export default function ProgressBar({ progress, onCancel }: ProgressBarProps) {
  const { t } = useTranslation();

  if (!progress) {
    return null;
  }
  const stageKey = (KNOWN_STAGES as readonly string[]).includes(progress.stage)
    ? `progress.${progress.stage}`
    : "progress.processing";
  const percent =
    progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-900"
    >
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
          {t(stageKey)}
          {progress.total > 0 && (
            <span className="ms-2 font-normal text-zinc-600 dark:text-zinc-400">
              {t("progress.ofPages", {
                done: progress.done,
                total: progress.total,
              })}
            </span>
          )}
        </p>
        <span className="text-sm text-zinc-600 dark:text-zinc-400">
          {percent}%
        </span>
      </div>
      <progress
        value={progress.done}
        max={Math.max(progress.total, 1)}
        aria-label={t(stageKey)}
        className="h-2 w-full [&::-moz-progress-bar]:bg-blue-600 [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-bar]:bg-zinc-200 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-blue-600 dark:[&::-webkit-progress-bar]:bg-zinc-700"
      />
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="self-start rounded-lg border border-zinc-300 px-3 py-1 text-sm text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          {t("progress.cancel")}
        </button>
      )}
    </div>
  );
}
