import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { readFileSync, writeFileSync } from "node:fs";

const pkgPath = new URL("./package.json", import.meta.url).pathname;

function readVersion(): string {
  return (JSON.parse(readFileSync(pkgPath, "utf-8")) as { version: string }).version;
}

function bumpPatch(): string {
  const pkg = JSON.parse(readFileSync(pkgPath, "utf-8")) as { version: string };
  const [major, minor, patch] = pkg.version.split(".").map(Number);
  pkg.version = `${major}.${minor}.${patch + 1}`;
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  return pkg.version;
}

export default defineConfig(({ command }) => {
  // Bump patch on every build regardless of how Vite is invoked (npx vite build,
  // npm run build, etc.).  Dev server reads without bumping.
  const version = command === "build" ? bumpPatch() : readVersion();

  return {
    plugins: [svelte()],
    // The device serves your app from a folder, not a site root, so asset URLs
    // must be relative. Do not remove this: with the default base ("/") the app
    // white-screens on device.
    base: "./",
    define: {
      __APP_VERSION__: JSON.stringify(version),
    },
  };
});
