// node tests/motion_test.js
'use strict';
const { advanceAngle, lightDirection } = require('../motion.js');
let failed = 0;
const near = (a, b) => Math.abs(a - b) < 1e-9;
function check(name, ok, detail) { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${detail}`); if (!ok) failed++; }

check('정방향 1초 30°/초', near(advanceAngle(100, 1, 30, 1), 130), advanceAngle(100, 1, 30, 1));
check('역방향 1초 30°/초', near(advanceAngle(100, -1, 30, 1), 70), advanceAngle(100, -1, 30, 1));
check('정방향 360° 넘김', near(advanceAngle(350, 1, 30, 1), 20), advanceAngle(350, 1, 30, 1));
check('역방향 0° 아래로', near(advanceAngle(10, -1, 30, 1), 340), advanceAngle(10, -1, 30, 1));
check('정지(속도 0)', near(advanceAngle(42, 1, 0, 5), 42), advanceAngle(42, 1, 0, 5));
const L0 = lightDirection(0, 0), L90 = lightDirection(90, 0), Lup = lightDirection(0, 90);
check('광원 방위 0 = +z(카메라 쪽)', near(L0[2], 1), JSON.stringify(L0));
check('광원 방위 90 = +x(화면 오른쪽)', near(L90[0], 1), JSON.stringify(L90));
check('광원 고도 90 = +y', near(Lup[1], 1), JSON.stringify(Lup));
check('광원 단위 길이', near(Math.hypot(...lightDirection(37, -20)), 1), '');
console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
process.exit(failed ? 1 : 0);
