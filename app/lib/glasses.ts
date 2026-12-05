/**
 * Glass shapes. Each glass is a "bowl" (where the liquid goes, and where the labels
 * are anchored) plus an optional stem and foot underneath.
 */

export type GlassId =
  | "highball"
  | "rocks"
  | "shot"
  | "flute"
  | "martini"
  | "coupe"
  | "hurricane"
  | "cone"
  | "saucer"
  | "round";

export type GlassSpec = {
  id: GlassId;
  label: string;
  /** Rim width relative to the highball's width (ignored when `aspect` is given) */
  widthRatio: number;
  /**
   * Widest part of the glass divided by its total height. When given, the glass keeps this
   * proportion whatever the screen (it shrinks as a whole instead of getting squeezed).
   */
  aspect?: number;
  /** Total height relative to the height available */
  heightRatio: number;
  /** Share of the total height taken by the stem and foot (0 = none) */
  stemShare: number;
  /** Foot width relative to the rim width */
  footRatio: number;
  /** "curve": a flat foot that rounds into the stem (default). "triangle": a flat cone. */
  foot?: "curve" | "triangle";
  /** "flat": flat rounded bottom. "point": the walls meet at the bottom of the bowl. */
  base: "flat" | "point";
  /**
   * How far the wall is from the rim's edge, as a share of the rim width,
   * at depth t (0 = rim, 1 = bottom of the bowl). Usually the rim is the widest part,
   * but a bowl may swell below it (hurricane).
   */
  inset: (t: number) => number;
};

// Narrows slowly, then closes into a rounded tip
const fluteInset = (t: number) =>
  t <= 0.7 ? 0.07 * (t / 0.7) : 0.07 + 0.43 * ((t - 0.7) / 0.3) ** 2;

// Round bowl (a half ellipse)
const coupeInset = (t: number) => {
  const u = 1 - t;
  return 0.5 - 0.5 * Math.sqrt(Math.max(0, 2 * u - u * u));
};

/**
 * A smooth curve through measured points [x, y] (monotone cubic, so it never overshoots
 * between two points). Used to reproduce a shape traced from a picture.
 */
function curve(points: [number, number][]): (x: number) => number {
  const n = points.length;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const h: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(xs[i + 1] - xs[i]);
    d.push((ys[i + 1] - ys[i]) / h[i]);
  }
  const m = new Array<number>(n);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const u = (x - xs[i]) / h[i];
    const u2 = u * u;
    const u3 = u2 * u;
    return (
      (2 * u3 - 3 * u2 + 1) * ys[i] +
      (u3 - 2 * u2 + u) * h[i] * m[i] +
      (-2 * u3 + 3 * u2) * ys[i + 1] +
      (u3 - u2) * h[i] * m[i + 1]
    );
  };
}

// Tulip (hurricane) glass, traced from its picture: width of the bowl as a share of its
// widest point, by depth (0 = rim). The rim flares, the bowl narrows to a neck, swells to
// a belly, then rounds off into the stem.
const tulipWidth = curve([
  [0, 0.95], [0.1, 0.855], [0.2, 0.795], [0.285, 0.75], [0.37, 0.785], [0.46, 0.845],
  [0.56, 0.945], [0.64, 0.99], [0.7, 1], [0.76, 0.97], [0.82, 0.91], [0.88, 0.8],
  [0.93, 0.66], [0.955, 0.52], [0.975, 0.37], [0.99, 0.2], [1, 0],
]);
const tulipInset = (t: number) => (1 - Math.min(1, Math.max(0, tulipWidth(t)))) / 2;

// Saucer, traced from a photo: a round bottom, then walls that rise almost straight and
// even curve in a little toward the rim (the rim is narrower than the widest point)
const saucerWidth = curve([
  [0, 0.92], [0.05, 0.937], [0.1, 0.953], [0.16, 0.97], [0.22, 0.987], [0.29, 1],
  [0.36, 1], [0.43, 0.997], [0.5, 0.98], [0.56, 0.958], [0.63, 0.92], [0.7, 0.858],
  [0.76, 0.78], [0.82, 0.69], [0.87, 0.59], [0.92, 0.49], [0.95, 0.43], [0.975, 0.33],
  [0.99, 0.21], [0.997, 0.1], [1, 0],
]);
// Rounded glass without a foot, traced from a photo: the rim is a little narrower than
// the belly, which sits around the middle, and the bottom is rounded off
const roundWidth = curve([
  [0, 0.835], [0.03, 0.855], [0.07, 0.876], [0.14, 0.902], [0.21, 0.931], [0.275, 0.955],
  [0.346, 0.974], [0.415, 0.99], [0.5, 1], [0.55, 1], [0.62, 0.988], [0.69, 0.962],
  [0.758, 0.915], [0.827, 0.841], [0.896, 0.73], [0.93, 0.66], [0.95, 0.6], [0.975, 0.5],
  [0.99, 0.4], [0.997, 0.3], [1, 0.2],
]);
const roundInset = (t: number) => (1 - Math.min(1, Math.max(0, roundWidth(t)))) / 2;

const saucerInset = (t: number) => (1 - Math.min(1, Math.max(0, saucerWidth(t)))) / 2;

export const GLASSES: GlassSpec[] = [
  { id: "highball", label: "Verre long", widthRatio: 1, heightRatio: 1, stemShare: 0, footRatio: 0, base: "flat", inset: () => 0 },
  { id: "rocks", label: "Verre court", widthRatio: 1.25, heightRatio: 0.6, stemShare: 0, footRatio: 0, base: "flat", inset: (t) => 0.04 * t },
  { id: "shot", label: "Shot", widthRatio: 1.35, heightRatio: 1, stemShare: 0, footRatio: 0, base: "flat", inset: (t) => 0.055 * t },
  { id: "round", label: "Verre rond", widthRatio: 1, aspect: 0.85, heightRatio: 0.75, stemShare: 0, footRatio: 0, base: "point", inset: roundInset },
  { id: "flute", label: "Flûte", widthRatio: 0.7, heightRatio: 1, stemShare: 0.3, footRatio: 0.8, base: "point", inset: fluteInset },
  { id: "martini", label: "Martini", widthRatio: 1.5, heightRatio: 0.9, stemShare: 0.42, footRatio: 0.45, base: "point", inset: (t) => 0.5 * t },
  { id: "coupe", label: "Coupe", widthRatio: 1.5, heightRatio: 0.8, stemShare: 0.5, footRatio: 0.4, base: "point", inset: coupeInset },
  { id: "hurricane", label: "Tulipe", widthRatio: 1, aspect: 0.39, heightRatio: 1, stemShare: 0.426, footRatio: 0.71, foot: "triangle", base: "point", inset: tulipInset },
  { id: "cone", label: "Conique", widthRatio: 1, aspect: 0.3, heightRatio: 1, stemShare: 0.5, footRatio: 1.05, foot: "triangle", base: "point", inset: (t) => 0.5 * t },
  { id: "saucer", label: "Soucoupe", widthRatio: 1, aspect: 0.725, heightRatio: 0.8, stemShare: 0.677, footRatio: 0.73, foot: "triangle", base: "point", inset: saucerInset },
];

const BY_ID = new Map(GLASSES.map((g) => [g.id, g]));

export const isGlassId = (v: unknown): v is GlassId =>
  typeof v === "string" && BY_ID.has(v as GlassId);

export const glassById = (id: GlassId): GlassSpec => BY_ID.get(id)!;

export const defaultGlass = (type?: string): GlassId =>
  type === "shot" ? "shot" : "highball";

export const glassOf = (c: { glass?: GlassId; type?: string }): GlassId =>
  c.glass && BY_ID.has(c.glass) ? c.glass : defaultGlass(c.type);

/* ---------- Geometry ---------- */

const MIN_TOTAL = 170; // a glass is never shorter than this (unless the screen is)

/**
 * Sizes of a glass. `tumblerW` is the width of a highball, `maxRim` the widest rim the
 * screen can afford (the labels need the rest), `budget` the height available.
 */
export function glassGeometry(
  spec: GlassSpec,
  tumblerW: number,
  maxRim: number,
  budget: number
) {
  const cap = Math.max(maxRim, tumblerW);
  let totalH = Math.round(
    Math.max(budget * spec.heightRatio, Math.min(budget, MIN_TOTAL))
  );
  let rimW: number;
  if (spec.aspect) {
    // Fixed proportions: if the rim doesn't fit, the whole glass gets smaller
    rimW = totalH * spec.aspect;
    if (rimW > cap) {
      totalH = totalH * (cap / rimW);
      rimW = cap;
    }
    rimW = Math.round(rimW);
    totalH = Math.round(totalH);
  } else {
    rimW = Math.round(Math.min(tumblerW * spec.widthRatio, cap));
  }
  const stemH = Math.round(totalH * spec.stemShare);
  return { rimW, totalH, stemH, bowlH: totalH - stemH };
}

const STEM_HALF = 2.5; // half the stem's thickness

/**
 * Depth (0-1, in the spec's own profile) at which a pointed bowl has narrowed down to the
 * stem's thickness. The bowl is cut off there and the stem starts exactly at that spot.
 */
function stemJoin(spec: GlassSpec, rimW: number): number {
  const half = (t: number) => rimW / 2 - spec.inset(t) * rimW; // half-width of the bowl
  if (half(1) >= STEM_HALF) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (half(mid) > STEM_HALF) lo = mid;
    else hi = mid;
  }
  return hi;
}

/**
 * How far the wall is from the rim's edge, in px, at depth t (0 = rim, 1 = bottom of the
 * bowl). A pointed bowl ends at the stem's width, so its profile is squeezed to fit.
 */
export function wallOffset(spec: GlassSpec, rimW: number, t: number): number {
  const u = spec.base === "point" ? t * stemJoin(spec, rimW) : t;
  return spec.inset(u) * rimW;
}

/**
 * Outline of the bowl (open at the top) and the same shape closed along the rim,
 * used to clip the liquid. `r` rounds the bottom corners of flat-bottomed glasses.
 */
export function glassPaths(spec: GlassSpec, rimW: number, bowlH: number, r: number) {
  const f = (n: number) => n.toFixed(2);

  if (spec.base === "flat") {
    const W = rimW;
    const H = bowlH;
    const inset = spec.inset(1) * rimW;
    const len = Math.hypot(inset, H);
    const ux = inset / len;
    const uy = H / len;

    const rightCorner = [W - inset, H];
    const leftCorner = [inset, H];
    const rightUp = [rightCorner[0] + r * ux, H - r * uy];
    const rightIn = [rightCorner[0] - r, H];
    const leftIn = [leftCorner[0] + r, H];
    const leftUp = [leftCorner[0] - r * ux, H - r * uy];

    const outline =
      `M 0 0 L ${f(leftUp[0])} ${f(leftUp[1])} ` +
      `Q ${f(leftCorner[0])} ${H} ${f(leftIn[0])} ${H} ` +
      `L ${f(rightIn[0])} ${H} ` +
      `Q ${f(rightCorner[0])} ${H} ${f(rightUp[0])} ${f(rightUp[1])} ` +
      `L ${W} 0`;
    return { outline, fill: `${outline} Z` };
  }

  // The bowl ends at the stem's width, right where the stem starts: its sides continue
  // the walls, and no line closes the bottom.
  const N = 80;
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = wallOffset(spec, rimW, t);
    const y = t * bowlH;
    left.push(`${f(x)} ${f(y)}`);
    right.push(`${f(rimW - x)} ${f(y)}`);
  }
  // With a stem, the stem's sides continue the walls; without one, the bottom is closed
  const outline =
    spec.stemShare > 0
      ? `M ${left.join(" L ")} M ${right.join(" L ")}`
      : `M ${left.join(" L ")} L ${[...right].reverse().join(" L ")}`;
  const fill = `M ${left.join(" L ")} L ${[...right].reverse().join(" L ")} Z`;
  return { outline, fill };
}

/** Stem and foot, drawn under the bowl. */
export function stemPath(spec: GlassSpec, rimW: number, bowlH: number, stemH: number) {
  const c = rimW / 2;
  const s = STEM_HALF;
  const top = bowlH; // the bowl already narrows to the stem's width here
  const bottom = bowlH + stemH;
  const n = (v: number) => v.toFixed(2);

  if (spec.foot === "triangle") {
    // A flat cone: the stem widens in straight lines down to the base
    const foot = (rimW * spec.footRatio) / 2;
    const rise = Math.max(4, stemH * 0.16);
    return (
      `M ${n(c - s)} ${n(top)} L ${n(c - s)} ${n(bottom - rise)} ` +
      `L ${n(c - foot)} ${n(bottom)} L ${n(c + foot)} ${n(bottom)} ` +
      `L ${n(c + s)} ${n(bottom - rise)} L ${n(c + s)} ${n(top)}`
    );
  }

  const foot = Math.min(rimW, Math.max(36, rimW * spec.footRatio)) / 2;
  return (
    `M ${n(c - s)} ${n(top)} L ${n(c - s)} ${n(bottom - 8)} ` +
    `Q ${n(c - s)} ${n(bottom - 2)} ${n(c - foot)} ${n(bottom)} ` +
    `L ${n(c + foot)} ${n(bottom)} ` +
    `Q ${n(c + s)} ${n(bottom - 2)} ${n(c + s)} ${n(bottom - 8)} ` +
    `L ${n(c + s)} ${n(top)}`
  );
}