import { copyFileSync } from "node:fs";
import { build } from "esbuild";
await build({
  entryPoints: ["backend/api/server.ts"],
  outfile: "backend/dist/server.mjs",
  platform: "node",
  format: "esm",
  packages: "external",
  bundle: true,
});
await build({
  entryPoints: ["frontend/app.tsx"],
  outdir: "backend/dist",
  bundle: true,
  jsx: "automatic",
  minify: true,
});
copyFileSync("frontend/index.html", "backend/dist/index.html");
