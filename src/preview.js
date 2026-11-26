#!/usr/bin/osascript -l JavaScript
// Prints a markdown syntax card (Syntax, Parameters, Return value) for one
// MDN page, for Alfred's Text View. Cards are cached per page, so a card
// opened before shows instantly and offline. The same sections are also
// saved as a local HTML page, which search.js uses for Quick Look. Usage:
//   src/preview.js 'https://developer.mozilla.org/en-US/docs/...'
ObjC.import('Foundation')
const app = Application.currentApplication()
app.includeStandardAdditions = true

const SECTIONS = ['syntax', 'parameters', 'return_value']

const read = (path) => {
  const s = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null)
  return s.isNil() ? null : s.js
}
const write = (path, text) => $(text).writeToFileAtomicallyEncodingError(path, true, $.NSUTF8StringEncoding, null)
const sh = (s) => `'${s.replace(/'/g, `'\\''`)}'`

;(0, eval)(read(`${$.NSFileManager.defaultManager.currentDirectoryPath.js}/src/cache.js`)) // defines cacheDir(), previewBase()

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = (s) =>
  s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
    if (e[0] !== '#') return ENTITIES[e] ?? m
    return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
  })

// Turns one MDN section's HTML into readable markdown: code stays code,
// parameter names become bold, other tags are dropped. Code is set aside
// first, so `<` can be escaped in the prose without touching the code.
function toMarkdown(html) {
  const code = []
  const stash = (md) => `\u0000${code.push(md) - 1}\u0000`
  const text = (h) => decode(h.replace(/<[^>]+>/g, ''))
  let s = html
    .replace(/<div class="example-header">[\s\S]*?<\/div>/g, '')
    .replace(/<pre(?:[^>]*?brush: ([\w-]+))?[^>]*>([\s\S]*?)<\/pre>/g, (m, lang, body) =>
      `\n${stash('```' + (lang || '') + '\n' + text(body).trimEnd() + '\n```')}\n`)
    .replace(/<code>([\s\S]*?)<\/code>/g, (m, body) => stash('`' + text(body) + '`'))
    .replace(/<dt[^>]*>([\s\S]*?)<\/dt>/g, '\n**$1**\n')
    .replace(/<li[^>]*>/g, '\n- ')
    .replace(/<\/(p|dd|dl|ul|ol|div)>|<br\s*\/?>/g, '\n')
  s = text(s)
    .replace(/</g, '\\<')
    .split('\n')
    .map((line) => line.trim().replace(/\s+/g, ' '))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => code[i])
}

// The sections of a page's `index.json` document that the card shows.
const cardSections = (doc) => doc.body.map((s) => s.value || {}).filter((v) => SECTIONS.includes(v.id) && v.content)

/** The markdown card for a page, built from its `index.json` document. */
function card(doc) {
  const parts = [`# ${doc.title.replace(/</g, '\\<')}`]
  for (const v of cardSections(doc)) parts.push(`## ${v.title}\n\n${toMarkdown(v.content)}`)
  if (parts.length === 1) parts.push('This page has no Syntax section.')
  return parts.join('\n\n')
}

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * A standalone HTML page with the card's sections, for Quick Look. The
 * sections are MDN's own HTML; the Content-Security-Policy blocks any script
 * or event handler in them, since the page needs none.
 */
function quickLookPage(doc, url) {
  const sections = cardSections(doc).map((v) => `<h2>${escapeHtml(v.title)}</h2>\n${v.content}`)
  const body = sections.length ? sections.join('\n') : '<p>This page has no Syntax section.</p>'
  return `<!doctype html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src https:">
<base href="https://developer.mozilla.org/">
<title>${escapeHtml(doc.title)}</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 15px/1.5 -apple-system, sans-serif; max-width: 46em; margin: 2em auto; padding: 0 1.5em; }
  pre { background: rgba(127,127,127,.12); padding: .8em 1em; border-radius: 6px; overflow-x: auto; }
  code { font: 13px ui-monospace, Menlo, monospace; }
  dt { font-weight: 600; margin-top: .8em; }
  .example-header, .language-name { display: none; }
  .badge { font-size: 11px; opacity: .7; margin-left: .4em; }
</style></head><body>
<h1>${escapeHtml(doc.title)}</h1>
${body}
<p><a href="${escapeHtml(url)}">Open on MDN</a></p>
</body></html>
`
}

// ponytail: cached cards never expire; add an age check if MDN edits make stale cards a problem.
function run(argv) {
  const url = argv[0] || ''
  const base = previewBase(cacheDir(), url)
  if (!base) return '# Preview unavailable\n\nThis result is not an MDN docs page.'
  $.NSFileManager.defaultManager.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(
    base.slice(0, base.lastIndexOf('/')), true, $(), null)

  const cached = read(`${base}.md`)
  // Both files or neither: a card without its Quick Look page is refetched.
  if (cached !== null && $.NSFileManager.defaultManager.fileExistsAtPath(`${base}.html`)) return cached
  try {
    const json = app.doShellScript(`/usr/bin/curl -sfL --max-time 8 ${sh(`${url}/index.json`)}`)
    const doc = JSON.parse(json).doc
    const text = card(doc)
    write(`${base}.html`, quickLookPage(doc, url))
    write(`${base}.md`, text)
    return text
  } catch (e) {
    return '# Preview unavailable offline\n\nPress Enter to open the page on MDN.'
  }
}
