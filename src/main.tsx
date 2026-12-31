import { StrictMode } from "react"
import { createRoot, hydrateRoot } from "react-dom/client"
import { App } from "./App.tsx"
import { loadPlay, preloadBackgrounds } from "./games/modules.ts"
import { dropLateClicks } from "./lateClick.ts"
import { parseRoute } from "./routes.ts"
import "./style.css"

const root = document.getElementById("root")
if (!root) throw new Error("#root is missing")
const first = parseRoute(location.pathname, PAGE_BASE) ?? { lang: "ja", slug: null }
dropLateClicks()
// Start loading the game before the first render.
if (first.slug) {
  preloadBackgrounds(first.slug)
  void loadPlay(first.slug)
}
const app = (
  <StrictMode>
    <App first={first} />
  </StrictMode>
)
if (root.hasChildNodes()) hydrateRoot(root, app)
else createRoot(root).render(app)
