import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { defineConfig, runnerImport, type Plugin } from "vite-plus"
import { SITE_BASE } from "./src/site.ts"

const custom = process.env.PUCHICADE_BASE
const base = custom ? `/${custom}/`.replace(/\/+/g, "/") : SITE_BASE
const define = { PAGE_BASE: JSON.stringify(base) }

/** Write every page as complete HTML, so the text does not depend on JavaScript. */
function prerender(): Plugin {
  let root = ""
  let outDir = ""
  const assets = new Map<string, string>()
  const chunks = new Map<string, string[]>()
  return {
    name: "prerender",
    apply: "build",
    configResolved(config) {
      root = config.root
      outDir = resolve(root, config.build.outDir)
    },
    writeBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type === "asset") {
          for (const source of item.originalFileNames)
            assets.set(`/${source}`, base + item.fileName)
          continue
        }
        const slug = /\/src\/games\/([^/]+)\/play\.ts$/.exec(item.facadeModuleId ?? "")?.[1]
        if (!slug) continue
        const files = [item.fileName, ...item.imports].filter((name) => {
          const chunk = bundle[name]
          return chunk?.type === "chunk" && !chunk.isEntry
        })
        chunks.set(
          slug,
          files.map((name) => base + name),
        )
      }
    },
    closeBundle: {
      order: "post",
      sequential: true,
      async handler() {
        const { module } = await runnerImport<typeof import("./src/prerender.tsx")>(
          "/src/prerender.tsx",
          {
            root,
            configFile: false,
            mode: "production",
            logLevel: "error",
            plugins: [react()],
            define,
          },
        )
        const template = await readFile(join(outDir, "index.html"), "utf8")
        const files = module.renderFiles(template, ({ slug }) => chunks.get(slug ?? "") ?? [])
        for (const { file, text } of files) {
          let output = text
          for (const [source, url] of assets) output = output.replaceAll(source, url)
          await mkdir(dirname(join(outDir, file)), { recursive: true })
          await writeFile(join(outDir, file), output)
        }
      },
    },
  }
}

export default defineConfig({
  base,
  define,
  plugins: [react(), tailwindcss(), prerender()],
  build: { target: "es2023", assetsInlineLimit: 0 },
  fmt: {
    semi: false,
    singleQuote: false,
    trailingComma: "all",
    sortPackageJson: false,
    ignorePatterns: ["dist/**"],
  },
  lint: {
    ignorePatterns: ["dist/**", ".direnv/**"],
    categories: { correctness: "error", suspicious: "warn" },
    options: { typeAware: true, typeCheck: true },
  },
  run: {
    tasks: {
      check: {
        command: "vp check && vp test run",
        cache: { untrackedEnv: ["TSRS_BINARY"] },
      },
    },
  },
  test: { include: ["test/**/*.test.ts"] },
})
