// The one rule that names a Worker, for `worker line` and the commands that plan Workers: `worker-<n>-<slug>`
// for an issue ticket, `worker-<slug>` for a Brief file. A session's name is 1-32 of a-z, 0-9, - and _.

import { basename } from "node:path"

/** The most characters of a name. */
const MAX_NAME = 32
/** The most words a title gives its slug. */
const TITLE_WORDS = 3
const PREFIX = "worker-"

/** The lowercase alphanumeric words of `text`. */
function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? []
}

/**
 * The first of `words`, up to `limit` of them, joined by hyphens and no longer than `room`: a word that does
 * not fit is left out with the ones after it, and a first word that does not fit alone is cut.
 */
function slugOf(words: string[], limit: number, room: number): string {
  const kept: string[] = []
  for (const word of words.slice(0, limit)) {
    if ([...kept, word].join("-").length > room) {
      break
    }
    kept.push(word)
  }
  return kept.length > 0 ? kept.join("-") : (words[0] ?? "").slice(0, room)
}

/** `worker-<issue>-<slug>`, the slug the first words of the issue's `title`; `worker-<issue>` for a title with none. */
export function issueWorkerName(issue: number, title: string): string {
  const head = `${PREFIX}${issue}`
  const slug = slugOf(wordsOf(title), TITLE_WORDS, MAX_NAME - head.length - 1)
  return slug === "" ? head : `${head}-${slug}`
}

/** `worker-<slug>`, the slug the file name of a Brief without its folder, its `.md` and a `worker-` it already has. */
export function briefWorkerName(file: string): string {
  const words = wordsOf(
    basename(file)
      .replace(/\.md$/i, "")
      .replace(/^worker-/i, "")
  )
  return `${PREFIX}${slugOf(words, words.length, MAX_NAME - PREFIX.length)}`
}
