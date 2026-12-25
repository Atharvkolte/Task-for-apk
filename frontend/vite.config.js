import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react(), {
    name: "taskly-offline",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter(name => name === "index.html" || name.startsWith("assets/"));
      const worker = readFileSync(new URL("./offline-worker.js", import.meta.url), "utf8");
      const hash = createHash("sha256").update(worker);
      for (const name of files) hash.update(name).update(bundle[name].code ?? bundle[name].source);
      const version = hash.digest("hex").slice(0, 16);
      const manifest = JSON.stringify(files.map(name => "/" + name));
      this.emitFile({
        type: "asset", fileName: "sw.js",
        source: `const cacheName = "taskly-shell-${version}";\nconst files = ${manifest};\n${worker}`
      });
    }
  }],
  server: {
    allowedHosts: ["democratic-plastics-sites-cindy.trycloudflare.com"],
    proxy: {
      "/api": {
        target: process.env.TASKLY_PROXY_TARGET || "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
});
