// 위도·경도 변환 (규약.md 2·3절)
//   - +y = 북극, (위도 0, 경도 0) -> +z, (위도 0, 경도 90E) -> +x, 단위구(반지름 1)
//   - u = 0 at 경도 -180, u = 1 at 경도 +180 / v = 0 at 북극(위도 90), v = 1 at 남극
// 입력은 도(degree) 단위. 확인: `node tests/latlon_test.js`
'use strict';

const DEG = Math.PI / 180;

// 위도·경도(도) -> 텍스처 좌표 [u, v]
// 경도 -180..180을 0..1로, 위도 90..-90을 0..1로 선형 대응시킨다(등가장방형).
function uvFromLatLon(lat, lon) {
  const u = (lon + 180) / 360;
  const v = (90 - lat) / 180;
  return [u, v];
}

// 위도·경도(도) -> 단위구 위의 점 [x, y, z]
// 위도 φ만큼 적도면에서 올라가면 높이 y = sin φ, 적도면에 남는 반지름은 cos φ.
// 그 반지름을 경도 λ 방향으로 나누면 x = cos φ · sin λ, z = cos φ · cos λ (λ = 0이 +z, λ = 90°가 +x).
function positionFromLatLon(lat, lon) {
  const phi = lat * DEG, lambda = lon * DEG;
  const r = Math.cos(phi);
  return [r * Math.sin(lambda), Math.sin(phi), r * Math.cos(lambda)];
}

if (typeof module !== 'undefined') module.exports = { uvFromLatLon, positionFromLatLon };
