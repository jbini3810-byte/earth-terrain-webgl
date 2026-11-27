#!/bin/zsh
# 헤드리스 Chrome으로 화면을 캡처하거나 DOM(상태 문구)을 덤프한다.
# 사용: tools/capture.sh shot <URL 쿼리> <출력.png>
#       tools/capture.sh dom  <URL 쿼리> [가상시간ms]
# 로컬 서버(python3 -m http.server 8765)가 켜져 있어야 한다.
set -e
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
BASE="http://localhost:8765/"
mode=$1; query=$2
flags=(--headless=new --disable-gpu-sandbox --use-angle=swiftshader --enable-unsafe-swiftshader
       --hide-scrollbars --no-first-run --no-default-browser-check
       --user-data-dir="${TMPDIR:-/tmp}/earth-capture-profile")
if [[ $mode == shot ]]; then
  "$CHROME" $flags --window-size=760,760 --virtual-time-budget=4000 \
    --screenshot="$3" "${BASE}?still=1&${query}" 2>/dev/null
elif [[ $mode == dom ]]; then
  "$CHROME" $flags --virtual-time-budget="${3:-3000}" --dump-dom "${BASE}?${query}" 2>/dev/null
else
  echo "mode must be shot or dom" >&2; exit 2
fi
