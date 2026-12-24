// How worn the track looks: its paint (objects.json's `wear`: new, almost new, used or very used) and the rubber its cars have laid on the roads (its rubber
// marks, each almost new, used or very used). The build makes the paint's picture (a tile that repeats): never bright white, the asphalt's grain showing
// through it, worn off in patches and dirtied the more it is used. The paint's meshes take the paint's materials; each rubber mark a band of rubber draped on
// the floor over the road, its paint and its rumbles, its pictures its own all along (rubber.ts; in the paint's model: every layout's).

import type { Wear } from "../domain/types";
import type { Kn5, Kn5Material } from "./kn5tree";
import { pngRgba } from "./pictures";

/** pixels a side of the paint's picture: a metre square of it (its meshes mapped a metre a picture), about the asphalt scan's own millimetre a pixel */
export const WEAR_PICTURE = 1024;
/** metres a side the paint's picture covers (the paint mapped flat, one picture this many metres), and its pixels a side: a millimetre a pixel, as the
 * asphalt's scan. At a metre its pits and patches came back every metre, in rows across a wide strip of paint. */
export const PAINT_METRES = 4;
export const PAINT_PICTURE = 4096;
/** pixels (of WEAR_PICTURE) round a pixel of the asphalt the grain is measured against: what is wider (its light, its stains) is not the grain */
const GRAIN_ROUND = 48;
/** metres the rubber lies over the floor: over the paint (LINE_LIFT) */
export const RUBBER_LIFT = 0.009;

/** the paint's colours, as the paint's meshes are named by (paint.ts's colour): their materials and pictures */
export const PAINT_WORN = {
	white: { material: "PaintWhite", picture: "PaintWhite_worn.png", rgb: [198, 198, 192] },
	yellow: { material: "PaintYellow", picture: "PaintYellow_worn.png", rgb: [212, 168, 40] },
	// (a pit lane's edge)
	red: { material: "PaintRed", picture: "PaintRed_worn.png", rgb: [186, 52, 44] },
	// (a strip beside the track painted green, the karts over it: rubbed (RUBBED) however new the lines are)
	green: { material: "PaintGreen", picture: "PaintGreen_worn.png", rgb: [62, 102, 80] },
	// (a repair strip: old concrete, flush with the road)
	concrete: { material: "PaintConcrete", picture: "PaintConcrete_worn.png", rgb: [150, 132, 118] },
	// (a floor of plain grey concrete laid over the road: a pit's, under its roof)
	grey: { material: "PaintGrey", picture: "PaintGrey_worn.png", rgb: [134, 134, 130] },
	// (a number on a white square: about the road's own grey)
	black: { material: "PaintBlack", picture: "PaintBlack_worn.png", rgb: [58, 56, 54] },
} as const;
/** Whether a picture is the paint's (one of PAINT_WORN's; AC's build makes it a DDS of its name). */
export const isPaintPicture = (name: string): boolean =>
	Object.values(PAINT_WORN).some((p) => p.picture.toLowerCase().replace(/\.png$/, "") === name.toLowerCase().replace(/(_nm)?\.(png|dds)$/, "")) ||
	/^paintown_/i.test(name);
/** A paint picture's normal map's name (its own: its alpha the picture's, see giveMaterial). */
export const paintNormalName = (picture: string): string => picture.replace(/\.png$/i, "_nm.png");
/** The paint's normal maps' pixels a side: the asphalt's relief under it (paintNormal's), mapped as its colour's picture is. */
export const PAINT_NORMAL = { size: 2048 } as const;
/** Whether a picture is a normal map of the paint's (AC's build makes it a DDS of a normal map). */
export const isPaintNormal = (name: string): boolean => isPaintPicture(name) && /_nm\.(png|dds)$/i.test(name);
/** The picture's name a track's own picture (a sponsor's, on a road: its catalogue's shows) has as paint, and its normal map's. */
export const ownPaintPictures = (shows: string) => ({ colour: `PaintOwn_${shows}.png`, normal: `PaintOwn_${shows}_nm.png` });
/** the asphalt's grey the paint is dirtied toward (and that shows through it) */
export const ASPHALT_GREY = 92;
/** the rubber's colour: a tyre's dark grey, not black (near black, a layer shows only the sun's sheen on it, yellow at low sun, where the road under it shows
 * the sky's blue in its grey too) */
export const RUBBER = { material: "Rubber", rgb: [22, 22, 22] } as const;
/** The rubber's n-th page of pictures (from 0): its material and picture (Rubber_1, Rubber_1.png). */
export const rubberPage = (n: number) => ({ material: `${RUBBER.material}_${n + 1}`, picture: `Rubber_${n + 1}.png` });
/** Whether a picture is a page of the rubber's (AC's build makes it a DDS with an alpha of its own). */
export const isRubberPage = (name: string): boolean => /^Rubber_\d+\.(png|dds)$/i.test(name);

/** Each wear's paint: how much of it is the asphalt's grain showing through (a share of it), worn off in patches (a share), dirtied (a share of the way to the
 * asphalt's grey), and how opaque it is. */
const PAINT_WEAR: Record<Wear, { grain: number; patches: number; dirt: number; alpha: number }> = {
	new: { grain: 0.05, patches: 0, dirt: 0.04, alpha: 0.93 },
	almost_new: { grain: 0.1, patches: 0.08, dirt: 0.12, alpha: 0.88 },
	used: { grain: 0.18, patches: 0.2, dirt: 0.24, alpha: 0.8 },
	very_used: { grain: 0.28, patches: 0.34, dirt: 0.34, alpha: 0.72 },
};

/** The green's rubbing: how much of it is left where it is rubbed the most, over soft patches about a metre wide (a share). */
const RUBBED = 0.15;

/** Each wear's rubber: how dark it is at its darkest (its opacity). New: none. */
const RUBBER_WEAR: Record<Wear, { alpha: number } | null> = {
	new: null,
	almost_new: { alpha: 0.34 },
	used: { alpha: 0.56 },
	very_used: { alpha: 0.78 },
};

/** How dark a wear's rubber is at its darkest (its opacity; new: none). */
export const rubberAlpha = (w: Wear): number => RUBBER_WEAR[w]?.alpha ?? 0;

// ---- noise that repeats with its picture ---------------------------------------------------------------------------

/** A lattice of random values, period wide either way (the same for the same seed). */
function lattice(period: number, seed: number): Float32Array {
	let s = seed >>> 0 || 1;
	const out = new Float32Array(period * period);
	for (let i = 0; i < out.length; i++) {
		// (mulberry32)
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		out[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	}
	return out;
}

/** Value noise of a lattice, periodX by periodY cells over the picture (u, v: 0 to 1), smooth between its values, repeating at the picture's edges: 0 to 1. */
function noiseAt(lat: Float32Array, period: number, u: number, v: number, px = period, pz = period): number {
	const x = u * px;
	const z = v * pz;
	const i = Math.floor(x);
	const j = Math.floor(z);
	const fx = x - i;
	const fz = z - j;
	const sx = fx * fx * (3 - 2 * fx);
	const sz = fz * fz * (3 - 2 * fz);
	const at = (a: number, b: number) => lat[(((b % pz) + pz) % pz) * period + (((a % px) + px) % px)] as number;
	return (at(i, j) * (1 - sx) + at(i + 1, j) * sx) * (1 - sz) + (at(i, j + 1) * (1 - sx) + at(i + 1, j + 1) * sx) * sz;
}

/** Gradient noise of a lattice's angles (its values a turn each), period cells across the picture (u, v: 0 to 1), repeating at its edges: about -0.7 to 0.7.
 * Not value noise: that one's patches came out square, in crosses and rows along the picture's sides. */
function gradientAt(lat: Float32Array, period: number, u: number, v: number): number {
	const x = u * period;
	const z = v * period;
	const i = Math.floor(x);
	const j = Math.floor(z);
	const fx = x - i;
	const fz = z - j;
	const dot = (a: number, b: number) => {
		const t = (lat[((j + b) % period) * period + ((i + a) % period)] as number) * 2 * Math.PI;
		return Math.cos(t) * (fx - a) + Math.sin(t) * (fz - b);
	};
	const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
	const sz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
	return (dot(0, 0) * (1 - sx) + dot(1, 0) * sx) * (1 - sz) + (dot(0, 1) * (1 - sx) + dot(1, 1) * sx) * sz;
}

/** Octaves of gradient noise over a picture size a side, the first cells across it, each twice as fine and gain as strong as the one before: evened to a mean
 * of 0 and a spread of 1. */
function fractal(size: number, cells: number, octaves: number, gain: number, seed: number): Float32Array {
	const lats = Array.from({ length: octaves }, (_, k) => lattice(cells << k, seed + k));
	const out = new Float32Array(size * size);
	let sum = 0;
	let sq = 0;
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			let t = 0;
			let amp = 1;
			for (let k = 0; k < octaves; k++) {
				t += amp * gradientAt(lats[k] as Float32Array, cells << k, x / size, y / size);
				amp *= gain;
			}
			out[y * size + x] = t;
			sum += t;
			sq += t * t;
		}
	const mean = sum / out.length;
	const sd = Math.sqrt(Math.max(1e-12, sq / out.length - mean * mean));
	for (let k = 0; k < out.length; k++) out[k] = ((out[k] as number) - mean) / sd;
	return out;
}

/** The paint's wear over its picture (size a side, metres of it): chips (where it comes off first: about 12 cm across down to a centimetre or two) and
 * how worn it is round them (over a metre or so: more worn here, less there, so the picture's repeats do not show). Both evened (mean 0, spread 1). The
 * same for every colour: the last kept, the build asking for it once a colour. */
let patchesKept: { key: string; chips: Float32Array; worn: Float32Array } | null = null;
function paintPatches(size: number, metres: number): { chips: Float32Array; worn: Float32Array } {
	const key = `${size}:${metres}`;
	if (patchesKept?.key !== key) patchesKept = { key, chips: fractal(size, 8 * metres, 4, 0.6, 61), worn: fractal(size, metres, 3, 0.5, 71) };
	return patchesKept;
}

/** Where a share of an evened noise (mean 0, spread 1, about normal) lies above: its level (a logistic's, near enough). */
const levelAbove = (share: number) => Math.log((1 - share) / share) / 1.702;

const smoothstep = (a: number, b: number, x: number) => {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
};

// ---- the pictures ----------------------------------------------------------------------------------------------------

/** The paint's picture (metres square of it, repeating), of a colour and a wear: its colour never bright, shaded by the asphalt's grain under it, the grain
 * showing through where the paint does not cover it, worn off in patches and dirtied, the more the more it is used. RGBA, row after row. grain: the asphalt's
 * (paintGrain's, size a side, as many metres), else noise like it. Its noises are so many a metre, whatever the metres. */
export function paintPicture(
	colour: keyof typeof PAINT_WORN,
	wear: Wear,
	size = PAINT_PICTURE,
	grain: Float32Array | null = null,
	metres = PAINT_METRES,
): Uint8Array {
	const w = PAINT_WEAR[wear];
	const [r0, g0, b0] = PAINT_WORN[colour].rgb;
	const coarse = lattice(64 * metres, colour === "white" ? 11 : 12);
	const fine = lattice(128 * metres, colour === "white" ? 21 : 22);
	const wide = colour === "green" ? lattice(2 * metres, 51) : null;
	const { chips, worn } = paintPatches(size, metres);
	const out = new Uint8Array(size * size * 4);
	// (the grain's level a share of the picture lies under: its pits)
	// (of the asphalt's own grain, its gaps between the stones only: the paint over the stones' tops)
	const pits = grain ? 0.06 + w.grain * 0.6 : 0.32 + w.grain * 0.6;
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const u = x / size;
			const v = y / size;
			// (the stones: clumps of a centimetre or two, rough at their edges)
			const g = grain ? (grain[y * size + x] as number) : 0.6 * noiseAt(coarse, 64 * metres, u, v) + 0.4 * noiseAt(fine, 128 * metres, u, v);
			const k = y * size + x;
			const wn = worn[k] as number;
			const m = Math.min(1, Math.max(0, 0.5 - 0.25 * wn));
			// (shaded by the stones under it; dirtier where it is more worn)
			const shade = 0.9 + (grain ? 0.3 : 0.16) * (g - 0.5);
			const dirt = w.dirt * (0.6 + 0.8 * (0.5 - m));
			const mix = (c: number) => Math.round(Math.min(255, Math.max(0, (c * (1 - dirt) + ASPHALT_GREY * dirt) * shade)));
			let a = w.alpha;
			// (the grain's pits: the asphalt there; worn patches: the paint thin there)
			a *= 0.25 + 0.75 * smoothstep(pits - 0.08, pits + 0.04, g);
			if (w.patches > 0) {
				// (chipped off: so much of it as the wear says, more where it is more worn; soft at the chips' edges)
				const level = levelAbove(Math.min(0.9, Math.max(0.02, w.patches * (1 + 0.9 * wn))));
				a *= 1 - 0.85 * smoothstep(level - 0.25, level + 0.25, chips[k] as number);
			}
			if (wide) a *= RUBBED + (1 - RUBBED) * smoothstep(0.34, 0.84, 0.75 * noiseAt(wide, 2 * metres, u, v) + 0.25 * m);
			out.set([mix(r0), mix(g0), mix(b0), Math.round(255 * Math.min(1, Math.max(0, a)))], (y * size + x) * 4);
		}
	return out;
}

/** The asphalt's grain the paint lies on, as the paint's picture takes it (size a side, span metres of it, repeating): span metres of the asphalt's picture
 * (RGB or RGBA, w by h, metres a side; repeating, as the road lays it), its light against that round it, made to repeat (blended into itself moved half its
 * span, at the edges) and evened (each pixel its rank among them, 0 to 1: the paint's pits are so much of it as its wear says). Its stones the road's,
 * beside it. */
export function paintGrain(px: Uint8Array, w: number, h: number, channels: number, metres: number, size = PAINT_PICTURE, span = PAINT_METRES): Float32Array {
	const perM = w / metres;
	const light = new Float32Array(size * size);
	const at = (a: number, b: number) => {
		const k = ((b % h) * w + (a % w)) * channels;
		return ((px[k] as number) + (px[k + 1] as number) + (px[k + 2] as number)) / 3;
	};
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			// (bilinear: the scan's span metres stretched over size pixels, round its edges as it repeats)
			const sx = (x / size) * span * perM;
			const sy = (y / size) * span * perM;
			const i = Math.floor(sx);
			const j = Math.floor(sy);
			const fx = sx - i;
			const fy = sy - j;
			light[y * size + x] = (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
		}
	// (against its light round it: the grain, not the scan's light and stains; GRAIN_ROUND's pixels are of WEAR_PICTURE a metre)
	const round = boxed(light, size, Math.max(1, Math.round((GRAIN_ROUND * size) / (span * WEAR_PICTURE))));
	const rel = light.map((v, k) => v - (round[k] as number));
	// (repeating: at the edges the same moved half its span, whose middle is there)
	const half = size / 2;
	const tiled = new Float32Array(size * size);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const e = Math.sin((Math.PI * (x + 0.5)) / size) * Math.sin((Math.PI * (y + 0.5)) / size);
			const moved = rel[((y + half) % size) * size + ((x + half) % size)] as number;
			tiled[y * size + x] = e * (rel[y * size + x] as number) + (1 - e) * moved;
		}
	// (evened: each its rank, counted in BINS steps between the least and the most: sorting 16 million took too long)
	const BINS = 65536;
	let lo = Infinity;
	let hi = -Infinity;
	for (const v of tiled) {
		if (v < lo) lo = v;
		if (v > hi) hi = v;
	}
	const bin = (v: number) => Math.min(BINS - 1, Math.floor(((v - lo) / Math.max(1e-9, hi - lo)) * BINS));
	const count = new Float64Array(BINS);
	for (const v of tiled) count[bin(v)] = (count[bin(v)] as number) + 1;
	// (each bin's rank: those below it and half its own)
	const rank = new Float64Array(BINS);
	let below = 0;
	for (let b = 0; b < BINS; b++) {
		rank[b] = (below + (count[b] as number) / 2) / tiled.length;
		below += count[b] as number;
	}
	return tiled.map((v) => rank[bin(v)] as number);
}

/** Each of a square picture's values (size a side) the mean of those within r of it, wrapping round. */
function boxed(v: Float32Array, size: number, r: number): Float32Array {
	const a = Float32Array.from(v);
	const t = new Float32Array(size);
	for (const across of [false, true])
		for (let line = 0; line < size; line++) {
			const at = (i: number) => (across ? (((i % size) + size) % size) * size + line : line * size + (((i % size) + size) % size));
			let acc = 0;
			for (let i = -r; i <= r; i++) acc += a[at(i)] as number;
			for (let i = 0; i < size; i++) {
				t[i] = acc / (2 * r + 1);
				acc += (a[at(i + r + 1)] as number) - (a[at(i - r)] as number);
			}
			for (let i = 0; i < size; i++) a[at(i)] = t[i] as number;
		}
	return a;
}

/** The paint's normal map (PAINT_NORMAL's): span metres of the asphalt's normal map (RGB or RGBA, w by h, metres a side; repeating, as the road lays it)
 * stretched over size pixels as paintGrain takes its picture, made to repeat as it is (blended into itself moved half its span, at the edges): the relief
 * of the stones the paint's pits are of, so the paint is as rough as the road it lies on. RGBA, its alpha whole. */
export function paintNormal(
	px: Uint8Array,
	w: number,
	h: number,
	channels: number,
	metres: number,
	size: number = PAINT_NORMAL.size,
	span = PAINT_METRES,
): Uint8Array {
	const perM = w / metres;
	const at = (a: number, b: number, c: number) => ((px[((b % h) * w + (a % w)) * channels + c] as number) / 255) * 2 - 1;
	const n = new Float32Array(size * size * 3);
	// (each pixel the mean over its own footprint, four samples across it: bilinear at one point a pixel, some pixels fell on the scan's and others between,
	// smoothed every few pixels and not between, a regular grain of lines that the light showed up)
	const step = (span * perM) / size;
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++)
			for (const [ox, oy] of [
				[0.25, 0.25],
				[0.75, 0.25],
				[0.25, 0.75],
				[0.75, 0.75],
			] as const) {
				const sx = (x + ox) * step;
				const sy = (y + oy) * step;
				const i = Math.floor(sx);
				const j = Math.floor(sy);
				const fx = sx - i;
				const fy = sy - j;
				for (let c = 0; c < 3; c++)
					n[(y * size + x) * 3 + c] =
						(n[(y * size + x) * 3 + c] as number) +
						((at(i, j, c) * (1 - fx) + at(i + 1, j, c) * fx) * (1 - fy) + (at(i, j + 1, c) * (1 - fx) + at(i + 1, j + 1, c) * fx) * fy) / 4;
			}
	const half = size / 2;
	const out = new Uint8Array(size * size * 4);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const e = Math.sin((Math.PI * (x + 0.5)) / size) * Math.sin((Math.PI * (y + 0.5)) / size);
			const k = y * size + x;
			const m = ((y + half) % size) * size + ((x + half) % size);
			const v = [0, 1, 2].map((c) => e * (n[k * 3 + c] as number) + (1 - e) * (n[m * 3 + c] as number));
			const l = Math.hypot(...v) || 1;
			out.set([...v.map((c) => Math.round(((c / l + 1) / 2) * 255)), 255], k * 4);
		}
	return out;
}

/** A track's own picture (a sponsor's name or logo, RGBA, w by h) painted on a road as the paint is, wide by deep metres: shaded by the asphalt's grain under it,
 * the grain showing through, worn off in patches and dirtied as the wear says, never brighter than the paint's own colours; out width by height pixels (a
 * picture each, the colour's and its normal map's: the paint's, normal, a picture of PAINT_METRES, as its metres lie over it). Its own alpha kept, the
 * paint's wear on it (the white paint's of tile pixels a side). */
export function paintOwn(
	rgba: Uint8Array,
	w: number,
	h: number,
	wide: number,
	deep: number,
	wear: Wear,
	grain: Float32Array | null,
	normal: Uint8Array | null,
	width: number,
	height: number,
	tile = PAINT_PICTURE,
): { colour: Uint8Array; normal: Uint8Array | null } {
	// (the paint's own picture's: its colour a white's, its wear's alpha, so the paint's pits and patches)
	const white = paintPicture("white", wear, tile, grain);
	const ns = normal ? Math.round(Math.sqrt(normal.length / 4)) : 0;
	const colour = new Uint8Array(width * height * 4);
	const nm = normal ? new Uint8Array(width * height * 4) : null;
	const [wr, wg, wb] = PAINT_WORN.white.rgb;
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			// (the picture's pixel, nearest; the paint's tile where these metres of it lie)
			const sx = Math.min(w - 1, Math.floor(((x + 0.5) / width) * w));
			const sy = Math.min(h - 1, Math.floor(((y + 0.5) / height) * h));
			const s = (sy * w + sx) * 4;
			const mx = ((x + 0.5) / width) * wide;
			const my = ((y + 0.5) / height) * deep;
			const tx = Math.floor(((mx % PAINT_METRES) / PAINT_METRES) * tile);
			const ty = Math.floor(((my % PAINT_METRES) / PAINT_METRES) * tile);
			const t = (ty * tile + tx) * 4;
			// (the white paint's wear there, its colour against the white's own: the shade and dirt of it)
			const a = (white[t + 3] as number) / 255 / PAINT_WEAR[wear].alpha;
			const f = ((white[t] as number) / wr + (white[t + 1] as number) / wg + (white[t + 2] as number) / wb) / 3;
			const o = (y * width + x) * 4;
			for (let c = 0; c < 3; c++) {
				// (no brighter than the paint's white)
				const v = Math.min(rgba[s + c] as number, PAINT_WORN.white.rgb[c] as number);
				colour[o + c] = Math.round(Math.min(255, Math.max(0, v * f)));
			}
			colour[o + 3] = Math.round(Math.min(255, (rgba[s + 3] as number) * PAINT_WEAR[wear].alpha * Math.min(1, a)));
			if (nm && normal) {
				const nx = Math.floor(((mx % PAINT_METRES) / PAINT_METRES) * ns);
				const ny = Math.floor(((my % PAINT_METRES) / PAINT_METRES) * ns);
				nm.set(normal.subarray((ny * ns + nx) * 4, (ny * ns + nx) * 4 + 4), o);
			}
		}
	return { colour, normal: nm };
}

/** a material's sheen of its own where none is given: its strength and tightness */
const WORN_SHEEN = { specular: 0.04, exp: 6 };

/** A material of its own (its picture in the model), drawn over the floor as the paint is: blended, not writing the depth; with the sheen given (its strength
 * and tightness, and its ambient where not the diffuse's share). */
export function wornMaterial(
	name: string,
	picture: string,
	diffuse: number,
	sheen: { specular: number; exp: number; ambient?: number } = WORN_SHEEN,
	normal?: string,
): Kn5Material {
	const props: [string, number][] = [
		["ksAmbient", sheen.ambient ?? diffuse * 0.55],
		["ksDiffuse", diffuse],
		["ksSpecular", sheen.specular],
		["ksSpecularEXP", sheen.exp],
		["ksEmissive", 0],
		["ksAlphaRef", 1],
	];
	return {
		name,
		// (with a normal map: its relief lit as the road's is)
		shader: normal ? "ksPerPixelNM" : "ksPerPixel",
		blend: 1,
		alpha_tested: 0,
		depth_mode: 1,
		props: props.map(([n, value]) => ({ name: n, value, rest: new Uint8Array(36) })),
		textures: [{ sampler: "txDiffuse", slot: 0, name: picture }, ...(normal ? [{ sampler: "txNormal", slot: 1, name: normal }] : [])],
		own: true,
	};
}

/** A model given a material of its own and its picture (made once a model). */
export async function giveMaterial(
	k: Kn5,
	material: string,
	picture: string,
	rgba: () => Uint8Array | null,
	diffuse: number,
	sheen?: { specular: number; exp: number; ambient?: number },
	wide?: number,
	normal?: { picture: string; rgba: () => Uint8Array | null; width: number },
): Promise<boolean> {
	if (k.materials.some((m) => m.name === material)) return true;
	const px = rgba();
	if (!px) return false;
	// (no width given: a square picture's)
	const width = wide ?? Math.round(Math.sqrt(px.length / 4));
	// (width wide, as many rows as it has)
	if (!k.textures.some((t) => t.name === picture)) k.textures.push({ name: picture, active: 1, data: await pngRgba(px, width, px.length / 4 / width) });
	// (its normal map, its own: its alpha the picture's, as AC's ksPerPixelNM takes what shows through from its normal map, not from its colour's)
	let nm: string | undefined;
	if (normal && !k.textures.some((t) => t.name === normal.picture)) {
		const n = normal.rgba();
		if (n) {
			const own = alphaFrom(n, normal.width, px, width);
			k.textures.push({ name: normal.picture, active: 1, data: await pngRgba(own, normal.width, own.length / 4 / normal.width) });
		}
	}
	if (normal && k.textures.some((t) => t.name === normal.picture)) nm = normal.picture;
	k.materials.push(wornMaterial(material, picture, diffuse, sheen, nm));
	return true;
}

/** A picture (RGBA, width wide) with its alpha another's (RGBA, ofWidth wide; the nearest of its pixels), however many pixels either has. */
export function alphaFrom(rgba: Uint8Array, width: number, of: Uint8Array, ofWidth: number): Uint8Array {
	const out = Uint8Array.from(rgba);
	const height = rgba.length / 4 / width;
	const ofHeight = of.length / 4 / ofWidth;
	for (let y = 0; y < height; y++) {
		const sy = Math.min(ofHeight - 1, Math.floor(((y + 0.5) / height) * ofHeight));
		for (let x = 0; x < width; x++) {
			const sx = Math.min(ofWidth - 1, Math.floor(((x + 0.5) / width) * ofWidth));
			out[(y * width + x) * 4 + 3] = of[(sy * ofWidth + sx) * 4 + 3] as number;
		}
	}
	return out;
}

/** the paint's materials' diffuse: less than the library's old paint's (0.55), never glaring */
export const PAINT_DIFFUSE = 0.42;
/** a repair strip's: about the road's (0.2), so it is only as much lighter than it as its picture is */
export const CONCRETE_DIFFUSE = 0.22;
/** The rubber's light in AC: the road's (the library's tarmac: ambient and diffuse 0.2, its specular 0.4 and its exponent 25 times its maps' 0.22), so a mark
 * only darkens the road's colour and keeps its sheen as it is. Shinier than the road, smooth over it, it shows the sun as oil does; matt, it blots the road's
 * sheen out. */
export const RUBBER_DIFFUSE = 0.2;
export const RUBBER_SHEEN = { ambient: 0.2, specular: 0.09, exp: 6 };
/** The rubber's roughness in BeamNG: the road's (the library's tarmac's roughness maps, 0.78 on average). Rougher, a mark's broad sheen shows the low sun where
 * the road does not. */
export const RUBBER_ROUGHNESS = 0.78;
