#!/usr/bin/osascript -l JavaScript
// Prints a markdown syntax card (Syntax, Parameters, Return value) for one
// MDN page, for Alfred's Text View. Cards are cached per page, so a card
// opened before shows instantly and offline. Usage:
//   src/preview.js 'https://developer.mozilla.org/en-US/docs/...'
ObjC.import('Foundation')
const app = Application.currentApplication()
app.includeStandardAdditions = true

const SECTIONS = ['syntax', 'parameters', 'return_value']

const env = (name) => {
  const v = $.NSProcessInfo.processInfo.environment.objectForKey(name)
  return v.isNil() ? '' : v.js
}
const read = (path) => {
  const s = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null)
  return s.isNil() ? null : s.js
}
const write = (path, text) => $(text).writeToFileAtomicallyEncodingError(path, true, $.NSUTF8StringEncoding, null)
const sh = (s) => `'${s.replace(/'/g, `'\\''`)}'`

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

/** The markdown card for a page, built from its `index.json` document. */
function card(doc) {
  const parts = [`# ${doc.title.replace(/</g, '\\<')}`]
  for (const section of doc.body) {
    const v = section.value || {}
    if (SECTIONS.includes(v.id) && v.content) parts.push(`## ${v.title}\n\n${toMarkdown(v.content)}`)
  }
  if (parts.length === 1) parts.push('This page has no Syntax section.')
  return parts.join('\n\n')
}

// ponytail: cached cards never expire; add an age check if MDN edits make stale cards a problem.
function run(argv) {
  const url = argv[0]
  const dir = `${env('alfred_workflow_cache') || `${env('TMPDIR')}alfred-mdn`}/previews`
  $.NSFileManager.defaultManager.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(dir, true, $(), null)
  const cachePath = `${dir}/${url.split('/docs/')[1].replace(/[^\w.-]+/g, '_')}.md`

  const cached = read(cachePath)
  if (cached !== null) return cached
  try {
    const json = app.doShellScript(`/usr/bin/curl -sfL --max-time 8 ${sh(`${url}/index.json`)}`)
    const text = card(JSON.parse(json).doc)
    write(cachePath, text)
    return text
  } catch (e) {
    return '# Preview unavailable offline\n\nPress Enter to open the page on MDN.'
  }
}
