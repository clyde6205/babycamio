import { mkdir } from "node:fs/promises";
import { build } from "esbuild";

await mkdir("dist/neon", { recursive: true });
for (const [entry, outfile] of [
  ["neon/functions/storageapi/index.mjs", "dist/neon/storageapi.mjs"],
  ["neon/functions/livekittoken/index.mjs", "dist/neon/livekittoken.mjs"],
  ["neon/functions/aichat/index.mjs", "dist/neon/aichat.mjs"],
]) {
  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    packages: "bundle",
    platform: "node",
    target: "node24",
    format: "esm",
    minify: true,
    sourcemap: false,
    legalComments: "none",
  });
  console.log(`Bundled ${entry} -> ${outfile}`);
}
