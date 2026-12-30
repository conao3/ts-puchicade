import { execFileSync } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs"

if (!process.env.CI && existsSync(".git")) {
  mkdirSync(".vite-hooks", { recursive: true })
  writeFileSync(".vite-hooks/pre-commit", "#!/bin/sh\nexec nix develop --command vp run check\n")
  chmodSync(".vite-hooks/pre-commit", 0o755)
  execFileSync("git", ["config", "core.hooksPath", ".vite-hooks"])
}
