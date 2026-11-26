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
const env = (name) => {
  const v = $.NSProcessInfo.processInfo.environment.objectForKey(name)
  return v.isNil() ? '' : v.js
}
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
const sh = (s) => `'${s.replace(/'/g, `'\\''`)}'` // single-quote for /bin/sh

const workflowDir = fm.currentDirectoryPath.js
;(0, eval)(read(`${workflowDir}/src/ranker.js`)) // defines rank()

/** The workflow's cache folder, created when missing. */
function cacheDir() {
  const dir = env('alfred_workflow_cache') || `${env('TMPDIR')}alfred-mdn`
  fm.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(dir, true, $(), null)
  return dir
}

// Starts a detached download of the index. It writes to a temp file and
// renames it over the cache, so a reader never sees a partial index. On
// failure it leaves the old cache alone and drops a `failed` marker, which
// only a first run (no cache yet) reports.
function startRefresh(dir) {
  const lock = `${dir}/refresh.lock`
  // A recent failure also waits, so an offline stale cache does not start a
  // download on every keystroke. The first-run error row deletes the marker.
  if (age(lock) < LOCK_AGE || age(`${dir}/failed`) < LOCK_AGE) return
  $(String()).writeToFileAtomicallyEncodingError(lock, true, $.NSUTF8StringEncoding, null) // taken before the job starts, so reruns see it
  const [index, tmp, failed] = ['search-index.json', 'search-index.tmp', 'failed'].map((f) => sh(`${dir}/${f}`))
  const job =
    `if /usr/bin/curl -sfL --max-time 60 -o ${tmp} ${sh(INDEX_URL)}; ` +
    `then mv -f ${tmp} ${index}; rm -f ${failed}; ` +
    `else rm -f ${tmp}; touch ${failed}; fi; rm -f ${sh(lock)}`
  app.doShellScript(`/usr/bin/nohup /bin/sh -c ${sh(job)} >/dev/null 2>&1 &`)
}

/** Parsed index entries, or null when the cache is missing or unreadable. */
function loadIndex(path) {
  const text = read(path)
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch (e) {
    remove(path) // corrupt cache: drop it so the next run downloads again
    return null
  }
}

// "/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/flat" gives
// "JavaScript › Reference › Global Objects › Array": the folders above the
// page, without the leading "Web" that nearly every page shares.
function sectionPath(url) {
  const parts = url.split('/docs/')[1].split('/').slice(0, -1)
  if (parts[0] === 'Web' && parts.length > 1) parts.shift()
  return parts.map((p) => p.replace(/_/g, ' ')).join(' › ')
}

function resultItem(title, url, subtitle) {
  const abs = MDN + url
  const markdown = `[${title.replace(/([\[\]])/g, '\\$1')}](${abs})`
  return {
    title,
    subtitle,
    arg: abs,
    quicklookurl: `${abs}#syntax`,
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
function fullText(query) {
  try {
    const url = `${MDN}/api/v1/search?q=${encodeURIComponent(query)}`
    const out = app.doShellScript(`/usr/bin/curl -sf --max-time 3 ${sh(url)}`)
    return JSON.parse(out).documents.map((d) => resultItem(d.title, d.mdn_url, d.summary))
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
  const indexPath = `${dir}/search-index.json`

  const entries = loadIndex(indexPath)
  if (entries && age(indexPath) > MAX_AGE) startRefresh(dir)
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

  let items = rank(query, entries).slice(0, MAX_ITEMS).map((e) => resultItem(e.title, e.url, sectionPath(e.url)))
  if (items.length === 0) items = fullText(query)
  return output({ items: [...items, searchRow(query)] })
}
