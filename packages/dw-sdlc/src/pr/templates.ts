// The pull request templates a repository holds, as GitHub finds them: a `pull_request_template.md` of any case, or
// a `PULL_REQUEST_TEMPLATE/` folder of markdown files, in `.github/`, the root or `docs/`.

import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

export type Template = { path: string; text: string }

const PLACES = [".github", "", "docs"]
const FILE = "pull_request_template.md"
const FOLDER = "pull_request_template"

/** The entries of `dir` under `root`, empty where it is no directory. */
function entries(root: string, dir: string): string[] {
  try {
    return readdirSync(join(root, dir)).toSorted()
  } catch {
    return []
  }
}

function isFile(root: string, path: string): boolean {
  return statSync(join(root, path), { throwIfNoEntry: false })?.isFile() === true
}

/** Every template under `root`, by path, with its text. */
export function findTemplates(root: string): Template[] {
  const paths: string[] = []
  for (const place of PLACES) {
    for (const name of entries(root, place)) {
      const path = join(place, name)
      if (name.toLowerCase() === FILE && isFile(root, path)) {
        paths.push(path)
      } else if (name.toLowerCase() === FOLDER) {
        paths.push(
          ...entries(root, path)
            .filter((inside) => inside.toLowerCase().endsWith(".md"))
            .map((inside) => join(path, inside))
            .filter((inside) => isFile(root, inside))
        )
      }
    }
  }
  return paths.map((path) => ({ path, text: readFileSync(join(root, path), "utf8") }))
}
