import { afterEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderApp } from "../test/test-utils";
import i18n from "../shared/i18n/i18n";

afterEach(async () => {
  await i18n.changeLanguage("en");
  document.documentElement.classList.remove("dark");
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
});

describe("AppShell", () => {
  it("renders the three tool tabs and starts on Merge", () => {
    renderApp();
    expect(screen.getByRole("button", { name: "Merge" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("button", { name: "Split" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Compress" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Combine several PDFs into one/),
    ).toBeInTheDocument();
  });

  it("switches tools", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: "Compress" }));
    expect(screen.getByText(/Make your PDF smaller/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Split" }));
    expect(
      screen.getByText(/Split one PDF into several files/),
    ).toBeInTheDocument();
  });

  it("switches to Arabic and renders full RTL", async () => {
    const user = userEvent.setup();
    renderApp();
    const select = screen.getByLabelText("Language");
    await user.selectOptions(select, "ar");
    await waitFor(() => {
      expect(document.documentElement.dir).toBe("rtl");
    });
    expect(document.documentElement.lang).toBe("ar");
    expect(screen.getByText("أدوات PDF")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "دمج" })).toBeInTheDocument();
    expect(screen.getByText(/تُعالَج الملفات في متصفحك/)).toBeInTheDocument();
  });

  it("toggles the theme and persists the choice", async () => {
    const user = userEvent.setup();
    renderApp();
    // The toggle cycles system → light → dark.
    await user.click(
      screen.getByRole("button", { name: "Switch to light theme" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Switch to dark theme" }),
    );
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("pdf-toolbox-theme")).toBe("dark");
    expect(
      screen.getByRole("button", { name: "Follow system theme" }),
    ).toBeInTheDocument();
  });

  it("opens the privacy dialog with the exact privacy copy", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(
      screen.getAllByRole("button", { name: "Privacy" })[0] as HTMLElement,
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(
        "Files are processed in your browser. They are never uploaded. Closing the tab deletes them from memory.",
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("Check it yourself in 1 minute"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/no upload request/)).toBeInTheDocument();
    expect(
      within(dialog).queryByText(/deleted from our servers/),
    ).not.toBeInTheDocument();
    // The dialog honestly disclaims the "100% private" claim — it must say
    // we do NOT claim it, never claim it.
    expect(
      within(dialog).getByText(/do not claim to be 100% private/),
    ).toBeInTheDocument();
  });

  it("shows the privacy line in the footer", () => {
    renderApp();
    expect(
      screen.getByText(
        "Files are processed in your browser. They are never uploaded. Closing the tab deletes them from memory.",
      ),
    ).toBeInTheDocument();
  });
});
