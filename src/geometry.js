// Turns a layout into solid parts. The simulator rolls the marble against these
// same triangles, so what gets tested is exactly what gets printed.
//
// Coordinates: x right, y up, z towards the viewer. The front layer's floor,
// which the marble rolls on, is z = 0.
import { textPixels } from './font.js';
import { FRONT, BACK } from './diagram.js';
import { sliderOffset, knobStart, valueIn, KNOB } from './machine.js';

/** Runs `build` and frees every temporary shape the geometry kernel made. */
function scoped(build) {
  const owned = [];
  const keep = (shape) => { owned.push(shape); return shape; };
  try { return build(keep); } finally { for (const s of owned) s.delete(); }
}

const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const circle = (x, y, r, n) => Array.from({ length: n }, (_, i) => [x + r * Math.cos((i / n) * 2 * Math.PI), y + r * Math.sin((i / n) * 2 * Math.PI)]);

function trackPolygons(points, width) {
  const h = width / 2, out = [];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-6) continue;
    const nx = (-(by - ay) / len) * h, ny = ((bx - ax) / len) * h;
    out.push([[ax - nx, ay - ny], [ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny]]);
    // Round off the outside of each bend.
    if (i > 1 && Math.abs((points[i - 2][0] - ax) * (by - ay) - (points[i - 2][1] - ay) * (bx - ax)) > 1e-6) out.push(circle(ax, ay, h, 32));
  }
  return out;
}

const ccw = (poly) => {
  let area = 0;
  poly.forEach(([x, y], i) => { const [nx, ny] = poly[(i + 1) % poly.length]; area += x * ny - nx * y; });
  return area < 0 ? [...poly].reverse() : poly;
};

const ENGRAVE = 0.8, RIB = 1.8;

/**
 * Build every part, in place, sliders in the position they are drawn in. Set
 * `check` to also test that each is one clean solid and that no slider touches
 * anything in either of its positions.
 */
export function buildParts(kernel, plan, variables, { check = false } = {}) {
  const { CrossSection, Manifold } = kernel;
  const { dim, width: W, height: H } = plan, { track, deep: T, mid, back: B, fit, chute, wedge } = dim, h = track / 2;

  return scoped((keep) => {
    const shape = (polygons) => keep(CrossSection.nonZero(polygons.map(ccw)));
    const raise = (flat, z0, z1) => keep(keep(keep(keep(flat.scale([1, -1])).translate([0, H])).extrude(z1 - z0)).translate([0, 0, z0]));
    const solid = (polygons, z0, z1) => raise(shape(polygons), z0, z1);
    const union = (shapes) => (shapes.length === 1 ? shapes[0] : keep(Manifold.union(shapes)));
    const cut = (from, tools) => (tools.length ? keep(from.subtract(union(tools))) : from);

    // Everything a marble or a slider needs, as outlines on each layer.
    const paths = [FRONT, BACK].map((layer) => [
      ...plan.tracks.filter((t) => t.layer === layer).flatMap((t) => trackPolygons(t.points, track)),
      ...plan.bins.map(({ x }) => rect(x - h, plan.binTop, x + h, plan.binTop + dim.bin)),
    ]);
    paths[FRONT].push([[plan.start - h - 6, -1], [plan.start + h + 6, -1], [plan.start + h, dim.funnel], [plan.start - h, dim.funnel]], rect(plan.start - h, 0, plan.start + h, dim.funnel + 0.5));

    const deepSlots = [], sideSlots = [], sideNecks = [], bars = [];
    const bridge = T - 2.5; // the frame passes in front of the depth sliders here
    plan.sliders.forEach((s, k) => {
      const [y0, y1] = s.slot, middle = (s.top + s.bottom) / 2, travel = s.kind === 'depth' ? [-s.pitch, 0] : [-dim.shift, dim.shift];
      const from = s.from + travel[0] - fit, to = s.to + travel[1] + fit, knob = knobStart(s, plan), text = knobText(plan, k, variables);
      const letters = text.rects.length ? [solid(text.rects.map((r) => rect(...r)), text.z - 1, text.z)] : [];
      let body;
      if (s.kind === 'depth') {
        const low = -B + 0.3, high = bridge - 0.3, bottom = s.bottom - s.top - RIB;
        deepSlots.push(rect(-1, y0, W + 1, y1));
        // Side view of the space in a chute, as [y, z] corners below the bar's top.
        const { lead, drop, height } = chute;
        const side = [
          [[-1, T + 1], [-1, -B - 1], [lead - 1, -B - 1], [lead + drop, 0.3], [height + 1, 0.3], [height + 1, T + 1]],
          [[-1, -B - 1], [-1, T + 1], [lead - 1, T + 1], [lead + drop, -mid - 0.3], [height + 1, -mid - 0.3], [height + 1, -B - 1]],
        ];
        // Under each slope, all but a thin plate is hollowed out.
        const plate = RIB * Math.SQRT2, under = [
          [[lead + plate - 1, -B - 1], [bottom, -B - 1], [bottom, -B + bottom - lead - plate]],
          [[lead + plate - 1, T + 1], [bottom, T + 1], [bottom, T - bottom + lead + plate]],
        ];
        const block = (x0, x1, profile) => keep(Manifold.hull(profile.flatMap(([y, z]) => [[x0, H - s.top - y, z], [x1, H - s.top - y, z]])));
        const spaces = s.cells.flatMap(({ x, layer }) => [block(x - h, x + h, side[layer]), block(x - h, x + h, under[layer])]);
        // So is everything between the chutes, from the front.
        const edges = [s.from + dim.stop, ...s.cells.map((c) => c.x).sort((p, q) => p - q).flatMap((x) => [x - h, x + h]), s.to];
        for (let i = 0; i < edges.length; i += 2) {
          if (edges[i + 1] - edges[i] > 2 * RIB + 2) spaces.push(block(edges[i] + RIB, edges[i + 1] - RIB, [[RIB, low + RIB], [bottom, low + RIB], [bottom, T + 1], [RIB, T + 1]]));
        }
        const stops = [rect(s.from, s.top - 1.5, s.from + dim.stop, s.bottom + 1.5), rect(s.to, s.top - 1.5, s.to + dim.stop, s.bottom + 1.5)];
        body = [cut(solid([rect(s.from, s.top, s.to + 1, s.bottom)], low, high), spaces), solid(stops, low, high),
          solid([rect(knob - 1, middle - 7, knob + KNOB, middle + 7)], 0.3, 8)];
      } else {
        const low = -mid + 0.3, high = -0.3;
        sideSlots.push(rect(from, y0, to, y1));
        sideNecks.push(rect(to - 1, middle - 4 - fit, W + 1, middle + 4 + fit));
        const wedgeAt = (x) => [[x - 0.5, s.forkY + wedge.top], [x + 0.5, s.forkY + wedge.top], [x + wedge.half, s.forkY + wedge.bottom], [x - wedge.half, s.forkY + wedge.bottom]];
        body = [solid([rect(s.from, s.top, s.to, s.bottom), rect(s.to - 1, middle - 4, knob + 1, middle + 4)], low, high),
          solid([rect(knob, middle - 7, knob + KNOB, middle + 7)], low, 8),
          ...s.wedges.map((w) => solid([wedgeAt(w.x)], w.layer === FRONT ? high - 0.1 : -B + 0.6, w.layer === FRONT ? T - 0.6 : low + 0.1))];
      }
      bars.push({ name: `slider-${String(k + 1).padStart(2, '0')}-${variables[s.variable].label}`, kind: s.kind, slider: k, shape: union([...body, ...letters]) });
    });

    const holeYs = [5, ...plan.strips, H - 5];
    const holes = (maxY) => holeYs.filter((y) => y < maxY).flatMap((y) => [4, W - 4].map((x) => circle(x, y, 1.7, 20)));
    // Only a thin rib is left beside each track. The rest is hollowed out.
    const hollow = (spaces) => {
      const inside = shape([rect(dim.rail - 1, RIB, W - dim.rail + 1, H - dim.label + 1)]);
      return keep(inside.subtract(keep(shape(spaces).offset(RIB, 'Round', 2, 32))));
    };
    const label = plan.bins.flatMap((_, i) => { const t = binText(plan, i); return t.rects.length ? [solid(t.rects.map((r) => rect(...r)), t.z, T + 1)] : []; });
    const front = cut(solid([rect(0, 0, W, H)], -mid, T), [
      solid(paths[FRONT], 0, T + 1), raise(hollow([...paths[FRONT], ...deepSlots]), 0, T + 1),
      solid(plan.bins.map(({ x }) => rect(x - h, plan.binTop, x + h, plan.binTop + dim.bin)), -mid - 1, 1),
      solid(holes(H), -mid - 1, T + 1), solid(deepSlots, -mid - 1, bridge), solid(plan.sliders.filter((s) => s.kind === 'depth').map((s) => rect(dim.rail - 1, s.slot[0], W - dim.rail + 1, s.slot[1])), 0, T + 1),
      ...(sideSlots.length ? [solid([...sideSlots, ...sideNecks], -mid - 1, 0)] : []), ...label,
    ]);
    const rear = cut(solid([rect(0, 0, W, H)], -B - dim.floor, -mid), [
      solid(paths[BACK], -B, -mid + 1), raise(hollow([...paths[BACK], ...deepSlots]), -B, -mid + 1),
      solid(holes(H), -B - dim.floor - 1, -mid + 1), solid(deepSlots, -B, -mid + 1),
    ]);
    const window = cut(solid([rect(0, 0, W, plan.binTop + 2)], T, T + dim.window), [solid(holes(plan.binTop - 2), T - 1, T + dim.window + 1)]);
    const parts = [
      { name: 'board-front', kind: 'board', layer: FRONT, shape: front },
      { name: 'board-back', kind: 'board', layer: BACK, shape: rear },
      { name: 'window', kind: 'cover', shape: window }, ...bars,
    ];

    const fixed = check ? union([front, rear]) : null;
    return parts.map(({ shape: s, ...part }) => {
      const mesh = s.getMesh(), box = s.boundingBox(), stride = mesh.numProp;
      const vertices = new Float32Array(mesh.numVert * 3);
      for (let i = 0; i < mesh.numVert; i++) for (let a = 0; a < 3; a++) vertices[3 * i + a] = mesh.vertProperties[i * stride + a];
      const result = { ...part, low: box.min[2], vertices, triangles: Uint32Array.from(mesh.triVerts), size: [0, 1, 2].map((i) => box.max[i] - box.min[i]), volume: s.volume() };
      if (check) {
        const pieces = s.decompose();
        pieces.forEach(keep);
        const slider = plan.sliders[part.slider];
        result.problems = [
          ...(s.status() === 'NoError' ? [] : [s.status()]),
          ...(pieces.length === 1 ? [] : [`${pieces.length} separate pieces`]),
          ...(slider ? [0, 1].filter((bit) => {
            const moved = keep(s.translate([sliderOffset(slider, bit, dim), 0, 0]));
            return keep(moved.intersect(fixed)).volume() > 0.01;
          }).map((bit) => `touches a board when set to ${bit}`) : []),
        ];
      }
      return result;
    });
  });
}

const outline = ({ pixels, size }) => pixels.map(([x, y]) => [x - 0.02, y - 0.02, x + size + 0.02, y + size + 0.02]);

/** The letters engraved under a bin, as rectangles, and the height they sit at. */
export function binText(plan, i) {
  const { dim, bins } = plan, near = [bins[i - 1], bins[i + 1]].filter(Boolean).map((b) => Math.abs(b.x - bins[i].x));
  return { rects: outline(textPixels(engravedLabel(bins[i].label), bins[i].x, plan.height - dim.label / 2, Math.min(...near, dim.track * 2) - 2, 1.1)), z: dim.deep - ENGRAVE };
}

/** The raised letters on a slider's knob: its bit, and its value when pushed in. */
export function knobText(plan, k, variables) {
  const s = plan.sliders[k], x = knobStart(s, plan) + KNOB / 2, middle = (s.top + s.bottom) / 2;
  const row = (string, y, pixel) => outline(textPixels(string, x, y, KNOB - 3, pixel));
  return { rects: [...row(variables[s.variable].label, middle - 3.2, 0.8), ...row(`<${valueIn(s)}`, middle + 3.5, 0.7)], z: 8.8 };
}

/** Bins have little room: "c=1 s=0" is engraved as "10". */
export const engravedLabel = (label) => (label.includes('=') ? label.split(' ').map((p) => p.split('=')[1]).join('') : label);
