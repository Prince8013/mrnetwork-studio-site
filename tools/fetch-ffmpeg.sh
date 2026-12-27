#!/usr/bin/env bash
# ============================================================
# تحميل محوّل MP4 (ffmpeg.wasm) اللي بيستخدمه assets/export.js
# ------------------------------------------------------------
# الملفات دي مش سورس المشروع: هي build جاهز من مكتبتين مفتوحتين المصدر
# (@ffmpeg/ffmpeg MIT و @ffmpeg/core). حجم الـwasm حوالي 32 ميجا،
# عشان كده مش مرفوعة في المستودع. شغّل السكربت مرة واحدة قبل أول نشر
# لو عايز تصدير MP4 يشتغل؛ من غيرها الموقع بيصدّر WebM وبس.
#
#   bash tools/fetch-ffmpeg.sh
#
# النسخ مثبّتة، وكل ملف بيتأكد من الـsha256 قبل ما يتحفظ.
# ============================================================
set -euo pipefail

DEST="$(cd "$(dirname "$0")/.." && pwd)/assets/ffmpeg"
FFMPEG_VER="0.12.10"
CORE_VER="0.12.6"
BASE_FFMPEG="https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@${FFMPEG_VER}/dist/umd"
BASE_CORE="https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VER}/dist/umd"

mkdir -p "$DEST"

fetch() { # url  filename  sha256
  local url="$1" out="$DEST/$2" want="$3" tmp
  tmp="$(mktemp)"
  printf '↓ %s\n' "$2"
  curl -fsSL --retry 3 --max-time 300 -o "$tmp" "$url"
  local got
  got="$(sha256sum "$tmp" | cut -d' ' -f1)"
  if [ "$got" != "$want" ]; then
    rm -f "$tmp"
    printf '✗ %s: sha256 مختلف\n  متوقع: %s\n  اتلقى: %s\n' "$2" "$want" "$got" >&2
    exit 1
  fi
  mv "$tmp" "$out"
}

fetch "$BASE_FFMPEG/ffmpeg.js"      ffmpeg.js      a4c09a1997ac582a735fc21e20f9913df4af6dde4ebb373f1d714a4b6e7616f1
fetch "$BASE_FFMPEG/814.ffmpeg.js"  814.ffmpeg.js  c4702e2f749671b2f9cf07e4738abaf4511fc0d89525ad6a93bc3c2a8ad0822a
fetch "$BASE_CORE/ffmpeg-core.js"   ffmpeg-core.js a34873964b0f62aec516bac75e3aa9086ec3535d4d07f0269aa94ea748b6cb71
fetch "$BASE_CORE/ffmpeg-core.wasm" ffmpeg-core.wasm 2390efa7fb66e7e42dbae15427571a5ffc96b829480904c30f471f0a78967f61

printf '✓ جاهز: %s\n' "$DEST"
printf '  دلوقتي «صيغة التصدير → MP4» هيشتغل، والتحويل بيحصل جوه المتصفح.\n'
