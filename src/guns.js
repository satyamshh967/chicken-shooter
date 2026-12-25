import * as THREE from 'three';
import { Q, surface } from './quality.js';
import { at, eggShape, ball, LOOKS, SKIN } from './models.js';

// The guns in the player's wings. All point down -Z, with the receiver at the origin.
const { smoothstep, lerp, clamp } = THREE.MathUtils, TAU = Math.PI * 2;
const LEFT = [0, Math.PI / 2, 0], UP = [Math.PI / 2, 0, 0]; // turns a part made along -Z to stick out that way
const run = (n, f) => { const out = []; for (let i = 0; i < n; i++) out.push(f(i)); return out; };
const bump = (x, width) => Math.exp(-((x / width) ** 2));

// ---------- Shapes ----------
const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
// Skins a surface over rows of points. A row given twice makes a crisp edge, a row shrunk to a point closes an end.
function skin(rows, closed = true) {
  const n = rows[0].length, last = rows.length - 1, pos = new Float32Array(rows.length * n * 3), nor = new Float32Array(pos.length), index = [];
  for (let i = 0, k = 0; i <= last; i++) {
    const row = rows[i], up = rows[i ? i - 1 : 0], down = rows[i < last ? i + 1 : i], a = row[0], b = row[n >> 1];
    const ring = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-6 ? rows[i ? i - 1 : 1] : row;
    for (let j = 0; j < n; j++, k += 3) {
      const next = j < n - 1 ? j + 1 : closed ? 0 : j, l = ring[j ? j - 1 : closed ? n - 1 : 0], r = ring[next], p = up[j], q = down[j], o = row[j];
      const ux = r[0] - l[0], uy = r[1] - l[1], uz = r[2] - l[2], vx = q[0] - p[0], vy = q[1] - p[1], vz = q[2] - p[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, d = Math.sqrt(x * x + y * y + z * z) || 1;
      pos[k] = o[0]; pos[k + 1] = o[1]; pos[k + 2] = o[2];
      nor[k] = x / d; nor[k + 1] = y / d; nor[k + 2] = z / d;
      if (i < last && next !== j) { // two triangles, unless they have no area
        const c = i * n + j, e = i * n + next;
        if (!same(o, row[next]) && !same(o, q)) index.push(c, e, c + n);
        if (!same(down[next], row[next]) && !same(down[next], q)) index.push(e, e + n, c + n);
      }
    }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('normal', new THREE.BufferAttribute(nor, 3)).setIndex(index);
  g.across = n;
  return g;
}
// A curve through points of any kind: places with a radius, or the stations of a hull.
function curve(list, steps = 4, closed = false) {
  const n = list.length, get = (i) => list[closed ? (i + n) % n : clamp(i, 0, n - 1)], out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p = get(i - 1), a = get(i), b = get(i + 1), q = get(i + 2);
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      out.push(a.map((v, j) => v + 0.5 * t * (b[j] - p[j] + t * (2 * p[j] - 5 * v + 4 * b[j] - q[j] + t * (3 * (v - b[j]) + q[j] - p[j])))));
    }
  }
  return out.concat([get(closed ? 0 : n - 1)]);
}
// A soft-cornered outline: n = 2 is an ellipse, higher is squarer. Angle 0 is the left, a quarter turn the top.
const outline = (a, n) => [-Math.cos(a), Math.sin(a)].map((k) => Math.sign(k) * Math.abs(k) ** (2 / n));
// A carved part from its side view: [z, top, bottom, half width] from back to front.
function hull(stations, n = 6, around = 24, swell = (p) => p) {
  const rim = run(around, (i) => outline((i / around) * TAU, n));
  const ring = ([z, top, bottom, half], size = 1) => rim.map((o) => swell([o[0] * half * size, (top + bottom + o[1] * (top - bottom) * size) / 2, z]));
  const rows = stations.map((s) => ring(s));
  return skin([ring(stations[0], 0), rows[0], ...rows, rows.at(-1), ring(stations.at(-1), 0)]);
}
// A point on the left side of a hull: v = -1 is its bottom edge, 1 its top.
function flank(stations, n, z, v) {
  const i = clamp(stations.findIndex((s) => s[0] <= z), 1, stations.length - 1), a = stations[i - 1], b = stations[i];
  const [, top, bottom, half] = a.map((q, k) => lerp(q, b[k], (a[0] - z) / (a[0] - b[0] || 1)));
  return [-half * (1 - Math.abs(v) ** n) ** (1 / n), (top + bottom + v * (top - bottom)) / 2, z];
}
// A turned part from its profile of [radius, distance ahead]. Corners over 35 degrees stay crisp, the rest is smooth.
const turned = (profile, around = 24) => skin(profile.flatMap(([r, d], i) => {
  const a = profile[i - 1], b = profile[i + 1], ring = run(around, (j) => [-Math.cos((j / around) * TAU) * r, Math.sin((j / around) * TAU) * r, -d]);
  return a && b && Math.cos(Math.atan2(b[1] - d, b[0] - r) - Math.atan2(d - a[1], r - a[0])) < 0.82 ? [ring, ring] : [ring];
}));
// A round part along a curve through [x, y, z, radius]: wire, twine, necks, toes.
function limb(points, around = 7, steps = 4, closed = false) {
  const path = curve(points, steps, closed), end = path.length - 1, t = new THREE.Vector3(), up = new THREE.Vector3(0.3, 1, 0.2), side = new THREE.Vector3();
  const rows = path.map((p, i) => {
    const a = path[i ? i - 1 : closed ? end - 1 : 0], b = path[i < end ? i + 1 : closed ? 1 : end];
    t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    up.addScaledVector(t, -up.dot(t)).normalize(); // carried along the curve, so it never twists
    side.crossVectors(t, up);
    return run(around, (j) => { const c = Math.cos((j / around) * TAU) * p[3], s = Math.sin((j / around) * TAU) * p[3]; return [p[0] + up.x * c + side.x * s, p[1] + up.y * c + side.y * s, p[2] + up.z * c + side.z * s]; });
  });
  const shut = (p) => run(around, () => p);
  return skin(closed ? rows : [shut(path[0]), ...rows, shut(path[end])]);
}
// The way of a tight strap: the convex hull of what it holds, clockwise as the player sees it, in short steps.
function taut(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const side = (list) => {
    const h = [];
    for (const q of list) {
      while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (q[1] - h.at(-2)[1]) >= (h.at(-1)[1] - h.at(-2)[1]) * (q[0] - h.at(-2)[0])) h.pop();
      h.push(q);
    }
    return h.slice(0, -1);
  };
  const loop = [...side(sorted), ...side(sorted.reverse())];
  return loop.flatMap((a, i) => { const b = loop[(i + 1) % loop.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.009); return run(n, (k) => [lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]); });
}
function belt(loop, z, width, thick = 0.004) {
  const n = loop.length, wide = loop.map(([x, y], i) => {
    const a = loop[(i + n - 1) % n], b = loop[(i + 1) % n], d = thick / Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [x - (b[1] - a[1]) * d, y + (b[0] - a[0]) * d];
  });
  const row = (list, k) => list.map(([x, y]) => [x, y, z - k * width]), [a, b] = [row(wide, 0), row(wide, 1)];
  return skin([row(loop, 0), a, a, b, b, row(loop, 1)]);
}

// ---------- Parts ----------
const toned = (geo, tone) => Object.assign(geo, { tone }), turn = new THREE.Matrix3(), base = new THREE.Color(), hue = new THREE.Color();
// A geometry in its place and colour, ready to be merged. geo.tone(colour, row, column) repaints a skinned one.
function part(geo, color, place = [0, 0, 0], r = [0, 0, 0], s = 1) {
  const from = geo.attributes.position.array, face = geo.attributes.normal.array, size = from.length, m = at(place, s, r), e = m.elements, t = turn.getNormalMatrix(m).elements;
  const out = { position: new Float32Array(size), normal: new Float32Array(size), color: new Float32Array(size), index: geo.index.array }, { position, normal, color: paint } = out;
  base.set(color);
  for (let i = 0, v = 0; i < size; i += 3, v++) {
    const x = from[i], y = from[i + 1], z = from[i + 2], a = face[i], b = face[i + 1], c = face[i + 2];
    const nx = t[0] * a + t[3] * b + t[6] * c, ny = t[1] * a + t[4] * b + t[7] * c, nz = t[2] * a + t[5] * b + t[8] * c, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    position[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; position[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; position[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    normal[i] = nx / l; normal[i + 1] = ny / l; normal[i + 2] = nz / l;
    hue.copy(base);
    if (geo.tone) geo.tone(hue, Math.floor(v / geo.across), v % geo.across);
    paint[i] = hue.r; paint[i + 1] = hue.g; paint[i + 2] = hue.b;
  }
  return out;
}
// A single feather's normals lean up: light shines through it, so its shaded side stays white.
const soft = (one) => { for (let k = 1; k < one.normal.length; k += 3) one.normal[k] += 0.6; return one; };
function merged(parts) {
  const sum = (name) => parts.reduce((n, one) => n + one[name].length, 0), g = new THREE.BufferGeometry(), index = new Uint16Array(sum('index'));
  for (const name of ['position', 'normal', 'color']) {
    const all = new Float32Array(sum(name));
    parts.reduce((n, one) => (all.set(one[name], n), n + one[name].length), 0);
    g.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  let i = 0, first = 0;
  for (const one of parts) { for (const v of one.index) index[i++] = v + first; first += one.position.length / 3; }
  return g.setIndex(new THREE.BufferAttribute(index, 1));
}
const leaf = skin(run(6, (i) => {
  const z = 1 - i * 0.4, w = Math.sqrt(Math.max(0, 1 - ((z - 0.1) / (z > 0.1 ? 0.9 : 1.6)) ** 2));
  return [-1, 0, 0, 1].map((x) => [x * w * 0.6, -0.21 * Math.abs(x) * w - 0.18 * z * z, z]);
}), false);
// Down on an ellipsoid: the same feathers that plumage() in models.js lays, but straight into arrays. A wing takes 14 ms there.
function fledge(center, radii, count, size, colors, way = [0, -0.35, -1]) {
  const from = leaf.attributes.position.array, face = leaf.attributes.normal.array, each = from.length, shades = colors.map((c) => new THREE.Color(c));
  const position = new Float32Array(count * each), normal = new Float32Array(count * each), color = new Float32Array(count * each), index = new Uint16Array(count * leaf.index.count);
  const on = new THREE.Vector3(), out = new THREE.Vector3(), along = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), size3 = new THREE.Vector3(...radii), middle = new THREE.Vector3(...center);
  for (let i = 0, v = 0, w = 0; i < count; i++) {
    const h = 1 - (2 * (i + 0.5)) / count, q = Math.sqrt(1 - h * h), s = size * (0.8 + Math.random() * 0.45), shade = shades[Math.floor(Math.random() * shades.length)], light = 0.9 + Math.random() * 0.2;
    on.set(q * Math.cos(i * 2.39996), h, q * Math.sin(i * 2.39996));
    out.copy(on).divide(size3).normalize();
    along.set(...way).projectOnPlane(out).normalize().addScaledVector(out, 0.28).normalize();
    side.crossVectors(out, along).normalize();
    up.crossVectors(along, side);
    on.multiply(size3).add(middle).addScaledVector(along, s * 0.45);
    for (const k of leaf.index.array) index[w++] = k + v / 3;
    for (let k = 0; k < each; k += 3, v += 3) { // lit mostly like the body underneath, darker at the root: reads as soft down
      const x = from[k] * s, y = from[k + 1] * s, z = from[k + 2] * s, a = face[k] / 4, b = face[k + 1] / 4, c = face[k + 2] / 4, f = light * (0.92 + 0.2 * from[k + 2]);
      position[v] = on.x + side.x * x + up.x * y + along.x * z; position[v + 1] = on.y + side.y * x + up.y * y + along.y * z; position[v + 2] = on.z + side.z * x + up.z * y + along.z * z;
      normal[v] = out.x * 0.75 + side.x * a + up.x * b + along.x * c; normal[v + 1] = out.y * 0.75 + side.y * a + up.y * b + along.y * c; normal[v + 2] = out.z * 0.75 + side.z * a + up.z * b + along.z * c;
      color[v] = shade.r * f; color[v + 1] = shade.g * f; color[v + 2] = shade.b * f;
    }
  }
  return { position, normal, color, index };
}

// ---------- Wear ----------
// Detail no triangle budget could carry, drawn per pixel in the gun's own space. uWorn: paint chipped off edges, wood grain,
// grime, fibres. uNear: the big round parts as capsules (from + radius, to), which shade whatever lies beside them.
// The noise comes from a small block of numbers: worked out in the shader, it took the driver half a second longer to compile.
const axis = run(32, (i) => { const q = (i > 15 ? i - 32 : i) * 0.3183 + 0.1; return (q - Math.floor(q)) * 17; });
const block = new THREE.Data3DTexture(new Uint8Array(32 ** 3).map((_, i) => { const x = axis[i & 31], y = axis[(i >> 5) & 31], z = axis[i >> 10], h = x * y * z * (x + y + z); return (h - Math.floor(h)) * 256; }), 32, 32, 32);
Object.assign(block, { format: THREE.RedFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, needsUpdate: true });
const NOISE = `varying vec3 vAt, vOut; uniform vec4 uWorn, uNear[12]; uniform sampler3D uNoise;
  float n3(vec3 p) { vec3 i = floor(p), f = p - i; return texture(uNoise, (i + f * f * (3. - 2. * f) + .5) / 32.).r; }
`;
const WEAR = `
  { vec3 nx = dFdx(vNormal), ny = dFdy(vNormal), px = dFdx(vAt), py = dFdy(vAt), face = normalize(vOut) * (gl_FrontFacing ? 1. : -1.);
    float edge = smoothstep(35., 95., max(length(nx) / (length(px) + 1e-5), length(ny) / (length(py) + 1e-5))); // 1 / radius of the bend
    float low = n3(vAt * 38.), mid = n3(vAt * 150.), fine = n3(vAt * 560.);
    float ring = n3(vec3(vAt.xy * 95. + 3. * low, vAt.z * 6.)), pore = n3(vec3(vAt.xy * 800., vAt.z * 30.));
    diffuseColor.rgb *= 1. + uWorn.y * (.5 * smoothstep(.2, .8, ring) - .3 - .35 * smoothstep(.55, .85, pore) * (1. - abs(face.z)));
    diffuseColor.rgb *= 1. + uWorn.w * (fine * .7 + mid * .5 - .6);
    float dirt = uWorn.z * smoothstep(.3, .75, low * .65 + mid * .35);
    diffuseColor.rgb *= 1. - .55 * dirt * (1. - edge) + .25 * uWorn.z * edge;
    roughnessFactor = clamp(roughnessFactor + .3 * dirt + .12 * uWorn.z * (mid - .5), .05, 1.);
    float bare = low * .45 + mid * .4 + fine * .15 + edge * .4, chip = uWorn.x * smoothstep(.8, .82, bare);
    diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .5 * uWorn.x * smoothstep(.77, .8, bare)), vec3(.5, .42, .31), chip);
    metalnessFactor = mix(metalnessFactor, 1., chip);
    roughnessFactor = mix(roughnessFactor, .42, chip);
    for (int i = 0; i < 12; i += 2) {
      vec3 a = uNear[i].xyz, ab = uNear[i + 1].xyz - a, to = a + ab * clamp(dot(vAt - a, ab) / max(dot(ab, ab), 1e-6), 0., 1.) - vAt;
      float l = max(length(to), 1e-4), q = min(uNear[i].w / l, 1.);
      diffuseColor.rgb *= 1. - .72 * q * q * max(dot(face, to / l), 0.);
    }
  }`;
// The sun or a lamp mirrored in metal and glass may glint, but not flare over the gun: bloom starts at 1.05.
const GLINT = `outgoingLight *= 1. / max(1., luminance(outgoingLight));
  #include <opaque_fragment>`;
function worn(material, wear, near) {
  material.onBeforeCompile = (s) => {
    s.uniforms.uWorn = { value: new THREE.Vector4(...wear) };
    s.uniforms.uNear = { value: near };
    s.uniforms.uNoise = { value: block };
    s.vertexShader = 'varying vec3 vAt, vOut;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAt = position; vOut = normal;');
    s.fragmentShader = NOISE + s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + WEAR).replace('#include <opaque_fragment>', GLINT);
  };
  material.customProgramCacheKey = () => 'worn'; // the amounts are uniforms, so every finish shares its program
  return material;
}

export function makeGuns() {
  // A finish is a material and the colour a part gets in it. Parts are merged per material: one draw call each.
  const plain = (Type, options) => (Type === THREE.MeshBasicMaterial ? new Type({ vertexColors: true, ...options }) : surface({ vertexColors: true, ...options })), { MeshStandardMaterial: Matt, MeshPhysicalMaterial: Coated, DoubleSide } = THREE;
  const lacquer = plain(Coated, { roughness: 0.45, clearcoat: 0.8, clearcoatRoughness: 0.2 }), flat = plain(THREE.MeshBasicMaterial);
  const red = [lacquer, 0xb3261e], bore = [flat, 0x080504], lamp = [flat, 0xffe2a0];
  const glass = surface({ color: 0xcfe8f0, roughness: 0.05, transparent: true, opacity: 0.22, clearcoat: 1, depthWrite: false });
  const thin = glass.clone(); // blown glass: it shows at its rim and in its highlights, and its dark tint keeps the sun from fogging the eggs
  thin.color.set(0x55727a);
  if (!Q.plain) thin.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float rim = pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.);
      outgoingLight *= 1. + 1.6 * rim;
      diffuseColor.a = min(1., mix(.15, .85, rim) + dot(clearcoatSpecularDirect, vec3(.3)));
      ${GLINT}`);
  };
  const shell = surface({ color: 0xfff3dc, roughness: 0.5 });
  const finishes = (...capsules) => { // for one gun: its capsules are the uNear of the shader above
    const near = run(12, (i) => new THREE.Vector4(...(capsules[i] ?? [0, -9, 0]).slice(0, 3), capsules[i]?.[3] ?? 0));
    const used = (Type, options, ...wear) => (Q.plain ? plain(Type, { side: DoubleSide, ...options }) : worn(plain(Type, { side: DoubleSide, ...options }), wear, near)); // two-sided for the cloth and the carton; the rest then shares their shader
    const metal = used(Matt, { metalness: 1, roughness: 0.37 }, 0, 0, 0.2, 0), aged = used(Matt, { metalness: 1, roughness: 0.55 }, 0, 0, 0.25, 0), wood = used(Matt, { roughness: 0.42 }, 0, 1, 0.3, 0), cloth = used(Matt, { roughness: 0.95 }, 0, 0, 0.2, 0.35);
    const paint = used(Coated, { roughness: 0.5, clearcoat: 0.55, clearcoatRoughness: 0.22 }, 1, 0, 0.3, 0), hide = used(Matt, { roughness: 0.55 }, 0, 0, 0.6, 0.3), card = used(Matt, { roughness: 0.95 }, 0, 0, 0.1, 0.16);
    return {
      brass: [metal, 0xeba33c], horn: [aged, 0xf5a43a], steel: [metal, 0xa39c90], silver: [metal, 0xbab2a6], copper: [metal, 0xcc6c3a], walnut: [wood, 0x6e4022], leather: [hide, 0x7d4c28],
      green: [paint, 0x14603a], mustard: [paint, 0xc99200], twine: [cloth, 0xb08d55], ticking: [cloth, 0xd8cdb6], cork: [cloth, 0xb58a58], pulp: [card, 0x9c978d],
    };
  };

  const [indigo, faded, oxblood, ...checks] = [0x3f6489, 0x8ea3b3, 0x7a1c14, 0xddd2c0, 0xc4685e, 0xa31f1c].map((hex) => new THREE.Color(hex));
  const white = LOOKS.hero.feathers;
  const wing = merged([part(ball, white[0], [0, 0, 0.26], [0, 0, 0], [0.05, 0.045, 0.31]), fledge([0, 0, 0.26], [0.05, 0.046, 0.32], 420, 0.036, white),
    ...run(4, (i) => part(ball, white[i % 3], [-0.03 + i * 0.02, 0.012 + 0.01 * Math.sin(i), -0.055], [0.35, (i - 1.5) * -0.12, 0], [0.014, 0.017, 0.06]))]);
  const sleeve = new THREE.BufferGeometry().setIndex(wing.index); // the same arm without those finger tips: the new guns have feathers there
  for (const name in wing.attributes) sleeve.setAttribute(name, wing.attributes[name]);
  sleeve.setDrawRange(0, wing.index.count - 4 * ball.index.count);
  // An egg on its broad end, darker at the foot, where the cup it stands in keeps the light out.
  const laid = turned(run(15, (i) => { const a = (i / 14) * Math.PI, y = -Math.cos(a); return [Math.sin(a) * (0.78 - 0.13 * y), y]; }), 24).rotateX(Math.PI / 2);
  laid.setAttribute('color', new THREE.Float32BufferAttribute(run(laid.attributes.position.count * 3, (i) => lerp(0.35, 1, smoothstep(laid.attributes.position.getY(Math.floor(i / 3)), -0.7, 0.35)) * (0.9 + 0.1 * Math.sin(Math.floor(i / 3) * 7.3) ** 2)), 3));
  const bead = new THREE.SphereGeometry(1, 8, 6), berry = new THREE.SphereGeometry(1, 12, 8), ring = new THREE.TorusGeometry(0.0368, 0.0055, 6, 20);
  const spots = document.createElement('canvas'), pen = spots.getContext('2d');
  spots.width = 128; spots.height = 64;
  pen.fillStyle = '#bfa577'; pen.fillRect(0, 0, 128, 64);
  for (let i = 0; i < 260; i++) {
    pen.fillStyle = i % 3 ? '#38200f' : '#7a5c38';
    pen.beginPath(); pen.ellipse(Math.random() * 128, Math.random() * 64, 0.5 + Math.random() ** 3 * 3, 0.4 + Math.random() ** 3 * 1.8, i, 0, 7); pen.fill();
  }
  const quail = surface({ map: new THREE.CanvasTexture(spots), roughness: 0.45 });
  quail.map.colorSpace = THREE.SRGBColorSpace;

  // One gun on the bench: `add` collects its parts, `done` merges them.
  function bench() {
    const root = new THREE.Group(), heap = new Map();
    const mesh = (geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = 1) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(...p); m.rotation.set(...r); m.scale.setScalar(s);
      root.add(m);
      return m;
    };
    const add = (geo, [mat, color], ...place) => {
      if (!heap.has(mat)) heap.set(mat, []);
      heap.get(mat).push(part(geo, color, ...place));
    };
    const wire = (points, radius, finish, closed, steps, tone) => add(toned(limb(points.map((p) => [...p, radius]), 6, steps, closed), tone), finish);
    const cord = (points, radius, finish, closed, steps) => wire(points, radius, finish, closed, steps, (c, i) => c.multiplyScalar(i % 2 ? 1 : 0.74));
    const screw = (p, finish, r = LEFT, s = 1) => {
      add(turned([[0.0064, 0], [0.0064, 0.0016], [0.0046, 0.0031], [0, 0.0036]], 12), finish, p, r, s);
      add(new THREE.BoxGeometry(0.0118, 0.0014, 0.0016).rotateZ(p[2] * 40).translate(0, 0, -0.0032), [finish[0], 0x120c06], p, r, s);
    };
    // The workshop's marks: a yolk lamp in a brass rim, and a comb for a front sight.
    const marks = (brass, light, comb, s = 1, yaw = 0) => {
      add(turned([[0.022, -0.006], [0.022, 0.005], [0.0205, 0.0065], [0.0185, 0.0065], [0.0178, 0.005]]), brass, light, [0, Math.PI / 2 + yaw, 0], s);
      add(new THREE.CircleGeometry(0.018, 20).translate(0, 0, 0.0052), lamp, light, [0, yaw - Math.PI / 2, 0], s);
      for (let i = 0; i < 3; i++) add(berry, red, [comb[0], comb[1] + (i === 1 ? 0.006 : 0) * s, comb[2] - i * 0.016 * s], [0, 0, 0], 0.011 * s);
    };
    // Feather fingers laid round what they hold: its outline as in hull(), where along it, and from which angle to which.
    // Each has a raised shaft and ragged edges, and all sweep forward, so that they overlap to the tip.
    const fingers = ([top, bottom, half, n], [z, step, count = 4, width = 0.042], [from, to], ...place) => run(count, (i) => soft(part(toned(skin(run(16, (k) => {
      const t = k / 15, [c, s] = outline(from + (to - from) * (1 - 0.07 * Math.abs(i - 1)) * t, n), w = width * Math.min(1, 0.6 + t) * Math.sqrt(1.01 - t ** 10) * (k % 2 ? 1 : 0.94);
      return [-1, -0.55, -0.13, 0, 0.13, 0.55, 1].map((u) => {
        const off = 0.002 + 0.008 * (1 - u * u) * (1 - 0.5 * t) + (u ? 0 : 0.0016) + 0.004 * t ** 4;
        return [c * (half + off), (top + bottom + s * (top - bottom)) / 2 + s * off, z + i * step - Math.abs(step) * t * 1.1 + (i - 1.5) * 0.005 * t + (u * w) / 2];
      });
    }), false), (c, k, j) => c.multiplyScalar([0.85, 0.97, 0.92, 1.08, 0.92, 0.97, 0.85][j] * (k % 2 ? 1 : 0.94) * lerp(0.9, 1, k / 15))), white[(i % 2) * 2], ...place)));
    // The other wing's, closed round a pistol grip: three from the front, one across its back.
    const grip = (shape, ...place) => [...fingers(shape, [-0.034, -0.021, 3, 0.031], [3.6, -0.75], ...place), ...fingers(shape, [-0.016, -0.02, 1, 0.032], [3.4, 6.9], ...place)];
    // A wing: its fingers, and behind them the arm, so that moving the hand moves the whole.
    const arm = ([x, y, z], r, list, height = y) => {
      const hand = mesh(merged(list).translate(0, -height, 0), SKIN, [0, height, 0]), upper = new THREE.Mesh(sleeve, SKIN);
      upper.position.set(x, y - height, z); upper.rotation.set(...r);
      hand.add(upper);
      return hand;
    };
    const done = (gun) => {
      for (const [mat, parts] of heap) mesh(merged(parts), mat);
      return { root, ...gun };
    };
    return { mesh, add, cord, wire, screw, marks, fingers, grip, arm, done };
  }

  function blaster() {
    const { mesh, add, done } = bench(), brass = [plain(Matt, { metalness: 1, roughness: 0.28 }), 0xd9a441], steel = [plain(Matt, { metalness: 1, roughness: 0.38 }), 0x4a4f57], wood = [plain(Matt, { roughness: 0.6 }), 0x6e4424];
    const cube = (n) => new THREE.BoxGeometry(1, 1, 1, n, n, n), fine = cube(9), ring = new THREE.TorusGeometry(0.037, 0.007, 8, 24);
    // A box with rounded edges, as three's RoundedBoxGeometry makes it, but sharing the cube it starts from.
    const block = (w, h, d, r, unit = fine) => {
      const g = new THREE.BufferGeometry().setIndex(unit.index), n = unit.parameters.widthSegments, pos = unit.attributes.position.array.slice(), nor = new Float32Array(pos.length), half = [w / 2 - r, h / 2 - r, d / 2 - r];
      for (let i = 0; i < pos.length; i += 3) {
        const [x, y, z] = [0, 1, 2].map((k) => pos[i + k] - Math.sign(pos[i + k]) * 0.5 / n), l = Math.sqrt(x * x + y * y + z * z), v = [x / l, y / l, z / l];
        for (let k = 0; k < 3; k++) { nor[i + k] = v[k]; pos[i + k] = half[k] * Math.sign(pos[i + k]) + v[k] * r; }
      }
      return g.setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    };
    const horn = [[0.03, 0], [0.034, 0.02], [0.034, 0.26], [0.04, 0.29], [0.06, 0.36], [0.062, 0.37], [0.054, 0.37], [0.03, 0.29]];
    add(new THREE.LatheGeometry(horn.map((p) => new THREE.Vector2(...p)), 28), brass, [0, 0.01, -0.12], [-Math.PI / 2, 0, 0]);
    add(new THREE.CircleGeometry(0.031, 20), bore, [0, 0.01, -0.411]);
    for (const z of [-0.17, -0.27, -0.37]) add(ring, steel, [0, 0.01, z]);
    add(block(0.082, 0.105, 0.27, 0.018), red);
    add(block(0.088, 0.022, 0.24, 0.008, cube(7)), steel, [0, -0.045, 0]);
    add(block(0.05, 0.05, 0.18, 0.02), wood, [0, -0.045, -0.22]);
    add(block(0.046, 0.14, 0.06, 0.02), wood, [0, -0.105, 0.075], [0.35, 0, 0]);
    add(block(0.052, 0.09, 0.2, 0.022), wood, [0, -0.025, 0.21], [0.12, 0, 0]);
    add(new THREE.TorusGeometry(0.03, 0.005, 6, 16), steel, [0, -0.075, 0.01], [0, Math.PI / 2, 0]);
    add(new THREE.CylinderGeometry(0.05, 0.036, 0.03, 24), brass, [0, 0.065, 0.02]);
    mesh(new THREE.SphereGeometry(0.078, 28, 18), glass, [0, 0.14, 0.02]).renderOrder = 2;
    add(new THREE.TorusGeometry(0.079, 0.005, 8, 32), brass, [0, 0.14, 0.02], [Math.PI / 2, 0, 0]);
    add(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 20), brass, [-0.044, 0.018, 0.06], [0, 0, Math.PI / 2]);
    add(new THREE.CircleGeometry(0.018, 20), lamp, [-0.0505, 0.018, 0.06], [0, -Math.PI / 2, 0]);
    for (let i = 0; i < 3; i++) add(ball, red, [0, 0.055 + (i === 1 ? 0.006 : 0), -0.3 - i * 0.016], [0, 0, 0], 0.011);
    const eggs = [[0, 0.09, 0.02], [0.034, 0.105, 0.035], [-0.034, 0.105, 0.03], [0.002, 0.108, -0.018], [0.02, 0.143, 0.0], [-0.024, 0.146, 0.012], [0.005, 0.145, 0.05], [0.0, 0.18, 0.02]]
      .map((p, i) => mesh(eggShape, shell, p, [i, i * 2, i * 3], 0.024));
    mesh(wing, SKIN, [0.03, -0.125, 0.12], [0.5, 0.35, 0.2]);
    const left = mesh(wing, SKIN, [-0.03, -0.085, -0.2], [0.62, -0.6, -0.3]);
    return done({ eggs, left, muzzle: new THREE.Vector3(0, 0.01, -0.5) });
  }

  // Hush: a slim green pistol with a pillow for a silencer and quail eggs in a vial.
  function hush() {
    const y = 0.079; // height of the vial
    const { mesh, add, cord, wire, screw, marks, fingers, grip, arm, done } = bench();
    const { brass, steel, green, walnut, twine, ticking, cork } = finishes([0, y, 0.1, 0.033], [0, y, -0.2], [0, 0, 0.1, 0.036], [0, 0, -0.17], [0, 0.008, -0.36, 0.085], [0, 0.008, -0.53], [-0.02, -0.08, -0.18, 0.04], [-0.07, -0.13, -0.12]);
    const body = curve([[0.13, 0.024, -0.014, 0.018], [0.124, 0.033, -0.026, 0.0245], [0.1, 0.037, -0.036, 0.028], [0.02, 0.038, -0.04, 0.0295], [-0.1, 0.038, -0.036, 0.0295], [-0.17, 0.035, -0.026, 0.0275], [-0.2, 0.029, -0.016, 0.023]]);
    add(hull(body, 7), green);
    add(hull([[0.085, -0.03, -0.046, 0.0315], [0.08, -0.028, -0.047, 0.0325], [-0.09, -0.028, -0.044, 0.0325], [-0.095, -0.03, -0.042, 0.0315]]), steel);
    add(turned([[0, -0.026], [0.012, -0.0255], [0.0155, -0.022], [0.0155, -0.012], [0.0115, -0.009], [0.0115, -0.004], [0.0165, -0.002], [0.0165, 0.004]], 20), brass, [0, 0.006, 0.128]);
    // a gold line and a feather, so it can pass for a sewing machine
    wire(run(32, (i) => { const [c, s] = outline((i / 32) * TAU, 7); return flank(body, 7, -0.03 + c * 0.135, s * 0.66); }), 0.0011, brass, true, 1);
    add(toned(skin(run(15, (i) => run(5, (j) => { const t = i / 14, u = j / 2 - 1; return [-0.0305 - 0.0016 * (1 - u * u), 0.001 + 0.007 * Math.sin(t * 3 - 1) + u * 0.0127 * Math.sin(Math.PI * t ** 0.75) ** 0.8, -0.005 - t * 0.085 - Math.abs(u) * 0.006]; })), false), (c, i, j) => c.multiplyScalar(j === 2 ? 2.4 : i % 2 ? 1.6 : 1.25)), brass);
    wire([[-0.0312, -0.004, 0.012], [-0.0316, -0.0042, -0.002], [-0.032, 0.0015, -0.03]], 0.0011, brass, false, 2, (c) => c.multiplyScalar(2));
    for (const z of [0.022, -0.14]) screw([-0.0295, 0.003, z], brass);
    marks(brass, [-0.0275, 0.003, 0.07], [0, y + 0.041, -0.168], 0.85);
    // barrel, mostly inside the pillow
    add(turned([[0, 0], [0.0255, 0], [0.0275, 0.003], [0.0275, 0.016], [0.0235, 0.02], [0.0235, 0.03], [0.026, 0.033], [0.026, 0.041], [0.019, 0.047]]), brass, [0, 0.008, -0.19]);
    add(turned([[0.0165, 0], [0.0165, 0.378], [0.0145, 0.381], [0.0105, 0.381], [0.0105, 0.35]], 20), steel, [0, 0.008, -0.21]);
    add(new THREE.CircleGeometry(0.0106, 16).rotateY(Math.PI), bore, [0, 0.008, -0.565]);

    // the silencer: a feather pillow pulled over the muzzle and tied at the neck. [z, half width, half height, how flat its seam is]
    const pillow = curve([[-0.243, 0.058, 0.054, 0], [-0.262, 0.05, 0.047, 0], [-0.285, 0.026, 0.026, 0], [-0.306, 0.06, 0.054, 0], [-0.345, 0.104, 0.084, 0.3], [-0.4, 0.124, 0.098, 0.6], [-0.46, 0.127, 0.095, 0.8], [-0.515, 0.126, 0.074, 1], [-0.55, 0.132, 0.042, 1], [-0.572, 0.142, 0.01, 1]], 3).map(([z, w, h, seam]) => run(88, (j) => {
      const a = (j / 88) * TAU, u = -Math.cos(a), end = smoothstep(-z, 0.5, 0.572), k = 1 + 0.15 * bump(z + 0.285, 0.035) * Math.sin(a * 11) + 0.03 * Math.sin(a * 3 + z * 45);
      const thick = h * lerp(Math.abs(Math.sin(a)), Math.max(0, 1 - Math.abs(u) ** 2.5) ** 0.7, seam) * k + 0.02 * end * bump(u, 0.16);
      return [u * w * k, 0.008 + Math.sign(Math.sin(a)) * thick, z - end * 0.028 * (u ** 6 - 0.3)];
    }));
    add(toned(skin(pillow), (c, i, j) => {
      const s = j % 8;
      if (s < 2) c.copy(indigo); else if (s === 4 || s === 6) c.copy(faded);
      c.multiplyScalar(1 - 0.85 * smoothstep(i, 21, 27) * bump(Math.cos((j / 88) * TAU), 0.4)); // scorched round the hole
    }), ticking);
    const piping = [ticking[0], 0x2f5276], seam = (j) => pillow.slice(7).filter((_, i) => i % 3 === 1).map((row) => row[j]);
    cord([...seam(0), ...pillow.at(-1).slice(0, 45).filter((_, j) => j % 4 === 0), ...seam(44).reverse()], 0.0034, piping, false, 2);
    cord(run(45, (i) => { const a = (i / 11) * TAU; return [Math.cos(a) * 0.0295, 0.008 + Math.sin(a) * 0.0295, -0.285 + (i / 11 - 2) * 0.0066]; }), 0.0037, twine, false, 1);
    const knot = [-0.022, 0.034, -0.278];
    for (const loop of [[[-0.052, 0.062, -0.272], [-0.076, 0.056, -0.262], [-0.062, 0.036, -0.262], [-0.024, 0.032, -0.276]], [[-0.012, 0.068, -0.262], [-0.014, 0.086, -0.25], [-0.034, 0.076, -0.252], [-0.026, 0.038, -0.274]], [[-0.05, 0.014, -0.262], [-0.062, -0.014, -0.254]], [[-0.036, 0.012, -0.25], [-0.04, -0.006, -0.226], [-0.052, -0.012, -0.214]]]) cord([knot, ...loop], 0.0033, twine, false, 5);
    add(bead, twine, knot, [0, 0, 0], 0.0068);
    const loose = [fledge([0, 0.008, -0.572], [0.018, 0.018, 0.01], 12, 0.024, white), ...[[-0.75, 0.062, 0], [-0.2, 0.078, 0.004], [0.4, 0.06, 0.002]].map(([roll, long, near]) => soft(part(toned(skin(run(13, (i) => { // a few got out at the corner; they lie broadside to the player
      const t = i / 12, w = 0.016 * Math.sin(Math.PI * (0.06 + 0.94 * t) ** 0.75) ** 0.6;
      return [-1, -0.12, 0, 0.12, 1].map((u) => [-long * t, u * w - 0.018 * t * t, 0.005 * (1 - u * u) + (u ? 0 : 0.0015)]);
    }), false), (c, i, j) => c.multiplyScalar(j === 2 ? 1.1 : i % 2 ? 1 : 0.92)), white[2], [-0.128, 0.008, -0.572 + near], [0, 0, roll])))];

    // quail eggs in a glass vial along the top
    add(turned([[0, -0.03], [0.021, -0.03], [0.0232, -0.027], [0.0248, 0.006]], 20), cork, [0, y, 0.11]);
    cord([[0, y + 0.006, 0.138], [0.004, y + 0.004, 0.15], [0.011, y - 0.013, 0.156], [0, y - 0.025, 0.154], [-0.011, y - 0.013, 0.156], [-0.004, y + 0.004, 0.15]], 0.0022, twine, true);
    mesh(turned([[0.026, 0], [0.032, 0], [0.034, 0.003], [0.032, 0.009], [0.0305, 0.015], [0.0305, 0.27], [0.027, 0.287], [0.015, 0.299], [0, 0.302]], 32), thin, [0, y, 0.11]).renderOrder = 2;
    for (const z of [0.05, -0.1]) {
      add(turned([[0.031, 0], [0.0335, 0.001], [0.0335, 0.013], [0.031, 0.014]]), brass, [0, y, z]);
      add(hull([[z, 0.052, 0.036, 0.022], [z - 0.014, 0.052, 0.036, 0.022]], 8, 16), brass);
      screw([-0.0145, 0.0525, z - 0.007], steel, UP, 0.75);
    }
    add(turned([[0.031, 0], [0.035, 0.001], [0.035, 0.008], [0.0335, 0.01], [0.0335, 0.03], [0.024, 0.042], [0, 0.045]]), brass, [0, y, -0.155]);
    add(limb([[0, y, -0.18, 0.014], [0, y - 0.004, -0.21, 0.013], [0, y - 0.03, -0.225, 0.013], [0, y - 0.065, -0.225, 0.013]], 12), brass);
    const eggs = run(7, (i) => { // lying either way round, the seam of the sphere turned away from the player
      const k = i % 3 ? 1 : -1;
      return mesh(eggShape, quail, [(i % 2 ? 1 : -1) * 0.005, y - 0.0065, -0.122 + i * 0.0345], [k * Math.PI / 2, k * (2.4 + 0.5 * Math.sin(i * 5)), 0], 0.0235);
    });

    // grip, guard, trigger and fore-end
    add(hull(curve([[0, 0.028, -0.024, 0.019], [-0.03, 0.026, -0.024, 0.021], [-0.075, 0.026, -0.028, 0.0225], [-0.11, 0.028, -0.032, 0.023], [-0.12, 0.022, -0.026, 0.019]], 3), 3.2, 24), walnut, [0, -0.03, 0.055], [-1.95, 0, 0]);
    wire([[0, -0.042, -0.055], [0, -0.075, -0.05], [0, -0.088, -0.02], [0, -0.08, 0.012], [0, -0.06, 0.028]], 0.0042, steel);
    wire([[0, -0.04, 0], [0, -0.06, -0.004], [0, -0.074, -0.014]], 0.0036, brass);
    add(hull(curve([[-0.075, -0.03, -0.05, 0.022], [-0.085, -0.026, -0.056, 0.025], [-0.15, -0.018, -0.056, 0.025], [-0.225, -0.01, -0.046, 0.022], [-0.24, -0.012, -0.036, 0.018]], 3), 3.5, 24), walnut);

    const left = arm([-0.03, -0.085, -0.15], [0.62, -0.6, -0.3], fingers([-0.014, -0.056, 0.025, 3.5], [-0.212, 0.022], [-2.2, 0.55]));
    arm([0.035, -0.12, 0.1], [0.5, 0.35, 0.2], [...loose, ...grip([0.026, -0.028, 0.022, 3.2], [0, -0.03, 0.055], [-1.95, 0, 0])]);
    return done({ eggs, left, muzzle: new THREE.Vector3(0, 0.008, -0.61) });
  }

  // Scattershell: two gramophone horns on a heavy stock, with half a dozen eggs strapped to its side.
  function scatter() {
    const { mesh, add, wire, screw, marks, fingers, arm, done } = bench();
    const { brass, horn: spun, steel, silver, walnut, leather, pulp } = finishes([-0.043, 0.018, -0.05, 0.037], [-0.091, 0.018, -0.45], [0.043, 0.018, -0.05, 0.037], [0.091, 0.018, -0.45], [-0.12, 0.004, -0.17, 0.045], [-0.12, 0.004, -0.05], [0, -0.002, 0.04, 0.05], [0, -0.002, -0.05], [-0.03, -0.09, -0.27, 0.04], [-0.08, -0.13, -0.2]);
    // the horns: nine petals each, a seam between them, red inside
    const splay = 0.12, bell = [[0.0355, 0.15], [0.037, 0.21], [0.042, 0.275], [0.053, 0.345], [0.071, 0.405], [0.092, 0.442]], throat = [[0.091, 0.4515], [0.066, 0.412], [0.049, 0.35], [0.037, 0.28], [0.03, 0.2], [0.029, 0.1]];
    const horn = toned(skin([[0.036, 0], [0.0395, 0.002], [0.0395, 0.002], [0.0395, 0.013], [0.0395, 0.013], [0.0355, 0.0165], [0.0355, 0.0165], ...curve(bell, 2), [0.0955, 0.447], [0.095, 0.452], ...throat].map(([r, d]) => run(54, (j) => {
      const a = (j / 54) * TAU, open = clamp((r - 0.037) / 0.055, 0, 1), petal = 1 - Math.abs((j % 6) / 3 - 1) ** 2.4, w = r * (1 + 0.17 * open * (petal - 0.5));
      return [-Math.cos(a) * w, Math.sin(a) * w, -d - 0.026 * open * open * petal];
    }))), (c, i, j) => { if (i > 19) c.copy(oxblood); else if (i > 7 && j % 6 === 0) c.multiplyScalar(0.5); });
    for (const k of [-1, 1]) {
      add(horn, spun, [k * 0.043, 0.018, -0.05], [0, -k * splay, 0]);
      for (const d of [0.055, 0.115, 0.19]) add(ring, steel, [k * (0.043 + d * splay), 0.018, -0.05 - d]);
      add(new THREE.CircleGeometry(0.03, 20).rotateY(Math.PI), bore, [k * 0.067, 0.018, -0.25]);
    }
    add(hull([[-0.03, 0.045, 0.03, 0.01], [-0.066, 0.057, 0.03, 0.01], [-0.29, 0.05, 0.03, 0.014], [-0.295, 0.048, 0.03, 0.013]], 2.8, 24), steel);
    // action: engraved silver, swelling into two humps behind the horns, a brass collar where the wood begins
    const action = curve([[0.09, 0.036, -0.042, 0.036], [0.072, 0.045, -0.052, 0.05], [0.04, 0.05, -0.057, 0.066], [0, 0.05, -0.057, 0.078], [-0.044, 0.05, -0.05, 0.081], [-0.056, 0.048, -0.048, 0.08]], 3);
    const engrave = (points, closed) => wire(points.map(([z, v]) => flank(action, 4.5, z, v)), 0.0009, [silver[0], 0x241d16], closed, 2);
    add(hull(curve(action, 2), 4.5, 72, ([x, y, z]) => [x, y + 0.012 * bump(Math.abs(x) - 0.043, 0.021) * bump(z + 0.022, 0.03) * smoothstep(y, 0.025, 0.045), z]), silver);
    engrave(run(24, (i) => { const [c, s] = outline((i / 24) * TAU, 3); return [0.013 + c * 0.066, s * 0.7]; }), true);
    for (const [z, v, way] of [[0.022, 0.32, 1], [0.022, -0.32, -1], [-0.012, 0.3, -1], [-0.012, -0.3, 1]]) engrave(run(15, (i) => [z + Math.cos(i * 0.72) * (1 - i / 17) * 0.015, v + way * Math.sin(i * 0.72) * (1 - i / 17) * 0.27]));
    marks(brass, flank(action, 4.5, 0.056, 0), [0, 0.058, -0.235], 0.8, 0.42);
    add(hull([[0.103, 0.037, -0.05, 0.0375], [0.1, 0.0405, -0.052, 0.04], [0.088, 0.0425, -0.053, 0.042], [0.084, 0.041, -0.051, 0.0405]], 3.2), brass);
    add(hull(curve([[0.18, 0.025, 0.015, 0.003], [0.174, 0.0268, 0.015, 0.0055], [0.14, 0.0298, 0.015, 0.0068], [0.1, 0.0385, 0.015, 0.008]], 3), 6, 16), silver);
    screw([0, 0.0268, 0.163], brass, [Math.PI / 2 - 0.1, 0, 0], 0.7);
    add(limb([[0, 0.052, -0.02, 0.006], [0, 0.058, 0.02, 0.0068], [0, 0.06, 0.06, 0.006], [0.004, 0.06, 0.09, 0.0075], [0.007, 0.058, 0.108, 0.004]], 10), brass);
    // hammers: two hens, ready to peck
    for (const k of [-1, 1]) {
      const x = k * 0.036;
      add(bead, brass, [x, 0.073, 0.05], [0.25, 0, 0], [0.0135, 0.0145, 0.023]);
      add(limb([[x, 0.076, 0.036, 0.011], [x, 0.09, 0.028, 0.0088], [x, 0.102, 0.026, 0.0078], [x, 0.109, 0.021, 0.004]], 10), brass);
      for (let i = 0; i < 5; i++) add(bead, brass, [x + (i - 2) * 0.0045, 0.092 - Math.abs(i - 2) * 0.003, 0.077], [-0.45, 0, (2 - i) * 0.25], [0.003, 0.018, 0.008]);
      add(limb([[x, 0.103, 0.018, 0.005], [x, 0.1, 0.004, 0.001]], 7, 1), [lamp[0], 0xd8902a]);
      for (let i = 0; i < 3; i++) add(bead, red, [x, 0.1115 + (i === 1 ? 0.003 : 0), 0.019 + i * 0.0075], [0, 0, 0], 0.0056);
      add(bead, red, [x, 0.094, 0.0155], [0, 0, 0], [0.003, 0.0065, 0.0035]);
      for (const s of [-1, 1]) add(bead, bore, [x + s * 0.0072, 0.1045, 0.0215], [0, 0, 0], 0.0019);
      add(turned([[0.017, 0], [0.0172, 0.003], [0.0135, 0.0055], [0.0115, 0.007], [0.0115, 0.014], [0, 0.014]], 20), steel, [x, 0.0465, 0.05], UP);
    }
    // stock, fore-end and triggers
    add(hull(curve([[-0.054, 0.02, -0.054, 0.06], [-0.072, 0.024, -0.062, 0.07], [-0.18, 0.016, -0.064, 0.07], [-0.24, -0.014, -0.062, 0.067], [-0.3, -0.024, -0.056, 0.06], [-0.318, -0.031, -0.048, 0.052]], 3), 3), walnut);
    add(hull(curve([[0.36, 0.022, -0.13, 0.036], [0.28, 0.026, -0.1, 0.037], [0.2, 0.024, -0.068, 0.034], [0.14, 0.028, -0.048, 0.031], [0.1, 0.036, -0.046, 0.034], [0.07, 0.042, -0.046, 0.04]]), 3), walnut);
    add(hull([[0.372, 0.018, -0.126, 0.032], [0.368, 0.022, -0.131, 0.037], [0.358, 0.022, -0.131, 0.037]], 3), brass);
    wire([[0, -0.055, -0.03], [0, -0.09, -0.025], [0, -0.1, 0.01], [0, -0.09, 0.05], [0, -0.055, 0.085]], 0.0045, steel);
    for (const z of [0, 0.028]) wire([[0, -0.05, z + 0.01], [0, -0.07, z + 0.006], [0, -0.085, z - 0.004]], 0.0036, brass);

    // the egg carton: grey pulp, three cups by two, strapped on with leather
    const cup = 0.058, place = [-0.141, 0.014, -0.106], lean = [0, 0.12, 0.95], tray = at(place, 1, lean), eggs = [];
    const pulpRows = run(37, (i) => run(25, (j) => {
      const u = (1 - i / 18) * 1.6, w = (j / 12 - 1) * 1.1, dz = u - clamp(Math.round(u), -1, 1), dx = Math.abs(w) - 0.5;
      const lip = Math.max(Math.abs(u) - 1.52, Math.abs(w) - 1.02, 0);
      return [w * cup, -0.04 * (1 - smoothstep((Math.abs(dx) ** 2.6 + Math.abs(dz) ** 2.6) ** (1 / 2.6), 0.28, 0.49)) + 0.013 * smoothstep(Math.hypot(dx, dz), 0.55, 0.7) - lip * 0.1, u * cup];
    }));
    add(toned(skin(pulpRows, false), (c, i, j) => c.multiplyScalar(lerp(0.42, 1.05, smoothstep(pulpRows[i][j][1], -0.036, 0.008)))), pulp, place, lean);
    for (let c = -1; c < 2; c++) for (const r of [0.5, -0.5]) eggs.push(mesh(laid, brown, new THREE.Vector3(r * cup, -0.001, c * cup).applyMatrix4(tray).toArray(), lean, 0.029));
    for (const u of [-0.5, 0.5]) {
      const on = (w, h) => new THREE.Vector3(w * cup, h, u * cup).applyMatrix4(tray).toArray(), z = on(0, 0)[2] + 0.0095;
      const loop = taut([...[-1, 1].flatMap((k) => [on(k * 1.07, 0.0165), on(k * 1.14, 0.004)]), ...[-1, 1].flatMap((k) => run(24, (i) => [k * (0.037 - z * splay) + Math.cos((i / 24) * TAU) * 0.037, 0.018 + Math.sin((i / 24) * TAU) * 0.037])), ...run(16, (i) => { const [c, s] = outline((i / 16) * TAU, 3); return [c * 0.0708, s * 0.0445 - 0.0195]; })]);
      const [x, y] = loop.find(([x, y]) => x > -0.06 && y > 0);
      add(belt(loop, z, 0.019), leather);
      add(new THREE.TorusGeometry(0.0155, 0.0021, 6, 4).rotateZ(Math.PI / 4).rotateX(Math.PI / 2), brass, [x, y + 0.0048, z - 0.0095], [0, 0, -0.06]);
      wire([[x - 0.012, y + 0.004, z - 0.0095], [x + 0.002, y + 0.0085, z - 0.0095], [x + 0.0125, y + 0.006, z - 0.0095]], 0.0015, brass);
    }

    const left = arm([-0.035, -0.105, -0.235], [0.62, -0.6, -0.3], fingers([-0.016, -0.058, 0.063, 3], [-0.302, 0.023], [-2.3, 0.2]), -0.085);
    arm([0.05, -0.1, 0.17], [0.5, 0.35, 0.2], [...fingers([0.028, -0.05, 0.031, 3], [0.132, 0.022, 3], [3.4, 6.65]), ...fingers([0.031, -0.048, 0.031, 3], [0.147, 0.02, 2, 0.03], [3.6, 0.75])]);
    return done({ eggs, left, muzzle: new THREE.Vector3(0, 0.018, -0.55) });
  }
  const brown = surface({ color: 0xb87444, vertexColors: true, roughness: 0.5 }), cream = surface({ color: 0xecd6b0, vertexColors: true, roughness: 0.5 });

  // Long Layer: a mustard-yellow rifle on chicken legs. Its spyglass ends in a jam jar, gingham and all.
  function layer() {
    const eye = 0.108; // height of the spyglass
    const { mesh, add, cord, wire, screw, marks, fingers, grip, arm, done } = bench();
    const { brass, steel, silver, copper, mustard, walnut, leather, twine, ticking } = finishes([0, eye, 0.12, 0.031], [0, eye, -0.28], [-0.07, 0.034, 0.07, 0.03], [-0.07, 0.034, -0.18], [0, -0.004, 0.2, 0.034], [0, -0.006, -0.4], [0, 0.024, -0.42, 0.018], [0, 0.024, -1], [-0.02, -0.075, -0.32, 0.04], [-0.07, -0.12, -0.26]);
    add(hull(curve([[0.372, 0.03, -0.084, 0.021], [0.362, 0.036, -0.092, 0.026], [0.28, 0.034, -0.078, 0.028], [0.19, 0.026, -0.05, 0.0265], [0.13, 0.033, -0.044, 0.029], [0.09, 0.04, -0.046, 0.032], [-0.1, 0.04, -0.046, 0.033], [-0.16, 0.03, -0.042, 0.031], [-0.4, 0.014, -0.034, 0.026], [-0.43, 0.006, -0.026, 0.02]], 3)), mustard);
    add(hull([[0.385, 0.03, -0.086, 0.022], [0.381, 0.035, -0.092, 0.027], [0.366, 0.035, -0.092, 0.027]]), steel);
    // barrel: a steel pipe with copper bands
    add(turned([[0, 0], [0.027, 0], [0.027, 0.03], [0.0195, 0.045], [0.0165, 0.06], [0.0165, 0.94], [0.0145, 0.942], [0.0105, 0.942], [0.0105, 0.9]], 20), steel, [0, 0.024, -0.13]);
    add(new THREE.CircleGeometry(0.0106, 16).rotateY(Math.PI), bore, [0, 0.024, -1.065]);
    for (const d of [0.34, 0.5, 0.66, 0.82]) add(turned([[0.0165, 0], [0.0205, 0.001], [0.0215, 0.004], [0.0215, 0.018], [0.0205, 0.021], [0.0165, 0.022]], 20), copper, [0, 0.024, -0.13 - d]);
    add(turned([[0.0165, 0], [0.0225, 0.002], [0.0225, 0.012], [0.019, 0.015], [0.019, 0.02], [0.023, 0.023], [0.023, 0.033], [0.019, 0.036], [0.019, 0.041], [0.0235, 0.044], [0.0265, 0.056], [0.021, 0.056], [0.017, 0.045]], 20), copper, [0, 0.024, -1.02]);
    marks(brass, [-0.0285, -0.004, 0.118], [0, 0.048, -0.95], 0.8);
    // spyglass
    add(turned([[0.0205, 0], [0.0265, 0], [0.0285, 0.003], [0.0285, 0.014], [0.0245, 0.018], [0.0215, 0.026], [0.0215, 0.088], [0.0245, 0.091], [0.026, 0.094], [0.026, 0.102], [0.0245, 0.105], [0.0245, 0.176], [0.0275, 0.18], [0.0295, 0.184], [0.0295, 0.196], [0.0275, 0.2], [0.0275, 0.26]]), brass, [0, eye, 0.13]);
    add(turned([[0.0205, 0.003], [0.0205, -0.006], [0.029, -0.006], [0.0308, -0.003], [0.0308, 0.01], [0.0282, 0.013]]), leather, [0, eye, 0.13]);
    add(toned(turned([[0, -0.004], [0.008, -0.0034], [0.0145, -0.0017], [0.0175, 0], [0.0206, 0.002]]), (c, i, j) => c.multiplyScalar(1 + (i === 2 ? 9 : i === 3 ? 4 : 0) * Math.max(0, Math.cos((j / 24) * TAU - 0.9)) ** 3)), [red[0], 0x0c2734], [0, eye, 0.13]);
    add(turned([[0.0245, 0], [0.0262, 0.0015], [0.0262, 0.044], [0.0245, 0.0455]]), leather, [0, eye, 0.021]);
    for (const z of [0.053, -0.052]) {
      const r = z > 0 ? 0.0215 : 0.0295;
      add(turned([[r, 0], [r + 0.0045, 0.0015], [r + 0.0045, 0.0155], [r, 0.017]]), steel, [0, eye, z]);
      add(turned([[0.0165, 0], [0.017, 0.003], [0.0135, 0.0055], [0.0082, 0.0105], [0.0072, 0.018], [0.0095, 0.025], [0.0125, 0.028], [0.0125, 0.031], [0.009, 0.034], [0.009, 0.05 - r / 4]], 20), copper, [0, 0.043, z - 0.0085], UP);
      add(hull([[z + 0.012, 0.0415, 0.03, 0.018], [z + 0.01, 0.0445, 0.03, 0.02], [z - 0.027, 0.0445, 0.03, 0.02], [z - 0.029, 0.0415, 0.03, 0.018]], 5, 20), steel);
      for (const k of [-0.0135, 0.0135]) screw([k, 0.0442, z + 0.0055], brass, UP, 0.6);
      add(toned(turned([[0.004, 0], [0.004, 0.005], [0.0095, 0.0055], [0.0102, 0.007], [0.0102, 0.0125], [0.0086, 0.014], [0, 0.0145]], 20), (c, i, j) => c.multiplyScalar(j % 2 ? 1 : 0.6)), brass, [-r - 0.002, eye - 0.004, z - 0.0085], LEFT);
    }
    // the jam jar and its cloth
    const jar = [[0.036, 0], [0.038, 0.004], [0.0395, 0.007], [0.038, 0.01], [0.0395, 0.014], [0.038, 0.018], [0.037, 0.022], [0.043, 0.032], [0.0475, 0.042], [0.049, 0.052], [0.049, 0.125], [0.046, 0.134], [0.04, 0.137], [0.036, 0.134], [0, 0.131]], level = 0.012;
    mesh(turned(jar, 32), thin, [0, eye, -0.13]).renderOrder = 2;
    // half full of jam: the jar's own shape, a hair smaller and cut off level. Matt, or it mirrors the sky and looks lilac
    const jam = [ticking[0], 0xc21430], fill = [[0, 0.012], ...jar.slice(4, -2), [0, 0.137]].map(([r, d]) => [r * 0.975, -d * 0.98 - 0.001, Math.sqrt(Math.max(0, (r * 0.975) ** 2 - level * level))]);
    add(skin(fill.map(([r, z, w]) => run(32, (j) => { const a = (j / 32) * TAU; return [clamp(-Math.cos(a) * r, -w, w), Math.min(Math.sin(a) * r, level), z]; }))), jam, [0, eye, -0.13]);
    add(skin(fill.map(([, z, w]) => [[-w, level + 0.0004, z], [w, level + 0.0004, z]]), false), jam, [0, eye, -0.13]);
    add(toned(skin(curve([[0.0275, 0.118], [0.04, 0.119], [0.0475, 0.1215], [0.0495, 0.128], [0.0485, 0.137], [0.0505, 0.145], [0.0535, 0.154]], 3).map(([r, d], i) => run(60, (j) => {
      const a = (j / 60) * TAU, hem = smoothstep(i, 11, 18), k = r * (1 + 0.075 * hem * Math.sin(a * 12)); return [-Math.cos(a) * k, eye + Math.sin(a) * k, -d + 0.003 * hem * Math.sin(a * 12)];
    }))), (c, i, j) => c.copy(checks[(i % 4 < 2) + (j % 4 < 2)])), ticking);
    cord(run(24, (i) => { const a = (i / 12) * TAU; return [Math.cos(a) * 0.0505, eye + Math.sin(a) * 0.0505, -0.1355 - i * 0.00022]; }), 0.0026, twine, false, 1);
    // bolt
    add(turned([[0, -0.0215], [0.007, -0.0205], [0.0098, -0.0175], [0.0098, -0.0145], [0.0128, -0.0125], [0.0128, -0.0085], [0.0112, -0.0065], [0.0112, -0.0045], [0.0128, -0.0025], [0.0128, 0.012], [0.0112, 0.014], [0.0112, 0.05], [0, 0.05]], 20), silver, [0, 0.045, 0.125]);
    add(limb([[0.006, 0.047, 0.096, 0.0062], [0.036, 0.052, 0.098, 0.006], [0.062, 0.043, 0.104, 0.0055], [0.08, 0.031, 0.109, 0.005]], 8), silver);
    add(ball, walnut, [0.086, 0.027, 0.111], [0, 0, 0], 0.0145);
    // egg rack: one after another, a ring for each
    const x = -0.071, eggs = run(5, (i) => mesh(laid, cream, [x, 0.036, -0.17 + i * 0.058], [0, i, 0], 0.0345));
    wire([[x - 0.0285, 0.022, 0.07], [x - 0.0285, 0.022, -0.17], [x - 0.021, 0.022, -0.2], [x, 0.022, -0.211], [x + 0.021, 0.022, -0.2], [x + 0.0285, 0.022, -0.17], [x + 0.0285, 0.022, 0.07], [x + 0.021, 0.022, 0.1], [x, 0.022, 0.111], [x - 0.021, 0.022, 0.1]], 0.0027, brass, true);
    for (const { position: { z } } of eggs) {
      wire(run(10, (i) => [x + Math.cos((i / 10) * TAU) * 0.0268, 0.022, z + Math.sin((i / 10) * TAU) * 0.0268]), 0.0022, brass, true);
      wire([[x - 0.0268, 0.022, z], [x - 0.018, 0.003, z], [x, -0.002, z], [x + 0.018, 0.003, z], [x + 0.0268, 0.022, z]], 0.0018, brass);
    }
    for (const z of [0.033, -0.083, -0.141]) { wire([[x + 0.0285, 0.022, z], [x + 0.036, 0.012, z], [-0.032, 0.008, z]], 0.003, brass); screw([-0.032, 0.008, z], brass, LEFT, 0.8); }
    // cheek pad, laced on, with a stitched edge and brass nails
    for (let i = -3; i < 4; i++) add(bead, brass, [i * 0.0078, 0.035 - 0.0011 * (i / 3) ** 4, 0.2075], [0, 0, 0], 0.0029);
    for (const h of [0.0265, 0.0185, 0.0105]) add(bead, brass, [-0.0322, h, 0.2075], [0, 0, 0], 0.0029);
    cord(run(17, (i) => { const [c, s] = outline((i / 16) * Math.PI, 5); return [c * 0.0326, 0.0102 + s * 0.0248, 0.2185]; }), 0.0011, twine, false, 3);
    add(hull(curve([[0.325, 0.036, -0.02, 0.0295], [0.318, 0.042, -0.022, 0.033], [0.2, 0.034, -0.014, 0.032], [0.193, 0.029, -0.012, 0.029]], 3), 5), leather);
    cord(run(9, (i) => [-0.0325 - (i % 2 ? 0 : 0.0015), i % 2 ? -0.034 : -0.008, 0.205 + i * 0.013]), 0.0021, twine, false, 3);
    // bipod: a pair of chicken legs, folded forward and strapped to the pipe
    const shank = [ticking[0], 0xd9861c], claw = [ticking[0], 0x3b2a1e], scales = (c, i) => c.multiplyScalar(i % 2 ? 1 : 0.8);
    add(hull([[-0.436, 0.022, -0.024, 0.017], [-0.439, 0.024, -0.026, 0.019], [-0.46, 0.024, -0.026, 0.019], [-0.463, 0.022, -0.024, 0.017]], 5, 16), steel);
    for (const k of [-1, 1]) {
      const foot = [k * 0.05, -0.026, -0.605];
      add(toned(limb([[k * 0.016, -0.012, -0.45, 0.0095], [k * 0.03, -0.018, -0.52, 0.0085], [k * 0.045, -0.024, -0.585, 0.0075], [...foot, 0.0095]], 8, 6), scales), shank);
      for (const a of [-0.75, 0, 0.75, Math.PI]) {
        const l = a > 3 ? 0.55 : 1, to = (d, h, r) => [foot[0] + Math.sin(a + k * 0.15) * d * l, foot[1] + h, foot[2] - Math.cos(a + k * 0.15) * d * l, r];
        add(toned(limb([to(0, 0, 0.0085), to(0.026, 0.004, 0.0078), to(0.052, 0.001, 0.0068), to(0.074, -0.008, 0.005)], 8), scales), shank);
        add(limb([to(0.07, -0.006, 0.0045), to(0.082, -0.012, 0.0035), to(0.092, -0.022, 0.0008)], 6, 2), claw);
      }
    }
    add(belt(taut([...run(12, (i) => [Math.cos((i / 12) * TAU) * 0.017, 0.024 + Math.sin((i / 12) * TAU) * 0.017]), [-0.047, -0.026], [0.047, -0.026], [-0.05, -0.016], [0.05, -0.016]]), -0.55, 0.014, 0.003), leather);
    // grip, guard and trigger
    add(hull(curve([[0, 0.026, -0.026, 0.02], [-0.04, 0.024, -0.026, 0.022], [-0.1, 0.027, -0.032, 0.024], [-0.115, 0.022, -0.027, 0.02]], 3), 3.2, 24), walnut, [0, -0.035, 0.09], [-1.9, 0, 0]);
    wire([[0, -0.045, -0.035], [0, -0.078, -0.03], [0, -0.09, 0.004], [0, -0.08, 0.04], [0, -0.062, 0.06]], 0.0042, steel);
    wire([[0, -0.044, 0.025], [0, -0.062, 0.022], [0, -0.076, 0.012]], 0.0036, brass);

    const left = arm([-0.03, -0.085, -0.28], [0.62, -0.6, -0.3], fingers([0.018, -0.038, 0.028, 5], [-0.342, 0.022], [-2.2, 0.5]));
    arm([0.035, -0.12, 0.13], [0.5, 0.35, 0.2], [...[-1, 1].map((k) => fledge([k * 0.02, -0.013, -0.468], [0.015, 0.016, 0.03], 40, 0.022, [0x8a5a4a, 0x6b4038, 0xa07a58])), ...grip([0.026, -0.028, 0.022, 3.2], [0, -0.035, 0.09], [-1.9, 0, 0])]);
    return done({ eggs, left, muzzle: new THREE.Vector3(0, 0.024, -1.09) });
  }

  return { blaster: blaster(), hush: hush(), scatter: scatter(), layer: layer() };
}
