# MDN Docs

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Alfred 5.5+](https://img.shields.io/badge/Alfred-5.5%2B-lightgrey.svg)](#requirements)

An [Alfred](https://www.alfredapp.com/) workflow that searches [MDN Web Docs](https://developer.mozilla.org/) instantly and offline. Type `mdn flat` and `Array.prototype.flat()` is the first result, with no network round trip.

This workflow is unofficial. It is not affiliated with or endorsed by Mozilla. MDN content is © Mozilla and its contributors.

## Install

Download `MDN-Docs.alfredworkflow` from the [latest release](https://github.com/kyrisu/alfred-mdn/releases/latest) and double-click it to import into Alfred. To build from source instead, see [Development](#development).

## Usage

In Alfred, type `mdn` and a page name:

```
mdn flat
mdn grid-temp
mdn qryslctr
```

| Key | Action |
|:--|:--|
| ↩ | Open the page on developer.mozilla.org |
| ⌥↩ | Copy the page URL |
| ⌘↩ | Copy a markdown link, for example `[Array.prototype.flat()](https://developer.mozilla.org/...)` |
| ⌃↩ | Show the page's Syntax, Parameters and Return value in Alfred. Press ↩ there to open the page |
| ⌘Y | Quick Look the page. After a ⌃↩ card, Quick Look shows a local copy of the card instead, which works offline |

Each subtitle shows where the page sits on MDN, for example `JavaScript › Reference › Global Objects › Array`. When no title matches, the workflow asks MDN's full-text search instead and shows each page's summary. The last row always searches MDN in your browser.

## How it works

The workflow matches your query against a cached copy of MDN's own quick-search index (`search-index.json`, about 15,000 pages). Exact names rank first, then word prefixes, then substrings, then letters in order (so typos and abbreviations still match). Shorter titles win ties, and JavaScript, CSS and HTML reference pages get a small boost over Web API pages.

The index downloads on the first run and refreshes in the background once it is more than 24 hours old, so a search never waits on the network. A download replaces the index only when it parses as a valid index, so a failed or broken refresh keeps the old index working. Syntax cards are cached per page, so a card you opened before shows offline.

Everything lives in Alfred's cache folder for the workflow. Delete that folder to force a fresh download.

## Requirements

- macOS with Alfred 5.5 or later and the Powerpack. The syntax card uses Alfred's Text View, which arrived in 5.5.
- Nothing else. The scripts are JavaScript for Automation (JXA), which macOS runs with no install step.

## Development

```sh
make test      # ranker test plus a sample search against the committed index snapshot
make package   # build MDN-Docs.alfredworkflow
```

- `src/ranker.js`: the pure ranking function. `test/test_ranker.js` checks known queries against `test/search-index.json`.
- `src/search.js`: the Script Filter. Cache, background refresh, full-text fallback and Alfred JSON.
- `src/preview.js`: builds the syntax card for the Text View and the local Quick Look page.
- `src/cache.js`: the cache folder and the preview file paths, shared by both scripts.

Refresh the snapshot when MDN reorganises its pages, then re-run `make test`:

```sh
curl -sfL https://developer.mozilla.org/en-US/search-index.json -o test/search-index.json
```

To work on the workflow live, symlink the repository into Alfred's workflows folder in place of an imported copy.

See [CONTRIBUTING](.github/CONTRIBUTING.md) before opening a pull request.

## License

[MIT](LICENSE)
