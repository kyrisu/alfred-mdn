#!/usr/bin/osascript -l JavaScript
// Ranker regression test: known queries against the committed MDN index
// snapshot must put the page a user expects first, or near the top.
// Run from the repo root: `make test`.
ObjC.import('Foundation')

const read = (path) =>
  $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null).js

// Indirect eval runs in global scope, so `rank` becomes a global.
;(0, eval)(read('src/ranker.js'))

const entries = JSON.parse(read('test/search-index.json'))

function titles(query, n) {
  return rank(query, entries).slice(0, n).map((e) => e.title)
}

function check(name, ok, got) {
  if (!ok) throw new Error(`FAIL ${name}: got ${JSON.stringify(got)}`)
  console.log(`ok   ${name}`)
}

function run() {
  let t = titles('flat', 3)
  check('flat ranks Array.prototype.flat() first', t[0] === 'Array.prototype.flat()', t)

  t = titles('flatmap', 5)
  const arr = t.indexOf('Array.prototype.flatMap()')
  const iter = t.indexOf('Iterator.prototype.flatMap()')
  check('flatmap ranks Array above Iterator', arr !== -1 && (iter === -1 || arr < iter), t)

  t = titles('grid-temp', 3)
  check('grid-temp ranks grid-template first', t[0] === 'grid-template CSS property', t)

  t = titles('qryslctr', 5)
  check('qryslctr finds querySelector() in the top 5', t.some((x) => /: querySelector\(\) method$/.test(x)), t)

  t = titles('div', 1)
  check('div ranks the HTML element above Web API and Wasm pages', t[0] === '<div> HTML content division element', t)

  t = titles('FLAT', 1)
  check('matching ignores case', t[0] === 'Array.prototype.flat()', t)

  t = titles('array flat', 3)
  check('multi-word query matches word prefixes', t[0] === 'Array.prototype.flat()', t)

  t = titles('zzqqxxjj', 5)
  check('a query with no match returns an empty list', t.length === 0, t)

  t = titles('   ', 5)
  check('a blank query returns an empty list', t.length === 0, t)
}
