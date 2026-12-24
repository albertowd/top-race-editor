// Guaporé's kart pit building and its race control, from the satellite picture and five onboard and hand held videos (2019, 2021, 2023):
// a long open hall over the pit lane, its roof of steel sheets ridged along its middle, on dark blue triangular
// trusses and blue posts; a low concrete wall along its back (one bay open, the way out to the road behind), a low blue wall along its track side
// and the teams' stalls along it (a partition at each post, a chest, a bench); a deep white valance under its back's eave. It is laid a bay at
// a time (each bay on its own ground, as the lane falls along it): pit_hall_bay (its truss and posts at its start, -x), pit_hall_bay_gap (one with
// no back wall), pit_hall_bay_first (the first, against the race control), pit_hall_bay_end (the last, a truss at both
// ends, the hall's open gable), pit_hall_side and pit_hall_side_end (the bays beside the race control, over the lane only, their track side on the building). And the race control at the hall's end: two storeys,
// the lower dark blue under a yellow band, white over it, wide windows round its upper room over the hall's roof, a slab and a low hipped roof over it, a railed
// steel stair up its end. And round them: the boxes' number plates, the stone wall along the pit exit, the low blue wall round the pit entry's apron, the
// scale's shelter by the pit entry, the house and the long shed behind the east corner, the wire fence in front of those two.
// Each at its own origin, its foot on the ground, its front (+z) to the track, x along the hall, metres; its own materials, their pictures made here.
//
//   npm run model:guapore   (then npm run pictures -- pit_hall_bay ...)
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pngRgba } from "../src/engine/pictures";

const MODELS = join(dirname(fileURLToPath(import.meta.url)), "..", "models");
type V2 = [number, number];
type V3 = [number, number, number];
type Part = { name: string; material: string; P: number[]; N: number[]; U: number[]; T: number[]; I: number[] };
type Model = Map<string, Part>;

const part = (m: Model, material: string): Part => {
	let p = m.get(material);
	if (!p) {
		p = { name: material, material, P: [], N: [], U: [], T: [], I: [] };
		m.set(material, p);
	}
	return p;
};

// ---- faces ---------------------------------------------------------------------------------------------------------

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
	const l = Math.hypot(...a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};

/** A flat polygon, its corners anticlockwise as seen from outside it, its UVs given. */
function face(p: Part, pts: V3[], uv: V2[]) {
	const b = p.P.length / 3;
	const [a, c, d] = pts as [V3, V3, V3];
	const n = unit(cross(sub(c, a), sub(d, a)));
	const t = unit(sub(c, a));
	pts.forEach((q, i) => {
		p.P.push(...q);
		p.N.push(...n);
		p.T.push(...t, 1);
		p.U.push(...(uv[i] as V2));
	});
	for (let i = 1; i + 1 < pts.length; i++) p.I.push(b, b + i, b + i + 1);
}

/** A rectangle from its lower left corner, seen from outside: right along r, up along u; tile metres a picture (0: the whole picture over it). */
function rect(p: Part, o: V3, r: V3, u: V3, tile = 1) {
	const w = tile ? Math.hypot(...r) / tile : 1;
	const h = tile ? Math.hypot(...u) / tile : 1;
	const at = (a: number, b: number): V3 => [o[0] + r[0] * a + u[0] * b, o[1] + r[1] * a + u[1] * b, o[2] + r[2] * a + u[2] * b];
	face(
		p,
		[at(0, 0), at(1, 0), at(1, 1), at(0, 1)],
		[
			[0, h],
			[w, h],
			[w, 0],
			[0, 0],
		],
	);
}

/** A box from lo to hi; tile metres a picture; open: the sides left out (of "xXyYzZ", a small letter its low side). */
function box(m: Model, material: string, lo: V3, hi: V3, tile = 1, open = "") {
	const p = part(m, material);
	const [x0, y0, z0] = lo;
	const [x1, y1, z1] = hi;
	const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
	if (!open.includes("Z")) rect(p, [x0, y0, z1], [w, 0, 0], [0, h, 0], tile);
	if (!open.includes("z")) rect(p, [x1, y0, z0], [-w, 0, 0], [0, h, 0], tile);
	if (!open.includes("X")) rect(p, [x1, y0, z1], [0, 0, -d], [0, h, 0], tile);
	if (!open.includes("x")) rect(p, [x0, y0, z0], [0, 0, d], [0, h, 0], tile);
	if (!open.includes("Y")) rect(p, [x0, y1, z1], [w, 0, 0], [0, 0, -d], tile);
	if (!open.includes("y")) rect(p, [x0, y0, z0], [w, 0, 0], [0, 0, d], tile);
}

/** A box's long sides (of "zZYy": its back, its front, its top, its under side) in slices along x, each no longer than step, a picture each metre running on
 * from slice to slice: a panel that takes a curve's bend when it is laid along one (a box's sides are one flat piece each, and stay straight from end to
 * end). And its ends (of "xX"), whole: a wall's first and last panels' are seen, the others' are inside it. */
function along(m: Model, material: string, lo: V3, hi: V3, sides: string, step = 0.5) {
	const p = part(m, material);
	const [x0, y0, z0] = lo;
	const [x1, y1, z1] = hi;
	const [h, d] = [y1 - y0, z1 - z0];
	const n = Math.max(Math.ceil((x1 - x0) / step - 1e-9), 1);
	for (let k = 0; k < n; k++) {
		const [a, b] = [x0 + ((x1 - x0) * k) / n, x0 + ((x1 - x0) * (k + 1)) / n];
		const uv = (from: number, to: number, v: number): V2[] => [
			[from, v],
			[to, v],
			[to, 0],
			[from, 0],
		];
		if (sides.includes("Z"))
			face(
				p,
				[
					[a, y0, z1],
					[b, y0, z1],
					[b, y1, z1],
					[a, y1, z1],
				],
				uv(a - x0, b - x0, h),
			);
		if (sides.includes("z"))
			face(
				p,
				[
					[b, y0, z0],
					[a, y0, z0],
					[a, y1, z0],
					[b, y1, z0],
				],
				uv(x1 - b, x1 - a, h),
			);
		if (sides.includes("Y"))
			face(
				p,
				[
					[a, y1, z1],
					[b, y1, z1],
					[b, y1, z0],
					[a, y1, z0],
				],
				uv(a - x0, b - x0, d),
			);
		if (sides.includes("y"))
			face(
				p,
				[
					[a, y0, z0],
					[b, y0, z0],
					[b, y0, z1],
					[a, y0, z1],
				],
				uv(a - x0, b - x0, d),
			);
	}
	if (sides.includes("X")) rect(p, [x1, y0, z1], [0, 0, -d], [0, h, 0]);
	if (sides.includes("x")) rect(p, [x0, y0, z0], [0, 0, d], [0, h, 0]);
}

/** A bar of square section s from one point to another (a truss's chord or brace, a rail): its four sides, and its ends (a thin one's, a wire's, left out:
 * too small to see into). */
function bar(m: Model, material: string, from: V3, to: V3, s: number) {
	const p = part(m, material);
	const axis = unit(sub(to, from));
	const side = unit(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
	const up = cross(side, axis);
	const L = Math.hypot(...sub(to, from));
	const c = (q: V3, a: number, b: number): V3 => [0, 1, 2].map((k) => (q[k] as number) + (s / 2) * (a * (side[k] as number) + b * (up[k] as number))) as V3;
	const ring: V2[] = [
		[1, 1],
		[-1, 1],
		[-1, -1],
		[1, -1],
	];
	for (let i = 0; i < 4; i++) {
		const [a0, b0] = ring[i] as V2;
		const [a1, b1] = ring[(i + 1) % 4] as V2;
		face(
			p,
			[c(from, a0, b0), c(to, a0, b0), c(to, a1, b1), c(from, a1, b1)],
			[
				[0, 0],
				[L, 0],
				[L, s],
				[0, s],
			],
		);
	}
	if (s < 0.03) return;
	const cap: V2[] = [
		[0, 0],
		[s, 0],
		[s, s],
		[0, s],
	];
	face(
		p,
		ring.map(([a, b]) => c(from, a, b)),
		cap,
	);
	face(p, ring.map(([a, b]) => c(to, a, b)).reverse(), cap);
}

/** A window, a door or a sign on a wall facing +z, -z, +x or -x: its middle along the wall, its sill, its width and height, the wall's plane. */
function pane(m: Model, way: "Z" | "z" | "X" | "x", mid: number, y: number, w: number, h: number, plane: number, material: string, tile = 0) {
	const o = 0.03;
	const p = part(m, material);
	if (way === "Z") rect(p, [mid - w / 2, y, plane + o], [w, 0, 0], [0, h, 0], tile);
	if (way === "z") rect(p, [mid + w / 2, y, plane - o], [-w, 0, 0], [0, h, 0], tile);
	if (way === "X") rect(p, [plane + o, y, mid + w / 2], [0, 0, -w], [0, h, 0], tile);
	if (way === "x") rect(p, [plane - o, y, mid - w / 2], [0, 0, w], [0, h, 0], tile);
}

// ---- the pictures --------------------------------------------------------------------------------------------------

type RGB = [number, number, number];
interface Pic {
	w: number;
	h: number;
	px: Uint8Array;
	/** seen through as its alpha says (glass) */
	blend?: boolean;
}

function hash(i: number, j: number, k: number): number {
	let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
	h = Math.imul(h ^ (h >>> 13), 1103515245);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}
/** Tiling value noise, -1..1, u and v 0..1. */
function noise(u: number, v: number, cells: number, k: number): number {
	const [x, y] = [u * cells, v * cells];
	const [i, j] = [Math.floor(x), Math.floor(y)];
	const s = (f: number) => f * f * (3 - 2 * f);
	const [su, sv] = [s(x - i), s(y - j)];
	const w = (a: number) => ((a % cells) + cells) % cells;
	const h = (a: number, b: number) => hash(w(a), w(b), k);
	return ((h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv) * 2 - 1;
}
const grain = (u: number, v: number, k: number) => 0.5 * noise(u, v, 64, k) + 0.3 * noise(u, v, 16, k + 1) + 0.2 * noise(u, v, 4, k + 2);

function picture(w: number, h: number, at: (u: number, v: number) => RGB): Pic {
	const px = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const c = at((x + 0.5) / w, (y + 0.5) / h);
			px.set([...c.map((q) => Math.max(0, Math.min(255, Math.round(q)))), 255], (y * w + x) * 4);
		}
	return { w, h, px };
}
/** A plain colour with its grain (amount of it), and dirt run down it from its top (the picture's v 0) where said, and blotches where said. */
const plain = (c: RGB, k: number, amount = 0.06, dirt = 0, blotch = 0) =>
	picture(256, 256, (u, v) => {
		const streak = dirt * Math.max(0, noise(u, 0.5, 24, k + 9)) * (1 - v);
		const spots = blotch * Math.max(0, noise(u, v, 6, k + 11) + 0.4 * noise(u, v, 20, k + 12));
		const s = 1 + amount * grain(u, v, k) + 0.03 * noise(u, v, 2, k + 7) - streak - spots;
		return [c[0] * s, c[1] * s, c[2] * s];
	});
/** Trapezoidal steel sheets, their ribs along the picture's v (4 a metre: the picture a metre), a little rust and grime. */
const ribbed = (c: RGB, k: number, grime: number) =>
	picture(256, 256, (u, v) => {
		const f = (u * 4) % 1;
		const rib = f < 0.18 ? 1.12 : f < 0.26 || f > 0.92 ? 0.86 : 1;
		const run = grime * Math.max(0, noise(u, v * 0.2, 16, k) + 0.3 * noise(u, v, 4, k + 1));
		const s = rib * (1 + 0.05 * grain(u, v, k + 2)) - run;
		return [c[0] * s, c[1] * s, c[2] * s];
	});
/** A window: its frame round two panes, the sky dim in them. */
const windowPic = (frame: RGB, k: number) =>
	picture(128, 128, (u, v) => {
		if ([0, 0.5, 1].some((b) => Math.abs(u - b) < 0.04) || Math.abs(v) < 0.05 || Math.abs(v - 1) < 0.05) return frame;
		const s = 1 + 0.3 * (1 - v) + 0.1 * noise(u, v, 4, k);
		return [46 * s, 58 * s, 70 * s];
	});
/** Glass, a little blue and dim, seen through. */
const glassPic = (k: number): Pic => {
	const p = picture(64, 64, (u, v) => {
		const s = 1 + 0.05 * noise(u, v, 2, k);
		return [70 * s, 86 * s, 96 * s];
	});
	for (let i = 3; i < p.px.length; i += 4) p.px[i] = 92;
	return { ...p, blend: true };
};
/** A louvred window: its slats across, dark between them, a white frame. */
const louvre = picture(128, 128, (u, v) => {
	if (u < 0.05 || u > 0.95 || v < 0.06 || v > 0.94) return [214, 214, 208];
	return (v * 7) % 1 < 0.55 ? [176, 180, 182] : [38, 40, 44];
});
/** A door: a dark leaf in a white frame, its handle. */
const door = (leaf: RGB) =>
	picture(128, 256, (u, v) => {
		if (u < 0.07 || u > 0.93 || v < 0.035) return [214, 214, 208];
		if (Math.abs(u - 0.8) < 0.03 && Math.abs(v - 0.55) < 0.02) return [190, 190, 186];
		const s = 1 + 0.05 * grain(u, v, 401);
		return [leaf[0] * s, leaf[1] * s, leaf[2] * s];
	});
/** The WC's sign: a white plate, two dark figures. */
const wcSign = picture(128, 128, (u, v) => {
	if (u < 0.04 || u > 0.96 || v < 0.04 || v > 0.96) return [40, 40, 40];
	const fig = (cx: number) => Math.hypot(u - cx, v - 0.28) < 0.07 || (Math.abs(u - cx) < 0.08 && v > 0.4 && v < 0.85);
	return fig(0.3) || fig(0.7) ? [36, 52, 96] : [236, 236, 232];
});

/** Yellow and black stripes, slanted, a bollard's paint. */
const stripes = picture(128, 128, (u, v) => {
	const s = 1 + 0.06 * grain(u, v, 541);
	return ((u + v) * 4) % 1 < 0.5 ? [228 * s, 186 * s, 30 * s] : [26 * s, 26 * s, 24 * s];
});
/** White cupboards: a door every half metre (the picture a metre), their gaps and handles, grime low on them. */
const cupboards = picture(256, 256, (u, v) => {
	const f = (u * 2) % 1;
	if (f < 0.012 || f > 0.988 || v < 0.02) return [120, 120, 116];
	if (Math.abs(f - 0.9) < 0.012 && Math.abs(v - 0.3) < 0.06) return [90, 90, 88];
	const s = 1 + 0.04 * grain(u, v, 543) - 0.12 * Math.max(0, v - 0.75) * (1 + noise(u, v, 8, 544));
	return [222 * s, 222 * s, 216 * s];
});
/** A wall of rough stones laid in pale mortar, grey and brown, of many sizes, lichen on some (the picture a metre each way): each stone the cell about
 * its point, the points scattered over a grid, rows of them uneven. */
const rubble = picture(256, 256, (u, v) => {
	const n = 10;
	const at = (i: number, j: number): V2 => {
		const ii = ((i % n) + n) % n;
		const jj = ((j % n) + n) % n;
		return [(i + 0.5 + 0.8 * (hash(ii, jj, 551) - 0.5)) / n, (j + 0.5 + 0.55 * (hash(ii, jj, 552) - 0.5)) / n];
	};
	const [ci, cj] = [Math.floor(u * n), Math.floor(v * n)];
	let best = 9;
	let next = 9;
	let id = 0;
	for (let di = -2; di <= 2; di++)
		for (let dj = -2; dj <= 2; dj++) {
			const [px, py] = at(ci + di, cj + dj);
			// (stones wider than high)
			const d = Math.hypot((u - px) * n * 0.75, (v - py) * n * 1.15);
			if (d < best) {
				next = best;
				best = d;
				id = ((((ci + di) % n) + n) % n) * 17 + ((((cj + dj) % n) + n) % n);
			} else if (d < next) next = d;
		}
	const s0 = 1 + 0.05 * grain(u, v, 556);
	if (next - best < 0.08) return [128 * s0, 124 * s0, 116 * s0];
	const t = hash(id, 1, 553);
	const base: RGB = t < 0.35 ? [104, 100, 94] : t < 0.65 ? [112, 104, 92] : t < 0.85 ? [96, 94, 90] : [120, 116, 108];
	const s = 1 + 0.12 * grain(u, v, 554) - 0.3 * Math.max(0, 0.16 - (next - best));
	const moss = Math.max(0, noise(u, v, 5, 555) - 0.5) * 0.7;
	return [base[0] * s * (1 - moss) + 92 * moss, base[1] * s * (1 - moss) + 100 * moss, base[2] * s * (1 - moss) + 58 * moss];
});

/** The strokes of a digit, in a box 0 to 1 (x right, y down): its lines' points. */
const oval = (cx: number, cy: number, rx: number, ry: number): V2[] =>
	Array.from({ length: 25 }, (_, i) => [cx + rx * Math.sin((i / 24) * 2 * Math.PI), cy - ry * Math.cos((i / 24) * 2 * Math.PI)] as V2);
const SIX: V2[] = [
	[0.7, 0.12],
	[0.5, 0.1],
	[0.33, 0.19],
	[0.25, 0.42],
	[0.24, 0.7],
	[0.34, 0.87],
	[0.52, 0.91],
	[0.7, 0.84],
	[0.77, 0.67],
	[0.71, 0.51],
	[0.53, 0.45],
	[0.36, 0.5],
	[0.25, 0.62],
];
const DIGITS: V2[][][] = [
	[oval(0.5, 0.5, 0.27, 0.4)],
	[
		[
			[0.32, 0.25],
			[0.54, 0.1],
			[0.54, 0.9],
		],
	],
	[
		[
			[0.24, 0.27],
			[0.32, 0.14],
			[0.5, 0.1],
			[0.68, 0.14],
			[0.76, 0.28],
			[0.72, 0.44],
			[0.24, 0.9],
			[0.79, 0.9],
		],
	],
	[
		[
			[0.24, 0.18],
			[0.4, 0.1],
			[0.62, 0.1],
			[0.75, 0.2],
			[0.75, 0.36],
			[0.6, 0.47],
			[0.42, 0.48],
		],
		[
			[0.6, 0.48],
			[0.77, 0.6],
			[0.77, 0.78],
			[0.62, 0.9],
			[0.38, 0.9],
			[0.22, 0.8],
		],
	],
	[
		[
			[0.66, 0.9],
			[0.66, 0.1],
			[0.2, 0.66],
			[0.82, 0.66],
		],
	],
	[
		[
			[0.76, 0.1],
			[0.31, 0.1],
			[0.27, 0.46],
			[0.45, 0.4],
			[0.65, 0.42],
			[0.77, 0.56],
			[0.77, 0.75],
			[0.63, 0.9],
			[0.38, 0.9],
			[0.22, 0.8],
		],
	],
	[SIX],
	[
		[
			[0.22, 0.1],
			[0.78, 0.1],
			[0.42, 0.9],
		],
	],
	[oval(0.5, 0.29, 0.21, 0.19), oval(0.5, 0.69, 0.26, 0.21)],
	[SIX.map(([x, y]): V2 => [1 - x, 1 - y])],
];
/** How far (u, v) is from a line's nearest stroke. */
function strokeDistance(u: number, v: number, line: V2[]): number {
	let best = 9;
	for (let i = 0; i + 1 < line.length; i++) {
		const [ax, ay] = line[i] as V2;
		const [bx, by] = line[i + 1] as V2;
		const [dx, dy] = [bx - ax, by - ay];
		const t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy || 1)));
		best = Math.min(best, Math.hypot(u - ax - t * dx, v - ay - t * dy));
	}
	return best;
}
/** The boxes' numbers, 1 to 12, black on white plates: four across, three down, each a plate (a thin dark rim round it). */
const NUMBERS = { across: 4, down: 4 };
const boxNumbers = picture(512, 512, (u, v) => {
	const [i, j] = [Math.floor(u * NUMBERS.across), Math.floor(v * NUMBERS.down)];
	const [fu, fv] = [u * NUMBERS.across - i, v * NUMBERS.down - j];
	const s = 1 + 0.03 * grain(u, v, 561);
	if (fu < 0.03 || fu > 0.97 || fv < 0.03 || fv > 0.97) return [60 * s, 60 * s, 58 * s];
	const n = j * NUMBERS.across + i + 1;
	const ds = String(n).split("").map(Number);
	// (a digit's box: one in the middle, two side by side, narrower)
	const w = ds.length === 1 ? 0.62 : 0.46;
	const x0 = 0.5 - (w * ds.length) / 2;
	for (const [k, d] of ds.entries()) {
		const lu = (fu - x0 - k * w) / w;
		const lv = (fv - 0.12) / 0.76;
		if (lu < -0.2 || lu > 1.2) continue;
		if ((DIGITS[d] as V2[][]).some((line) => strokeDistance(lu, lv, line) < (ds.length === 1 ? 0.085 : 0.1))) return [24 * s, 24 * s, 24 * s];
	}
	return [236 * s, 234 * s, 228 * s];
});

/** The word on the scale's shelter's sign, its letters of five dots by seven: dark on a white plate, a dark edge round it. */
const LETTERS: Record<string, string[]> = {
	B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
	A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
	L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
	N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
	Ç: ["01110", "10001", "10000", "10000", "10001", "01110", "00100"],
};
const scaleSign = picture(256, 64, (u, v) => {
	const word = [..."BALANÇA"];
	if (u < 0.015 || u > 0.985 || v < 0.06 || v > 0.94) return [40, 44, 60];
	const cell = 0.9 / word.length;
	const i = Math.floor((u - 0.05) / cell);
	const lu = ((u - 0.05) / cell - i) * 6;
	const lv = ((v - 0.2) / 0.6) * 7;
	const rows = LETTERS[word[i] ?? ""];
	const on = rows !== undefined && lu < 5 && lv >= 0 && lv < 7 && rows[Math.floor(lv)]?.[Math.floor(lu)] === "1";
	return on ? [26, 30, 44] : [232, 232, 226];
});
/** Upright boards, dark and weathered, eight a metre's picture, a gap between each two. */
const boards = picture(256, 256, (u, v) => {
	const f = (u * 8) % 1;
	const each = noise(Math.floor(u * 8) / 8 + 0.06, 0.5, 8, 577);
	const s = (f < 0.05 ? 0.5 : 1) * (1 + 0.12 * grain(u, v, 575) + 0.1 * each - 0.1 * v);
	return [92 * s, 74 * s, 58 * s];
});

const BLUE: RGB = [34, 78, 168];
const PICS: Record<string, Pic> = {
	// (the hall: its posts painted a strong blue, its trusses and purlins a darker one; its sheets galvanised, grey under, paler over; its back wall
	// concrete painted blue as in the 2021 video, a little run with grime; the track side's low wall and the stalls painted blue; the valance white)
	PitSteel: plain([24, 40, 86], 501, 0.05, 0.04),
	PitPost: plain(BLUE, 519, 0.05, 0.06),
	PitSheetUnder: ribbed([132, 136, 136], 503, 0.1),
	PitSheetTop: ribbed([104, 106, 106], 505, 0.12),
	PitWallBack: plain([50, 76, 150], 507, 0.1, 0.14, 0.08),
	PitWallBlue: plain([40, 70, 158], 509, 0.08, 0.1, 0.05),
	PitCoping: plain([120, 126, 136], 511, 0.08),
	// (the boards behind the tyre walls: white sheets, a little run with grime, on rusty posts)
	BoardFace: plain([214, 217, 214], 541, 0.03, 0.06, 0.03),
	BoardPost: plain([118, 66, 48], 543, 0.1, 0.05),
	PitStall: plain([36, 66, 150], 513, 0.07, 0.05),
	PitBench: plain([30, 58, 140], 515, 0.08, 0, 0.05),
	PitValance: plain([226, 226, 220], 517, 0.04, 0.12),
	PitLedge: plain([168, 168, 160], 533, 0.1, 0, 0.12),
	PitBollard: stripes,
	PitCupboard: cupboards,
	// (the boxes' number plates: their numbers, their edges white)
	BoxNumbers: boxNumbers,
	PlateEdge: plain([230, 228, 222], 537, 0.03),
	// (the stone wall along the pit exit)
	StoneWall: rubble,
	StoneTop: plain([132, 128, 118], 539, 0.12, 0, 0.1),
	// (the retaining wall behind the east corner's tyre walls: concrete painted white, run with grime from its top, its coping grey)
	// (the low wall round the pit entry's apron: concrete painted blue, faded and run with grime)
	ApronWall: plain([88, 102, 142], 541, 0.12, 0.3, 0.16),
	// (the race control: dark blue under a yellow band, white over it; its windows dark glass in white frames, louvres, doors, its sign; its slab's
	// edge blue; its stair blue steel)
	ControlBlue: plain([30, 46, 112], 521, 0.05, 0.08),
	ControlYellow: plain([232, 190, 40], 523, 0.05),
	ControlWhite: plain([228, 228, 222], 525, 0.04, 0.1),
	ControlSlab: plain([150, 150, 146], 527, 0.1),
	ControlEdge: plain([30, 50, 112], 529, 0.05, 0.06),
	ControlWindow: windowPic([216, 216, 210], 531),
	ControlLouvre: louvre,
	ControlDoor: door([56, 60, 66]),
	ControlSign: wcSign,
	// (the race control's upper room, seen through its glass: the glass, its blue frames, the room's plaster, its floor, a long desk under the
	// windows to the track, its screens, its ceiling lamps' diffusers, lit at night by the track's Custom Shaders Patch config)
	ControlGlass: glassPic(547),
	ControlFrame: plain([52, 96, 170], 549, 0.03),
	ControlPlaster: plain([214, 210, 198], 551, 0.08),
	ControlFloor: plain([150, 146, 138], 553, 0.1, 0, 0.1),
	ControlDesk: plain([70, 72, 76], 555, 0.05),
	ControlScreen: plain([20, 22, 26], 557, 0.02),
	ControlLamp: plain([246, 242, 230], 559, 0.01),
	// (the hall's lamps: battens of two fluorescent tubes under its roof, their tubes lit at night; floodlights under its front eave to the track,
	// their housings dark grey, their lenses lit at night)
	PitLamp: plain([246, 244, 236], 561, 0.01),
	PitLampBody: plain([200, 202, 200], 563, 0.03),
	PitFlood: plain([52, 54, 58], 565, 0.04),
	PitFloodLens: plain([236, 236, 228], 567, 0.01),
	// (the scale's shelter's sign; the house behind the east corner, its walls a light blue, its roof of pale sheets, its porch's posts of wood; the
	// long shed beside it of dark boards)
	ScaleSign: scaleSign,
	HouseBlue: plain([150, 186, 214], 571, 0.05, 0.1),
	HouseRoof: ribbed([178, 180, 176], 573, 0.14),
	HouseTimber: plain([96, 72, 50], 579, 0.1),
	ShedBoards: boards,
	// (the shed's roof of old sheets gone dark; the wires of the fence along the bank behind the east corner)
	ShedRoof: ribbed([112, 112, 106], 581, 0.18),
	FenceWire: plain([126, 128, 128], 583, 0.02),
};

// ---- the models ----------------------------------------------------------------------------------------------------

/** metres the walls and posts go into the ground, for the slopes they stand on */
const BELOW = -0.6;
const MADE: Record<string, Model> = {};
/** Models' solid parts (the catalogue's solids, printed as they are made): their posts, walls, stalls; the lane and the roof left open. */
const SOLIDS = new Map<Model, [V3, V3][]>();
const solid = (m: Model, lo: V3, hi: V3) => SOLIDS.set(m, [...(SOLIDS.get(m) ?? []), [lo, hi]]);
/** Each model's night lights (the catalogue's: a series of the editor's models/library/lights.json, where, and the way it faces), by its id. */
type Light = { series: string; at: V3; facing?: V3 };
const LIGHTS: Record<string, Light[]> = {};
let making = "";
const r3 = (a: V3): V3 => a.map((v) => Math.round(v * 1000) / 1000) as V3;
const light = (series: string, at: V3, facing?: V3) => {
	LIGHTS[making] = [...(LIGHTS[making] ?? []), { series, at: r3(at), ...(facing ? { facing: r3(unit(facing)) } : {}) }];
};
const model = (id: string, fill: (m: Model) => void) => {
	const m: Model = new Map();
	making = id;
	fill(m);
	MADE[id] = m;
};

// The hall, across it (z): its back (-z) to the car park, its front (+z) to the track, 12 m between its eaves; its roof ridged, 3.4 m at both eaves
// and 4.6 m at its ridge along its middle (the 2019 video shows its gable from the pit entry, the 2021 one its front slope from the infield, the
// satellite picture its ridge's end). Along it (x) bays of 5.22 m, a truss and a post at each side at each bay's start. Its front posts and the wall
// between them stand 2.35 m in from the front eave (the 2021 and 2024 videos): the roof reaches out over the tyres before it and the grass.
const HALL = {
	bay: 5.22,
	side: 5.775,
	/** the last bay's length; how far the roof starts before the first bay's post */
	last: 5.62,
	lead: 0.7,
	back: -6,
	front: 6,
	eave: 3.4,
	ridge: 4.6,
	/** the back wall (its middle, its height), the front wall's, the posts' rows */
	wallBack: -5.75,
	wallBackH: 1.42,
	wallFront: 3.65,
	wallFrontH: 1.1,
	postBack: -5.5,
	postFront: 3.65,
	/** the valance under the back eave: how deep */
	valance: 1.25,
};
/** The roof's underside's height across the hall. */
const roofY = (z: number) => HALL.eave + (HALL.ridge - HALL.eave) * (1 - Math.abs(z) / HALL.front);
/** The trusses' lower chords' height: level, a little under the eaves. */
const CHORD = HALL.eave - 0.14;

/** A truss across the hall at x, from z0 to z1: its upper chords under the sheets up to the ridge, its lower chord level between the eaves, posts and
 * braces between them, the braces leaning to the ridge. */
function truss(m: Model, x: number, z0: number, z1: number) {
	const top = (z: number): V3 => [x, roofY(z) - 0.09, z];
	const low = (z: number): V3 => [x, CHORD, z];
	if (z0 < 0 && z1 > 0) {
		bar(m, "PitSteel", top(z0), top(0), 0.09);
		bar(m, "PitSteel", top(0), top(z1), 0.09);
	} else bar(m, "PitSteel", top(z0), top(z1), 0.09);
	bar(m, "PitSteel", low(z0), low(z1), 0.09);
	const n = Math.max(2, Math.round((z1 - z0) / 1.2));
	const at = (i: number) => z0 + ((z1 - z0) * i) / n;
	for (let i = 0; i <= n; i++) {
		const z = at(i);
		if (roofY(z) - 0.09 - CHORD > 0.15) bar(m, "PitSteel", low(z), top(z), 0.05);
		if (i < n) {
			const zn = at(i + 1);
			const rising = (z + zn) / 2 < 0;
			bar(m, "PitSteel", rising ? low(z) : top(z), rising ? top(zn) : low(zn), 0.05);
		}
	}
}

/** A girder along the hall at z, from x0 to x1, its foot at y: two chords and braces, so deep. */
function girder(m: Model, z: number, x0: number, x1: number, y: number, deep: number) {
	bar(m, "PitSteel", [x0, y, z], [x1, y, z], 0.08);
	bar(m, "PitSteel", [x0, y + deep, z], [x1, y + deep, z], 0.08);
	const n = Math.max(2, Math.round((x1 - x0) / 1));
	for (let i = 0; i < n; i++) {
		const a = x0 + ((x1 - x0) * i) / n;
		const b = x0 + ((x1 - x0) * (i + 1)) / n;
		bar(m, "PitSteel", [a, i % 2 ? y + deep : y, z], [b, i % 2 ? y : y + deep, z], 0.04);
	}
}
/** The girder along a row of posts, under the trusses' lower chords; the one under the ridge, between the chords. */
const eaveGirder = (m: Model, z: number, x0: number, x1: number) => girder(m, z, x0, x1, CHORD - 0.4, 0.3);
const ridgeGirder = (m: Model, x0: number, x1: number) => girder(m, 0, x0, x1, CHORD, 0.5);

/** A post from the ground to the trusses' lower chords at (x, z): an I of steel, its flanges along the hall. */
function post(m: Model, x: number, z: number) {
	const top = CHORD;
	box(m, "PitPost", [x - 0.1, BELOW, z - 0.1], [x + 0.1, top, z - 0.085], 1, "yY");
	box(m, "PitPost", [x - 0.1, BELOW, z + 0.085], [x + 0.1, top, z + 0.1], 1, "yY");
	box(m, "PitPost", [x - 0.015, BELOW, z - 0.085], [x + 0.015, top, z + 0.085], 1, "yYzZ");
	solid(m, [x - 0.1, BELOW, z - 0.1], [x + 0.1, top, z + 0.1]);
}

/** The roof's sheets over x0..x1 from the back eave to the front's (or to z1, short of it): a slope each side of the ridge, over and under. */
function sheets(m: Model, x0: number, x1: number, z1: number) {
	const at = (x: number, z: number, d = 0): V3 => [x, roofY(z) + d, z];
	const zb = HALL.back;
	// (the sheets' ribs down the slope: the picture's u along the hall)
	const uv = (x: number, z: number): V2 => [x, z];
	const top = part(m, "PitSheetTop");
	const under = part(m, "PitSheetUnder");
	const slopes: [number, number][] =
		z1 > 0
			? [
					[zb, 0],
					[0, z1],
				]
			: [[zb, z1]];
	for (const [za, zc] of slopes) {
		// (the outline, back first, anticlockwise from below; turned for the face over it)
		const ring: V2[] = [
			[x0, za],
			[x1, za],
			[x1, zc],
			[x0, zc],
		];
		const over = ring.slice().reverse();
		face(
			top,
			over.map(([x, z]) => at(x, z, 0.06)),
			over.map(([x, z]) => uv(x, z)),
		);
		face(
			under,
			ring.map(([x, z]) => at(x, z)),
			ring.map(([x, z]) => uv(x, z)),
		);
	}
	// (the sheets' edges: the back's and the front's, a thin band; between the two sheets at their ends along the hall, and at a slope's upper end
	// short of the front eave: the hall's ends are seen, the others are inside it)
	box(m, "PitValance", [x0, roofY(zb) - 0.02, zb - 0.04], [x1, roofY(zb) + 0.1, zb], 1);
	if (z1 === HALL.front) box(m, "PitValance", [x0, roofY(z1) - 0.02, z1], [x1, roofY(z1) + 0.1, z1 + 0.04], 1);
	const edge = part(m, "PitValance");
	const band = (a: V2, b: V2) =>
		face(
			edge,
			[at(a[0], a[1]), at(b[0], b[1]), at(b[0], b[1], 0.06), at(a[0], a[1], 0.06)],
			[
				[0, 0.06],
				[Math.hypot(b[0] - a[0], b[1] - a[1]), 0.06],
				[Math.hypot(b[0] - a[0], b[1] - a[1]), 0],
				[0, 0],
			],
		);
	for (const [za, zc] of slopes) {
		band([x0, za], [x0, zc]);
		band([x1, zc], [x1, za]);
	}
	if (z1 !== HALL.front) band([x0, z1], [x1, z1]);
	// (purlins under the sheets, along the hall, a metre and a half apart)
	for (let z = zb + 0.6; z < z1 - 0.3; z += 1.45) box(m, "PitSteel", [x0, roofY(z) - 0.15, z - 0.03], [x1, roofY(z) - 0.01, z + 0.03], 1);
}

/** The back: the low concrete wall from x0 to x1, its coping (none where it is open, the way out to the road behind: a striped bollard at the walls'
 * ends either side instead); the white valance under the eave. */
function back(m: Model, x0: number, x1: number, open = false) {
	const z = HALL.wallBack;
	if (open)
		for (const a of [x0 + 0.3, x1 - 0.3]) {
			box(m, "PitBollard", [a - 0.08, BELOW, z - 0.08], [a + 0.08, 0.75, z + 0.08], 0.6, "y");
			solid(m, [a - 0.08, BELOW, z - 0.08], [a + 0.08, 0.75, z + 0.08]);
		}
	else {
		// (their ends closed: the hall's ends and the gap's sides are seen, the others are inside the wall)
		box(m, "PitWallBack", [x0, BELOW, z - 0.1], [x1, HALL.wallBackH, z + 0.1], 2, "yY");
		box(m, "PitCoping", [x0, HALL.wallBackH, z - 0.12], [x1, HALL.wallBackH + 0.05, z + 0.12], 1);
		solid(m, [x0, BELOW, z - 0.12], [x1, HALL.wallBackH + 0.05, z + 0.12]);
	}
	const y = HALL.eave;
	box(m, "PitValance", [x0, y - HALL.valance, HALL.back - 0.02], [x1, y, HALL.back + 0.02], 1);
}

/** The stalls (the boxes), a bay each: at its start (x0) a low blue wall from the post out to the lane's edge (4.7 m), a long bench along it; a big blue
 * chest with a lid against the track side's wall at its other end. */
const STALL = { edge: -1.08, sideH: 1.05, side: 0.16 };
function stall(m: Model, x0: number, x1: number, { side = true, contents = true } = {}) {
	const zw = HALL.wallFront - 0.1;
	if (side) {
		const p0: V3 = [x0 - STALL.side / 2, BELOW, STALL.edge];
		const p1: V3 = [x0 + STALL.side / 2, STALL.sideH, zw];
		box(m, "PitStall", p0, p1, 1, "y");
		solid(m, p0, p1);
		const bx = x0 + STALL.side / 2 + 0.2;
		const [b0, b1] = [STALL.edge + 0.15, STALL.edge + 3.35];
		box(m, "PitBench", [bx - 0.17, 0.42, b0], [bx + 0.17, 0.47, b1], 1);
		for (const a of [b0 + 0.3, (b0 + b1) / 2, b1 - 0.3]) box(m, "PitBench", [bx - 0.15, 0, a - 0.04], [bx + 0.15, 0.42, a + 0.04], 1, "yY");
	}
	if (!contents) return;
	const c0: V3 = [x1 - 1.75, 0, zw - 0.7];
	const c1: V3 = [x1 - 0.35, 0.88, zw - 0.02];
	box(m, "PitBench", c0, c1, 1, "y");
	box(m, "PitBench", [c0[0] - 0.04, 0.88, c0[2] - 0.04], [c1[0] + 0.04, 0.94, c1[2]], 1);
	solid(m, c0, [c1[0], 0.94, c1[2]]);
}

/** A batten of two fluorescent tubes 2.4 m long across the hall (along z) from z0, at x, hung under the purlins on two rods; its light (Building lamps)
 * under it. */
function batten(m: Model, x: number, z0: number) {
	const z1 = z0 + 2.4;
	const y = CHORD - 0.12;
	box(m, "PitLampBody", [x - 0.09, y, z0], [x + 0.09, y + 0.06, z1], 1);
	for (const s of [-1, 1]) bar(m, "PitLamp", [x + s * 0.045, y - 0.02, z0 + 0.05], [x + s * 0.045, y - 0.02, z1 - 0.05], 0.035);
	for (const z of [z0 + 0.2, z1 - 0.2]) bar(m, "PitSteel", [x, y + 0.06, z], [x, roofY(z) - 0.15, z], 0.015);
	light("Building lamps", [x, y - 0.1, (z0 + z1) / 2], [0, -1, 0]);
}

/** A floodlight under the front eave at x, on a bracket from the roof, aimed out over the track and down; its light (Eave floods). */
function flood(m: Model, x: number) {
	const z = HALL.front - 0.2;
	const y = roofY(z) - 0.45;
	box(m, "PitFlood", [x - 0.2, y, z - 0.18], [x + 0.2, y + 0.28, z], 1);
	rect(part(m, "PitFloodLens"), [x - 0.17, y + 0.03, z + 0.005], [0.34, 0, 0], [0, 0.22, 0], 0);
	bar(m, "PitSteel", [x, y + 0.28, z - 0.09], [x, roofY(z - 0.09) - 0.01, z - 0.09], 0.04);
	light("Eave floods", [x, y + 0.14, z + 0.05], [0, -0.45, 0.89]);
}

/** The front: the low blue wall from x0 to x1, its coping. */
function front(m: Model, x0: number, x1: number) {
	const z = HALL.wallFront;
	box(m, "PitWallBlue", [x0, BELOW, z - 0.1], [x1, HALL.wallFrontH, z + 0.1], 2, "yY");
	box(m, "PitCoping", [x0, HALL.wallFrontH, z - 0.12], [x1, HALL.wallFrontH + 0.05, z + 0.12], 1);
	solid(m, [x0, BELOW, z - 0.12], [x1, HALL.wallFrontH + 0.05, z + 0.12]);
}

/** A bay of the hall from x0 to x1: its roof, purlins and girders; a truss and its posts at its start; its back and front; its stall. The first one's roof
 * and front start before its post, against the race control (its stall open to it); the last one has a truss and its posts at its end too, the hall's
 * open gable, and nothing in its stall. */
function bay(m: Model, x0: number, x1: number, ends: { first?: boolean; last?: boolean; open?: boolean } = {}) {
	const z1 = HALL.front;
	const zt = HALL.postFront;
	const xs = ends.first ? x0 - HALL.lead : x0;
	sheets(m, xs, x1, z1);
	eaveGirder(m, HALL.postBack, xs, x1);
	ridgeGirder(m, xs, x1);
	eaveGirder(m, zt, xs, x1);
	for (const x of ends.last ? [x0, x1 - 0.1] : [x0]) {
		truss(m, x, HALL.back + 0.15, z1 - 0.15);
		post(m, x, HALL.postBack);
		post(m, x, zt);
	}
	back(m, xs, x1, ends.open);
	front(m, xs, x1);
	// (its lamps: a batten over the lane, one over the stall, a floodlight under the front eave to the track)
	const mid = (x0 + x1) / 2;
	batten(m, mid, -4.6);
	batten(m, mid, 0.2);
	flood(m, mid);
	stall(m, x0, x1, { side: !ends.first, contents: !ends.last });
}

const B = HALL.bay / 2;
model("pit_hall_bay", (m) => bay(m, -B, B));
// (the bay with no wall at its back: the way out of the pit lane onto the gravel road behind the hall)
model("pit_hall_bay_gap", (m) => bay(m, -B, B, { open: true }));
// (the first bay, against the race control)
model("pit_hall_bay_first", (m) => bay(m, -B, B, { first: true }));
// (the hall's last bay, where the lane turns in: the hall's open gable at its end)
model("pit_hall_bay_end", (m) => bay(m, -HALL.last / 2, HALL.last / 2, { last: true }));

/** A bay beside the race control, over the lane only: its roof from the back to the building's side (z1), a post at the back; its trusses' front ends
 * on the building. */
function sideBay(m: Model, x0: number, x1: number, end: boolean) {
	const z1 = -0.9;
	sheets(m, x0, x1, z1);
	eaveGirder(m, HALL.postBack, x0, x1);
	truss(m, x0, HALL.back + 0.15, z1);
	post(m, x0, HALL.postBack);
	if (end) {
		truss(m, x1, HALL.back + 0.15, z1);
		post(m, x1, HALL.postBack);
	}
	back(m, x0, x1);
	batten(m, (x0 + x1) / 2, -4.6);
	// (a concrete ledge along the back wall's foot, a seat and a shelf)
	const z0 = HALL.wallBack + 0.1;
	box(m, "PitLedge", [x0, BELOW, z0], [x1, 0.45, z0 + 0.42], 1, "y");
	solid(m, [x0, BELOW, z0], [x1, 0.45, z0 + 0.42]);
}
const S = HALL.side / 2;
model("pit_hall_side", (m) => sideBay(m, -S, S, false));
// (the one at the hall's very end: a truss at both its ends; its start, -x, the hall's end)
model("pit_hall_side_end", (m) => sideBay(m, -S, S, true));

// The race control at the hall's end: 8.9 m along the hall (x), 5.6 m across it (z) under a slab of 11.1 by 7.8 m, its front (+z) to the track, its lane side (-z) under the hall's
// roof. Its lower storey dark blue up to a yellow band at 2.6 m, white over it; its upper room's floor at 3.2 m, a band of windows round it from 4 m,
// over the hall's roof, wide windows of four panes; a slab over all at 6 m, well out over its walls, its edge dark blue, a yellow strip under it, a
// low hipped roof of sheets on it; a street lamp on its roof, another on a long arm to the track, a floodlight over the stair.
// A glass door, louvres and the WC's sign along its lane side; a steel stair up its end (-x), closed in blue under it, railed, from its lane side to
// a landing at its front corner, the upper room's wide door there.
const CONTROL = { x: 4.45, z: 2.8, band: 2.6, bandTop: 2.9, floor: 3.2, top: 6, over: 1.1, wall: 0.2 };

/** A side of the upper storey: the way along it (right as seen from outside), the way out of it, its plane's distance out and its half length. */
type Side = { e: V3; n: V3; c: number; half: number };
/** A hole in a side: from s0 to s1 along it, y0 to y1 up. */
type Hole = [number, number, number, number];
/** A point of a side: s along it, y up, d in from its outer face. */
const onSide = (sd: Side, s: number, y: number, d: number): V3 => [sd.e[0] * s + sd.n[0] * (sd.c - d), y, sd.e[2] * s + sd.n[2] * (sd.c - d)];
const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** A quad of four points, its face turned toward want. */
function quadTo(p: Part, pts: V3[], want: V3) {
	const [a, b, c] = pts as [V3, V3, V3];
	const ok = dot(cross(sub(b, a), sub(c, a)), want) > 0;
	const uv: V2[] = [
		[0, 0],
		[1, 0],
		[1, 1],
		[0, 1],
	];
	face(p, ok ? pts : pts.slice().reverse(), ok ? uv : uv.slice().reverse());
}

/** A side of the upper storey from y0 to y1, white outside, plastered inside (between the room's floor and ceiling), its holes through it: each hole's
 * reveals white, a blue frame in it, a bar between each two of its panes, glass you see the room through. */
function sideWithHoles(m: Model, sd: Side, y0: number, y1: number, holes: Hole[], room: [number, number]) {
	const T = CONTROL.wall;
	const ss = [...new Set([-sd.half, sd.half, ...holes.flatMap((h) => [h[0], h[1]])])].sort((a, b) => a - b);
	const ys = [...new Set([y0, y1, ...room, ...holes.flatMap((h) => [h[2], h[3]])])].sort((a, b) => a - b);
	const outer = part(m, "ControlWhite");
	const inner = part(m, "ControlPlaster");
	for (let i = 0; i + 1 < ss.length; i++)
		for (let j = 0; j + 1 < ys.length; j++) {
			const [sa, sb, ya, yb] = [ss[i] as number, ss[i + 1] as number, ys[j] as number, ys[j + 1] as number];
			const [sm, ym] = [(sa + sb) / 2, (ya + yb) / 2];
			if (holes.some(([h0, h1, v0, v1]) => sm > h0 && sm < h1 && ym > v0 && ym < v1)) continue;
			rect(outer, onSide(sd, sa, ya, 0), times(sd.e, sb - sa), [0, yb - ya, 0], 3);
			// (inside: in the room only, short of the sides across it)
			const [ia, ib] = [Math.max(sa, -sd.half + T), Math.min(sb, sd.half - T)];
			if (ib > ia && ym > room[0] && ym < room[1]) rect(inner, onSide(sd, ib, ya, T), times(sd.e, -(ib - ia)), [0, yb - ya, 0], 2);
		}
	const G = 0.07;
	for (const [h0, h1, v0, v1] of holes) {
		const q = (s: number, y: number, d: number) => onSide(sd, s, y, d);
		quadTo(outer, [q(h0, v0, 0), q(h1, v0, 0), q(h1, v0, T), q(h0, v0, T)], [0, 1, 0]);
		quadTo(outer, [q(h0, v1, 0), q(h1, v1, 0), q(h1, v1, T), q(h0, v1, T)], [0, -1, 0]);
		quadTo(outer, [q(h0, v0, 0), q(h0, v1, 0), q(h0, v1, T), q(h0, v0, T)], sd.e);
		quadTo(outer, [q(h1, v0, 0), q(h1, v1, 0), q(h1, v1, T), q(h1, v0, T)], times(sd.e, -1));
		const glass = part(m, "ControlGlass");
		const pane = [q(h0, v0, G), q(h1, v0, G), q(h1, v1, G), q(h0, v1, G)];
		quadTo(glass, pane, sd.n);
		quadTo(glass, pane, times(sd.n, -1));
		const f = 0.025;
		for (const [a, b] of [
			[q(h0, v0 + f, G), q(h1, v0 + f, G)],
			[q(h0, v1 - f, G), q(h1, v1 - f, G)],
			[q(h0 + f, v0, G), q(h0 + f, v1, G)],
			[q(h1 - f, v0, G), q(h1 - f, v1, G)],
		] as [V3, V3][])
			bar(m, "ControlFrame", a, b, 0.05);
		// (its panes some 0.62 m wide, a bar between each two)
		const panes = Math.max(1, Math.round((h1 - h0) / 0.62));
		for (let k = 1; k < panes; k++) bar(m, "ControlFrame", q(h0 + ((h1 - h0) * k) / panes, v0, G), q(h0 + ((h1 - h0) * k) / panes, v1, G), 0.05);
	}
}
model("race_control_guapore", (m) => {
	const { x, z, band, bandTop, floor, top, over } = CONTROL;
	solid(m, [-x, BELOW, -z], [x, top + 0.3, z]);
	box(m, "ControlBlue", [-x, BELOW, -z], [x, band, z], 3, "yY");
	box(m, "ControlYellow", [-x - 0.01, band, -z - 0.01], [x + 0.01, bandTop, z + 0.01], 1, "yY");
	// (the upper storey: its sides round a room, a band of windows round it you see into it through, broken at its end over the stair by the door)
	// (the windows as the videos show them: three wide ones of four panes to the track, 2.66 m each, narrow piers between them; one of four panes at
	// the stair's end, toward the lane; 1.27 m high, their sills 1.2 m over the room's floor)
	const wy = 4.4;
	const wh = 1.27;
	const ceiling = top - 0.25;
	/** so many windows of a width along a side, a pier between each two, the row in the side's middle */
	const holes = (n: number, w: number, pier: number): Hole[] => {
		const out: Hole[] = [];
		const from = -(n * w + (n - 1) * pier) / 2;
		for (let i = 0; i < n; i++) out.push([from + i * (w + pier), from + i * (w + pier) + w, wy, wy + wh]);
		return out;
	};
	const sides: [Side, Hole[]][] = [
		[{ e: [1, 0, 0], n: [0, 0, 1], c: z, half: x }, holes(3, 2.66, 0.24)],
		[{ e: [-1, 0, 0], n: [0, 0, -1], c: z, half: x }, holes(3, 2.66, 0.24)],
		[{ e: [0, 0, -1], n: [1, 0, 0], c: x, half: z }, holes(2, 2.4, 0.24)],
		[{ e: [0, 0, 1], n: [-1, 0, 0], c: x, half: z }, [[-2.6, -0.4, wy, wy + wh]]],
	];
	for (const [sd, hs] of sides) sideWithHoles(m, sd, bandTop, top, hs, [floor, ceiling]);
	// (the room: its floor, its ceiling, two lamps in it; a long desk under the windows to the track, screens on it, chairs at it)
	const [ix, iz] = [x - CONTROL.wall, z - CONTROL.wall];
	rect(part(m, "ControlFloor"), [-ix, floor, iz], [2 * ix, 0, 0], [0, 0, -2 * iz], 2);
	rect(part(m, "ControlPlaster"), [-ix, ceiling, -iz], [2 * ix, 0, 0], [0, 0, 2 * iz], 2);
	for (const a of [-2.5, 2.5]) {
		box(m, "ControlLamp", [a - 0.6, ceiling - 0.06, -0.15], [a + 0.6, ceiling, 0.15], 1, "Y");
		light("Building lamps", [a, ceiling - 0.1, 0], [0, -1, 0]);
	}
	box(m, "ControlDesk", [-ix + 0.4, floor, iz - 0.7], [ix - 0.4, floor + 0.75, iz], 1, "y");
	for (const a of [-3, -1, 1, 3]) {
		box(m, "ControlScreen", [a - 0.28, floor + 0.75, iz - 0.45], [a + 0.28, floor + 1.12, iz - 0.4], 1, "y");
		box(m, "ControlDesk", [a - 0.22, floor + 0.42, iz - 1.3], [a + 0.22, floor + 0.47, iz - 0.88], 1);
		box(m, "ControlDesk", [a - 0.22, floor + 0.47, iz - 1.34], [a + 0.22, floor + 0.95, iz - 1.3], 1);
		bar(m, "PitSteel", [a, floor, iz - 1.09], [a, floor + 0.42, iz - 1.09], 0.04);
	}
	// (the slab over it, well out over its walls: its edge dark blue, its top grey; a yellow strip round the walls under it)
	box(m, "ControlEdge", [-x - over, top, -z - over], [x + over, top + 0.35, z + over], 1, "y");
	// (white under its eaves)
	rect(part(m, "ControlWhite"), [-x - over, top, -z - over], [2 * (x + over), 0, 0], [0, 0, 2 * (z + over)], 3);
	// (a low hipped roof of sheets on it, as the videos show over its blue edge: 0.7 m up to a ridge along it)
	{
		const [ex, ez, ey, ry] = [x + over - 0.05, z + over - 0.05, top + 0.35, top + 1.05];
		const rx = ex - ez;
		const sheet = part(m, "PitSheetTop");
		const uv = (pts: V3[], along: 0 | 2): V2[] => pts.map((q) => [q[along], Math.hypot(q[1] - ey, along === 0 ? ez - Math.abs(q[2]) : ex - Math.abs(q[0]))]);
		for (const k of [1, -1]) {
			const long: V3[] =
				k > 0
					? [
							[-ex, ey, ez],
							[ex, ey, ez],
							[rx, ry, 0],
							[-rx, ry, 0],
						]
					: [
							[ex, ey, -ez],
							[-ex, ey, -ez],
							[-rx, ry, 0],
							[rx, ry, 0],
						];
			face(sheet, long, uv(long, 0));
			const end: V3[] =
				k > 0
					? [
							[ex, ey, ez],
							[ex, ey, -ez],
							[rx, ry, 0],
						]
					: [
							[-ex, ey, -ez],
							[-ex, ey, ez],
							[-rx, ry, 0],
						];
			face(sheet, end, uv(end, 2));
		}
	}
	box(m, "ControlYellow", [-x - 0.01, top - 0.22, -z - 0.01], [x + 0.01, top, z + 0.01], 1, "yY");
	// (its lamps, as the videos show them: a street lamp on a short pole on the roof over the stair's end, its arm out over the stair; another on a long arm
	// from the pier between the first two windows to the track, out under the eave and up past it, a strut under it; a floodlight on the stair's end
	// under the eave, over the stair)
	const head = (lo: V3, hi: V3) => {
		box(m, "PitFlood", lo, hi, 1, "y");
		rect(part(m, "PitFloodLens"), [lo[0], lo[1], lo[2]], [hi[0] - lo[0], 0, 0], [0, 0, hi[2] - lo[2]], 0);
	};
	const [px, pz] = [-x + 0.5, -z - 0.2];
	bar(m, "PitSteel", [px, top + 0.35, pz], [px, top + 1.9, pz], 0.07);
	bar(m, "PitSteel", [px, top + 1.9, pz], [px - 0.75, top + 2.15, pz], 0.06);
	head([px - 1.35, top + 2.1, pz - 0.12], [px - 0.7, top + 2.22, pz + 0.12]);
	light("Eave floods", [px - 1.0, top + 2.05, pz], [-0.5, -0.85, 0]);
	const ax = -x + 0.22 + 2.66 + 0.12;
	bar(m, "PitSteel", [ax, 5.58, z], [ax, 6.45, z + 3.0], 0.06);
	bar(m, "PitSteel", [ax, 4.9, z], [ax, 5.95, z + 1.25], 0.03);
	head([ax - 0.12, 6.42, z + 2.95], [ax + 0.12, 6.54, z + 3.6]);
	light("Eave floods", [ax, 6.38, z + 3.3], [0, -0.85, 0.5]);
	box(m, "PitFlood", [-x - 0.13, 5.7, -0.36], [-x, 5.9, -0.04], 1, "X");
	pane(m, "x", -0.2, 5.72, 0.26, 0.16, -x - 0.11, "PitFloodLens");
	light("Eave floods", [-x - 0.2, 5.75, -0.2], [-0.6, -0.75, 0.25]);
	// (the stair's door into the room, at the landing)
	// (wide and tall, by the front corner: 1.2 m of the end's 5.6, up to the windows' tops)
	pane(m, "x", z - 0.77, floor, 1.2, 2.4, -x, "ControlDoor");
	// (the lower storey: along its lane side a glass door at its hall end, the WC's sign beside it, a pair of louvred windows high, two small ones; a
	// window and a door to the hall's end; five small windows high to the track and a wide one)
	pane(m, "z", 3.6, 0, 1.2, 2.2, -z, "ControlWindow");
	// (a lamp over it, under the hall's roof)
	box(m, "ControlLamp", [3.3, 2.3, -z - 0.12], [3.9, 2.4, -z], 1);
	light("White lamps", [3.6, 2.25, -z - 0.3], [0, -1, 0]);
	pane(m, "z", 2.75, 1.9, 0.32, 0.32, -z, "ControlSign");
	for (const a of [1.95, 1.25]) pane(m, "z", a, 1.55, 0.65, 0.65, -z, "ControlLouvre");
	for (const a of [0.2, -0.7]) pane(m, "z", a, 1.65, 0.45, 0.45, -z, "ControlLouvre");
	pane(m, "X", -1.2, 0, 0.9, 2.1, x, "ControlDoor");
	pane(m, "X", 1.2, 1.1, 1.2, 1.1, x, "ControlWindow");
	// (a row of white cupboards along that end, from the hall's track side wall to the door: the teams' and the officials')
	const k0: V3 = [x + 0.02, 0, -0.6];
	const k1: V3 = [x + 0.66, 1.0, z - 0.3];
	box(m, "PitCupboard", k0, k1, 1, "y");
	box(m, "PitLedge", [k0[0], 1.0, k0[2] - 0.02], [k1[0] + 0.04, 1.04, k1[2] + 0.02], 1);
	solid(m, k0, [k1[0] + 0.04, 1.04, k1[2]]);
	for (const a of [-3.6, -2.45, -1.25, -0.1, 1.05]) pane(m, "Z", a, 2.0, 0.75, 0.3, z, "ControlWindow");
	pane(m, "Z", 2.95, 1.5, 1.9, 0.75, z, "ControlWindow");
	// (the stair up its end: from the lane side corner up to a landing at the front corner; its stringers, treads, posts and rail)
	const sx = -x - 1.1;
	const [z0, z1] = [-z + 0.4, z - 1.7];
	const steps = 17;
	for (const ox of [sx - 0.5, sx + 0.5]) bar(m, "PitSteel", [ox, 0, z0], [ox, floor, z1], 0.12);
	for (let i = 1; i <= steps; i++) {
		const zi = z0 + ((z1 - z0) * i) / (steps + 1);
		const yi = (floor * i) / (steps + 1);
		box(m, "PitSteel", [sx - 0.5, yi - 0.03, zi - 0.13], [sx + 0.5, yi + 0.03, zi + 0.13], 1);
	}
	box(m, "PitSteel", [sx - 0.55, floor - 0.08, z1], [-x, floor, z + 0.3], 1);
	// (its railing, as the videos show it: posts a metre apart, a rail 1.05 m up and six thin bars under it, along both sides of the stair and round
	// the landing, to the wall at both its ends)
	const railing = (from: V3, to: V3, posts: number, ends: [boolean, boolean] = [true, true]) => {
		const at = (t: number, h: number): V3 => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t + h, from[2] + (to[2] - from[2]) * t];
		for (let i = 0; i <= posts; i++) if ((i > 0 || ends[0]) && (i < posts || ends[1])) bar(m, "PitSteel", at(i / posts, 0), at(i / posts, 1.05), 0.05);
		bar(m, "PitSteel", at(0, 1.05), at(1, 1.05), 0.05);
		for (let k = 1; k <= 6; k++) bar(m, "PitSteel", at(0, 0.15 * k), at(1, 0.15 * k), 0.025);
	};
	const [ro, ri, rf] = [sx - 0.55, sx + 0.55, z + 0.3];
	railing([ro, 0, z0], [ro, floor, z1], 4);
	railing([ri, 0, z0], [ri, floor, z1], 4);
	railing([ro, floor, z1], [ro, floor, rf], 2, [false, true]);
	railing([ro, floor, rf], [-x, floor, rf], 2, [false, true]);
	railing([ri, floor, z1], [-x, floor, z1], 1, [false, true]);
	// (its outer side closed in blue under the treads, as the videos show it, and the landing on a blue wall to the ground)
	const side = part(m, "ControlBlue");
	const tri: V3[] = [
		[sx - 0.56, 0, z0],
		[sx - 0.56, 0, z1],
		[sx - 0.56, floor - 0.08, z1],
	];
	face(
		side,
		tri,
		tri.map(([, y, zz]): V2 => [zz, y]),
	);
	face(
		side,
		tri.slice().reverse(),
		tri
			.slice()
			.reverse()
			.map(([, y, zz]): V2 => [zz, y]),
	);
	box(m, "ControlBlue", [sx - 0.56, BELOW, z1], [-x, floor - 0.08, z + 0.3], 2, "Y");
	solid(m, [sx - 0.6, BELOW, z0], [-x, floor + 1, z + 0.35]);
});

// The boxes' number plates, 1 to 12, on the track side's wall in their stalls, a bay apart (5.22 m): white plates 0.32 m square, their feet 0.5 m up, their
// faces (+z) out, from plate 12 at x 0 on along x. Laid along a curve (the wall's face, its length the model's, the plates' faces to its right), each plate
// on the ground under it.
model("pit_box_numbers", (m) => {
	const [w, y0, y1, d] = [0.32, 0.5, 0.82, 0.02];
	for (let k = 0; k < 12; k++) {
		const x = (11 - k) * HALL.bay;
		const [i, j] = [k % NUMBERS.across, Math.floor(k / NUMBERS.across)];
		const [u0, v0, u1, v1] = [i / NUMBERS.across, j / NUMBERS.down, (i + 1) / NUMBERS.across, (j + 1) / NUMBERS.down];
		face(
			part(m, "BoxNumbers"),
			[
				[x, y0, d],
				[x + w, y0, d],
				[x + w, y1, d],
				[x, y1, d],
			],
			[
				[u0, v1],
				[u1, v1],
				[u1, v0],
				[u0, v0],
			],
		);
		box(m, "PlateEdge", [x, y0, 0], [x + w, y1, d], 1, "Z");
	}
});

// The stone wall along the pit exit: rough stones in mortar on its front (+z) and top, 1 m over the ground at its front and 4 m down from there, so it
// holds up the higher ground behind it (laid along a curve with the higher ground to its right, level across on the ground at its front). 3 m long, in
// slices of half a metre, so it goes round a curve (the tree bed's, 4.2 m in radius) and not straight across it; its ends closed (its first and last
// panels' are seen), its top's under side too (it reaches out past the wall's faces).
model("stone_wall", (m) => {
	const L = 3;
	along(m, "StoneWall", [-L / 2, -4, -0.18], [L / 2, 0.95, 0.18], "zZxX");
	along(m, "StoneTop", [-L / 2, 0.95, -0.2], [L / 2, 1.0, 0.2], "zZYyxX");
});

// The low wall round the pit entry's apron: concrete painted blue under a grey coping, 1 m over the ground (laid along a curve, scaled to its height).
// 3 m long, in slices of half a metre, so it goes round a curve; its ends closed, as the stone wall's.
model("apron_wall", (m) => {
	const L = 3;
	along(m, "ApronWall", [-L / 2, BELOW, -0.08], [L / 2, 0.95, 0.08], "zZxX");
	along(m, "PitCoping", [-L / 2, 0.95, -0.09], [L / 2, 1.0, 0.09], "zZYyxX");
});

// The wire fence along the bank behind the east corner, the people watching behind it (2021 race): a blue steel post 1.9 m high at its start (panels end
// to end share theirs), six wires. A panel 2.5 m long, laid along a curve.
model("guapore_wire_fence", (m) => {
	const L = 2.5;
	box(m, "PitPost", [-L / 2 - 0.03, BELOW, -0.03], [-L / 2 + 0.03, 1.9, 0.03], 1, "y");
	for (const y of [0.3, 0.6, 0.9, 1.2, 1.5, 1.8]) bar(m, "FenceWire", [-L / 2, y, 0], [L / 2, y, 0], 0.014);
});

// The low fence past the dirt road, round the kart track's land (2023 video): a white painted concrete post 1.2 m high at its start, three wires. A panel
// 4 m long, laid along a curve.
model("guapore_low_fence", (m) => {
	const L = 4;
	box(m, "ControlWhite", [-L / 2 - 0.05, BELOW, -0.05], [-L / 2 + 0.05, 1.2, 0.05], 1, "y");
	for (const y of [0.4, 0.75, 1.1]) bar(m, "FenceWire", [-L / 2, y, 0], [L / 2, y, 0], 0.014);
});

// A white board for advertisements behind the tyre walls of the two west straights (2024 onboard): sheets 5.4 m long and 2.35 m high, their foot over the
// tyres' top, on three posts; its face (+z) to the track. Blank, as most of them are.
model("guapore_board", (m) => {
	const [W, low, high] = [5.4, 1.35, 3.7];
	box(m, "BoardFace", [-W / 2, low, 0], [W / 2, high, 0.04], 0);
	for (const x of [-W / 2 + 0.12, 0, W / 2 - 0.12]) {
		box(m, "BoardPost", [x - 0.05, BELOW, -0.1], [x + 0.05, high, 0], 1, "y");
		solid(m, [x - 0.05, 0, -0.1], [x + 0.05, high, 0]);
	}
	for (const y of [low + 0.3, high - 0.3]) box(m, "BoardPost", [-W / 2, y - 0.04, -0.05], [W / 2, y + 0.04, 0], 1, "Z");
});

// ---- the glb -------------------------------------------------------------------------------------------------------

const COLUMNS: Record<string, number> = { VEC4: 4, VEC3: 3, VEC2: 2, SCALAR: 1 };

// ---- round the track -----------------------------------------------------------------------------------------------

/** A ridged roof of sheets over ±rx by ±rz, its ridge along x, its ribs down its slopes: over, and under. */
function ridged(m: Model, rx: number, rz: number, eave: number, ridge: number, over: string, under: string) {
	const slope = Math.hypot(rz, ridge - eave);
	for (const k of [1, -1]) {
		const ring: V3[] =
			k > 0
				? [
						[-rx, eave, rz],
						[rx, eave, rz],
						[rx, ridge, 0],
						[-rx, ridge, 0],
					]
				: [
						[rx, eave, -rz],
						[-rx, eave, -rz],
						[-rx, ridge, 0],
						[rx, ridge, 0],
					];
		const uv = ring.map((q): V2 => [q[0], (1 - Math.abs(q[2]) / rz) * slope]);
		face(
			part(m, over),
			ring.map((q): V3 => [q[0], q[1] + 0.04, q[2]]),
			uv,
		);
		face(part(m, under), ring.slice().reverse(), uv.slice().reverse());
		// (the sheets' edge between the two, along the eave and up both ends: seen from the side)
		for (const i of [0, 1, 3]) {
			const [p, q] = [ring[i] as V3, ring[(i + 1) % 4] as V3];
			const l = Math.hypot(...sub(q, p));
			face(
				part(m, over),
				[p, q, [q[0], q[1] + 0.04, q[2]], [p[0], p[1] + 0.04, p[2]]],
				[
					[0, 0.04],
					[l, 0.04],
					[l, 0],
					[0, 0],
				],
			);
		}
	}
}

// The scale's shelter by the pit entry (its sign says BALANÇA), from the satellite picture (a roof of 8.7 by 7.4 m) and the 2019 video, which passes
// it: a ridged roof of sheets on four blue posts a side, a truss on each pair; a low blue wall along its front (+z, to the pit entry's apron), the
// sign on it, and round its end to the track (+x); its other end open, its back against the apron's wall.
const SCALE = { rx: 4.35, rz: 3.7, px: 3.45, pz: 2.8, eave: 3.3, ridge: 4.2, wall: 1 };
model("guapore_scale_shelter", (m) => {
	const { rx, rz, px, pz, eave, ridge, wall } = SCALE;
	const ry = (z: number) => eave + (ridge - eave) * (1 - Math.abs(z) / rz);
	ridged(m, rx, rz, eave, ridge, "PitSheetTop", "PitSheetUnder");
	const chord = ry(pz) - 0.12;
	for (const x of [-px, -px / 3, px / 3, px]) {
		for (const z of [-pz, pz]) {
			box(m, "PitPost", [x - 0.07, BELOW, z - 0.07], [x + 0.07, chord, z + 0.07], 1, "yY");
			solid(m, [x - 0.07, BELOW, z - 0.07], [x + 0.07, chord, z + 0.07]);
		}
		const top = (z: number): V3 => [x, ry(z) - 0.08, z];
		const low = (z: number): V3 => [x, chord, z];
		bar(m, "PitSteel", top(-rz + 0.1), top(0), 0.07);
		bar(m, "PitSteel", top(0), top(rz - 0.1), 0.07);
		bar(m, "PitSteel", low(-pz), low(pz), 0.07);
		for (const z of [-pz / 2, 0, pz / 2]) bar(m, "PitSteel", low(z), top(z), 0.04);
		for (const z of [-pz / 2, pz / 2]) bar(m, "PitSteel", low(z), top(0), 0.04);
	}
	for (const z of [-3.3, -2.2, -1.1, 1.1, 2.2, 3.3]) box(m, "PitSteel", [-rx + 0.05, ry(z) - 0.1, z - 0.025], [rx - 0.05, ry(z) - 0.01, z + 0.025], 1);
	const walls: [V3, V3][] = [
		[
			[-px, BELOW, pz - 0.08],
			[px, wall, pz + 0.08],
		],
		[
			[px - 0.08, BELOW, -pz],
			[px + 0.08, wall, pz],
		],
	];
	for (const [lo, hi] of walls) {
		box(m, "PitWallBlue", lo, hi, 2, "y");
		solid(m, lo, hi);
	}
	pane(m, "Z", 1.9, 0.38, 1.3, 0.33, pz + 0.08, "ScaleSign");
});

// The house behind the east corner, from the satellite picture (a roof of 14.4 by 13 m) and what the 2021 race video shows of it between the trees:
// light blue walls under a low ridged roof of pale sheets, well out over them; a porch 3 m deep along its front (+z, to the track) on wooden posts,
// a door and windows under it.
const HOUSE = { rx: 7.2, rz: 6.5, wx: 6.2, back: -5.5, front: 3, eave: 2.9, ridge: 4.3, wall: 2.6 };
model("guapore_east_house", (m) => {
	const { rx, rz, wx, back, front, eave, ridge, wall } = HOUSE;
	const ry = (z: number) => eave + (ridge - eave) * (1 - Math.abs(z) / rz);
	ridged(m, rx, rz, eave, ridge, "HouseRoof", "PitSheetUnder");
	box(m, "HouseBlue", [-wx, BELOW, back], [wx, wall, front], 3, "yY");
	solid(m, [-wx, BELOW, back], [wx, wall, front]);
	// (its walls on up to the roof: a band along the back and the front, the gables)
	const blue = part(m, "HouseBlue");
	rect(blue, [wx, wall, back], [-2 * wx, 0, 0], [0, ry(back) - wall, 0], 3);
	rect(blue, [-wx, wall, front], [2 * wx, 0, 0], [0, ry(front) - wall, 0], 3);
	for (const k of [1, -1]) {
		const gable: V3[] = [
			[k * wx, wall, k * front],
			[k * wx, wall, k * back],
			[k * wx, ry(back), k * back],
			[k * wx, ridge, 0],
			[k * wx, ry(front), k * front],
		];
		const pts = k > 0 ? gable : gable.map(([x, y, z]): V3 => [x, y, -z]).reverse();
		face(
			blue,
			pts,
			pts.map(([, y, z]): V2 => [z / 3, -y / 3]),
		);
	}
	for (let x = -6.6; x <= 6.61; x += 3.3) {
		box(m, "HouseTimber", [x - 0.07, BELOW, rz - 0.57], [x + 0.07, ry(rz - 0.5) - 0.02, rz - 0.43], 1, "yY");
		solid(m, [x - 0.07, BELOW, rz - 0.57], [x + 0.07, ry(rz - 0.5) - 0.02, rz - 0.43]);
	}
	bar(m, "HouseTimber", [-6.6, ry(rz - 0.5) - 0.08, rz - 0.5], [6.6, ry(rz - 0.5) - 0.08, rz - 0.5], 0.12);
	pane(m, "Z", -1, 0, 0.9, 2.1, front, "ControlDoor");
	for (const x of [-4.2, 2.2, 4.8]) pane(m, "Z", x, 1, 1.2, 1, front, "ControlWindow");
	pane(m, "X", 0, 1, 1.2, 1, wx, "ControlWindow");
	pane(m, "x", 0, 1, 1.2, 1, -wx, "ControlWindow");
});

// The long shed beside it, from the same two: 13.6 by 3.5 m, low, of dark upright boards, a roof of corrugated sheets, closed to the track.
model("guapore_east_shed", (m) => {
	const [rx, rz, eave, ridge, wall] = [6.8, 1.75, 2.3, 2.75, 2.2];
	const [wx, wz] = [rx - 0.25, rz - 0.25];
	const ry = (z: number) => eave + (ridge - eave) * (1 - Math.abs(z) / rz);
	ridged(m, rx, rz, eave, ridge, "ShedRoof", "PitSheetUnder");
	box(m, "ShedBoards", [-wx, BELOW, -wz], [wx, wall, wz], 1, "yY");
	solid(m, [-wx, BELOW, -wz], [wx, wall, wz]);
	const dark = part(m, "ShedBoards");
	rect(dark, [wx, wall, -wz], [-2 * wx, 0, 0], [0, ry(wz) - wall, 0], 1);
	rect(dark, [-wx, wall, wz], [2 * wx, 0, 0], [0, ry(wz) - wall, 0], 1);
	for (const k of [1, -1]) {
		const gable: V3[] = [
			[k * wx, wall, k * wz],
			[k * wx, wall, -k * wz],
			[k * wx, ry(wz), -k * wz],
			[k * wx, ridge, 0],
			[k * wx, ry(wz), k * wz],
		];
		face(
			dark,
			gable,
			gable.map(([, y, z]): V2 => [z, -y]),
		);
	}
});

async function write(id: string, m: Model) {
	const chunks: Buffer[] = [];
	let offset = 0;
	const bufferViews: unknown[] = [];
	const accessors: unknown[] = [];
	const view = (bytes: Uint8Array, target?: number) => {
		const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const pad = (4 - (b.length % 4)) % 4;
		chunks.push(b, Buffer.alloc(pad));
		bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: b.length, ...(target ? { target } : {}) });
		offset += b.length + pad;
		return bufferViews.length - 1;
	};
	const accessor = (arr: Float32Array | Uint16Array, type: string, bounds = false) => {
		const floats = arr instanceof Float32Array;
		const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
		const most = (pick: (a: number, b: number) => number, from: number) => [0, 1, 2].map((k) => arr.reduce((v, x, i) => (i % 3 === k ? pick(v, x) : v), from));
		accessors.push({
			bufferView: view(bytes, floats ? 34962 : 34963),
			componentType: floats ? 5126 : 5123,
			count: arr.length / (COLUMNS[type] as number),
			type,
			...(bounds ? { min: most(Math.min, Infinity), max: most(Math.max, -Infinity) } : {}),
		});
		return accessors.length - 1;
	};
	const images: unknown[] = [];
	const materials: unknown[] = [];
	const meshes: unknown[] = [];
	const nodes: unknown[] = [];
	let triangles = 0;
	const lo = [Infinity, Infinity, Infinity];
	const hi = [-Infinity, -Infinity, -Infinity];
	for (const p of m.values()) {
		const pic = PICS[p.material];
		if (!pic) throw new Error(`${id}: no picture ${p.material}`);
		if (p.P.length / 3 > 65535) throw new Error(`${id} ${p.name}: too many points`);
		images.push({ bufferView: view(await pngRgba(pic.px, pic.w, pic.h)), mimeType: "image/png", name: p.material });
		materials.push({
			name: p.material,
			pbrMetallicRoughness: { baseColorTexture: { index: images.length - 1 }, metallicFactor: 0, roughnessFactor: pic.blend ? 0.1 : 0.85 },
			...(pic.blend ? { alphaMode: "BLEND" } : {}),
		});
		const attributes = {
			POSITION: accessor(new Float32Array(p.P), "VEC3", true),
			NORMAL: accessor(new Float32Array(p.N), "VEC3"),
			TEXCOORD_0: accessor(new Float32Array(p.U), "VEC2"),
			TANGENT: accessor(new Float32Array(p.T), "VEC4"),
		};
		const indices = accessor(new Uint16Array(p.I), "SCALAR");
		meshes.push({ name: p.name, primitives: [{ attributes, indices, material: materials.length - 1, mode: 4 }] });
		nodes.push({ name: `${id}_${p.name}`.toUpperCase(), mesh: meshes.length - 1 });
		triangles += p.I.length / 3;
		p.P.forEach((v, i) => {
			lo[i % 3] = Math.min(lo[i % 3] as number, v);
			hi[i % 3] = Math.max(hi[i % 3] as number, v);
		});
	}
	const bin = Buffer.concat(chunks);
	const doc = {
		asset: { version: "2.0", generator: "top-race-editor" },
		scene: 0,
		scenes: [{ nodes: nodes.map((_, i) => i) }],
		nodes,
		meshes,
		materials,
		accessors,
		bufferViews,
		images,
		textures: images.map((_, i) => ({ sampler: 0, source: i })),
		samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
		buffers: [{ byteLength: bin.length }],
	};
	let js = Buffer.from(JSON.stringify(doc));
	js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
	const head = Buffer.alloc(12);
	head.writeUInt32LE(0x46546c67, 0);
	head.writeUInt32LE(2, 4);
	head.writeUInt32LE(28 + js.length + bin.length, 8);
	const ch = (len: number, type: number) => {
		const b = Buffer.alloc(8);
		b.writeUInt32LE(len, 0);
		b.writeUInt32LE(type, 4);
		return b;
	};
	writeFileSync(join(MODELS, `${id}.glb`), Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]));
	const size = [0, 1, 2].map((k) => Math.round(((hi[k] as number) - (k === 1 ? 0 : (lo[k] as number))) * 1000) / 1000);
	const solids = SOLIDS.get(m)?.map((s) => s.map((c) => c.map((v) => Math.round(v * 1000) / 1000)));
	console.log(JSON.stringify({ id, ...(solids ? { solids } : {}), size, triangles, bytes: 28 + js.length + bin.length, lights: LIGHTS[id] ?? [] }));
}
for (const [id, m] of Object.entries(MADE)) await write(id, m);
