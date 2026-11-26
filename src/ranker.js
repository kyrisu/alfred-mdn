// Ranks MDN search-index entries for a query. Pure: no I/O, no Alfred.
// Loaded by indirect eval (`(0, eval)(source)`), which makes `rank` global.

// Pages in these trees win ties against Web API pages of similar length.
const BOOSTED = /^\/[^/]+\/docs\/Web\/(JavaScript|CSS|HTML)\//
const BOOST = 8 // characters of title length a boosted page is forgiven

// Splits a title into lowercase words: "Document: querySelector() method"
// gives ["document", "queryselector", "method"]. Hyphens stay inside words,
// so "grid-temp" can prefix "grid-template".
const words = (title) => title.toLowerCase().split(/[\s.:()<>,"'/]+/).filter(Boolean)

// Length of the shortest window of `text` that holds the letters of `q` in
// order, or -1 when they are not all there. Smaller means a tighter match.
function subsequenceSpan(q, text) {
  let best = -1
  for (let start = text.indexOf(q[0]); start !== -1; start = text.indexOf(q[0], start + 1)) {
    let i = start
    for (let k = 1; k < q.length && i !== -1; k++) i = text.indexOf(q[k], i + 1)
    if (i === -1) break // later starts cannot complete either
    const span = i - start + 1
    if (best === -1 || span < best) best = span
  }
  return best
}

// Sort key for one entry, lower is better, or null when the entry does not
// match. Tiers: 0 exact name, 1 word prefix, 2 substring, 3 fuzzy.
function score(q, tokens, entry) {
  const title = entry.title.toLowerCase()
  const name = entry.url.slice(entry.url.lastIndexOf('/') + 1).toLowerCase()
  const length = title.length - (BOOSTED.test(entry.url) ? BOOST : 0)

  if (q === name || q === title.replace(/\(\)/g, '')) return [0, 0, length]
  const ws = words(entry.title)
  if (tokens.every((t) => ws.some((w) => w.startsWith(t)))) return [1, 0, length]
  if (title.includes(q)) return [2, 0, length]
  const span = subsequenceSpan(q.replace(/\s+/g, ''), title)
  if (span !== -1) return [3, span, length]
  return null
}

/**
 * Returns the entries that match `query`, best first. Entries are
 * `{title, url}` objects from MDN's search-index.json; the result holds the
 * same objects. A blank query returns an empty list.
 */
function rank(query, entries) {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const tokens = q.split(/\s+/)
  const scored = []
  for (const entry of entries) {
    const key = score(q, tokens, entry)
    if (key) scored.push({ key, entry })
  }
  scored.sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2])
  return scored.map((s) => s.entry)
}
