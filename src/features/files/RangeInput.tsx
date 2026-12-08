import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useFiles } from "./store";
import type { RangeError } from "../../shared/range/parse";

interface RangeInputProps {
  fileId: string;
  pageCount: number;
  value: string;
  onChange: (range: string) => void;
  label?: string;
}

export default function RangeInput({
  fileId,
  pageCount,
  value,
  onChange,
  label,
}: RangeInputProps) {
  const { t } = useTranslation();
  const { parseRange } = useFiles();
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  let error: RangeError | null = null;
  if (value.trim() !== "" && parseRange) {
    const parsed = parseRange(value, pageCount);
    if (!parsed.ok) {
      error = parsed.error;
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={inputId}
        className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
      >
        {label ?? t("files.rangeLabel")}
      </label>
      <input
        id={inputId}
        type="text"
        dir="ltr"
        value={value}
        placeholder={t("files.rangePlaceholder")}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${hintId} ${errorId}` : hintId}
        onChange={(event) => onChange(event.target.value)}
        className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 dark:bg-zinc-900 dark:text-zinc-100 ${
          error
            ? "border-red-500 dark:border-red-400"
            : "border-zinc-300 dark:border-zinc-600"
        }`}
      />
      <p id={hintId} className="text-xs text-zinc-500 dark:text-zinc-400">
        {t("files.rangeHint")}
      </p>
      {error && (
        <p
          id={errorId}
          role="alert"
          className="text-xs font-medium text-red-600 dark:text-red-400"
        >
          {t("files.rangeError", {
            error: t(error.key, error.values),
          })}
        </p>
      )}
      <span className="sr-only" data-testid={`range-error-${fileId}`}>
        {error ? t(error.key, error.values) : ""}
      </span>
    </div>
  );
}
