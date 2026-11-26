// Where the workflow keeps its files. Shared by search.js and preview.js,
// which load it by indirect eval, so these functions become globals.
// Needs `ObjC.import('Foundation')` first.

/** The workflow's cache folder, created when missing. */
function cacheDir() {
  const env = $.NSProcessInfo.processInfo.environment
  const alfred = env.objectForKey('alfred_workflow_cache')
  const dir = alfred.isNil() ? `${env.objectForKey('TMPDIR').js}alfred-mdn` : alfred.js
  $.NSFileManager.defaultManager.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(dir, true, $(), null)
  return dir
}

/**
 * Path, without extension, of the cached preview files for an MDN page URL:
 * `<base>.md` is the Text View card and `<base>.html` the Quick Look page.
 * Returns null when the URL is not an MDN docs page.
 */
function previewBase(dir, url) {
  const m = /^https:\/\/developer\.mozilla\.org\/[^/]+\/docs\/(.+)$/.exec(url || '')
  return m ? `${dir}/previews/${m[1].replace(/[^\w.-]+/g, '_')}` : null
}
