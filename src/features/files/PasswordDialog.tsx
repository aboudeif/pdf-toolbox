import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog } from "@base-ui/react/dialog";
import { useFiles } from "./store";

export default function PasswordDialog() {
  const { t } = useTranslation();
  const { state, submitPassword, dismissPasswordRequest } = useFiles();
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [emptyError, setEmptyError] = useState(false);

  const request = state.passwordRequest;
  const open = request !== null;

  const handleSubmit = async () => {
    if (!request) {
      return;
    }
    if (password === "") {
      setEmptyError(true);
      return;
    }
    setEmptyError(false);
    setSubmitting(true);
    try {
      await submitPassword(password);
      setPassword("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          setPassword("");
          setEmptyError(false);
          dismissPasswordRequest();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 bg-black/50" />
        <Dialog.Popup className="fixed left-1/2 top-1/2 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl bg-white p-5 shadow-xl dark:bg-zinc-900">
          <Dialog.Title className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t("files.passwordTitle")}
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {request
              ? t("files.passwordDescription", { name: request.name })
              : ""}
          </Dialog.Description>
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSubmit();
            }}
          >
            <label
              htmlFor="pdf-password"
              className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
            >
              {t("files.passwordLabel")}
            </label>
            <input
              id="pdf-password"
              type="password"
              autoComplete="off"
              value={password}
              disabled={submitting}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            />
            {state.passwordError && (
              <p
                role="alert"
                className="text-sm font-medium text-red-600 dark:text-red-400"
              >
                {t("files.passwordWrong")}
              </p>
            )}
            {emptyError && (
              <p
                role="alert"
                className="text-sm font-medium text-red-600 dark:text-red-400"
              >
                {t("files.passwordEmpty")}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Dialog.Close className="rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800">
                {t("common.cancel")}
              </Dialog.Close>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50"
              >
                {submitting ? t("common.loading") : t("files.passwordSubmit")}
              </button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
