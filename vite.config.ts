import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// When the GitHub Pages workflow builds for deployment it sets
// VITE_BASE_PATH=/got-motion/ so asset URLs resolve under the subpath Pages
// serves from. Local dev and local previews use root ("/") so the existing
// `npm run game` / `npm run preview` flows work unchanged.
const basePath = process.env.VITE_BASE_PATH ?? "/";

export default defineConfig({
  base: basePath,
  // Cloudflare Pages' Vite framework preset auto-injects its adapter into
  // `plugins`. Without the array present the build fails with "Cannot modify
  // Vite config: could not find a valid plugins array."
  plugins: [],
  build: {
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        editor: fileURLToPath(new URL("./editor.html", import.meta.url)),
      },
      output: {
        manualChunks(id) {
          if (id.includes("@dimforge/rapier3d-compat")) {
            return "rapier";
          }

          if (id.includes("/three/")) {
            return "three";
          }

          if (id.includes("node_modules")) {
            return "vendor";
          }

          return undefined;
        },
      },
    },
  },
});
