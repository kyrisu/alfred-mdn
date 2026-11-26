#!/usr/bin/osascript -l JavaScript
// Alfred Script Filter for the `mdn` keyword. Reads the cached MDN search
// index, ranks titles locally, falls back to MDN's full-text search when no
// title matches, and prints Alfred's Script Filter JSON. Usage:
//   src/search.js '<query>'
ObjC.import('Foundation')
const app = Application.currentApplication()
app.includeStandardAdditions = true

const MDN = 'https://developer.mozilla.org'
const INDEX_URL = `${MDN}/en-US/search-index.json`
const MAX_AGE = 24 * 3600 // seconds before the index refreshes in the background
const LOCK_AGE = 120 // seconds before a refresh lock counts as abandoned
const MAX_ITEMS = 40

const fm = $.NSFileManager.defaultManager
const read = (path) => {
  const s = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null)
  return s.isNil() ? null : s.js
}
const exists = (path) => fm.fileExistsAtPath(path)
// Seconds since the file was last modified, or Infinity when it is missing.
const age = (path) => {
  const attrs = fm.attributesOfItemAtPathError(path, null)
  if (attrs.isNil()) return Infinity
  return Date.now() / 1000 - attrs.objectForKey('NSFileModificationDate').timeIntervalSince1970
}
const remove = (path) => fm.removeItemAtPathError(path, null)
const touch = (path) => $(String()).writeToFileAtomicallyEncodingError(path, true, $.NSUTF8StringEncoding, null)
const sh = (s) => `'${s.replace(/'/g, `'\\''`)}'` // single-quote for /bin/sh

const workflowDir = fm.currentDirectoryPath.js
;(0, eval)(read(`${workflowDir}/src/ranker.js`)) // defines rank()
;(0, eval)(read(`${workflowDir}/src/cache.js`)) // defines cacheDir(), previewBase(), isDocPath()

// Starts a detached download of the index into `search-index.new`. The next
// search validates that candidate before it replaces the cache (see
// loadIndex), so a bad response never costs a working index. On failure the
// job drops a `failed` marker, which only a first run (no cache yet) reports.
function startRefresh(dir) {
  const lock = `${dir}/refresh.lock`
  // A recent failure also waits, so an offline stale cache does not start a
  // download on every keystroke. The first-run error row deletes the marker.
  if (age(`${dir}/failed`) < LOCK_AGE) return
  if (age(lock) >= LOCK_AGE) remove(lock) // abandoned by a killed job
  // mkdir fails when the lock exists, so only one run starts a download.
  if (!fm.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(lock, false, $(), null)) return
  const [candidate, failed] = ['search-index.new', 'failed'].map((f) => sh(`${dir}/${f}`))
  const tmp = sh(`${dir}/search-index.tmp.`) + '$$'
  const job =
    `if /usr/bin/curl -sfL --max-time 60 -o ${tmp} ${sh(INDEX_URL)}; ` +
    `then mv -f ${tmp} ${candidate}; rm -f ${failed}; ` +
    `else rm -f ${tmp}; touch ${failed}; fi; rmdir ${sh(lock)}`
  app.doShellScript(`/usr/bin/nohup /bin/sh -c ${sh(job)} >/dev/null 2>&1 &`)
}

// An entry or search result with a title and an MDN docs path.
const isDoc = (e) => e && typeof e.title === 'string' && isDocPath(e.url)

// Parsed entries when `text` is an MDN search index, else null.
function parseIndex(text) {
  try {
    const entries = JSON.parse(text)
    const valid =
      Array.isArray(entries) &&
      entries.length > 0 &&
      entries.every(isDoc)
    return valid ? entries : null
  } catch (e) {
    return null
  }
}

/**
 * The index entries, or null when there is no usable cache. A downloaded
 * candidate replaces the cache only when it parses as an index; a bad one
 * is dropped and counts as a failed download. A corrupt cache is deleted so
 * the next run downloads again.
 */
function loadIndex(dir) {
  const indexPath = `${dir}/search-index.json`
  const candidatePath = `${dir}/search-index.new`
  const candidate = read(candidatePath)
  if (candidate !== null) {
    const entries = parseIndex(candidate)
    remove(candidatePath)
    if (entries) {
      $(candidate).writeToFileAtomicallyEncodingError(indexPath, true, $.NSUTF8StringEncoding, null)
      return entries
    }
    touch(`${dir}/failed`)
  }
  const text = read(indexPath)
  if (text === null) return null
  const entries = parseIndex(text)
  if (!entries) remove(indexPath)
  return entries
}

// "/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/flat" gives
// "JavaScript › Reference › Global Objects › Array": the folders above the
// page, without the leading "Web" that nearly every page shares.
function sectionPath(url) {
  const parts = url.split('/docs/')[1].split('/').slice(0, -1)
  if (parts[0] === 'Web' && parts.length > 1) parts.shift()
  return parts.map((p) => p.replace(/_/g, ' ')).join(' › ')
}

function resultItem(title, url, subtitle, dir) {
  const abs = MDN + url
  // A page previewed with ctrl+return has a local Quick Look page: offline,
  // and free of any consent banner the live site might show.
  const base = previewBase(dir, abs)
  const local = base && `${base}.html`
  const markdown = `[${title.replace(/([\\[\]])/g, '\\$1')}](<${abs}>)`
  return {
    title,
    subtitle,
    arg: abs,
    quicklookurl: local && exists(local) ? local : `${abs}#syntax`,
    text: { copy: abs, largetype: title },
    mods: {
      alt: { arg: abs, subtitle: 'Copy URL' },
      cmd: { arg: markdown, subtitle: 'Copy markdown link' },
      ctrl: { arg: abs, subtitle: 'Show syntax card', variables: { url: abs } },
    },
  }
}

// Full-text search through MDN's API, for queries no title matches.
// Any failure (offline, timeout, bad JSON) gives no results.
function fullText(query, dir) {
  try {
    const url = `${MDN}/api/v1/search?q=${encodeURIComponent(query)}`
    const out = app.doShellScript(`/usr/bin/curl -sf --max-time 3 ${sh(url)}`)
    return JSON.parse(out)
      .documents.map((d) => ({ title: d?.title, url: d?.mdn_url, summary: d?.summary }))
      .filter(isDoc)
      .map((d) => resultItem(d.title, d.url, String(d.summary || ''), dir))
  } catch (e) {
    return []
  }
}

function searchRow(query) {
  return {
    title: `Search MDN for '${query}'`,
    subtitle: 'Open the results on developer.mozilla.org',
    arg: `${MDN}/en-US/search?q=${encodeURIComponent(query)}`,
    mods: { ctrl: { valid: false, subtitle: 'No syntax card for a search' } },
  }
}

const output = (json) => JSON.stringify({ skipknowledge: true, ...json })

function run(argv) {
  const raw = argv[0] || ''
  const query = raw.trim()
  const dir = cacheDir()
  const entries = loadIndex(dir)
  if (entries && age(`${dir}/search-index.json`) > MAX_AGE) startRefresh(dir)
  if (!entries) {
    const failed = `${dir}/failed`
    if (exists(failed) && !exists(`${dir}/refresh.lock`)) {
      remove(failed) // the next run (Enter or any keystroke) retries
      return output({
        items: [{
          title: "Can't download MDN index",
          subtitle: 'Check your connection. Press Enter to retry.',
          valid: false,
          // A changed query makes Alfred run this script again.
          autocomplete: raw.endsWith(' ') ? raw.trimEnd() : `${raw} `,
        }],
      })
    }
    startRefresh(dir)
    return output({
      rerun: 0.5,
      items: [{ title: 'Downloading MDN index…', subtitle: 'This happens once. Results appear when it is done.', valid: false }],
    })
  }

  if (!query) {
    return output({
      items: [{ title: 'Search MDN', subtitle: 'Type a page name, for example flat or grid-template', valid: false }],
    })
  }

  let items = rank(query, entries).slice(0, MAX_ITEMS).map((e) => resultItem(e.title, e.url, sectionPath(e.url), dir))
  if (items.length === 0) items = fullText(query, dir)
  return output({ items: [...items, searchRow(query)] })
}
