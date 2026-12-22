// Turns a layout into shapes. The simulator and the printable parts are both
// made from `channelRegion` and `wedgePolygon`, so what gets tested is what
// gets printed.
import { textPixels } from './font.js';
import { wedgePolygon, sliderSpan, FIT, KNOB } from './machine.js';

/** Runs `build` and frees every temporary shape the geometry kernel made. */
function scoped(build) {
  const owned = [];
  const keep = (shape) => { owned.push(shape); return shape; };
  try { return build(keep); } finally { for (const s of owned) s.delete(); }
}

const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function trackPolygons({ points }, width) {
  const h = width / 2, out = [];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-6) continue;
    const nx = (-(by - ay) / len) * h, ny = ((bx - ax) / len) * h;
    out.push([[ax - nx, ay - ny], [ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny]]);
  }
  // Round off the outside of each bend.
  for (const [x, y] of points.slice(1, -1)) {
    out.push(Array.from({ length: 40 }, (_, i) => {
      const a = (i / 40) * 2 * Math.PI;
      return [x + h * Math.cos(a), y + h * Math.sin(a)];
    }));
  }
  return out;
}

const ccw = (poly) => {
  let area = 0;
  poly.forEach(([x, y], i) => { const [nx, ny] = poly[(i + 1) % poly.length]; area += x * ny - nx * y; });
  return area < 0 ? [...poly].reverse() : poly;
};

/** Outline polygons of all the space a marble can roll through. */
export function channelRegion(kernel, plan) {
  const { dim, start, binTop } = plan, h = dim.track / 2;
  const polygons = plan.tracks.flatMap((t) => trackPolygons(t, dim.track));
  polygons.push([[start - h - 7, -1], [start + h + 7, -1], [start + h, dim.funnel], [start - h, dim.funnel]]);
  for (const { x } of plan.bins) polygons.push(rect(x - h, binTop - 1, x + h, binTop + dim.bin));
  return scoped((keep) => {
    const merged = keep(kernel.CrossSection.nonZero(polygons.map(ccw)));
    return keep(merged.simplify(0.01)).toPolygons().map((p) => Array.from(p, ([x, y]) => [x, y]));
  });
}

export const THICKNESS = { cover: 2.4, bar: 3, barSlot: 3.4, floor: 2, engrave: 0.8 };

/**
 * Build every printable part as a solid. Coordinates: x right, y up, z towards
 * the viewer, with the back of the board at z = 0.
 */
export function buildParts(kernel, plan, { variables, labels }, region = channelRegion(kernel, plan)) {
  const { CrossSection } = kernel;
  const { dim, width: W, height: H } = plan, T = THICKNESS;
  const depth = T.barSlot + T.floor + dim.track;

  return scoped((keep) => {
    const place = (section) => {
      const c = keep(section);
      return keep(keep(c.scale([1, -1])).translate([0, H]));
    };
    const extrude = (section, z0, z1) => keep(keep(place(section).extrude(z1 - z0)).translate([0, 0, z0]));
    // Overlapping shapes merge into one.
    const solid = (polygons, z0, z1) => extrude(CrossSection.nonZero(polygons.map(ccw)), z0, z1);
    const cut = (from, ...tools) => tools.reduce((a, b) => keep(a.subtract(b)), from);
    const join = (a, ...rest) => rest.reduce((x, y) => keep(x.add(y)), a);
    const text = (string, x, y, maxWidth, pixel, z0, z1) => {
      const { pixels, size } = textPixels(string, x, y, maxWidth, pixel);
      // Pixels overlap a hair so diagonal neighbours join cleanly.
      return pixels.length ? solid(pixels.map(([px, py]) => rect(px - 0.02, py - 0.02, px + size + 0.02, py + size + 0.02)), z0, z1) : null;
    };

    const holeYs = [6, ...plan.rows.map((r) => r.forkY - 4), H - 6];
    const holes = (maxY) => holeYs.filter((y) => y < maxY).flatMap((y) => [6, W - 6].map((x) => (
      Array.from({ length: 24 }, (_, i) => [x + 1.7 * Math.cos((i / 24) * 2 * Math.PI), y + 1.7 * Math.sin((i / 24) * 2 * Math.PI)]))));

    const slots = [], windows = [], bars = [];
    plan.rows.forEach((row, k) => {
      if (!row.switches.length) return;
      const { shift, wedge } = dim;
      const top = row.forkY + wedge.top - 3, bottom = row.forkY + wedge.bottom + 3, mid = (top + bottom) / 2;
      const { start: x0, end: x1, neckEnd } = sliderSpan(plan);
      slots.push(rect(10, top - FIT, W - 10, bottom + FIT), rect(W - 11, mid - 4 - FIT, W + 1, mid + 4 + FIT));
      for (const x of row.switches) {
        windows.push(rect(x - shift - wedge.half - FIT, row.forkY + wedge.top - FIT, x + shift + wedge.half + FIT, row.forkY + wedge.bottom + FIT));
      }
      const v = variables[row.variable], knob = [neckEnd, mid - 7.5, neckEnd + KNOB, mid + 7.5];
      const inMeans = row.flipped ? 0 : 1;
      bars.push({
        name: `slider-${k + 1}-${v.label}`,
        shape: join(
          solid([rect(x0, top, x1, bottom), rect(x1 - 1, mid - 4, neckEnd + 1, mid + 4)], 0, T.bar),
          solid([rect(...knob)], 0, 8),
          solid(row.switches.map((x) => wedgePolygon(row, x, 0, dim)), T.bar - 0.5, depth - 0.6),
          ...[text(v.label, neckEnd + KNOB / 2, mid - 3.4, 19, 0.8, 7.5, 8.8), text(`<${inMeans}`, neckEnd + KNOB / 2, mid + 3.7, 19, 0.7, 7.5, 8.8)].filter(Boolean),
        ),
      });
    });

    const engraving = plan.bins.map((bin, i) => {
      const left = i ? (plan.bins[i - 1].x + bin.x) / 2 : bin.x - dim.pitch * 0.9;
      const right = i < plan.bins.length - 1 ? (plan.bins[i + 1].x + bin.x) / 2 : bin.x + dim.pitch * 0.9;
      const room = 2 * Math.min(bin.x - left, right - bin.x) - 2;
      return text(engravedLabel(labels[bin.label]), bin.x, H - dim.marginBottom / 2, room, 1.2, depth - T.engrave, depth + 1);
    }).filter(Boolean);

    let board = solid([rect(0, 0, W, H)], 0, depth);
    if (slots.length) board = cut(board, solid(slots, -1, T.barSlot), solid(windows, T.barSlot - 0.5, T.barSlot + T.floor + 0.5));
    // Even-odd keeps the walls that are enclosed by tracks.
    board = cut(board, extrude(CrossSection.evenOdd(region), T.barSlot + T.floor, depth + 1), solid(holes(H), -1, depth + 1), ...engraving);

    const coverEnd = plan.binTop + 2;
    const plate = (h) => cut(solid([rect(0, 0, W, h)], 0, T.cover), solid(holes(h - 4), -1, T.cover + 1));
    const parts = [
      { name: 'board', shape: board },
      { name: 'back-cover', shape: plate(H) },
      { name: 'front-window', shape: plate(coverEnd) },
      ...bars,
    ];
    return parts.map(({ name, shape }) => {
      const mesh = shape.getMesh(), box = shape.boundingBox();
      return {
        name, status: shape.status(), pieces: keepAll(keep, shape.decompose()).length, volume: shape.volume(),
        size: [0, 1, 2].map((i) => box.max[i] - box.min[i]),
        overlap: name.startsWith('slider') ? [-1, 1].map((side) => {
          const moved = keep(shape.translate([side * dim.shift, 0, 0]));
          return keep(moved.intersect(board)).volume();
        }) : [],
        vertices: Float32Array.from({ length: mesh.numVert * 3 }, (_, i) => mesh.vertProperties[Math.floor(i / 3) * mesh.numProp + (i % 3)]),
        triangles: Uint32Array.from(mesh.triVerts),
      };
    });
  });
}

const keepAll = (keep, shapes) => shapes.map(keep);

/** Bins have little room: "c=1 s=0" is engraved as "10". */
export const engravedLabel = (label) => (label.includes('=') ? label.split(' ').map((p) => p.split('=')[1]).join('') : label);
