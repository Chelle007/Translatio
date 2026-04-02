import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";

function extensionManifestPlugin() {
  return {
    name: "extension-manifest",
    closeBundle() {
      const dist = resolve(__dirname, "dist");
      mkdirSync(dist, { recursive: true });
      const manifest = JSON.parse(
        readFileSync(resolve(__dirname, "manifest.json"), "utf-8"),
      );
      writeFileSync(
        resolve(dist, "manifest.json"),
        JSON.stringify(manifest, null, 2),
      );
      const iconsSrc = resolve(__dirname, "public/icons");
      const iconsDist = resolve(dist, "icons");
      mkdirSync(iconsDist, { recursive: true });
      for (const name of readdirSync(iconsSrc)) {
        const from = resolve(iconsSrc, name);
        if (!statSync(from).isFile()) continue;
        copyFileSync(from, resolve(iconsDist, name));
      }
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), extensionManifestPlugin()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, "popup/index.html"),
        background: resolve(__dirname, "src/background/service-worker.ts"),
        content: resolve(__dirname, "src/content/content.ts"),
      },
      output: {
        entryFileNames: "[name].js",
        assetFileNames: "assets/[name][extname]",
        chunkFileNames: "chunks/[name]-[hash].js",
        format: "es",
      },
    },
  },
});
