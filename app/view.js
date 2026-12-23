// The 3D view. It draws the very triangles the marble collides with.
import {
  AmbientLight, Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, GreaterDepth, Group,
  HemisphereLight, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PerspectiveCamera, Quaternion, Raycaster, Scene, SphereGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { pose, knobStart, KNOB, KNOB_FRONT, HANDLE } from '../src/machine.js';
import { deckDepth } from '../src/layout.js';
import { binText, knobText, writerText } from '../src/geometry.js';

// Boards from the frontmost possible layer, -3, to the rearmost, 4.
const BOARDS = ['#7d6fd0', '#5f68cc', '#3f64c8', '#1f5fbf', '#2f7f93', '#338f8a', '#4a9c92', '#64a99c'];
const COLORS = { track: '#dfe9f7', depth: '#f28c1b', side: '#f6cf3a', rod: '#4fb36a', fan: '#b58cf0', cover: '#dfeaf5', text: '#ffffff', knobText: '#3b1f00', hit: '#ffd54a', writer: '#e05a9b' };
// One colour for each marble. The first is the usual one.
const MARBLES = ['#d81b60', '#1e88e5', '#ffb300', '#43a047', '#8e24aa', '#fb6a00', '#00acc1', '#6d4c41', '#c0ca33', '#3949ab', '#ec407a', '#26a69a', '#7e57c2', '#ef5350', '#9e9d24', '#546e7a', '#880e4f', '#0d47a1', '#ff8f00', '#1b5e20', '#ba68c8', '#ffab91', '#80deea', '#3e2723', '#aed581', '#90a4ae'];
const LEAN = (20 * Math.PI) / 180;
const MAX_DOTS = 12000, DOT_GAP = 3;
// Highlighted marbles never look smaller than this, in pixels, however far away they are.
const SEEN = 8, RIM = 2.5;
const DIRECTIONS = { front: [0, 0.05, 1], angle: [0.5, 0.05, 1], back: [-0.5, 0.05, -1] };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Tracks by height, so a point only has to be compared with those beside it. `h` is half the width of a track. */
const BAND = 20;
function inBands(lines, h) {
  const bands = new Map();
  for (const line of lines) for (let b = Math.floor((line[1] - h) / BAND); b <= Math.floor((line[3] + h) / BAND); b++) { if (!bands.has(b)) bands.set(b, []); bands.get(b).push(line); }
  return bands;
}

/** Edges get a line if the faces beside them are at least 30 degrees apart. */
const SHARP = Math.cos(Math.PI / 6);

/** One corner list per triangle, so that every face can have its own colour. */
function faceted({ vertices, triangles }, colorOf) {
  const position = new Float32Array(triangles.length * 3), color = colorOf && new Float32Array(triangles.length * 3);
  triangles.forEach((v, i) => { position[3 * i] = vertices[3 * v]; position[3 * i + 1] = vertices[3 * v + 1]; position[3 * i + 2] = vertices[3 * v + 2]; });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.computeVertexNormals();
  if (colorOf) {
    const n = geometry.attributes.normal.array;
    for (let i = 0; i < position.length; i += 9) {
      const c = colorOf(n[i + 2], (position[i] + position[i + 3] + position[i + 6]) / 3, (position[i + 1] + position[i + 4] + position[i + 7]) / 3);
      for (let k = i; k < i + 9; k += 3) { color[k] = c.r; color[k + 1] = c.g; color[k + 2] = c.b; }
    }
    geometry.setAttribute('color', new BufferAttribute(color, 3));
  }
  return geometry;
}

/** Outlines of a part, leaving out its lettering, which they would clutter. */
function outlines(geometry, { triangles }, keep) {
  // The corners have numbers, so this is far quicker than three's which compares positions.
  const p = geometry.attributes.position.array, n = geometry.attributes.normal.array, count = p.length / 9, first = new Map(), kept = [];
  let most = 0;
  for (const v of triangles) if (v > most) most = v;
  for (let t = 0; t < count; t++) for (let c = 0; c < 3; c++) {
    const i = 3 * t + c, j = 3 * t + ((c + 1) % 3), a = triangles[i], b = triangles[j], key = a < b ? a * (most + 1) + b : b * (most + 1) + a, other = first.get(key);
    if (other === undefined) { first.set(key, t); continue; }
    first.delete(key);
    const u = 9 * t, v = 9 * other;
    if (n[u] * n[v] + n[u + 1] * n[v + 1] + n[u + 2] * n[v + 2] > SHARP) continue;
    if (keep(p[3 * i], p[3 * i + 1], p[3 * i + 2]) || keep(p[3 * j], p[3 * j + 1], p[3 * j + 2])) kept.push(p[3 * i], p[3 * i + 1], p[3 * i + 2], p[3 * j], p[3 * j + 1], p[3 * j + 2]);
  }
  const edges = new BufferGeometry();
  edges.setAttribute('position', new BufferAttribute(Float32Array.from(kept), 3));
  return edges;
}

/** Flat rectangles [x0, y0, x1, y1], with y down, drawn at height z. */
function rectangles(rects, z, height, color) {
  const corners = rects.flatMap(([x0, y0, x1, y1]) => [[x0, y1], [x1, y1], [x1, y0], [x0, y1], [x1, y0], [x0, y0]]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(corners.flatMap(([x, y]) => [x, height - y, z])), 3));
  return new Mesh(geometry, new MeshBasicMaterial({ color }));
}

function marbleTexture(color) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 128 }), c = canvas.getContext('2d');
  c.fillStyle = color; c.fillRect(0, 0, 256, 128);
  c.lineWidth = 15; c.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  for (const shift of [-128, 0, 128, 256]) { c.beginPath(); c.moveTo(shift, 128); c.bezierCurveTo(shift + 90, 90, shift - 20, 40, shift + 70, 0); c.stroke(); }
  return Object.assign(new CanvasTexture(canvas), { colorSpace: SRGBColorSpace });
}

/** Throws if the browser has no WebGL. */
export function createView(container, { onSlider }) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.setAttribute('role', 'img');
  container.append(canvas);

  const scene = new Scene(), root = new Group(), camera = new PerspectiveCamera(32, 1, 5, 60000);
  root.rotation.x = -LEAN;
  const sun = new DirectionalLight('#ffffff', 1.9), fill = new DirectionalLight('#ffffff', 0.9);
  sun.position.set(-0.5, 0.9, 1); fill.position.set(0.7, -0.2, -1);
  scene.add(root, sun, fill, new HemisphereLight('#ffffff', '#9fb2c8', 1), new AmbientLight('#ffffff', 0.35));
  const controls = new OrbitControls(camera, canvas);
  controls.zoomToCursor = true; controls.maxDistance = 60000; controls.minDistance = 60;

  // Highlighted marbles are drawn on top of everything, with a white rim.
  let bold = false;
  function dress({ userData: { solid, ghost, rim } }) {
    ghost.visible = !bold; rim.visible = bold; solid.renderOrder = bold ? 8 : 0;
    Object.assign(solid.material, { transparent: bold, depthTest: !bold, depthWrite: !bold, needsUpdate: true });
  }

  // The marble, and a ghost of it for when a board hides it.
  const sphere = new SphereGeometry(1, 40, 24), marbles = [];
  const marbleAt = (i) => {
    if (!marbles[i]) {
      const color = MARBLES[i % MARBLES.length], ball = new Group(), ghost = new Mesh(sphere, new MeshBasicMaterial({ color, transparent: true, opacity: 0.45, depthFunc: GreaterDepth, depthWrite: false }));
      ghost.renderOrder = 3;
      const rim = new Mesh(sphere, new MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false, depthWrite: false })), solid = new Mesh(sphere, new MeshStandardMaterial({ map: marbleTexture(color), roughness: 0.25 }));
      rim.renderOrder = 7;
      ball.add(solid, ghost, rim);
      Object.assign(ball.userData, { solid, ghost, rim, radius: 1 });
      dress(ball);
      ball.visible = false;
      root.add(ball);
      marbles[i] = ball;
    }
    return marbles[i];
  };
  const dots = new InstancedMesh(new SphereGeometry(1.5, 8, 6), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthTest: false, depthWrite: false }), MAX_DOTS);
  dots.frustumCulled = false; dots.renderOrder = 2;
  // The highlighted trail: a line that is equally thick from any distance, on a wider white one.
  const path = new Float32Array(6 * MAX_DOTS), pathColors = new Float32Array(6 * MAX_DOTS), pathShape = new LineSegmentsGeometry().setPositions(path).setColors(pathColors);
  const ribbons = [new LineMaterial({ color: '#ffffff', linewidth: 7 }), new LineMaterial({ vertexColors: true, linewidth: 4 })].map((material, i) => {
    const line = new LineSegments2(pathShape, Object.assign(material, { transparent: true, depthTest: false, depthWrite: false }));
    line.frustumCulled = false; line.renderOrder = 5 + i; line.visible = false; line.raycast = () => {};
    return line;
  });

  let machine = null, plan = null, parts = [], rods = [], bars = [], hits = [], trail = [], spots = [], dotGap = DOT_GAP, faded = 0, apart = 0, gap = 0, follow = null, turned = false, pending = false, lastFrame = 0;

  // Where a point at depth z goes when the boards are pulled apart.
  const range = () => (machine.plans.length > 1 ? [0, 2 * machine.plans.length - 1] : [plan.low ?? 0, plan.high ?? 1]);
  const pitchOf = () => deckDepth(plan.dim);
  /** `spot` is a place in the simulation of one deck: x, y, z, deck. */
  const place = (target, [x, y, z, deck]) => {
    const [low, high] = machine.plans.length > 1 ? [0, 1] : range(), level = Math.max(low, Math.min(high, (plan.dim.r - z) / plan.dim.back));
    return target.set(x, machine.height - y, z - deck * pitchOf() - gap * (2 * deck + level));
  };

  /** Slide or turn a part to where it should be: `way` 0 is bit 0, 1 is bit 1. */
  function putBar({ group, mover, way, baseZ, y: baseY = 0 }) {
    const p = pose(mover, 0, plan.dim), q = pose(mover, 1, plan.dim), angle = p.angle + way * (q.angle - p.angle), y = plan.height - (mover.axis ?? 0), z = -plan.dim.mid / 2;
    group.rotation.x = angle;
    group.position.set(p.x + way * (q.x - p.x), baseY + y - y * Math.cos(angle) + z * Math.sin(angle), baseZ + z - y * Math.sin(angle) - z * Math.cos(angle));
  }

  const request = () => { if (!pending) { pending = true; requestAnimationFrame(frame); } };
  function frame(now) {
    pending = false;
    const dt = Math.min(0.05, (now - lastFrame) / 1000); lastFrame = now;
    let moving = false;
    for (const b of bars) {
      const left = b.target - b.way;
      if (!left) continue;
      if (calm.matches || Math.abs(left) < 0.003) b.way = b.target;
      else { b.way += left * (1 - Math.exp(-dt * 18)); moving = true; }
      putBar(b);
    }
    if (follow && spots.length) {
      // The middle of all marbles that are still going.
      const box = new Box3().setFromPoints((follow.going?.length ? follow.going : spots.map((_, i) => i)).map((i) => place(new Vector3(), spots[i])));
      const goal = root.localToWorld(box.getCenter(new Vector3())), ease = 1 - Math.exp(-dt * 9);
      const offset = camera.position.clone().sub(controls.target);
      if (follow.zoom > 0) { follow.zoom -= dt; offset.setLength(offset.length() + (follow.distance - offset.length()) * ease); }
      controls.target.lerp(goal, ease);
      camera.position.copy(controls.target).add(offset);
    }
    controls.update();
    sizeMarbles();
    renderer.render(scene, camera);
    if (moving) request();
  }
  controls.addEventListener('change', request);
  controls.addEventListener('start', () => { turned = true; });

  /** Highlighted marbles grow when they are far away, so they can still be seen. */
  function sizeMarbles() {
    const ahead = camera.getWorldDirection(new Vector3()), pixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (container.clientHeight || 1);
    for (const ball of marbles) if (ball?.visible) {
      const { radius, rim } = ball.userData, scale = pixel * Math.max(1, root.localToWorld(ball.position.clone()).sub(camera.position).dot(ahead)), size = bold ? Math.max(radius, SEEN * scale) : radius;
      ball.scale.setScalar(size); rim.scale.setScalar(1 + (RIM * scale) / size);
    }
  }

  /** Move the camera so the whole machine is in view, from a named direction. */
  function look(direction = 'angle') {
    if (!plan) return;
    follow = null; turned = false;
    const { dim, pitch } = plan, { width, height } = machine, left = -pitch - dim.stop, right = width + pitch + dim.stop + KNOB;
    root.updateMatrixWorld();
    const [low, high] = range(), back = (machine.plans.length > 1 ? -(machine.plans.length - 1) * pitchOf() - dim.back - high * gap : -high * (dim.back + gap)) - 2 * dim.floor - gap * 0.6, front = -low * (dim.back + gap) + dim.deep + dim.window + gap * 0.6;
    const corners = [left, right].flatMap((x) => [0, height].flatMap((y) => [back, front].map((z) => root.localToWorld(new Vector3(x, y, z)))));
    const center = root.localToWorld(new Vector3((left + right) / 2, height / 2, (back + front) / 2));
    const out = new Vector3(...DIRECTIONS[direction]).normalize(), side = new Vector3(0, 1, 0).cross(out).normalize(), up = out.clone().cross(side);
    const tall = Math.tan((camera.fov * Math.PI) / 360) * 0.95, wide = tall * camera.aspect;
    const distance = Math.max(...corners.map((c) => { c.sub(center); return c.dot(out) + Math.max(Math.abs(c.dot(side)) / wide, Math.abs(c.dot(up)) / tall); }));
    controls.target.copy(center);
    camera.position.copy(center).addScaledVector(out, distance);
    camera.near = Math.max(2, distance / 500); camera.far = distance * 4 + 20000;
    camera.updateProjectionMatrix();
    request();
  }

  function dispose(object) {
    object.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    root.remove(object);
  }

  function setMachine(next) {
    parts.forEach((p) => dispose(p.group));
    machine = next; ({ plan } = machine);
    const { dim } = plan, track = new Color(COLORS.track), h = dim.track / 2;
    // Is a point on the floor of a track, rather than in a hollow beside one?
    const lines = (plan, layer) => [
      ...plan.tracks.filter((t) => t.layer === layer).flatMap(({ points }) => points.slice(1).map((p, i) => [...points[i], ...p])),
      ...(plan.trays ? plan.runs.filter((r) => r.layer === layer).map((r) => [r.x, r.y0, r.x, r.y1]) : plan.bins.map((b) => [b.x, plan.binTop, b.x, plan.height - dim.label])), ...plan.starts.map((x) => [x, 0, x, plan.funnel]),
    ];
    const onTrack = (bands, x, y) => (bands.get(Math.floor(y / BAND)) ?? []).some(([ax, ay, bx, by]) => {
      if (y < ay - h || y > by + h) return false;
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - ax - t * dx, y - ay - t * dy) < h + 0.1;
    });
    parts = machine.parts.map((part) => {
      const plan = machine.plans[part.deck], group = new Group(), slider = plan.sliders[part.slider];
      let pivot = null, material, geometry, edges, keep = () => true;
      if (part.kind === 'board') {
        const base = new Color(BOARDS[(part.layer + 3 + 2 * part.deck) % BOARDS.length]), list = inBands(lines(plan, part.layer), h), z0 = -part.layer * dim.back, foot = plan.trays ? plan.height - plan.trays[part.layer - plan.low].end : part.layer ? -100 : 0;
        geometry = faceted(part, (nz, x, y) => (nz > 0.3 && onTrack(list, x, plan.height - y) ? track : base));
        material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }); edges = '#0c2a55';
        keep = (x, y, z) => z < z0 || y - foot < 1 || y - foot > dim.label - 1;
      } else if (slider) {
        const knob = part.handle ? 0 : plan.stacked ? Infinity : knobStart(slider, plan) + 0.1;
        geometry = faceted(part); material = new MeshStandardMaterial({ color: COLORS[part.kind], roughness: 0.6 }); edges = '#7a3f00';
        const level = slider.kind === 'rod' ? 5.51 - dim.mid / 2 : KNOB_FRONT + (part.handle ? HANDLE - part.deck * pitchOf() : 0) + 0.01 + (slider.z ?? 0);
        keep = (x, y, z) => x < knob || (z < level && (slider.kind !== 'rod' || Math.abs(plan.height - y - slider.axis) < 5.51));
      } else if (part.kind === 'writer') {
        geometry = faceted(part); material = new MeshStandardMaterial({ color: COLORS.writer, roughness: 0.6 }); edges = '#6d1440';
        // Turns about the middle of the rod.
        const { axis } = plan.writers[part.writer], home = [0, axis - plan.height, dim.mid / 2];
        geometry.translate(...home);
        pivot = new Group(); pivot.position.set(...home.map((v) => -v));
        for (const { rects, z, angle } of writerText(plan, part.writer)) {
          const face = new Group(), text = rectangles(rects, z + 0.04, plan.height, COLORS.text);
          text.position.set(...home); face.rotation.x = angle; face.add(text); pivot.add(face);
        }
      } else {
        geometry = faceted(part); material = new MeshStandardMaterial({ color: COLORS.cover, transparent: true, opacity: 0.16, roughness: 0.2, depthWrite: false }); edges = '#7f93a8';
      }
      const mesh = new Mesh(geometry, material);
      if (part.kind === 'cover') mesh.renderOrder = 4;
      (pivot ?? group).add(mesh, new LineSegments(outlines(geometry, part, keep), new LineBasicMaterial({ color: edges, transparent: true, opacity: 0.45 })));
      if (pivot) group.add(pivot);
      root.add(group);
      return { ...part, group, mesh, pivot };
    });
    rods = parts.filter((p) => p.kind === 'writer');
    bars = parts.filter((p) => p.slider !== undefined).map((p) => {
      const plan = machine.plans[p.deck], mover = plan.sliders[p.slider];
      p.mesh.userData.variable = mover.variable;
      if (!plan.stacked || p.handle) for (const { rects, z: local, angle } of knobText(plan, p.slider, machine.variables)) {
        const z = local - (p.handle ? p.deck * pitchOf() : 0);
        const face = new Group();
        face.add(rectangles(rects, z + 0.04, plan.height, COLORS.knobText));
        if (angle) putBar({ group: face, mover, way: angle / (pose(mover, 1, dim).angle || 1), baseZ: 0 });
        p.group.add(face);
      }
      return Object.assign(p, { target: 0, way: 0, baseZ: 0, mover });
    });
    // The board an answer is on, which is the lowest one of its layer.
    const boardOf = (deck, layer) => parts.filter((p) => p.kind === 'board' && p.deck === deck && p.layer === layer).at(-1).group;
    hits = machine.plans.map((plan, deck) => plan.bins.map((bin, i) => {
      const text = binText(plan, i);
      if (text.rects.length) boardOf(deck, bin.layer ?? 0).add(rectangles(text.rects, text.z + 0.1, plan.height, COLORS.text));
      const hit = rectangles([[bin.x - h, bin.top ?? plan.binTop, bin.x + h, (bin.top ?? plan.binTop) + dim.bin]], 0.1 + (bin.z ?? -dim.back), plan.height, COLORS.hit);
      hit.visible = false;
      boardOf(deck, bin.layer ?? 1).add(hit);
      return hit;
    }));
    root.add(dots, ...ribbons);
    // Thinner trails if there are many of them.
    const many = machine.marbles.length > 8;
    ribbons[0].material.linewidth = many ? 4.5 : 7; ribbons[1].material.linewidth = many ? 2.5 : 4;
    // Spread the dots out if all the marbles together have a long way to go.
    dotGap = Math.max(DOT_GAP, (1.5 * machine.marbles.length * machine.height) / MAX_DOTS);
    canvas.setAttribute('aria-label', `3D marble machine with ${range()[1] - range()[0] + 1} layers of tracks, ${machine.marbles.length} marble${machine.marbles.length > 1 ? 's' : ''} and ${machine.plans.reduce((n, p) => n + p.bins.length, 0)} bins`);
    clear(); pullApart(apart); fade(faded); look();
  }

  function setBits(bits, jump = false) {
    for (const b of bars) {
      b.target = bits[b.mover.variable] ? 1 : 0;
      if (jump) { b.way = b.target; putBar(b); }
    }
    request();
  }

  function clear() {
    spots = []; trail = []; dots.count = 0; pathShape.instanceCount = 0; follow = null;
    marbles.forEach((m) => { m.visible = false; });
    hits.flat().forEach((h) => { h.visible = false; });
    request();
  }

  const at = new Vector3(), matrix = new Matrix4();
  /** Put a dot in its place, and the line to it from the one before. */
  const putDot = (i) => {
    place(at, trail[i]); dots.setMatrixAt(i, matrix.makeTranslation(at)); at.toArray(path, 6 * i + 3);
    place(at, trail[i].from ?? trail[i]).toArray(path, 6 * i);
  };
  const drawTrail = () => {
    dots.count = pathShape.instanceCount = trail.length;
    dots.instanceMatrix.needsUpdate = true; pathShape.attributes.instanceStart.data.needsUpdate = true;
  };

  /** Show the marbles and rods where the simulation has them. */
  function showMarbles(runs) {
    runs.forEach((m, i) => showMarble(m, i));
    if (follow) { const going = runs.flatMap((m, i) => (m.done ? [] : [i])); if (going.length) follow.going = going; }
    request();
  }

  const dotColor = new Color();
  function showMarble(m, i) {
    const { deck } = machine.marbles[i], last = spots[i]?.dot, marble = marbleAt(i), spot = [m.x, m.y, m.z, deck];
    spot.dot = last; spots[i] = spot;
    for (const b of m.rods) for (const p of rods) if (p.writer === b.writer) p.pivot.rotation.x = b.angle;
    if (trail.length < MAX_DOTS && (!last || Math.hypot(last[0] - m.x, last[1] - m.y, last[2] - m.z) > dotGap)) {
      spot.dot = spot; spot.from = last;
      trail.push(spot); putDot(trail.length - 1);
      dots.setColorAt(trail.length - 1, dotColor.set(MARBLES[i % MARBLES.length]));
      for (const k of [0, 3]) dotColor.toArray(pathColors, 6 * (trail.length - 1) + k);
      drawTrail(); dots.instanceColor.needsUpdate = true; pathShape.attributes.instanceColorStart.data.needsUpdate = true;
    }
    marble.visible = true;
    place(marble.position, spot);
    marble.userData.radius = m.radius;
    // The simulation's y points down, which mirrors the direction of spin.
    marble.quaternion.copy(new Quaternion(-m.turn[0], m.turn[1], -m.turn[2], m.turn[3]).normalize());
  }

  /** 0 is assembled, 1 is fully apart. */
  function pullApart(amount) {
    apart = amount;
    if (!plan) return;
    // Far enough to look in between the boards. The square leaves room for small steps at the start.
    gap = (amount ** 2 * Math.max(110, Math.min(700, plan.width * 1.5)) * 4) / (range()[1] - range()[0] + 1) ** 0.6;
    for (const p of parts) {
      // Handles stay with the deck in the middle.
      const level = p.handle ? range()[1] / 2 : 2 * p.deck + (p.mover || p.kind === 'writer' ? 0.5 : p.layer ?? 0);
      if (p.mover) { p.baseZ = p.z - gap * level; putBar(p); } else p.group.position.set(0, p.y, p.z - gap * level + (p.kind === 'cover' ? (p.back ? -0.6 : 0.6) * gap : 0));
    }
    trail.forEach((_, i) => putDot(i));
    drawTrail();
    spots.forEach((s, i) => place(marbles[i].position, s));
    request();
  }

  /** Draw the marbles and their trails on top of everything, and large enough to see from far away. */
  function highlightMarbles(on) {
    bold = on;
    marbles.forEach(dress);
    dots.visible = !on; for (const line of ribbons) line.visible = on;
    request();
  }

  /** 0 is solid. At 1 little more than the outlines is left; the more layers there are, the fainter each one gets. */
  function fade(amount) {
    faded = amount;
    if (!plan) return;
    const layers = range()[1] - range()[0] + 1, board = (Math.max(0.03, 1 - 0.6 ** (1 / layers)) / 10) ** amount, rest = Math.sqrt(board), edge = rest / Math.max(1, layers / 6) ** amount, glass = amount > 0, lit = new Set(hits.flat());
    for (const p of parts) if (p.kind !== 'cover') p.group.traverse((o) => {
      if (!o.material || lit.has(o)) return;
      const { material } = o;
      material.userData.solid ??= material.opacity;
      material.opacity = material.userData.solid * (o.isLineSegments ? edge : o === p.mesh && p.kind === 'board' ? board : rest);
      if (o.isLineSegments) return;
      if (material.transparent !== glass) Object.assign(material, { transparent: glass, depthWrite: !glass, needsUpdate: true });
    });
    request();
  }

  // A click on a slider or rod flips it; a drag turns the machine.
  const ray = new Raycaster(), pointer = new Vector2();
  const sliderAt = (event) => {
    const box = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    ray.setFromCamera(pointer, camera);
    const [first] = ray.intersectObjects(parts.filter((p) => p.kind !== 'cover' && !(faded && p.kind === 'board')).map((p) => p.mesh), false);
    return first?.object.userData.variable;
  };
  let pressed = null;
  canvas.addEventListener('pointerdown', (e) => { pressed = e.isPrimary ? [e.clientX, e.clientY] : null; });
  canvas.addEventListener('pointerup', (e) => {
    if (!pressed || Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) > 5) { pressed = null; return; }
    pressed = null;
    const variable = sliderAt(e);
    if (variable !== undefined) onSlider(variable);
  });
  canvas.addEventListener('pointermove', (e) => { if (!e.buttons) canvas.style.cursor = sliderAt(e) === undefined ? 'grab' : 'pointer'; });

  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = container;
    if (!w || !h) return;
    renderer.setSize(w, h);
    const changed = Math.abs(camera.aspect - w / h) > 0.01;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    // Someone who has turned or zoomed the machine keeps that view.
    if (changed && plan && !follow && !turned) look();
    // Draw at once: a new size empties the canvas, which would flicker.
    controls.update(); sizeMarbles(); renderer.render(scene, camera);
  }).observe(container);

  return {
    setMachine, setBits, clear, showMarbles, pullApart, fade, highlightMarbles, look, colorOf: (i) => MARBLES[i % MARBLES.length],
    highlight: (deck, i) => { hits[deck][i].visible = true; request(); },
    follow: () => {
      const xs = machine.plans.flatMap((p) => p.starts), across = Math.max(...xs) - Math.min(...xs);
      follow = { distance: 57 * plan.dim.d + 2.2 * across, zoom: 1.2 }; follow.distance = Math.min(follow.distance, camera.position.distanceTo(controls.target)); request(); },
  };
}
