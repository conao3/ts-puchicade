// Build the site for another base path and directory.
// Usage: node scripts/export-preview.mjs DIRECTORY BASE
import { execFileSync } from "node:child_process"
import { resolve } from "node:path"

const [directory, base] = process.argv.slice(2)
if (!directory || !/^\/.+\/$/.test(base ?? "")) {
  console.error("Usage: node scripts/export-preview.mjs DIRECTORY /BASE/")
  process.exit(1)
}
const outDir = resolve(directory)
const run = (command, args) =>
  execFileSync(command, args, {
    cwd: `${import.meta.dirname}/..`,
    env: { ...process.env, PUCHICADE_BASE: base },
    stdio: "inherit",
  })
run("pnpm", ["exec", "vp", "build", "--outDir", outDir, "--emptyOutDir"])
run("node", ["scripts/check-dist.mjs", outDir, base])
