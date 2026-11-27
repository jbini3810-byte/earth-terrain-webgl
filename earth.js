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

async function main() {
  const canvas = ui('gl');
  const gl = canvas.getContext('webgl');
  if (!gl) throw new Error('이 브라우저에서 WebGL을 사용할 수 없습니다.');
  // 규약 4절: 16비트 높이 복원에는 단편 셰이더 highp가 필요하다.
  if (gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision === 0) {
    throw new Error('이 기기의 단편 셰이더가 highp float를 지원하지 않아 높이를 정확히 복원할 수 없습니다.');
  }

  const params = new URLSearchParams(location.search);
  if (params.has('marker')) ui('marker').value = params.get('marker');
  if (params.has('theta')) ui('theta').value = params.get('theta');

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
  const view = Mat.lookAt([0, 0, 3.2], [0, 0, 0], [0, 1, 0]);
  const proj = Mat.perspective(45, canvas.width / canvas.height, 0.1, 10);
  gl.uniformMatrix4fv(U('uView'), false, view);
  gl.uniformMatrix4fv(U('uProj'), false, proj);

  const nVerts = sphere.positions.length / 3, nTris = sphere.indices.length / 3;

  function draw() {
    const theta = Number(ui('theta').value);
    ui('thetaVal').textContent = theta;
    let model = Mat.rotateY(theta);
    if (ui('tilt').checked) model = Mat.multiply(Mat.rotateZ(TILT_DEG), model);
    gl.uniformMatrix4fv(U('uModel'), false, model);
    gl.uniform1f(U('uGridOn'), ui('grid').checked ? 1 : 0);

    const marker = parseMarker(ui('marker').value);
    gl.uniform1f(U('uMarkerOn'), marker ? 1 : 0);
    if (marker) gl.uniform3fv(U('uMarker'), positionFromLatLon(marker[0], marker[1]));

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, sphere.indices.length, gl.UNSIGNED_SHORT, 0);
    setStatus(`정점 ${nVerts.toLocaleString()}개 · 삼각형 ${nTris.toLocaleString()}개\n` +
              `자전 각 ${theta}° · 기울기 ${ui('tilt').checked ? TILT_DEG : 0}°\n` +
              `표시점 ${marker ? marker.join(', ') : '입력 형식 오류'}`);
  }
  for (const id of ['theta', 'tilt', 'grid', 'marker']) ui(id).addEventListener('input', draw);
  draw();
}

main().catch(e => { console.error(e); setStatus(e.message, true); });
