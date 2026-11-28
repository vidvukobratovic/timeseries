import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // SERVER_URL is the shared config name from architecture.md (backend base URL).
  envPrefix: ["VITE_", "SERVER_URL"],
  server: {
    port: 5173,
    strictPort: true,
    // inotify missed back-to-back edits (e.g. from an agent) and served stale modules; polling doesn't.
    watch: { usePolling: true, interval: 150 },
  },
});
