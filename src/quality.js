// How much this computer can draw. It is measured before anything is built, because what a browser says about its graphics
// chip is often missing or wrong.
import * as THREE from 'three';

// plain: simple lighting without reflections. shadow: size of the shadow picture, 0 for none. sharp: most pixels per screen pixel. pixels: most in the whole picture. often: draw shadows every so many frames.
// birds: how detailed a chicken is (0 fine, 1 simple, 2 rough) up to how many metres away.
// lamps: lanterns that really shine at once. bake: seconds between two pictures of the sky for reflections, 0 for never.
export const LEVELS = {
  low: { plain: true, shadow: 0, grass: 0.1, reach: 0.55, glow: false, smooth: false, lamps: 0, ground: 512, bake: 0, sharp: 1, pixels: 1.1e6, often: 1, birds: [[1, 11], [2, Infinity]] },
  medium: { plain: false, shadow: 2048, grass: 0.45, reach: 0.8, glow: false, smooth: true, lamps: 4, ground: 1024, bake: 5, sharp: 1, pixels: 2.1e6, often: 2, birds: [[0, 5], [1, 18], [2, Infinity]] },
  high: { plain: false, shadow: 4096, grass: 1, reach: 1, glow: true, smooth: true, lamps: 9, ground: 2048, bake: 1, sharp: 1.5, pixels: 5e6, often: 1, birds: [[0, 10], [1, 30], [2, Infinity]] },
};

// Milliseconds to fill a 960 x 540 picture 24 times over with a busy shader: what the game asks of a graphics chip, in small.
export function measure() {
  const c = document.createElement('canvas');
  c.width = 960; c.height = 540;
  const gl = c.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return Infinity;
  const part = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(program, s); };
  const program = gl.createProgram();
  part(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }');
  part(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; uniform float t; out vec4 o; void main(){ vec3 v = vec3(gl_FragCoord.xy * .01, t); for (int i = 0; i < 12; i++) v = fract(sin(v.yzx * 7.13 + v.zxy * 3.7) * 1.91 + v); o = vec4(v, .5); }');
  gl.linkProgram(program); gl.useProgram(program);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const run = (n) => {
    const start = performance.now();
    gl.uniform1f(gl.getUniformLocation(program, 't'), n);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 3, n);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // waits until it is really drawn
    return performance.now() - start;
  };
  // A slow chip shows after one layer, and need not sit through the rest. A fast one is still waking up: take the best of three.
  const first = Math.min(run(1), run(1));
  const ms = first > 12 ? first * 24 : Math.min(run(24), run(24), run(24));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return ms;
}
export const levelFor = (ms, cores = 8) => (ms > 45 || cores <= 2 ? 'low' : ms > 14 || cores <= 4 ? 'medium' : 'high');

// `most`: the best level this computer has managed so far, once a fight has shown that a better one is too slow.
const order = Object.keys(LEVELS);
export const below = (name) => order[Math.max(0, order.indexOf(name) - 1)];
export const choose = (wanted, most, measured) => (LEVELS[wanted] ? wanted : LEVELS[most] ? order[Math.min(order.indexOf(most), order.indexOf(measured()))] : measured());

let choice = 'high';
if (typeof document !== 'undefined') {
  let prefs;
  try { prefs = JSON.parse(localStorage.coopPrefs); } catch { /* nothing saved yet, or storage blocked */ }
  choice = choose(prefs?.quality, prefs?.most, () => levelFor(measure(), navigator.hardwareConcurrency));
}
export const level = choice;
export const Q = LEVELS[level];

// The one way to make a lit material, so a weak computer gets the simple kind everywhere.
const simple = new THREE.MeshLambertMaterial();
export function surface(o) {
  if (Q.plain) return new THREE.MeshLambertMaterial(Object.fromEntries(Object.entries(o).filter(([k]) => k in simple && k !== 'bumpMap' && k !== 'bumpScale')));
  return 'clearcoat' in o || 'transmission' in o ? new THREE.MeshPhysicalMaterial(o) : new THREE.MeshStandardMaterial(o);
}
