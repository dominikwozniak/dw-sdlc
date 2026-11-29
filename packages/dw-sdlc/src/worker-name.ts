// The one rule that names a session, for `worker line`, `lead start` and the commands that plan Workers:
// `worker-<n>-<slug>` for an issue ticket and `worker-<slug>` for a Brief file, the same with `lead-` for a
// Lead, whose spec ticket is `lead-<slug>` from its title. A session's name is 1-32 of a-z, 0-9, - and _.

import { basename } from "node:path"

/** The most characters of a name. */
const MAX_NAME = 32
/** The most words a title gives its slug. */
const TITLE_WORDS = 3
const WORKER = "worker-"
const LEAD = "lead-"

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

/** `<prefix><issue>-<slug>`, the slug the first words of the issue's `title`; `<prefix><issue>` for a title with none. */
function issueName(prefix: string, issue: number, title: string): string {
  const head = `${prefix}${issue}`
  const slug = slugOf(wordsOf(title), TITLE_WORDS, MAX_NAME - head.length - 1)
  return slug === "" ? head : `${head}-${slug}`
}

/** `<prefix><slug>`, the slug the words of `text` that fit. */
function plainName(prefix: string, text: string): string {
  const words = wordsOf(text)
  return `${prefix}${slugOf(words, words.length, MAX_NAME - prefix.length)}`
}

/** The file name of a Brief or a spec without its folder, its `.md` and a `worker-` it already has. */
function stemOf(file: string): string {
  return basename(file)
    .replace(/\.md$/i, "")
    .replace(/^worker-/i, "")
}

/** `worker-<issue>-<slug>`, the slug the first words of the issue's `title`; `worker-<issue>` for a title with none. */
export function issueWorkerName(issue: number, title: string): string {
  return issueName(WORKER, issue, title)
}

/** `worker-<slug>`, the slug the file name of a Brief without its folder, its `.md` and a `worker-` it already has. */
export function briefWorkerName(file: string): string {
  return plainName(WORKER, stemOf(file))
}

/** `lead-<issue>-<slug>`, named from the issue's `title` as a Worker is. */
export function issueLeadName(issue: number, title: string): string {
  return issueName(LEAD, issue, title)
}

/** `lead-<slug>` for a Brief file: its file name with `lead-` in the place of `worker-`, cut to fit. */
export function briefLeadName(file: string): string {
  return plainName(LEAD, stemOf(file))
}

/** `lead-<slug>` for a spec: the first words of its `title`, else of its file name. */
export function specLeadName(file: string, title: string | undefined): string {
  const slug = slugOf(wordsOf(title ?? ""), TITLE_WORDS, MAX_NAME - LEAD.length)
  return slug === "" ? plainName(LEAD, stemOf(file)) : `${LEAD}${slug}`
}
