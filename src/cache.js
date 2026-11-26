// Where the workflow keeps its files, and the MDN docs path shape they key
// on. Shared by search.js and preview.js, which load it by indirect eval:
// its function declarations become globals, its consts stay private.
// Needs `ObjC.import('Foundation')` first.

/** The workflow's cache folder, created when missing. */
function cacheDir() {
  const env = $.NSProcessInfo.processInfo.environment
  const alfred = env.objectForKey('alfred_workflow_cache')
  const dir = alfred.isNil() ? `${env.objectForKey('TMPDIR').js}alfred-mdn` : alfred.js
  $.NSFileManager.defaultManager.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(dir, true, $(), null)
  return dir
}

// The shape of an MDN docs page path: `/<locale>/docs/<slug>`.
const DOC_PATH = /^\/([^/?#]+)\/docs\/([^/?#\s"'<>]+(?:\/[^/?#\s"'<>]+)*)$/ // no empty segments

/** True when `path` is an MDN docs page path such as `/en-US/docs/Web/HTML`. */
function isDocPath(path) {
  return typeof path === 'string' && DOC_PATH.test(path)
}

/**
 * Path, without extension, of the cached preview files for an MDN page URL:
 * `<base>.md` is the Text View card and `<base>.html` the Quick Look page.
 * Each URL segment becomes one encoded folder name, so two pages never share
 * a file. Returns null when the URL is not an MDN docs page.
 */
function previewBase(dir, url) {
  const origin = 'https://developer.mozilla.org'
  const m = (url || '').startsWith(origin) && DOC_PATH.exec(url.slice(origin.length))
  if (!m) return null
  const safe = (segment) => encodeURIComponent(segment).replace(/\./g, '%2E') // no "." or ".." folders
  return `${dir}/previews/${[m[1], ...m[2].split('/')].map(safe).join('/')}`
}
