import { defineConfig } from "vite";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: {
    target: process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome105" : "safari14",
    minify: !process.env.TAURI_ENV_DEBUG ? "esbuild" : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, "/");
          if (normalized.includes("/node_modules/mathlive/")) return "vendor-mathlive";
          if (normalized.includes("/node_modules/katex/")) return "vendor-katex";
          if (normalized.includes("/node_modules/@tauri-apps/")) return "vendor-tauri";
          if (normalized.includes("/src/skins/")) return "mathra-skins";
          if (
            normalized.includes("/src/ui/practiceSector") ||
            normalized.includes("/src/ui/practiceBiomes") ||
            normalized.includes("/src/ui/practiceMastery")
          ) {
            return "mathra-practice";
          }
          if (
            normalized.includes("/src/svg/") ||
            normalized.includes("/src/explainer") ||
            normalized.includes("/src/widgets/") ||
            normalized.includes("/src/plane2d") ||
            normalized.includes("/src/solid3d")
          ) {
            return "mathra-visuals";
          }
          return undefined;
        },
      },
    },
  },
});
