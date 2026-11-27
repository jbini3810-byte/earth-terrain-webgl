'use strict';

const N_LON = 256, N_LAT = 128;        // 경도·위도 칸 수
const TILT_DEG = 23.4;
const statusEl = document.getElementById('status');
const ui = id => document.getElementById(id);

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
}

function compile(gl, type, source) {
  const s = gl.createShader(type);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('셰이더 컴파일 실패:\n' + gl.getShaderInfoLog(s));
  return s;
}

function makeProgram(gl) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, ui('vs').textContent));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, ui('fs').textContent));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('프로그램 링크 실패:\n' + gl.getProgramInfoLog(p));
  return p;
}

// 규약 2·3절. 위치와 uv는 latlon.js(직접 작성)에서 가져온다.
function buildSphere(nLon, nLat) {
  const positions = [], uvs = [], tangents = [], indices = [];
  for (let j = 0; j <= nLat; j++) {
    const lat = 90 - 180 * j / nLat;
    for (let i = 0; i <= nLon; i++) {          // i = nLon: 이음매용 중복 열 (u = 1)
      const lon = -180 + 360 * i / nLon;
      positions.push(...positionFromLatLon(lat, lon));
      uvs.push(...uvFromLatLon(lat, lon));
      const l = lon * Math.PI / 180;
      tangents.push(Math.cos(l), 0, -Math.sin(l));
    }
  }
  const row = nLon + 1;
  for (let j = 0; j < nLat; j++) {
    for (let i = 0; i < nLon; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  if (positions.length / 3 > 65535) throw new Error('정점 수가 Uint16 인덱스 한도를 넘습니다.');
  return { positions: new Float32Array(positions), uvs: new Float32Array(uvs),
           tangents: new Float32Array(tangents), indices: new Uint16Array(indices) };
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`${src}를 불러오지 못했습니다. 로컬 HTTP 서버로 실행했는지 확인하세요.`));
    img.src = src;
  });
}

// 규약 4절
function makeHeightTexture(gl, img) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function attribute(gl, program, name, data, size) {
  const loc = gl.getAttribLocation(program, name);
  if (loc < 0) return;
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(loc);
}

function parseMarker(text) {
  const m = text.split(',').map(Number);
  return m.length === 2 && m.every(Number.isFinite) && Math.abs(m[0]) <= 90 && Math.abs(m[1]) <= 180 ? m : null;
}

const EYE = [0, 0, 3.2];
const LIGHT_ORBIT_DEG_PER_S = 15;

// URL 매개변수로 조작 상태를 정한다 (캡처 재현용). still=1이면 패널을 숨기고 애니메이션을 멈춘다.
function applyParams(params) {
  const set = (id, key = id) => { if (params.has(key)) ui(id).value = params.get(key); };
  const check = (id, key = id) => { if (params.has(key)) ui(id).checked = params.get(key) === '1'; };
  ['theta', 'speed', 'light', 'lightElev', 'ka', 'kd', 'ks', 'marker', 'bumpK'].forEach(id => set(id));
  ['spin', 'tilt', 'lightAuto', 'grid', 'oceanSpec', 'bump'].forEach(id => check(id));
  if (params.get('dir') === '-1') document.querySelector('input[name=dir][value="-1"]').checked = true;
  if (params.get('still') === '1') {
    document.body.classList.add('still');
    ui('spin').checked = false;
    ui('lightAuto').checked = false;
  }
}

async function main() {
  const canvas = ui('gl');
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true });
  if (!gl) throw new Error('이 브라우저에서 WebGL을 사용할 수 없습니다.');
  // 규약 4절: 16비트 높이 복원에는 단편 셰이더 highp가 필요하다.
  if (gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision === 0) {
    throw new Error('이 기기의 단편 셰이더가 highp float를 지원하지 않아 높이를 정확히 복원할 수 없습니다.');
  }
  applyParams(new URLSearchParams(location.search));

  const sphere = buildSphere(N_LON, N_LAT);
  const program = makeProgram(gl);
  gl.useProgram(program);
  attribute(gl, program, 'aPosition', sphere.positions, 3);
  attribute(gl, program, 'aUV', sphere.uvs, 2);
  attribute(gl, program, 'aTangent', sphere.tangents, 3);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sphere.indices, gl.STATIC_DRAW);

  const img = await loadImage('data/height_2048x1024.png');
  makeHeightTexture(gl, img);
  gl.activeTexture(gl.TEXTURE0);
  const U = name => gl.getUniformLocation(program, name);
  gl.uniform1i(U('uHeight'), 0);

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.clearColor(0, 0, 0, 1);
  gl.uniformMatrix4fv(U('uView'), false, Mat.lookAt(EYE, [0, 0, 0], [0, 1, 0]));
  // 화면에 보이는 크기에 맞춰 그리기 해상도·뷰포트·투영 비율을 맞춘다 (창 크기·전체화면 변경 대응)
  function fitCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniformMatrix4fv(U('uProj'), false, Mat.perspective(45, canvas.width / canvas.height, 0.1, 10));
  }
  fitCanvas();
  gl.uniform3fv(U('uEye'), EYE);
  gl.uniform1f(U('uShininess'), 40);
  gl.uniform2f(U('uTexSize'), img.width, img.height);

  // 확인용 ?probe=위도,경도 : 셰이더가 읽은 높이를 다시 인코딩해 그리고 픽셀로 읽어 m로 복원한다.
  const search = new URLSearchParams(location.search);
  const probe = parseMarker(search.get('probe') || '');
  const probeN = parseMarker(search.get('probeNormal') || '');
  if (probeN) {   // ?probeNormal=위도,경도&bump=1&bumpK=k : 범프 법선과 원래 법선의 차이를 읽는다
    const [lat, lon] = probeN, l = lon * Math.PI / 180;
    const N = positionFromLatLon(lat, lon), T = [Math.cos(l), 0, -Math.sin(l)];
    gl.uniform2fv(U('uProbeUV'), uvFromLatLon(lat, lon));
    gl.uniform3fv(U('uProbeN'), N);
    gl.uniform3fv(U('uProbeT'), T);
    gl.uniform1f(U('uBumpOn'), ui('bump').checked ? 1 : 0);
    gl.uniform1f(U('uBumpK'), Number(ui('bumpK').value));
    gl.uniform1f(U('uProbeOn'), 2);
    gl.uniform1f(U('uPoleFadeOff'), search.get('poleFade') === '0' ? 1 : 0);
    gl.uniformMatrix4fv(U('uModel'), false, Mat.identity());
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, sphere.indices.length, gl.UNSIGNED_SHORT, 0);
    const px = new Uint8Array(4);
    gl.readPixels(canvas.width / 2, canvas.height / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const n2 = [0, 1, 2].map(i => px[i] / 255 * 2 - 1);
    const tiltDeg = Math.acos(Math.min(1, n2.reduce((s, x, i) => s + x * N[i], 0) / Math.hypot(...n2))) * 180 / Math.PI;
    window.__earth = { probeNormal: { lat, lon, k: Number(ui('bumpK').value), rgb: [...px.slice(0, 3)], tiltDeg } };
    setStatus(`probeNormal ${lat}, ${lon} k=${ui('bumpK').value} → 법선 기울기 ${tiltDeg.toFixed(2)}°`);
    document.body.dataset.ready = '1';
    return;
  }
  if (probe) {
    gl.uniform2fv(U('uProbeUV'), uvFromLatLon(probe[0], probe[1]));
    gl.uniform1f(U('uProbeOn'), 1);
    gl.uniformMatrix4fv(U('uModel'), false, Mat.identity());
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, sphere.indices.length, gl.UNSIGNED_SHORT, 0);
    const px = new Uint8Array(4);
    gl.readPixels(canvas.width / 2, canvas.height / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const metres = -11000 + (px[0] * 256 + px[1]) / 65535 * 20000;
    window.__earth = { probe: { lat: probe[0], lon: probe[1], uv: uvFromLatLon(probe[0], probe[1]), rgb: [px[0], px[1]], metres } };
    setStatus(`probe ${probe.join(', ')} → ${metres.toFixed(1)} m (R=${px[0]}, G=${px[1]})`);
    document.body.dataset.ready = '1';
    return;
  }

  const nVerts = sphere.positions.length / 3, nTris = sphere.indices.length / 3;
  const state = window.__earth = { theta: Number(ui('theta').value), lightAz: Number(ui('light').value),
                                   frames: 0, fps: 0, ready: false };
  let last = null, fpsStart = null, fpsFrames = 0;

  function frame(now) {
    const dt = last === null ? 0 : (now - last) / 1000;
    fitCanvas();
    last = now;
    const dir = Number(document.querySelector('input[name=dir]:checked').value);
    const speed = Number(ui('speed').value);
    if (ui('spin').checked) {
      state.theta = advanceAngle(state.theta, dir, speed, dt);
      ui('theta').value = Math.round(state.theta);
    }
    if (ui('lightAuto').checked) {
      state.lightAz = advanceAngle(state.lightAz, 1, LIGHT_ORBIT_DEG_PER_S, dt);
      ui('light').value = Math.round(state.lightAz);
    }
    const tiltOn = ui('tilt').checked;
    let model = Mat.rotateY(state.theta);
    if (tiltOn) model = Mat.multiply(Mat.rotateZ(TILT_DEG), model);
    gl.uniformMatrix4fv(U('uModel'), false, model);

    const elev = Number(ui('lightElev').value);
    gl.uniform3fv(U('uLightDir'), lightDirection(state.lightAz, elev));
    gl.uniform1f(U('uKa'), Number(ui('ka').value));
    gl.uniform1f(U('uKd'), Number(ui('kd').value));
    gl.uniform1f(U('uKs'), Number(ui('ks').value));
    gl.uniform1f(U('uOceanSpec'), ui('oceanSpec').checked ? 1 : 0);
    gl.uniform1f(U('uGridOn'), ui('grid').checked ? 1 : 0);
    const bumpOn = ui('bump').checked, bumpK = Number(ui('bumpK').value);
    gl.uniform1f(U('uBumpOn'), bumpOn ? 1 : 0);
    gl.uniform1f(U('uBumpK'), bumpK);
    const marker = parseMarker(ui('marker').value);
    gl.uniform1f(U('uMarkerOn'), marker ? 1 : 0);
    if (marker) gl.uniform3fv(U('uMarker'), positionFromLatLon(marker[0], marker[1]));

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, sphere.indices.length, gl.UNSIGNED_SHORT, 0);

    if (fpsStart === null) fpsStart = now;
    fpsFrames++;
    if (now - fpsStart >= 1000) { state.fps = fpsFrames * 1000 / (now - fpsStart); fpsStart = now; fpsFrames = 0; }
    state.frames++;

    for (const [id, v] of [['thetaVal', Math.round(state.theta)], ['speedVal', speed], ['lightVal', Math.round(state.lightAz)],
                           ['lightElevVal', elev], ['kaVal', Number(ui('ka').value).toFixed(2)],
                           ['kdVal', Number(ui('kd').value).toFixed(2)], ['ksVal', Number(ui('ks').value).toFixed(2)],
                           ['bumpKVal', bumpK]]) {
      ui(id).textContent = v;
    }
    const spinText = ui('spin').checked ? (dir > 0 ? `정방향 ${speed}°/초` : `역방향 ${speed}°/초`) : '정지';
    setStatus(`정점 ${nVerts.toLocaleString()}개 · 삼각형 ${nTris.toLocaleString()}개 · ${state.fps.toFixed(0)} FPS\n` +
              `자전 ${spinText} · 각 ${Math.round(state.theta)}° · 기울기 ${tiltOn ? TILT_DEG : 0}°\n` +
              `광원 방위 ${Math.round(state.lightAz)}° 고도 ${elev}°${ui('lightAuto').checked ? ' (자동 공전)' : ''}` +
              `\n범프 ${bumpOn ? `켜짐 k=${bumpK}` : '꺼짐'}` +
              (marker ? `\n표시점 ${marker.join(', ')}` : ''));
    state.ready = true;
    document.body.dataset.ready = '1';
    requestAnimationFrame(frame);
  }
  // 슬라이더를 직접 움직이면 그 값을 현재 상태로 삼는다.
  ui('theta').addEventListener('input', () => { state.theta = Number(ui('theta').value); });
  ui('light').addEventListener('input', () => { state.lightAz = Number(ui('light').value); });
  requestAnimationFrame(frame);
}

main().catch(e => { console.error(e); setStatus(e.message, true); });
