// Turns a layout into solid parts. The simulator rolls the marble against these
// same triangles, so what gets tested is exactly what gets printed.
//
// Coordinates: x right, y up, z towards the viewer. The front layer's floor,
// which the marble rolls on, is z = 0.
import { textPixels } from './font.js';
import { FRONT, BACK } from './diagram.js';
import { pose, pulls, knobStart, valueIn, KNOB, KNOB_FRONT, HANDLE } from './machine.js';
import { deckDepth, leanOf } from './layout.js';

/**
 * Runs `build` and frees every temporary shape the geometry kernel made. What is
 * only needed to answer a question can be freed at once, by asking it with `ask`.
 */
function scoped(build) {
  const owned = [];
  const keep = (shape) => { owned.push(shape); return shape; };
  const ask = (question) => { const from = owned.length; try { return question(); } finally { for (const s of owned.splice(from)) s.delete(); } };
  try { return build(keep, ask); } finally { for (const s of owned) s.delete(); }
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
/** Half the width of the square knob on a rod. */
const HALF = 5.5;
/** Half the height of the end of a slider that a handle fits over. */
const PEG = 4;

/**
 * Build every part of one deck, in place, sliders in the position they are drawn in. Set
 * `check` to also test that each is one clean solid and that no slider or
 * rod touches anything in either of its positions, or on the way.
 */
export function buildParts(kernel, plan, variables, { check = false, clear = false } = {}) {
  const { CrossSection, Manifold } = kernel;
  const { dim, width: W, height: H } = plan, { track, deep: T, mid, back: B, fit, chute, wedge } = dim, h = track / 2;

  return scoped((keep, ask) => {
    const shape = (polygons) => keep(CrossSection.nonZero(polygons.map(ccw)));
    const raise = (flat, z0, z1) => keep(keep(keep(keep(flat.scale([1, -1])).translate([0, H])).extrude(z1 - z0)).translate([0, 0, z0]));
    const solid = (polygons, z0, z1) => raise(shape(polygons), z0, z1);
    const union = (shapes) => (shapes.length === 1 ? shapes[0] : keep(Manifold.union(shapes)));
    const cut = (from, tools) => (tools.length ? keep(from.subtract(union(tools))) : from);

    // Everything a marble or a slider needs, as outlines on each layer.
    const paths = [FRONT, BACK].map((layer) => [
      ...plan.tracks.filter((t) => t.layer === layer).flatMap((t) => trackPolygons(t.points, track)),
      ...(plan.trays ? plan.runs.filter((r) => r.layer === layer).map((r) => rect(r.x - h, r.y0, r.x + h, r.y1)) : plan.bins.map(({ x }) => rect(x - h, plan.binTop, x + h, plan.binTop + dim.bin))),
    ]);
    // Every marble has its own way in, wider at the top.
    const { starts } = plan, flare = Math.min(6, ...starts.slice(1).map((x, i) => (x - starts[i] - track - 2) / 2));
    for (const x of starts) paths[FRONT].push([[x - h - flare, -1], [x + h + flare, -1], [x + h, dim.funnel], [x - h, dim.funnel]], rect(x - h, 0, x + h, plan.funnel + 0.5));

    // A solid with the same side view, as [y, z] corners, all the way along x.
    const prism = (x0, x1, profile) => keep(Manifold.hull(profile.flatMap(([y, z]) => [[x0, H - y, z], [x1, H - y, z]])));
    const turned = (part, s, angle) => (angle ? keep(keep(keep(part.translate([0, s.axis - H, mid / 2])).rotate([(angle * 180) / Math.PI, 0, 0])).translate([0, H - s.axis, -mid / 2])) : part);
    // At a rod: passages for flaps, fixed chutes, and what must not be hollowed out.
    const flapWays = [], doorways = [], grooves = [], chuteSpaces = [], reserved = [];

    const deepSlots = [], sideSlots = [], sideNecks = [], bars = [];
    const bridge = T - 2.5; // the frame passes in front of the depth sliders here

    // A fan slider reaches through every layer. For each track there is a chute
    // that leads straight on, and one that leads outwards by `shift` layers.
    const fanSlider = (s, knob, middle) => {
      const zOf = (layer) => -layer * B, low = zOf(s.high) + 0.3, high = zOf(s.low) + bridge - 0.3, tall = s.bottom - s.top, lead = chute.lead, floorAt = (layer) => (layer === s.high ? zOf(layer) - 1 : zOf(layer) + 0.3), lidAt = (layer) => zOf(layer) + T + (layer === s.low ? 1 : 0);
      // Side view of a chute, as [y, z] corners below the slider's top. The edges a marble meets are set back a little.
      const outline = ({ layer, out }) => {
        const z0 = zOf(layer) - (layer === s.high ? 1 : 0.7), z1 = lidAt(layer) + (layer === s.low ? 0 : 0.4), end = tall + 1;
        if (out === layer) return [[-1, z0], [3, z0], [7, floorAt(layer)], [end, floorAt(layer)], [end, lidAt(layer) - (layer === s.low ? 0 : 0.1)], [-1, z1]];
        const land = lead + Math.abs(zOf(out) - zOf(layer)) + 0.3;
        return out < layer ? [[-1, z0], [lead - 0.7, z0], [land, zOf(out) + 0.3], [end, zOf(out) + 0.3], [end, lidAt(out) - (out === s.low ? 0 : 0.1)], [-1, lidAt(out)]]
          : [[-1, z1], [lead - 0.6, z1], [land, zOf(out) + T - 0.3], [end, zOf(out) + T - 0.3], [end, floorAt(out)], [-1, floorAt(out)]];
      };
      const along = (flat, x0, x1) => keep(keep(flat.extrude(x1 - x0)).transform([0, 0, 1, 0, 0, -1, 0, 0, 1, 0, 0, 0, x0, H - s.top, 0, 1]));
      const chutes = [], hollows = [];
      for (const side of [0, 1]) {
        const cells = s.cells.filter((c) => (c.layer > 0) === Boolean(side)), xs = [...new Set(cells.map((c) => c.x))].sort((p, q) => p - q).filter((x, i, all) => !i || x - all[i - 1] > 1e-6);
        // Each side keeps to its own half; a rib in the middle joins them.
        const [z0, z1] = side ? [low + RIB, -0.7 - RIB] : [-mid + 0.4 + RIB, high - RIB], room = shape([[[RIB, z0], [tall + 1, z0], [tall + 1, z1], [RIB, z1]].map(([y, z]) => [z, y])]);
        const edges = [s.from + dim.stop];
        for (const x of xs) {
          const own = cells.filter((c) => Math.abs(c.x - x) < 1e-6), profiles = own.map(outline);
          for (const p of profiles) chutes.push(keep(Manifold.hull(p.flatMap(([y, z]) => [[x - h, H - s.top - y, z], [x + h, H - s.top - y, z]]))));
          // Everything but a thin plate round each chute is hollow, open at the bottom.
          const free = keep(room.subtract(keep(shape(profiles.map((p) => p.map(([y, z]) => [z, y]))).offset(RIB, 'Miter', 2))));
          if (!free.isEmpty()) hollows.push(along(free, x - h, x + h));
          edges.push(x - h, x + h);
        }
        edges.push(s.to);
        for (let i = 0; i < edges.length; i += 2) if (edges[i + 1] - edges[i] > 2 * RIB + 2) hollows.push(along(room, edges[i] + RIB, edges[i + 1] - RIB));
      }
      const stops = [rect(s.from, s.top - 1.5, s.from + dim.stop, s.bottom + 1.5), rect(s.to, s.top - 1.5, s.to + dim.stop, s.bottom + 1.5)];
      return [cut(solid([rect(s.from, s.top, s.to + 1, s.bottom)], low, high), [...chutes, ...hollows]), solid(stops, low, high),
        solid([rect(knob - 1, middle - 7, knob + KNOB, middle + 7)], s.z + 0.3, s.z + KNOB_FRONT)];
    };
    // Chutes that are part of the boards, for places where nothing has to be decided.
    const fixedChutes = (list, y0, y1) => { for (const { x, layer } of list) {
      const top = y0 + dim.flap.lead, end = y1 + 0.3, thick = RIB * Math.SQRT2;
      reserved.push(rect(x - h, y0, x + h, y1));
      // The marble's way through, in two convex pieces, and the hollow under the slope.
      chuteSpaces.push(...(layer === FRONT
        ? [[[y0 - 0.1, T + 1], [y0 - 0.1, -B], [top, -B], [top + B, 0], [top + B, T + 1]], [[top + B - 0.1, 0], [end, 0], [end, T + 1], [top + B - 0.1, T + 1]], [[top + thick, -B], [y1 - RIB, -B], [y1 - RIB, Math.min(-mid, y1 - RIB - top - thick - B)]]]
        : [[[y0 - 0.1, -B], [y0 - 0.1, T + 1], [top - 1, T + 1], [top + B, -mid], [top + B, -B]], [[top + B - 0.1, -mid], [end, -mid], [end, -B], [top + B - 0.1, -B]], [[top + thick - 1, T + 1], [y1 - RIB, T + 1], [y1 - RIB, Math.max(0, T - (y1 - RIB - top - thick))]]]
      ).map((profile) => prism(x - h, x + h, profile)));
    } };
    for (const { slot: [y0, y1], list } of plan.chutes) fixedChutes(list, y0, y1);
    // Rods that remember. They are drawn in the position for 0, with the front paddles out.
    const writers = plan.writers.map((w, i) => {
      const { r, arm, tip, swing, wide, half, near, far, turn } = dim.writer, up = turn - Math.PI / 2, z = -mid / 2, end = W + 1 + w.long, lean = leanOf(0, dim, w);
      const round = Array.from({ length: 24 }, (_, n) => [w.axis + r * Math.cos((n / 12) * Math.PI), z + r * Math.sin((n / 12) * Math.PI)]);
      const ends = [[-tip, tip].map((t) => [w.axis - arm * Math.sin(up) + t * Math.cos(up), z + arm * Math.cos(up) + t * Math.sin(up)]), [[w.axis + arm, z - tip], [w.axis + arm, z + tip]]];
      grooves.push(rect(w.from - fit, w.axis - r - fit, W + 1, w.axis + r + fit));
      for (const { x } of w.paddles) doorways.push(rect(x - wide - 0.5, w.axis - r - fit - (up > 0 ? (mid / 2) * Math.tan(up) + 0.6 : 0), x + wide + 0.5, w.axis + swing + 0.4));
      const block = turned(prism(W + 1, end, [[w.axis - near, z - half], [w.axis - near, z + half], [w.axis - far, z + half], [w.axis - far, z - half]]), w, lean);
      const neck = turned(prism(W + 1, end, [[w.axis, z - r], [w.axis, z + r], [w.axis - near - 1, z + r], [w.axis - near - 1, z - r]]), w, lean);
      const letters = writerText(plan, i).filter((t) => t.rects.length).map((t) => turned(solid(t.rects.map((q) => rect(...q)), t.z - 1, t.z), w, t.angle));
      return { name: `memory-${String(i + 1).padStart(2, '0')}`, kind: 'writer', writer: i, shape: union([prism(w.from, end, round), ...w.paddles.flatMap(({ x, layers }) => layers.map((l) => prism(x - wide, x + wide, [...round, ...ends[l]]))), block, neck, ...letters]) };
    });
    // Pegs on the side of the boards that the blocks lean against.
    const pegs = (bit) => plan.writers.map((w) => {
      const { half } = dim.writer, side = bit ? 1 : -1, z = -mid / 2 + side * (half + 1.6), at = (dim.writer.near + dim.writer.far) / 2;
      return turned(prism(W - 3, W + 3.5, [[w.axis - at - 1.5, z - 1.5], [w.axis - at - 1.5, z + 1.5], [w.axis - at + 1.5, z + 1.5], [w.axis - at + 1.5, z - 1.5]]), w, leanOf(bit, dim, w));
    });
    plan.sliders.forEach((s, k) => {
      const [y0, y1] = s.slot, middle = (s.top + s.bottom) / 2, travel = pulls(s) ? [-s.pitch, 0] : [-dim.shift, dim.shift];
      const from = s.from + travel[0] - fit, to = s.to + travel[1] + fit, knob = knobStart(s, plan);
      // On a machine with several decks, one handle fits over the ends of all sliders for a bit.
      const grip = plan.stacked ? PEG : 7, letters = plan.stacked ? [] : knobText(plan, k, variables).filter((t) => t.rects.length).map((t) => turned(solid(t.rects.map((r) => rect(...r)), t.z - 1, t.z), s, t.angle));
      let body;
      if (s.kind === 'rod') {
        const { r, tip, arm } = dim.flap, reach = r + fit;
        // A flap leans back, or forward if turned, and tapers away from the rod.
        const lean = s.turn ? 1 : -1, end = [-1, 1].map((side) => [s.axis - (arm + side * tip) * Math.SQRT1_2, -mid / 2 + lean * (arm - side * tip) * Math.SQRT1_2]);
        const round = Array.from({ length: 24 }, (_, i) => [s.axis + r * Math.cos((i / 12) * Math.PI), -mid / 2 + r * Math.sin((i / 12) * Math.PI)]);
        body = [prism(s.from, knob + 1, round), ...s.flaps.map(({ x }) => prism(x - h + 0.4, x + h - 0.4, [...round, ...end])),
          prism(knob, knob + KNOB, [[s.axis - HALF, -mid / 2 - HALF], [s.axis + HALF, -mid / 2 - HALF], [s.axis + HALF, -mid / 2 + HALF], [s.axis - HALF, -mid / 2 + HALF]])];
        grooves.push(rect(s.from - fit, s.axis - reach, W + 1, s.axis + reach));
        for (const { x } of s.flaps) {
          flapWays.push(rect(x - h, y0, x + h, y1));
          doorways.push(rect(x - h, y0, x + h, s.axis + reach));
        }
        fixedChutes(s.chutes, y0, y1);
      } else if (s.kind === 'fan') {
        body = fanSlider(s, knob, middle);
      } else if (s.kind === 'depth') {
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
          solid([rect(knob - 1, middle - grip, knob + KNOB, middle + grip)], 0.3, KNOB_FRONT)];
      } else {
        const low = -mid + 0.3, high = -0.3;
        sideSlots.push(rect(from, y0, to, y1));
        sideNecks.push(rect(to - 1, middle - 4 - fit, W + 1, middle + 4 + fit));
        const wedgeAt = (x) => [[x - 0.5, s.forkY + wedge.top], [x + 0.5, s.forkY + wedge.top], [x + wedge.half, s.forkY + wedge.bottom], [x - wedge.half, s.forkY + wedge.bottom]];
        body = [solid([rect(s.from, s.top, s.to, s.bottom), rect(s.to - 1, middle - 4, knob + 1, middle + 4)], low, high),
          solid([rect(knob, middle - grip, knob + KNOB, middle + grip)], low, KNOB_FRONT),
          ...s.wedges.map((w) => solid([wedgeAt(w.x)], w.layer === FRONT ? high - 0.1 : -B + 0.6, w.layer === FRONT ? T - 0.6 : low + 0.1))];
      }
      bars.push({ name: `${s.kind === 'rod' ? 'rod' : 'slider'}-${String(k + 1).padStart(2, '0')}-${variables[s.variable].label}`, kind: s.kind, slider: k, shape: union([...body, ...letters]) });
    });

    const holeYs = [5, ...plan.strips, ...(plan.ends ? plan.ends.map((y) => y - 5) : plan.trays ? plan.trays.filter((t) => t.end > t.top).map((t) => t.end - 5) : [H - 5])];
    const holes = (maxY) => holeYs.filter((y) => y < maxY).flatMap((y) => [4, W - 4].map((x) => circle(x, y, 1.7, 20)));
    // Only a thin rib is left beside each track. The rest is hollowed out.
    const hollow = (spaces, bottom) => {
      const inside = shape([rect(dim.rail - 1, RIB, W - dim.rail + 1, bottom - dim.label + 1)]);
      return keep(inside.subtract(keep(shape(spaces).offset(RIB, 'Round', 2, 32))));
    };
    const label = plan.bins.map((bin, i) => { const t = binText(plan, i); return t.rects.length ? solid(t.rects.map((r) => rect(...r)), t.z, t.z + ENGRAVE + 1) : null; });
    const inUpper = (i, layer) => label[i] && (plan.trays ? !fans.length && plan.bins[i].layer === layer : layer === FRONT);
    // Where the front and back boards end, if there are layers of answers.
    const { trays } = plan, fans = plan.sliders.filter((s) => s.kind === 'fan'), endOf = (layer) => (!trays ? H : fans.length ? plan.fanTop : trays[layer - plan.low].end);
    const front = union([...pegs(1), cut(solid([rect(0, 0, W, endOf(FRONT))], -mid, T), [
      solid([...paths[FRONT], ...flapWays], 0, T + 1), raise(hollow([...paths[FRONT], ...deepSlots, ...flapWays, ...reserved], endOf(FRONT)), 0, T + 1), ...chuteSpaces,
      ...(grooves.length ? [solid([...grooves, ...doorways], -mid - 1, 0.01)] : []),
      ...(trays ? [] : [solid(plan.bins.map(({ x }) => rect(x - h, plan.binTop, x + h, plan.binTop + dim.bin)), -mid - 1, 1)]),
      solid(holes(H), -mid - 1, T + 1), ...(deepSlots.length ? [solid(deepSlots, -mid - 1, bridge), solid(plan.sliders.filter((s) => s.kind === 'depth').map((s) => rect(dim.rail - 1, s.slot[0], W - dim.rail + 1, s.slot[1])), 0, T + 1)] : []),
      ...(sideSlots.length ? [solid([...sideSlots, ...sideNecks], -mid - 1, 0)] : []), ...label.filter((_, i) => inUpper(i, FRONT)),
    ])]);
    /**
     * A see-through back. Between the sliders the floor makes way for a clear
     * plate with raised pads that fill the gaps, so that the marble still rolls
     * on one flat surface. The floor stays behind the sliders, which holds the
     * walls together. Where that is not enough, it stays everywhere.
     */
    const plates = [];
    const seeThrough = (board, z, [top, bottom], slots, name, layer) => {
      const edges = [top, ...slots.flat(), bottom], spans = [];
      for (let i = 0; i < edges.length; i += 2) if (edges[i + 1] - edges[i] > 14) spans.push([edges[i] + (i ? 1.5 : 0), edges[i + 1] - (i + 2 < edges.length ? 1.5 : 0)]);
      const opening = ([a, b], gap = 0) => rect(dim.rail + gap, a + gap, W - dim.rail - gap, b - gap);
      const open = (list) => cut(board, list.length ? [solid(list.map((s) => opening(s)), z - dim.floor - 1, z)] : []);
      const whole = (list) => ask(() => { const pieces = open(list).decompose(); pieces.forEach(keep); return pieces.length === 1; });
      // The windows that leave the board in one piece. Trying them in groups is much quicker than one by one.
      const good = (list) => (whole(list) ? list : list.length === 1 ? [] : [list.slice(0, list.length >> 1), list.slice(list.length >> 1)].flatMap(good));
      let used = spans.length ? good(spans) : [];
      if (used.length < spans.length && !whole(used)) used = [];
      const result = used.length ? open(used) : board;
      if (used.length) plates.push({ name, kind: 'cover', back: true, layer, tray: layer > BACK, shape: cut(union([
        solid([rect(0, top ? top - 1 : 0, W, bottom + 6)], z - 2 * dim.floor, z - dim.floor), solid(used.map((s) => opening(s, 0.15)), z - dim.floor - 0.1, z),
      ]), [solid(holes(H).filter((_, i) => { const y = holeYs[i >> 1]; return y > top - 1 && y < bottom + 6; }), z - 2 * dim.floor - 1, z + 1)]) });
      return result;
    };
    const depthSlots = plan.sliders.filter((s) => s.kind === 'depth').map((s) => s.slot);
    let rear = cut(solid([rect(0, 0, W, endOf(BACK))], -B - dim.floor, -mid), [
      solid([...paths[BACK], ...flapWays], -B, -mid + 1), raise(hollow([...paths[BACK], ...deepSlots, ...flapWays, ...reserved], endOf(BACK)), -B, -mid + 1), ...chuteSpaces,
      solid(holes(H), -B - dim.floor - 1, -mid + 1), ...(deepSlots.length ? [solid(deepSlots, -B, -mid + 1)] : []), ...label.filter((_, i) => inUpper(i, BACK)),
    ]);
    if (plan.writers.length) rear = union([rear, ...pegs(0)]);
    if (clear) rear = seeThrough(rear, -B, [0, fans.length ? trays.find((t) => t.from).from - 6 : endOf(BACK) - dim.label], depthSlots, 'plate-back', BACK);
    const glass = fans.length ? trays.find((t) => t.from).from : plan.binTop + 2;
    const window = cut(solid([rect(0, 0, W, glass)], T, T + dim.window), [solid(holes(glass - 4), T - 1, T + dim.window + 1)]);
    // Below the first fan slider, every layer is a stack of boards. The outermost
    // two reach past the sliders and hold everything together.
    const lower = [];
    if (fans.length) {
      const slots = fans.map((s) => s.slot), top = plan.fanTop, start = trays.find((t) => t.from).from;
      for (const { layer, end } of trays) {
        const z = -layer * B, frontmost = layer === plan.low, rearmost = layer === plan.high, middle = layer === FRONT || layer === BACK;
        const under = rearmost ? dim.floor : mid, runs = plan.runs.filter((r) => r.layer === layer).map((r) => rect(r.x - h, r.y0, r.x + h, r.y1));
        const spans = frontmost || rearmost ? [[middle ? top : start, end]] : [...(middle ? [] : [[start, top]]), ...slots.map((s, i) => [s[1], slots[i + 1]?.[0] ?? end])];
        spans.forEach(([a, b], i) => {
          const room = shape([rect(dim.rail - 1, a + RIB, W - dim.rail + 1, b - (b === end && end > top ? dim.label - 1 : RIB))]), ways = keep(shape(runs.length ? runs : [rect(-9, -9, -8, -8)]).offset(RIB, 'Round', 2, 32));
          const bands = slots.map(([p, q]) => rect(-1, p, W + 1, q)), across = shape(bands), free = keep(keep(room.subtract(ways)).subtract(keep(across.offset(RIB, 'Miter', 2))));
          // The layer behind the back board meets its thinner floor.
          const blocks = [solid([rect(0, a, W, b)], z - under, z + T), ...(layer === BACK + 1 && a < top ? [solid([rect(0, a, W, top)], z, -B - dim.floor)] : [])];
          let piece = cut(union(blocks), [
            ...(runs.length ? [solid(runs, z, z + T + 3)] : []), ...(free.isEmpty() ? [] : [raise(free, z, z + T)]), solid(holes(H), z - mid - 1, z + T + 3),
            ...(rearmost ? [solid(bands, z, z + T + 3)] : frontmost ? [solid(bands, z - mid - 1, z + bridge), solid(bands.map(([p, , q]) => rect(dim.rail - 1, p[1], W - dim.rail + 1, q[1])), z, z + T + 1)] : []),
            ...label.filter((l, n) => l && plan.bins[n].layer === layer),
          ]);
          if (clear && rearmost && !middle) piece = seeThrough(piece, z, [a + 14, b - dim.label], slots, 'plate-back-lower', layer);
          lower.push({ name: `layer-${String(layer - plan.low + 1)}${spans.length > 1 ? 'abc'[i] : ''}`, kind: 'board', layer, tray: true, shape: piece });
        });
      }
      const [a, b] = [start, trays[0].top + 2], z = -plan.low * B + T;
      lower.push({ name: 'window-lower', kind: 'cover', layer: plan.low, tray: true, shape: cut(solid([rect(0, a, W, b)], z, z + dim.window), [solid(holes(b - 4), z - 1, z + dim.window + 1)]) });
    }
    const parts = [
      { name: 'board-front', kind: 'board', layer: FRONT, shape: front },
      { name: 'board-back', kind: 'board', layer: BACK, shape: rear },
      // The decks behind the front one are closed off by the board in front of them.
      ...(plan.deck ? [] : [{ name: 'window', kind: 'cover', shape: window }]), ...plates, ...lower,
      ...writers, ...bars,
    ];

    const fixed = check ? union([front, rear, ...(plan.deck ? [] : [window]), ...plates.map((p) => p.shape), ...lower.map((p) => p.shape)]) : null;
    const at = (shape, slider, way) => { const p = pose(slider, 1, dim), q = pose(slider, 0, dim); return keep(turned(shape, slider, way * p.angle).translate([q.x + way * (p.x - q.x), 0, 0])); };
    return parts.map(({ shape: s, ...part }) => {
      const result = toMesh(s, part);
      if (check) {
        const writer = part.kind === 'writer' ? plan.writers[part.writer] : null;
        const pieces = s.decompose();
        pieces.forEach(keep);
        const slider = plan.sliders[part.slider];
        let touching = false;
        result.problems = [
          ...(s.status() === 'NoError' ? [] : [s.status()]),
          ...(pieces.length === 1 ? [] : [`${pieces.length} separate pieces`]), ...(touching ? ['touches a board'] : []),
          ...(writer ? [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1].filter((way) => keep(turned(s, writer, way * dim.writer.turn).intersect(fixed)).volume() > 0.01).map((way) => `touches a board when turned to ${way}`) : []),
          // Sliders and blocks stick out on the same side.
          ...(writer ? bars.filter((b) => { const { slot } = plan.sliders[b.slider]; return slot[1] > writer.slot[0] - 60 && slot[0] < writer.slot[1] + 60; }).filter((b) => [0, 1].some((bit) => [0, 0.25, 0.5, 0.75, 1].some((way) => keep(turned(s, writer, way * dim.writer.turn).intersect(at(b.shape, plan.sliders[b.slider], bit))).volume() > 0.01))).map((b) => `touches ${b.name}`) : []),
          ...(slider ? (slider.kind === 'rod' ? [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1] : [0, 1]).filter((way) => keep(at(s, slider, way).intersect(fixed)).volume() > 0.01).map((way) => `touches a board when set to ${way}`) : []),
          ...(slider && bars[part.slider + 1] ? [[0, 0], [0, 1], [1, 0], [1, 1]].filter(([p, q]) => keep(at(s, slider, p).intersect(at(bars[part.slider + 1].shape, plan.sliders[part.slider + 1], q))).volume() > 0.01).map(() => 'touches the next slider') : []),
        ];
      }
      return result;
    });
  });
}

/**
 * Every part of a machine, which may be several decks deep. Vertices are in the
 * position of the front deck; `y` and `z` say how far to move them.
 */
export function buildMachine(kernel, plans, variables, options = {}) {
  const pitch = deckDepth(plans[0].dim), last = plans.length - 1;
  const parts = plans.flatMap((plan, deck) => buildParts(kernel, plan, variables, { ...options, clear: options.clear && deck === last }).map((p) => ({
    ...p, deck, z: -deck * pitch, y: plans[last].height - plan.height, name: last ? `deck-${deck + 1}-${p.name}` : p.name,
  })));
  return last ? [...parts, ...handles(kernel, plans, variables, pitch, options)] : parts;
}

/** Sliders that belong together, as [deck, index] pairs for each, from top to bottom. */
export function controlsOf(plans) {
  const controls = new Map();
  plans.forEach((plan, deck) => plan.sliders.forEach((s, slider) => {
    const key = s.station * 2 + (s.kind === 'side');
    if (!controls.has(key)) controls.set(key, []);
    controls.get(key).push({ deck, slider });
  }));
  // Fan sliders come last and are never on more than one deck.
  return [...controls].sort(([a], [b]) => (Number.isNaN(a) - Number.isNaN(b)) || a - b).map(([, list]) => list);
}

/** On a machine with several decks, a handle joins all sliders for the same bit. */
function handles(kernel, plans, variables, pitch, { check = false } = {}) {
  const { CrossSection, Manifold } = kernel, { dim, height } = plans[0];
  return scoped((keep) => {
    const box = (x0, x1, y0, y1, z0, z1) => keep(keep(Manifold.cube([x1 - x0, y1 - y0, z1 - z0])).translate([x0, height - y1, z0]));
    const made = controlsOf(plans).map((own, n) => {
      const [{ deck, slider }] = own, s = plans[deck].sliders[slider], x = knobStart(s, plans[deck]), y = (s.top + s.bottom) / 2, from = s.kind === 'side' ? 0.3 - dim.mid : 0.3, gap = 0.2;
      const ends = own.map((o) => -o.deck * pitch), front = KNOB_FRONT + HANDLE - deck * pitch;
      // A knob in front, and a narrow bar behind it.
      const body = [box(x + 0.5, x + KNOB, y - 7, y + 7, from - HANDLE + ends[0], front), ...(own.length > 1 ? [box(x + 0.5, x + 9, y - 7, y + 7, from - HANDLE + ends.at(-1), ends[0])] : [])];
      const letters = knobText(plans[deck], slider, variables).flatMap((t) => t.rects.map(([x0, y0, x1, y1]) => box(x0, x1, y0, y1, t.z - 1 - deck * pitch, t.z - deck * pitch)));
      const holes = ends.map((z) => box(x - 1, x + KNOB + 1, y - PEG - gap, y + PEG + gap, z + from - gap, z + KNOB_FRONT + gap));
      return { s, shape: keep(keep(Manifold.union([...body, ...letters])).subtract(keep(Manifold.union(holes)))), part: { name: `handle-${String(n + 1).padStart(2, '0')}-${variables[s.variable].label}`, kind: s.kind, handle: true, slider, deck, z: 0, y: plans.at(-1).height - height, joins: own } };
    });
    const at = (m, bit) => keep(m.shape.translate([pose(m.s, bit, dim).x, 0, 0]));
    return made.map(({ shape, part, s }, i) => {
      const next = made[i + 1], pieces = check ? shape.decompose() : [];
      pieces.forEach(keep);
      return { ...toMesh(shape, part), problems: check ? [
        ...(pieces.length === 1 ? [] : [`${pieces.length} separate pieces`]),
        ...(next && [[0, 0], [0, 1], [1, 0], [1, 1]].some(([p, q]) => keep(at({ shape, s }, p).intersect(at(next, q))).volume() > 0.01) ? ['touches the next handle'] : []),
      ] : undefined };
    });
  });
}

/** Plain arrays from a shape of the geometry kernel. */
function toMesh(shape, part) {
  const mesh = shape.getMesh(), box = shape.boundingBox(), stride = mesh.numProp, vertices = new Float32Array(mesh.numVert * 3);
  for (let i = 0; i < mesh.numVert; i++) for (let a = 0; a < 3; a++) vertices[3 * i + a] = mesh.vertProperties[i * stride + a];
  return { ...part, low: box.min[2], vertices, triangles: Uint32Array.from(mesh.triVerts), size: [0, 1, 2].map((i) => box.max[i] - box.min[i]), volume: shape.volume() };
}

const outline = ({ pixels, size }) => pixels.map(([x, y]) => [x - 0.02, y - 0.02, x + size + 0.02, y + size + 0.02]);

/** The letters engraved under a bin, as rectangles, and the height they sit at. */
export function binText(plan, i) {
  const { dim, bins } = plan, { z = 0, end = plan.height } = bins[i], near = [bins[i - 1], bins[i + 1]].filter((b) => b && b.layer === bins[i].layer).map((b) => Math.abs(b.x - bins[i].x));
  return { rects: outline(textPixels(engravedLabel(bins[i].mark), bins[i].x, end - dim.label / 2, Math.min(...near, dim.track * 2) - 2, 1.1)), z: z + dim.deep - ENGRAVE };
}

/**
 * The raised letters on a knob, one entry per face. A slider's knob shows its
 * bit, and its value when pushed in. A rod's has a face for each value, and the
 * one in front is the current one; `angle` is how far that face is turned.
 */
export function knobText(plan, k, variables) {
  const s = plan.sliders[k], x = knobStart(s, plan) + KNOB / 2, name = variables[s.variable].label;
  const row = (string, y, pixel) => outline(textPixels(string, x, y, KNOB - 3, pixel));
  if (s.kind === 'rod') return [0, 1].map((bit) => ({ rects: [...row(name, s.axis - 2.6, 0.7), ...row(`=${bit}`, s.axis + 2.6, 0.7)], z: HALF - plan.dim.mid / 2 + ENGRAVE, angle: -pose(s, bit, plan.dim).angle }));
  const middle = (s.top + s.bottom) / 2;
  return [{ rects: [...row(name, middle - 3.2, 0.8), ...row(`<${valueIn(s)}`, middle + 3.5, 0.7)], z: KNOB_FRONT + (plan.stacked ? HANDLE : 0) + ENGRAVE + (s.z ?? 0), angle: 0 }];
}

// More paddles need a heavier block, but one marble still has to tip it.

/** The letters on the block of a rod that remembers: 0 on one face, and on the other what a 1 is worth. */
export function writerText(plan, i) {
  const w = plan.writers[i], { half, near, far } = plan.dim.writer, scale = half / 7, long = w.long, x = plan.width + 2.5 + long / 2, z = ENGRAVE - plan.dim.mid / 2;
  const row = (string, y, pixel) => outline(textPixels(string ?? '', x, y, long - 5, pixel * scale));
  const middle = w.axis - (near + far) / 2;
  return [
    { rects: [...row(w.name, middle - 2.7 * scale, 0.6), ...row(w.inverse ? w.worth : '0', middle + 3 * scale, 0.7)], z: half + z, angle: leanOf(0, plan.dim, w) },
    { rects: [...row(w.name, w.axis - 3 * scale, 0.6), ...row(w.inverse ? '0' : w.worth, w.axis + 3 * scale, 0.7)], z: far + z, angle: leanOf(1, plan.dim, w) - Math.PI },
  ];
}

/** Bins have little room: "c=1 s=0" is engraved as "10". */
export const engravedLabel = (label) => (label.includes('=') ? label.split(' ').map((p) => p.split('=')[1]).join('') : label);
