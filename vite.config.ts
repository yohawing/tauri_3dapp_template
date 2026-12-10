/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import devtoolsJson from "vite-plugin-devtools-json";
import { configDefaults } from "vitest/config";
import { hostname } from "node:os";

const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(async () => ({
  // devtoolsJson serves /.well-known/appspecific/com.chrome.devtools.json so
  // Chrome DevTools Workspaces can map served CSS back to the repo and save
  // Elements-panel edits into the source files (dev server only).
  plugins: [react(), devtoolsJson()],
  css: {
    devSourcemap: true,
  },
  test: {
    exclude: [...configDefaults.exclude, "vendor/**"],
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1421,
    strictPort: true,
    host: host || false,
    // Reached over Tailscale (`tailscale serve --http=1412 http://[::1]:1421`):
    // allow MagicDNS names, both the full *.ts.net one and this machine's
    // short hostname. Vite rejects any other Host header.
    allowedHosts: [".ts.net", hostname().toLowerCase()],
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1422,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
