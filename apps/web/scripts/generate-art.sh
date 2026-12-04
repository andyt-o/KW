#!/usr/bin/env bash
# Regenerates generated images listed in art/generated-images.json with Codex CLI, then runs process-art.mjs. Used via `pnpm art:generate`.
#
# Usage (from apps/web): scripts/generate-art.sh <id|all>
set -euo pipefail

cd "$(dirname "$0")/.."

MANIFEST="art/generated-images.json"
CONCURRENCY=4
CODEX_TIMEOUT=120

if [ "$#" -lt 1 ]; then
  echo "usage: scripts/generate-art.sh <id|all>" >&2
  exit 2
fi

if [ "${1}" = "--one" ]; then
  id="${2:?missing id}"
  entry=$(jq -c --arg id "$id" '.entries[] | select(.id == $id and .kind == "generated")' "$MANIFEST")
  if [ -z "$entry" ]; then
    echo "no generated entry with id '$id' in $MANIFEST" >&2
    exit 1
  fi

  prompt=$(jq -r '.prompt' <<<"$entry")
  raw=$(jq -r '.rawOutput' <<<"$entry")
  image_args=()
  while IFS= read -r ref; do
    image_args+=(-i "$ref")
  done < <(jq -r '.referenceImages[]?' <<<"$entry")

  mkdir -p "$(dirname "$raw")"
  scratch=$(mktemp -d)
  trap 'rm -rf "$scratch"' EXIT

  ok=0
  for attempt in 1 2; do
    rm -f "$scratch/$id.png"
    if timeout "$CODEX_TIMEOUT" codex exec --skip-git-repo-check -C "$scratch" -s workspace-write \
        "${image_args[@]}" -o "$scratch/last.txt" \
        "Use your image generation tool to create ONE image: $prompt. After generating, copy the image file into $scratch/$id.png and reply with only the path." \
        >"$scratch/log.txt" 2>&1 && [ -s "$scratch/$id.png" ]; then
      ok=1
      break
    fi
    echo "[$id] attempt $attempt failed or timed out (see log below)" >&2
    tail -n 5 "$scratch/log.txt" >&2 || true
  done

  if [ "$ok" -ne 1 ]; then
    echo "[$id] FAILED after 2 attempts" >&2
    exit 1
  fi

  cp "$scratch/$id.png" "$raw"
  version=$(codex --version 2>/dev/null | head -n 1 || echo "unknown")
  generated_at=$(date -I)
  (
    flock 9
    tmp=$(mktemp)
    jq --arg id "$id" --arg v "$version" --arg d "$generated_at" \
      '(.entries[] | select(.id == $id)) |= (.toolVersion = $v | .generatedAt = $d)' \
      "$MANIFEST" >"$tmp" && mv "$tmp" "$MANIFEST"
  ) 9>"art/raw/.manifest.lock"
  echo "[$id] wrote $raw"
  exit 0
fi

if [ "$1" = "all" ]; then
  ids=$(jq -r '.entries[] | select(.kind == "generated") | .id' "$MANIFEST")
else
  ids="$1"
fi

printf '%s\n' $ids | xargs -P "$CONCURRENCY" -I{} "$0" --one {}
node scripts/process-art.mjs "$1"
