import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// Builds the two pages (big screen + host phone) into ../public, which server.js serves.
export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    outDir: "../public",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        host: fileURLToPath(new URL("./host.html", import.meta.url))
      }
    }
  },
  server: { proxy: { "/api": "http://localhost:8000" } }
});
