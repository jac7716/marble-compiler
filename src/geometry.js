// Turns a layout into solid parts. The simulator rolls the marble against these
// same triangles, so what gets tested is exactly what gets printed.
//
// Coordinates: x right, y up, z towards the viewer. The front board's floor,
// which the marble rolls on, is z = 0.
import { textPixels } from './font.js';
import { wedgePolygon, sliderSpan, FIT, KNOB } from './machine.js';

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

export const THICKNESS = { cover: 2.4, bar: 3, engrave: 0.8 };

/**
 * Build every part, in place. Set `check` to also test that each is one clean
 * solid and that no slider touches the boards.
 */
export function buildParts(kernel, plan, variables, { check = false } = {}) {
  const { CrossSection, Manifold } = kernel;
  const { dim, width: W, height: H } = plan, { floor, slot } = dim.board, T = THICKNESS, front = dim.track, h = dim.track / 2;

  return scoped((keep) => {
    const shape = (polygons) => keep(CrossSection.nonZero(polygons.map(ccw)));
    const solid = (polygons, z0, z1) => {
      const flipped = keep(keep(shape(polygons).scale([1, -1])).translate([0, H]));
      return keep(keep(flipped.extrude(z1 - z0)).translate([0, 0, z0]));
    };
    const union = (shapes) => (shapes.length === 1 ? shapes[0] : keep(Manifold.union(shapes)));
    const cut = (from, tools) => (tools.length ? keep(from.subtract(union(tools))) : from);

    // The space a marble moves through, layer by layer, plus the ramps between.
    const funnel = [[plan.start - h - 7, -1], [plan.start + h + 7, -1], [plan.start + h, dim.funnel], [plan.start - h, dim.funnel]];
    const frontPaths = [funnel, ...plan.tracks.flatMap((t) => trackPolygons(t.front, dim.track)), ...plan.bins.map(({ x }) => rect(x - h, plan.binTop - 1, x + h, plan.binTop + dim.bin))];
    const space = [{ low: 0, high: front + 1, shape: solid(frontPaths, 0, front + 1) }];
    for (let j = 1; j < plan.layers; j++) {
      const paths = plan.tracks.filter((t) => t.layer === j).flatMap((t) => trackPolygons(t.back, dim.track));
      if (paths.length) space.push({ low: -dim.behind(j), high: -dim.behind(j) + dim.track, shape: solid(paths, -dim.behind(j), -dim.behind(j) + dim.track) });
    }
    for (const { x, y, depth, way } of plan.ramps) {
      // Side view of the ramp as [y, z] corners. Going back, a sloped roof
      // pushes the marble in; coming forward, it rides a sloped floor.
      const c = dim.setBack, corners = way === 'back'
        ? [[y, front + 1], [y, -depth], [y + c + depth, -depth], [y + c + depth, front - depth], [y + c - 1, front + 1]]
        : [[y - c, -depth], [y - c, front + 1], [y + depth, front + 1], [y + depth, 0], [y, -depth]];
      const points = corners.flatMap(([cy, cz]) => [[x - h, H - cy, cz], [x + h, H - cy, cz]]);
      space.push({ low: -depth, high: front + 1, shape: keep(Manifold.hull(points)) });
    }

    const slots = [], windows = [], bars = [];
    plan.rows.forEach((row, k) => {
      if (!row.switches.length) return;
      const { shift, wedge } = dim, { start: x0, end: x1, neckEnd } = sliderSpan(plan);
      const top = row.forkY + wedge.top - 3, bottom = row.forkY + wedge.bottom + 3, mid = (top + bottom) / 2;
      const back = -floor - slot;
      slots.push(rect(10, top - FIT, W - 10, bottom + FIT), rect(W - 11, mid - 4 - FIT, W + 1, mid + 4 + FIT));
      for (const x of row.switches) windows.push(rect(x - shift - wedge.half - FIT, row.forkY + wedge.top - FIT, x + shift + wedge.half + FIT, row.forkY + wedge.bottom + FIT));
      const v = variables[row.variable], text = knobText(plan, k, variables);
      bars.push({
        name: `slider-${String(k + 1).padStart(2, '0')}-${v.label}`, kind: 'bar', row: k, low: back,
        shape: union([
          solid([rect(x0, top, x1, bottom), rect(x1 - 1, mid - 4, neckEnd + 1, mid + 4)], back, back + T.bar),
          solid([rect(neckEnd, mid - 7.5, neckEnd + KNOB, mid + 7.5)], back, back + 8),
          solid(row.switches.map((x) => wedgePolygon(row, x, 0, dim)), back + T.bar - 0.5, front - 0.6),
          ...(text.rects.length ? [solid(text.rects.map((r) => rect(...r)), text.z - 1.3, text.z)] : []),
        ]),
      });
    });

    const holeYs = [6, ...plan.rows.map((r) => r.forkY - 4), H - 6];
    const holes = (maxY) => holeYs.filter((y) => y < maxY).flatMap((y) => [6, W - 6].map((x) => circle(x, y, 1.7, 20)));
    const boards = Array.from({ length: plan.layers }, (_, j) => {
      const low = j === 0 ? -floor - slot : -dim.behind(j) - floor, high = j === 0 ? front : front - dim.behind(j);
      const tools = [solid(holes(H), low - 1, high + 1), ...space.filter((s) => s.low < high && s.high > low).map((s) => s.shape)];
      if (j === 0) {
        if (slots.length) tools.push(solid(slots, low - 1, low + slot), solid(windows, low + slot - 0.5, 0.5));
        plan.bins.forEach((_, i) => {
          const text = binText(plan, i);
          if (text.rects.length) tools.push(solid(text.rects.map((r) => rect(...r)), text.z, front + 1));
        });
      }
      return { name: `board-${j + 1}`, kind: 'board', layer: j, low, shape: cut(solid([rect(0, 0, W, H)], low, high), tools) };
    });
    const plate = (name, y1, low) => ({ name, kind: 'cover', low, shape: cut(solid([rect(0, 0, W, y1)], low, low + T.cover), [solid(holes(y1 - 4), low - 1, low + T.cover + 1)]) });
    const parts = [...boards, plate('front-window', plan.binTop + 2, front)];
    // Deep machines need no back cover: the next board holds the sliders in.
    if (plan.layers === 1) parts.push(plate('back-cover', H, -floor - slot - T.cover));
    parts.push(...bars);

    return parts.map(({ shape: s, ...part }) => {
      const mesh = s.getMesh(), box = s.boundingBox(), stride = mesh.numProp;
      const vertices = new Float32Array(mesh.numVert * 3);
      for (let i = 0; i < mesh.numVert; i++) for (let a = 0; a < 3; a++) vertices[3 * i + a] = mesh.vertProperties[i * stride + a];
      const result = { ...part, vertices, triangles: Uint32Array.from(mesh.triVerts), size: [0, 1, 2].map((i) => box.max[i] - box.min[i]), volume: s.volume() };
      if (check) {
        const pieces = s.decompose();
        pieces.forEach(keep);
        result.problems = [
          ...(s.status() === 'NoError' ? [] : [s.status()]),
          ...(pieces.length === 1 ? [] : [`${pieces.length} separate pieces`]),
          ...(part.kind === 'bar' ? [-1, 1].filter((side) => {
            const moved = keep(s.translate([side * dim.shift, 0, 0]));
            return keep(moved.intersect(boards[0].shape)).volume() > 0.01;
          }).map((side) => `touches the board when pushed ${side < 0 ? 'in' : 'out'}`) : []),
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
  return { rects: outline(textPixels(engravedLabel(bins[i].label), bins[i].x, plan.height - dim.marginBottom / 2, Math.min(...near, dim.pitch * 1.8) - 2, 1.2)), z: dim.track - THICKNESS.engrave };
}

/** The raised letters on a slider's knob: its bit, and its value when pushed in. */
export function knobText(plan, k, variables) {
  const { dim } = plan, row = plan.rows[k], x = sliderSpan(plan).neckEnd + KNOB / 2, mid = row.forkY + (dim.wedge.top + dim.wedge.bottom) / 2;
  const line = (string, y, pixel) => outline(textPixels(string, x, y, 19, pixel));
  return { rects: [...line(variables[row.variable].label, mid - 3.4, 0.8), ...line(`<${row.flipped ? 0 : 1}`, mid + 3.7, 0.7)], z: -dim.board.floor - dim.board.slot + 8.8 };
}

/** Bins have little room: "c=1 s=0" is engraved as "10". */
export const engravedLabel = (label) => (label.includes('=') ? label.split(' ').map((p) => p.split('=')[1]).join('') : label);
