import { readFileSync, existsSync } from "node:fs";

const bundlePath = "dist/soccer-live-hub.bundle.js";
if (!existsSync(bundlePath)) {
  console.error(`Preview smoke test failed: ${bundlePath} does not exist.`);
  process.exit(1);
}

const bundle = readFileSync(bundlePath, "utf8");
if (!bundle.includes("soccer-live-hub")) {
  console.error("Preview smoke test failed: bundle does not contain soccer-live-hub element.");
  process.exit(1);
}

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
for (const entry of [lock, lock.packages[""]]) {
  if (entry.name !== pkg.name || entry.version !== pkg.version) throw new Error("Package and lockfile disagree");
}
if (!bundle.includes(`v${pkg.version} Loaded successfully`)) throw new Error("Rebuild the bundle for this version");
if (!readFileSync("CHANGELOG.md", "utf8").split(/\r?\n/).some(line =>
  line === `## v${pkg.version}` || line.startsWith(`## v${pkg.version} `))) throw new Error("Missing release notes");
console.log(`Preview smoke test passed for v${pkg.version}.`);
