import { defineConfig } from "vite";
import solid from "vite-plugin-solid";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  root: "ui",
  plugins: [solid()],
  clearScreen: false,
  server: { port: 1420, strictPort: true, fs: { allow: [raiz] } },
  build: { outDir: "../dist", emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 1000 },
  test: { root: raiz, environment: "node", include: ["ui/src/**/*.test.ts"] },
});