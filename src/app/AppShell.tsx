import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FileText,
  Globe,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  Undo2,
  X,
} from "lucide-react";
import { Dialog } from "@base-ui/react/dialog";
import { useTheme } from "./theme";
import { useFiles, type ToolId } from "../features/files/store";
import PasswordDialog from "../features/files/PasswordDialog";
import MergeTool from "../features/merge/MergeTool";
import SplitTool from "../features/split/SplitTool";
import CompressTool from "../features/compress/CompressTool";
import {
  isSupportedLanguage,
  type SupportedLanguage,
} from "../shared/i18n/i18n";
import { PATREON_URL, hasPatreonLink } from "../shared/support";
import { listenForTauriFileDrops } from "../lib/tauri/dragdrop";

const TOOLS: ToolId[] = ["merge", "split", "compress"];

function FileErrors() {
  const { t } = useTranslation();
  const { state, clearFileErrors } = useFiles();
  if (state.fileErrors.length === 0) {
    return null;
  }
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950"
    >
      <ul className="flex flex-col gap-1">
        {state.fileErrors.map((error, index) => (
          <li
            key={`${error.name}-${index}`}
            className="text-sm text-red-700 dark:text-red-300"
          >
            <span className="font-medium">{error.name}</span> —{" "}
            {t(`errors.${error.code}` as `errors.${string}`)}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={clearFileErrors}
        aria-label={t("common.close")}
        className="shrink-0 rounded-lg p-1 text-red-700 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-red-300 dark:hover:bg-red-900"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function PrivacyDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 bg-black/50" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 max-h-[85vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-xl bg-white p-5 shadow-xl dark:bg-zinc-900">
          <Dialog.Title className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t("privacy.title")}
          </Dialog.Title>
          <div className="mt-3 flex flex-col gap-4 text-sm text-zinc-700 dark:text-zinc-300">
            <p>{t("privacy.intro")}</p>
            <section>
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
                {t("privacy.whatLeaves")}
              </h3>
              <p className="mt-1">{t("privacy.whatLeavesBody")}</p>
            </section>
            <section>
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
                {t("privacy.storage")}
              </h3>
              <p className="mt-1">{t("privacy.storageBody")}</p>
            </section>
            <section>
              <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
                {t("privacy.verifyTitle")}
              </h3>
              <ol className="mt-1 list-decimal space-y-1 ps-5">
                <li>{t("privacy.verifyStep1")}</li>
                <li>{t("privacy.verifyStep2")}</li>
              </ol>
            </section>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t("privacy.hostNote")}
            </p>
          </div>
          <div className="mt-5 flex justify-end">
            <Dialog.Close className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
              {t("privacy.close")}
            </Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export default function AppShell() {
  const { t, i18n } = useTranslation();
  const { state, setTool, undo, canUndo, addFiles } = useFiles();
  const { preference, cyclePreference } = useTheme();
  const [privacyOpen, setPrivacyOpen] = useState(false);

  // Tauri desktop shell: the native drag-drop event owns file drops
  // (on Linux WebKitGTK the DOM drop yields only a file URI). The web
  // build never registers this — `listenForTauriFileDrops` is a no-op
  // there — and keeps HTML5 drag-drop via DropZone.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let alive = true;
    void listenForTauriFileDrops((files) => void addFiles(files)).then((fn) => {
      if (alive) {
        unlisten = fn;
      } else {
        fn();
      }
    });
    return () => {
      alive = false;
      unlisten?.();
    };
  }, [addFiles]);

  // Ctrl/Cmd+Z undoes the last page edit or reorder (FR-D6). Typing in a
  // field keeps the browser's own undo.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        event.key.toLowerCase() === "z"
      ) {
        const target = event.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
        ) {
          return;
        }
        if (canUndo) {
          event.preventDefault();
          undo();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, canUndo]);

  useEffect(() => {
    document.documentElement.lang = i18n.language;
    document.documentElement.dir = i18n.dir(i18n.language);
  }, [i18n, i18n.language]);

  const language: SupportedLanguage = isSupportedLanguage(i18n.language)
    ? i18n.language
    : "en";

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-blue-600 focus:px-3 focus:py-2 focus:text-white"
      >
        {t("a11y.skipToContent")}
      </a>
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <FileText
              className="h-6 w-6 text-blue-600 dark:text-blue-400"
              aria-hidden="true"
            />
            <div>
              <h1 className="text-lg font-bold leading-tight">
                {t("app.title")}
              </h1>
              <p className="hidden text-xs text-zinc-500 sm:block dark:text-zinc-400">
                {t("app.tagline")}
              </p>
            </div>
          </div>
          <nav
            aria-label={t("app.title")}
            className="order-3 flex w-full gap-1 sm:order-none sm:w-auto sm:flex-1 sm:justify-center"
          >
            {TOOLS.map((tool) => (
              <button
                key={tool}
                type="button"
                onClick={() => setTool(tool)}
                aria-current={state.currentTool === tool ? "page" : undefined}
                className={`rounded-lg px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  state.currentTool === tool
                    ? "bg-blue-600 text-white"
                    : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                }`}
              >
                {t(`header.${tool}`)}
              </button>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-1 sm:ms-0">
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              aria-label={t("common.undo")}
              title={t("common.undo")}
              className="rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Undo2 className="h-5 w-5" aria-hidden="true" />
            </button>
            <label htmlFor="language-select" className="sr-only">
              {t("header.language")}
            </label>
            <span className="relative inline-flex items-center">
              <Globe
                className="pointer-events-none absolute start-2 h-4 w-4 text-zinc-500 dark:text-zinc-400"
                aria-hidden="true"
              />
              <select
                id="language-select"
                value={language}
                onChange={(event) => {
                  const next = event.target.value;
                  if (isSupportedLanguage(next)) {
                    void i18n.changeLanguage(next);
                  }
                }}
                className="appearance-none rounded-lg border border-zinc-300 bg-white py-1.5 pe-2 ps-8 text-sm text-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200"
              >
                <option value="en">English</option>
                <option value="ar">العربية</option>
              </select>
            </span>
            <button
              type="button"
              onClick={cyclePreference}
              aria-label={
                preference === "light"
                  ? t("header.themeToDark")
                  : preference === "dark"
                    ? t("header.themeToSystem")
                    : t("header.themeToLight")
              }
              title={t("header.themeLabel", {
                theme: t(
                  `header.theme${preference[0]?.toUpperCase()}${preference.slice(1)}` as `header.theme${string}`,
                ),
              })}
              className="rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {preference === "light" ? (
                <Sun className="h-5 w-5" aria-hidden="true" />
              ) : preference === "dark" ? (
                <Moon className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Monitor className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setPrivacyOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {t("header.privacy")}
            </button>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        <div className="flex flex-col gap-5">
          <FileErrors />
          {state.currentTool === "merge" && <MergeTool />}
          {state.currentTool === "split" && <SplitTool />}
          {state.currentTool === "compress" && <CompressTool />}
        </div>
      </main>
      <footer className="border-t border-zinc-200 bg-white px-4 py-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <p>{t("footer.privacyLine")}</p>
          <div className="flex flex-wrap items-center gap-3">
            {hasPatreonLink && (
              <a
                href={PATREON_URL}
                target="_blank"
                rel="noreferrer"
                className="text-blue-600 underline hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-blue-400"
              >
                {t("footer.support")}
              </a>
            )}
            <button
              type="button"
              onClick={() => setPrivacyOpen(true)}
              className="text-blue-600 underline hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-blue-400"
            >
              {t("footer.privacyLink")}
            </button>
          </div>
        </div>
      </footer>
      <PrivacyDialog open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      <PasswordDialog />
    </div>
  );
}
