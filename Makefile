PKG := MDN-Docs.alfredworkflow

.PHONY: help test package clean

help:
	@echo "make test     - run the ranker test and sample searches against the index snapshot"
	@echo "make package  - zip the workflow into $(PKG)"
	@echo "make clean    - remove build artifacts and the packaged workflow"

test:
	@osascript -l JavaScript test/test_ranker.js
	@rm -rf build/cache && mkdir -p build/cache && cp test/search-index.json build/cache/
	@alfred_workflow_cache="$(CURDIR)/build/cache" ./src/search.js flat \
		| grep -q '"items":\[{"title":"Array.prototype.flat()"' && echo "ok   search.js puts Array.prototype.flat() first"
	@echo '<html>maintenance</html>' > build/cache/search-index.new
	@alfred_workflow_cache="$(CURDIR)/build/cache" ./src/search.js flat \
		| grep -q '"items":\[{"title":"Array.prototype.flat()"' \
		&& [ ! -e build/cache/search-index.new ] && echo "ok   a bad download leaves the working index in place"
	@plutil -lint info.plist

package:
	@rm -f $(PKG)
	@zip -r -q $(PKG) info.plist icon.png src README.md LICENSE -x '*.DS_Store'
	@echo "Built $(PKG), double-click to import into Alfred."

clean:
	@rm -rf build $(PKG)
