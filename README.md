# 지구 3D 지형 (WebGL)

컴퓨터그래픽스와메타버스 과제 「지구 3D 모델」. 위도·경도 격자로 만든 구에 실제 고도 자료(NOAA ETOPO 2022)를 입혀, 범프 매핑으로 지형을 표현하고 자전과 조명 변화를 보여 준다.

## 실행

```bash
python3 -m http.server 8765
```

브라우저에서 http://localhost:8765/ 를 연다. 높이 텍스처를 이미지로 읽기 때문에 `file://`로 직접 열면 동작하지 않는다. 외부 라이브러리와 빌드 과정은 없다.

## 조작

- **자전**: 재생/정지, 정방향(서→동)/역방향, 속도, 자전 각, 자전축 기울기 23.4°
- **조명**: 광원 방위각·고도각, 광원 자동 공전, 주변광·확산광·정반사, 정반사를 바다에만 적용
- **지형**: 범프 매핑 켜기/끄기, 과장 배율 k (k = 1이 실제 기울기)
- **확인용**: 위경도 30° 격자, 위도·경도 표시점

URL 매개변수로 같은 상태를 다시 열 수 있다. 예: `?theta=270&light=60&bump=1&bumpK=10&spin=0`

## 구성

| 파일 | 내용 |
|---|---|
| `index.html` | UI와 셰이더 (높이 복원, Blinn-Phong, 범프 매핑) |
| `earth.js` | 구 메시, 버퍼, 텍스처, 렌더 루프 |
| `latlon.js` | 위도·경도 → 텍스처 좌표, 위도·경도 → 구 위의 점 |
| `motion.js` | 자전·광원 각도 갱신, 광원 방향 |
| `common/mat.js` | 4×4 행렬 함수 |
| `규약.md` | 좌표·텍스처·범프 계산 규약과 구현 대조 |
| `tools/make_heightmap.py` | ETOPO GeoTIFF → 2048×1024 16비트 높이 텍스처 |
| `tools/capture.sh` | 헤드리스 Chrome 캡처 |
| `tests/` | 위경도·움직임 단위 시험, GPU 높이·법선 확인 시험 |

## 고도 자료

NOAA NCEI (2022). ETOPO 2022 Global Relief Model, 60 arc-second surface elevation. DOI 10.25921/fd45-gt74.
원본 GeoTIFF(약 466 MB)는 저장소에 넣지 않았다. `data/height_2048x1024.png`는 원본을 위도·경도 칸별 평균으로 줄인 결과이며, 높이를 R(상위 8비트)·G(하위 8비트)에 나눠 담았다 (`h = −11000 + (R·256 + G)/65535 · 20000` m).

## 시험

```bash
node tests/latlon_test.js
node tests/motion_test.js
python3 tests/gpu_probe_test.py   # 로컬 서버와 Chrome 필요
```

## AI 도구 사용

Claude Code(Claude Opus)와 Astra(GPT 계열, 읽기 전용 검토)를 사용했다. 사용 범위와 과정은 제출 보고서 6절에 적었다.
