# Contributing

Thanks for your interest in improving MDN Docs.

## Before a pull request

- `make test` passes.
- `plutil -lint info.plist` passes when you change `info.plist`. `make test` runs it too.
- You checked the change by hand in Alfred: a search, each modifier key, and the syntax card.

## Changing the ranking

`src/ranker.js` is a pure function: a query and the index entries go in, ordered entries come out. `test/test_ranker.js` asserts what a user sees (the expected page comes first, or near the top), never internal scores. When you retune the scoring, add the query that motivated it as a new case.

## Editing the workflow objects

The Script Filter and the preview script are External Scripts that take the query as `argv`, so Alfred never interpolates it into a shell. Prefer editing objects in Alfred's workflow editor and committing the resulting `info.plist`.
