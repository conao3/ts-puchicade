import { createContext } from "react"

/** Opens a page of this site from an action that is not a link. */
export const NavigateContext = createContext((href: string): void => location.assign(href))
