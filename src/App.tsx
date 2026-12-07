import { FilesProvider } from "./features/files/store";
import { ThemeProvider } from "./app/theme";
import AppShell from "./app/AppShell";

export default function App() {
  return (
    <ThemeProvider>
      <FilesProvider>
        <AppShell />
      </FilesProvider>
    </ThemeProvider>
  );
}
