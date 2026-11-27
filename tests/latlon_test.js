// node tests/latlon_test.js [path/to/latlon.js]
// Checks latlon.js against the conventions in 규약.md (expected values only, no formulas).
'use strict';
const path = require('path');
const file = path.resolve(process.argv[2] || path.join(__dirname, '..', 'latlon.js'));
const { uvFromLatLon, positionFromLatLon } = require(file);

let failed = 0;
const close = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
function check(name, got, want) {
  let ok = false, shown = got;
  try { ok = close(got, want); } catch (e) { shown = String(e); }
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}: got ${JSON.stringify(shown)} want ${JSON.stringify(want)}`);
  if (!ok) failed++;
}
function run(name, f, want) {
  try { check(name, f(), typeof want === 'function' ? want() : want); } catch (e) { console.log(`FAIL ${name}: ${e.message}`); failed++; }
}

const r = Math.SQRT1_2;
run('uv 북극·날짜변경선 서쪽', () => uvFromLatLon(90, -180), [0, 0]);
run('uv 남극·날짜변경선 동쪽', () => uvFromLatLon(-90, 180), [1, 1]);
run('uv 적도·그리니치', () => uvFromLatLon(0, 0), [0.5, 0.5]);
run('uv 북위 45·동경 90', () => uvFromLatLon(45, 90), [0.75, 0.25]);
run('pos 적도·그리니치', () => positionFromLatLon(0, 0), [0, 0, 1]);
run('pos 적도·동경 90', () => positionFromLatLon(0, 90), [1, 0, 0]);
run('pos 적도·서경 90', () => positionFromLatLon(0, -90), [-1, 0, 0]);
run('pos 북극', () => positionFromLatLon(90, 37), [0, 1, 0]);
run('pos 남극', () => positionFromLatLon(-90, 0), [0, -1, 0]);
run('pos 북위 45·그리니치', () => positionFromLatLon(45, 0), [0, r, r]);
run('pos 날짜변경선 양끝이 같은 점', () => positionFromLatLon(10, 180), () => positionFromLatLon(10, -180));
run('pos 단위 길이', () => [Math.hypot(...positionFromLatLon(37.57, 126.98))], [1]);
console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
process.exit(failed ? 1 : 0);
