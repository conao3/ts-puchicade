import { StrictMode } from "react"
import { renderToString } from "react-dom/server"
import { App } from "./App.tsx"
import { ROUTES, routeFile } from "./routes.ts"
import type { Route } from "./routes.ts"
import { renderHead, renderLlms, renderSitemap } from "./seo.ts"

export type RenderedFile = { file: string; text: string }

/** preload returns the scripts that a page loads after the first one. */
export function renderFiles(
  template: string,
  preload: (route: Route) => readonly string[] = () => [],
): RenderedFile[] {
  const pages = ROUTES.map((route) => {
    const body = renderToString(
      <StrictMode>
        <App first={route} />
      </StrictMode>,
    )
    const links = preload(route).map((href) => `<link rel="modulepreload" href="${href}" />`)
    const head = [renderHead(route), ...links].join("\n    ")
    const text = template
      .replace('<html lang="ja">', `<html lang="${route.lang}">`)
      .replace("<!--seo-head-->", () => head)
      .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`)
    return { file: routeFile(route), text }
  })
  return [
    ...pages,
    { file: "sitemap.xml", text: renderSitemap() },
    { file: "llms.txt", text: renderLlms() },
  ]
}
