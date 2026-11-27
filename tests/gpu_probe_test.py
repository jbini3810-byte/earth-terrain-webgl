"""GPU checks through headless Chrome (single frame, no animation needed).

python3 -I tests/gpu_probe_test.py   (local server on :8765 required)
1. ?probe=lat,lon        : height the shader decodes == data/height_meta.json texture_m (±0.01 m)
2. ?probeNormal=lat,lon  : bump tilt is ~0 with bump off and above 88° latitude (pole fade),
                           and clearly non-zero on a steep slope with bump on.
"""
import html, json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CAPTURE = ROOT / 'tools' / 'capture.sh'
QUANT_DEG = 0.9      # 8-bit normal read-back resolution is about 0.45° per channel


def status(query):
    dom = subprocess.run([str(CAPTURE), 'dom', query, '3000'], capture_output=True, text=True, check=True).stdout
    m = re.search(r'<div id="status"[^>]*>(.*?)</div>', dom, re.S)
    return html.unescape(m.group(1)) if m else ''


def number(pattern, text):
    m = re.search(pattern, text)
    return float(m.group(1)) if m else None


failed = 0
def check(name, ok, detail):
    global failed
    print(f"{'OK  ' if ok else 'FAIL'} {name}: {detail}")
    failed += 0 if ok else 1


meta = json.loads((ROOT / 'data' / 'height_meta.json').read_text())
for label, c in meta['checks'].items():
    s = status(f"probe={c['lat']},{c['lon']}")
    got = number(r'→ (-?[\d.]+) m', s)
    check(f'높이 {label}', got is not None and abs(got - c['texture_m']) < 0.01, f'{s!r} 기대 {c["texture_m"]} m')

cases = [  # name, lat, lon, query, predicate, rule
    ('범프 꺼짐(히말라야)', 28.0, 86.9, 'bump=0', lambda t: t <= QUANT_DEG, f'≤ {QUANT_DEG}°'),
    ('범프 켜짐 k=10(히말라야)', 28.0, 86.9, 'bump=1&bumpK=10', lambda t: t > 2.0, '> 2°'),
    # 극 감쇠 대조: 88.15°에서 경사가 가장 큰 지점(높이맵에서 미리 찾음). 감쇠를 끄면 크게 기울고, 켜면 ~0이어야 한다.
    ('극 대조 88.15°N 감쇠 끔 k=40', 88.1543, -52.2949, 'bump=1&bumpK=40&poleFade=0', lambda t: t > 10.0, '> 10°'),
    ('극 감쇠 88.15°N 감쇠 켬 k=40', 88.1543, -52.2949, 'bump=1&bumpK=40', lambda t: t <= QUANT_DEG, f'≤ {QUANT_DEG}°'),
    ('극 대조 88.15°S 감쇠 끔 k=40', -88.1543, -2.373, 'bump=1&bumpK=40&poleFade=0', lambda t: t > 5.0, '> 5°'),
    ('극 감쇠 88.15°S 감쇠 켬 k=40', -88.1543, -2.373, 'bump=1&bumpK=40', lambda t: t <= QUANT_DEG, f'≤ {QUANT_DEG}°'),
]
for name, lat, lon, q, pred, rule in cases:
    s = status(f'probeNormal={lat},{lon}&{q}')
    tilt = number(r'법선 기울기 ([\d.]+)°', s)
    check(name, tilt is not None and pred(tilt), f'{s!r} 기준 {rule}')

print(f'\n{failed}개 실패' if failed else '\n모두 통과')
sys.exit(1 if failed else 0)
