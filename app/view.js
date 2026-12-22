// The 3D view. It draws the very triangles the marble collides with.
import {
  AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, EdgesGeometry, GreaterDepth, Group,
  HemisphereLight, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PerspectiveCamera, Quaternion, Raycaster, Scene, SphereGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { pose, knobStart, KNOB } from '../src/machine.js';
import { BACK } from '../src/diagram.js';
import { binText, knobText } from '../src/geometry.js';

const COLORS = { boards: ['#1f5fbf', '#2f7f93'], track: '#dfe9f7', depth: '#f28c1b', side: '#f6cf3a', rod: '#4fb36a', cover: '#dfeaf5', text: '#ffffff', knobText: '#3b1f00', hit: '#ffd54a', marble: '#d81b60' };
const LEAN = (20 * Math.PI) / 180;
const MAX_DOTS = 4000, DOT_GAP = 3;
const DIRECTIONS = { front: [0, 0.05, 1], angle: [0.5, 0.05, 1], back: [-0.5, 0.05, -1] };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** One corner list per triangle, so that every face can have its own colour. */
function faceted({ vertices, triangles }, colorOf) {
  const position = new Float32Array(triangles.length * 3), color = colorOf && new Float32Array(triangles.length * 3);
  triangles.forEach((v, i) => position.set(vertices.subarray(3 * v, 3 * v + 3), 3 * i));
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.computeVertexNormals();
  if (colorOf) {
    const n = geometry.attributes.normal.array;
    for (let i = 0; i < position.length; i += 9) {
      const c = colorOf(n[i + 2], (position[i] + position[i + 3] + position[i + 6]) / 3, (position[i + 1] + position[i + 4] + position[i + 7]) / 3);
      for (let k = 0; k < 9; k += 3) color.set([c.r, c.g, c.b], i + k);
    }
    geometry.setAttribute('color', new BufferAttribute(color, 3));
  }
  return geometry;
}

/** Outlines of a part, leaving out its lettering, which they would clutter. */
function outlines(geometry, keep) {
  const edges = new EdgesGeometry(geometry, 30), p = edges.attributes.position.array, kept = [];
  for (let i = 0; i < p.length; i += 6) if (keep(p[i], p[i + 1], p[i + 2]) || keep(p[i + 3], p[i + 4], p[i + 5])) kept.push(...p.subarray(i, i + 6));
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

function marbleTexture() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 128 }), c = canvas.getContext('2d');
  c.fillStyle = COLORS.marble; c.fillRect(0, 0, 256, 128);
  c.lineWidth = 15; c.strokeStyle = '#ffd3e2';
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
  controls.zoomToCursor = true; controls.maxDistance = 30000; controls.minDistance = 60;

  // The marble, and a ghost of it for when a board hides it.
  const sphere = new SphereGeometry(1, 40, 24), map = marbleTexture();
  const marble = new Group(), ghost = new Mesh(sphere, new MeshBasicMaterial({ color: COLORS.marble, transparent: true, opacity: 0.45, depthFunc: GreaterDepth, depthWrite: false }));
  ghost.renderOrder = 3;
  marble.add(new Mesh(sphere, new MeshStandardMaterial({ map, roughness: 0.25 })), ghost);
  const dots = new InstancedMesh(new SphereGeometry(1.5, 8, 6), new MeshBasicMaterial({ color: COLORS.marble, transparent: true, opacity: 0.75, depthTest: false, depthWrite: false }), MAX_DOTS);
  dots.frustumCulled = false; dots.renderOrder = 2;

  let plan = null, parts = [], bars = [], hits = [], trail = [], spot = null, apart = 0, gap = 0, follow = null, pending = false, lastFrame = 0;

  // Where a point at depth z goes when the boards are pulled apart.
  const spread = (z) => -gap * Math.max(0, Math.min(1, (plan.dim.r - z) / plan.dim.back));
  const place = (target, [x, y, z]) => target.set(x, plan.height - y, z + spread(z));

  /** Slide or turn a part to where it should be: `way` 0 is bit 0, 1 is bit 1. */
  function putBar({ group, mover, way, baseZ }) {
    const p = pose(mover, 0, plan.dim), q = pose(mover, 1, plan.dim), angle = p.angle + way * (q.angle - p.angle), y = plan.height - (mover.axis ?? 0), z = -plan.dim.mid / 2;
    group.rotation.x = angle;
    group.position.set(p.x + way * (q.x - p.x), y - y * Math.cos(angle) + z * Math.sin(angle), baseZ + z - y * Math.sin(angle) - z * Math.cos(angle));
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
    if (follow && spot) {
      const goal = root.localToWorld(place(new Vector3(), spot)), ease = 1 - Math.exp(-dt * 9);
      const offset = camera.position.clone().sub(controls.target);
      if (follow.zoom > 0) { follow.zoom -= dt; offset.setLength(offset.length() + (follow.distance - offset.length()) * ease); }
      controls.target.lerp(goal, ease);
      camera.position.copy(controls.target).add(offset);
    }
    controls.update();
    renderer.render(scene, camera);
    if (moving) request();
  }
  controls.addEventListener('change', request);

  /** Move the camera so the whole machine is in view, from a named direction. */
  function look(direction = 'angle') {
    if (!plan) return;
    follow = null;
    const { width, height, dim, pitch } = plan, left = -pitch - dim.stop, right = width + pitch + dim.stop + KNOB;
    root.updateMatrixWorld();
    const back = -dim.back - dim.floor - gap, front = dim.deep + dim.window + gap * 0.6;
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

  function setMachine(machine) {
    parts.forEach((p) => dispose(p.group));
    ({ plan } = machine);
    const { dim } = plan, track = new Color(COLORS.track), h = dim.track / 2;
    // Is a point on the floor of a track, rather than in a hollow beside one?
    const lines = [0, 1].map((layer) => [
      ...plan.tracks.filter((t) => t.layer === layer).flatMap(({ points }) => points.slice(1).map((p, i) => [...points[i], ...p])),
      ...plan.bins.map((b) => [b.x, plan.binTop, b.x, plan.height - dim.label]), [plan.start, 0, plan.start, dim.funnel],
    ]);
    const onTrack = (layer, x, y) => lines[layer].some(([ax, ay, bx, by]) => {
      if (y < ay - h || y > by + h) return false;
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - ax - t * dx, y - ay - t * dy) < h + 0.1;
    });
    parts = machine.parts.map((part) => {
      const group = new Group(), slider = plan.sliders[part.slider];
      let material, geometry, edges, keep = () => true;
      if (part.kind === 'board') {
        const base = new Color(COLORS.boards[part.layer]);
        geometry = faceted(part, (nz, x, y) => (nz > 0.3 && onTrack(part.layer, x, plan.height - y) ? track : base));
        material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }); edges = '#0c2a55';
        if (part.layer !== BACK) keep = (x, y, z) => z < 0 || y < 1 || y > dim.label - 1;
      } else if (slider) {
        const knob = knobStart(slider, plan) + 0.1;
        geometry = faceted(part); material = new MeshStandardMaterial({ color: COLORS[part.kind], roughness: 0.6 }); edges = '#7a3f00';
        const level = slider.kind === 'rod' ? 5.51 - dim.mid / 2 : 8.01;
        keep = (x, y, z) => x < knob || (z < level && (slider.kind !== 'rod' || Math.abs(plan.height - y - slider.axis) < 5.51));
      } else {
        geometry = faceted(part); material = new MeshStandardMaterial({ color: COLORS.cover, transparent: true, opacity: 0.16, roughness: 0.2, depthWrite: false }); edges = '#7f93a8';
      }
      const mesh = new Mesh(geometry, material);
      if (part.kind === 'cover') mesh.renderOrder = 4;
      group.add(mesh, new LineSegments(outlines(geometry, keep), new LineBasicMaterial({ color: edges, transparent: true, opacity: 0.45 })));
      root.add(group);
      return { ...part, group, mesh };
    });
    bars = parts.filter((p) => p.slider !== undefined).map((p) => {
      const mover = plan.sliders[p.slider];
      p.mesh.userData.variable = mover.variable;
      for (const { rects, z, angle } of knobText(plan, p.slider, machine.variables)) {
        const face = new Group();
        face.add(rectangles(rects, z + 0.04, plan.height, COLORS.knobText));
        if (angle) putBar({ group: face, mover, way: angle / (pose(mover, 1, dim).angle || 1), baseZ: 0 });
        p.group.add(face);
      }
      return Object.assign(p, { target: 0, way: 0, baseZ: 0, mover });
    });
    const [front, rear] = [0, BACK].map((layer) => parts.find((p) => p.layer === layer).group);
    hits = plan.bins.map((bin, i) => {
      const text = binText(plan, i);
      if (text.rects.length) front.add(rectangles(text.rects, text.z + 0.1, plan.height, COLORS.text));
      const hit = rectangles([[bin.x - h, plan.binTop, bin.x + h, plan.binTop + dim.bin]], 0.1 - dim.back, plan.height, COLORS.hit);
      hit.visible = false;
      rear.add(hit);
      return hit;
    });
    root.add(marble, dots);
    canvas.setAttribute('aria-label', `3D marble machine with two layers of tracks, ${bars.length} sliders and rods, and ${plan.bins.length} bins`);
    clear(); pullApart(apart); look();
  }

  function setBits(bits, jump = false) {
    for (const b of bars) {
      b.target = bits[b.mover.variable] ? 1 : 0;
      if (jump) { b.way = b.target; putBar(b); }
    }
    request();
  }

  function clear() {
    spot = null; trail = []; dots.count = 0; follow = null; marble.visible = false;
    hits.forEach((h) => { h.visible = false; });
    request();
  }

  const at = new Vector3(), matrix = new Matrix4();
  const putDot = (i) => { place(at, trail[i]); dots.setMatrixAt(i, matrix.makeTranslation(at)); };

  /** Show the marble where the simulation has it. */
  function showMarble(m) {
    spot = [m.x, m.y, m.z];
    const last = trail.at(-1);
    if (trail.length < MAX_DOTS && (!last || Math.hypot(last[0] - m.x, last[1] - m.y, last[2] - m.z) > DOT_GAP)) {
      trail.push(spot); putDot(trail.length - 1);
      dots.count = trail.length; dots.instanceMatrix.needsUpdate = true;
    }
    marble.visible = true;
    place(marble.position, spot);
    marble.scale.setScalar(m.radius);
    // The simulation's y points down, which mirrors the direction of spin.
    marble.quaternion.copy(new Quaternion(-m.turn[0], m.turn[1], -m.turn[2], m.turn[3]).normalize());
    request();
  }

  /** 0 is assembled, 1 is fully apart. */
  function pullApart(amount) {
    apart = amount;
    if (!plan) return;
    // Far enough that each board can be seen past the one in front of it.
    gap = amount * Math.max(110, Math.min(700, plan.width * 1.5));
    for (const p of parts) {
      if (p.mover) { p.baseZ = -gap * 0.5; putBar(p); } else p.group.position.z = p.layer === BACK ? -gap : p.kind === 'cover' ? gap * 0.6 : 0;
    }
    trail.forEach((_, i) => putDot(i));
    dots.instanceMatrix.needsUpdate = true;
    if (spot) place(marble.position, spot);
    request();
  }

  // A click on a slider or rod flips it; a drag turns the machine.
  const ray = new Raycaster(), pointer = new Vector2();
  const sliderAt = (event) => {
    const box = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    ray.setFromCamera(pointer, camera);
    const [first] = ray.intersectObjects(parts.filter((p) => p.kind !== 'cover').map((p) => p.mesh), false);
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
    if (changed && plan && !follow) look(); else request();
  }).observe(container);

  return {
    setMachine, setBits, clear, showMarble, pullApart, look,
    highlight: (i) => { hits[i].visible = true; request(); },
    follow: () => { follow = { distance: 30 * plan.dim.d * 1.9, zoom: 1.2 }; follow.distance = Math.min(follow.distance, camera.position.distanceTo(controls.target)); request(); },
  };
}
