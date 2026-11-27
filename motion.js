// 자전·광원 움직임 계산 (DOM 없음, node 테스트 가능)
'use strict';

// dir = +1 정방향(서→동, θ 증가), −1 역방향. 결과는 [0, 360).
function advanceAngle(theta, dir, degPerSec, dt) {
  return ((theta + dir * degPerSec * dt) % 360 + 360) % 360;
}

// world 좌표 광원 방향. 방위각은 +z에서 +x 쪽으로, 고도각은 +y 쪽으로.
function lightDirection(azDeg, elevDeg) {
  const a = azDeg * Math.PI / 180, e = elevDeg * Math.PI / 180;
  return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)];
}

if (typeof module !== 'undefined') module.exports = { advanceAngle, lightDirection };
