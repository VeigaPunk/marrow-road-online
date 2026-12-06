#!/bin/sh
# Publishes the signed release APK of Marrow Road as a public GitHub release.
#
# Usage: tools/release-apk.sh [--dry-run | --notes] [APK]
#   APK defaults to the newest android/app/build/outputs/apk/release/marrow-road-*.apk
#   (by version sort); build one with tools/build-apk.sh. --dry-run runs every check, reports
#   each refusal, prints the release plan and the release notes, and creates nothing; it exits
#   1 when a real run would refuse. --notes prints the release notes for that APK and nothing
#   else (to improve the text of a release that is already out: gh release edit --notes-file).
#
# It refuses (exit 1, reason on stderr) when:
#   1. the APK is not signed for Android 8.0+ with the expected key: apksigner verify
#      --min-sdk-version 26 must pass and the signing certificate's SHA-256 must be
#      c02cf69279d942d8c4cce1e17a8a9dd5e29ab89004ea4fcc586a9f22463113c1. Updates install over
#      an old copy only when signed with the same key, so a different key must be caught here.
#   2. the tag v<versionName> already exists on the public repository, either as a git tag or
#      as a release. Releases are never overwritten or moved; bump versionName and rebuild.
#   3. the public repository's main does not hold the site build this APK ships with. The
#      APK's assets/ are exactly the game web files it bundles; every one must exist in the
#      public main tree at the same path with the same git blob id, and app/index.html (the
#      download page) must exist there. This keeps the app and the site on the same game
#      build. Publish the site first with tools/publish.sh.
#
# The release is public, not a draft and not a prerelease, and names the single asset
# marrow-road.apk, downloadable from
# https://github.com/VeigaPunk/marrow-road-online/releases/latest/download/marrow-road.apk
#
# Needs: git, gh logged in, unzip, sha256sum, Android build-tools (apksigner, aapt2) and
# JDK 17+ (JAVA_HOME, default /usr/lib/jvm/java-21-openjdk).
set -eu

repo=${MARROW_ROAD_PUBLIC_REPO:-VeigaPunk/marrow-road-online}
expected_cert=c02cf69279d942d8c4cce1e17a8a9dd5e29ab89004ea4fcc586a9f22463113c1

usage() {
  echo "usage: tools/release-apk.sh [--dry-run | --notes] [APK]" >&2
}

dry_run=
notes_only=
apk=
for arg in "$@"; do
  case $arg in
    --dry-run) dry_run=1 ;;
    --notes) notes_only=1 ;;
    -h|--help) usage; exit 0 ;;
    -*) echo "unknown option: $arg" >&2; usage; exit 2 ;;
    *) [ -z "$apk" ] || { echo "at most one APK path" >&2; usage; exit 2; }; apk=$arg ;;
  esac
done

# A refusal ends a real run; a dry run notes it and goes on so the whole plan is still shown.
refused=
refuse() {
  for line in "$@"; do echo "refusing: $line" >&2; done
  [ -n "$dry_run" ] || exit 1
  refused=1
}

root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"

if [ -n "$apk" ]; then
  [ -f "$apk" ] || { echo "APK not found: $apk" >&2; exit 1; }
  apk_dir=$(cd "$(dirname "$apk")" && pwd)
  apk=$apk_dir/$(basename "$apk")
else
  # shellcheck disable=SC2012 # APK names are ours: marrow-road-<version>.apk
  apk=$(ls -1 android/app/build/outputs/apk/release/marrow-road-*.apk 2>/dev/null | sort -V | tail -n 1)
  [ -n "$apk" ] || { echo "no release APK found in android/app/build/outputs/apk/release; run tools/build-apk.sh first" >&2; exit 1; }
  apk=$root/$apk
fi

: "${ANDROID_HOME:=${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
export ANDROID_HOME
if [ -z "${JAVA_HOME:-}" ] && [ -d /usr/lib/jvm/java-21-openjdk ]; then JAVA_HOME=/usr/lib/jvm/java-21-openjdk; fi
[ -n "${JAVA_HOME:-}" ] && export JAVA_HOME && PATH="$JAVA_HOME/bin:$PATH"
# shellcheck disable=SC2012 # same version-sort pick as tools/build-apk.sh
bt=$(ls -d "$ANDROID_HOME"/build-tools/* 2>/dev/null | sort -V | tail -n 1)
[ -x "$bt/apksigner" ] || { echo "Android build-tools (apksigner) not found under $ANDROID_HOME/build-tools" >&2; exit 1; }
[ -x "$bt/aapt2" ] || { echo "Android build-tools (aapt2) not found under $ANDROID_HOME/build-tools" >&2; exit 1; }
for cmd in gh git unzip sha256sum; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "$cmd not found in PATH" >&2; exit 1; }
done

badging=$("$bt/aapt2" dump badging "$apk")
version=$(printf '%s\n' "$badging" | sed -n "s/.*versionName='\([^']*\)'.*/\1/p")
version_code=$(printf '%s\n' "$badging" | sed -n "s/.*versionCode='\([^']*\)'.*/\1/p")
[ -n "$version" ] || { echo "could not read versionName from $apk" >&2; exit 1; }
[ -n "$version_code" ] || { echo "could not read versionCode from $apk" >&2; exit 1; }
tag=v$version

if ! "$bt/apksigner" verify --min-sdk-version 26 "$apk" >/dev/null; then
  refuse "$apk is not signed for Android 8.0+ or its signature is broken"
fi
cert=$("$bt/apksigner" verify --print-certs "$apk" 2>/dev/null | sed -n 's/^Signer #1 certificate SHA-256 digest: //p')
if [ "$cert" != "$expected_cert" ]; then
  refuse "$apk is signed with certificate ${cert:-<none>}, expected $expected_cert" \
    "updates only install over an existing app when signed with the same key"
fi

size=$(wc -c < "$apk")
sha=$(sha256sum "$apk" | cut -d' ' -f1)
# The notes: what the game is, what changed for a player (android/release-notes/<version>.md, when that file
# exists), how to install and how to check the file. One line per paragraph, because GitHub keeps the line breaks
# of release notes. The download link names this release's own file, so it stays right after a newer release.
write_notes() {
  cat <<EOF
Marrow Road is a tower defence at a village harvest fair: build garden towers beside the road, call waves early for bonus coins and hold the fair gate through fifteen waves of pests. The app is the same game as [the website](https://veigapunk.github.io/marrow-road-online/), full-screen in landscape and played by touch. It needs no network connection and asks for no permissions.

EOF
  if [ -f "$root/android/release-notes/$version.md" ]; then
    printf '## New in %s\n\n' "$version"
    cat "$root/android/release-notes/$version.md"
    printf '\n'
  fi
  cat <<EOF
## Install

1. On your Android phone (Android 8.0 or later), download [marrow-road.apk](https://github.com/$repo/releases/download/$tag/marrow-road.apk).
2. Open the downloaded file. Your browser may first warn that the file can harm your device: the app is not from the Play Store, so Android treats it as unknown. Keep it.
3. If Android says your browser or file app is not allowed to install apps, open the settings it offers, allow it, go back and tap Install.

Updating? Install this version over the one you have. Every release is signed with the same key, so your best score, your sound and screen-shake settings and the tips you have seen all stay. The [download page](https://veigapunk.github.io/marrow-road-online/app/) walks through the same steps.

## Verify the download

- Version: $version (version code $version_code), $size bytes
- File SHA-256: \`$sha\`
- Signing certificate SHA-256: \`$expected_cert\`

\`sha256sum marrow-road.apk\` prints the first; \`apksigner verify --print-certs marrow-road.apk\` (Android SDK) prints the second.
EOF
}
if [ -n "$notes_only" ]; then write_notes; exit 0; fi

tag_exists=
if gh api "repos/$repo/git/ref/tags/$tag" >/dev/null 2>&1; then tag_exists=1; fi
if gh release view "$tag" -R "$repo" >/dev/null 2>&1; then tag_exists=1; fi
if [ -n "$tag_exists" ]; then
  refuse "tag $tag already exists on $repo; bump versionName and rebuild instead of re-releasing"
fi

tmp=$(mktemp -d -t marrow-road-release.XXXXXX)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM

mkdir -p "$tmp/apk"
unzip -q "$apk" -d "$tmp/apk"
assets=$tmp/apk/assets
[ -d "$assets" ] || { echo "refusing: $apk bundles no assets/ directory" >&2; exit 1; }

tree_raw=$tmp/public-tree.raw
tree=$tmp/public-tree
if ! gh api "repos/$repo/git/trees/main?recursive=1" \
  --jq '(.truncated | tostring), (.tree[] | select(.type=="blob") | "\(.sha) \(.path)")' > "$tree_raw"; then
  echo "refusing: could not read the git tree of $repo main" >&2
  exit 1
fi
if [ "$(head -n 1 "$tree_raw")" = true ]; then
  echo "refusing: the git tree of $repo main is truncated, so it cannot be checked" >&2
  exit 1
fi
tail -n +2 "$tree_raw" | awk '{ sha=$1; sub(/^[^ ]+ /, ""); print sha "\t" $0 }' > "$tree"

mismatch=$tmp/site-mismatch
find "$assets" -type f | sort | while IFS= read -r file; do
  rel=${file#"$assets/"}
  want=$(awk -F '\t' -v p="$rel" '$2 == p { print $1; exit }' "$tree")
  got=$(git hash-object "$file")
  if [ -z "$want" ]; then
    printf 'missing from public main: %s\n' "$rel"
  elif [ "$want" != "$got" ]; then
    printf 'different from public main: %s\n' "$rel"
  fi
done > "$mismatch"
if ! awk -F '\t' '$2 == "app/index.html" { found=1; exit } END { exit !found }' "$tree"; then
  printf 'missing from public main: %s\n' app/index.html >> "$mismatch"
fi

count=$(wc -l < "$mismatch" | tr -d ' ')
if [ "$count" -gt 0 ]; then
  echo "$repo main does not hold the site build this APK ships with ($count differing path(s)):" >&2
  head -n 20 "$mismatch" >&2
  [ "$count" -le 20 ] || echo "... and $((count - 20)) more" >&2
  refuse "the site is not published yet; publish it first (tools/publish.sh)"
fi

notes=$tmp/notes.md
write_notes > "$notes"

if [ -n "$dry_run" ]; then
  echo "Release plan"
  echo "  Repo:        $repo"
  echo "  Tag:         $tag"
  echo "  Title:       Marrow Road $version"
  echo "  Target:      main"
  echo "  Asset name:  marrow-road.apk"
  echo "  Source:      $apk"
  echo "  Size:        $size bytes"
  echo "  SHA-256:     $sha"
  echo "  Certificate: $cert"
  echo "  Latest:      true"
  echo "  Prerelease:  false"
  echo
  echo "Release notes:"
  cat "$notes"
  echo
  if [ -n "$refused" ]; then echo "Dry run: nothing created. A real run would refuse (see above)."; exit 1; fi
  echo "Dry run: nothing created."
  exit 0
fi

mkdir -p "$tmp/asset"
cp "$apk" "$tmp/asset/marrow-road.apk"
gh release create "$tag" "$tmp/asset/marrow-road.apk" -R "$repo" --target main \
  --title "Marrow Road $version" --notes-file "$notes" --latest
echo "Download: https://github.com/$repo/releases/latest/download/marrow-road.apk"
