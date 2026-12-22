#!/bin/bash
# makes a release for every package without one, then updates the list the MGU Store reads
set -euo pipefail
shopt -s nullglob
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
node .github/catalog.js . "$GITHUB_REPOSITORY" "$work/catalog.json"
sha=$(git rev-parse HEAD); cp store.json "$work/mgu-store.json"
have=$(gh release list --repo "$GITHUB_REPOSITORY" --limit 1000 --json tagName --jq '.[].tagName')
for f in packages/*.tgz; do
  n=$(basename "$f" .tgz); tag=${n/@/-}
  if grep -qxF -- "$tag" <<<"$have"; then continue; fi
  gh release create "$tag" "$f" "$work/mgu-store.json" icons/*.png --repo "$GITHUB_REPOSITORY" --title "${n/@/ }" --notes "" --target "$sha"
  echo "Released $n."
done
# always the newest versions, titles and icons
grep -qxF catalog <<<"$have" || gh release create catalog --repo "$GITHUB_REPOSITORY" --title "Store catalogue" --notes "The list the MGU Store reads. The apps are in the other releases." --target "$sha" --latest=false
gh release upload catalog "$work/catalog.json" icons/*.png --repo "$GITHUB_REPOSITORY" --clobber
echo "Catalogue updated."
