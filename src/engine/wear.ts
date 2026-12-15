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
	// (a number on a white square: about the road's own grey)
	black: { material: "PaintBlack", picture: "PaintBlack_worn.png", rgb: [58, 56, 54] },
} as const;
/** Whether a picture is the paint's (one of PAINT_WORN's; AC's build makes it a DDS of its name). */
export const isPaintPicture = (name: string): boolean =>
	Object.values(PAINT_WORN).some((p) => p.picture.toLowerCase().replace(/\.png$/, "") === name.toLowerCase().replace(/\.(png|dds)$/, ""));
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
	const mid = lattice(16 * metres, 31);
	const big = lattice(4 * metres, 41);
	const wide = colour === "green" ? lattice(2 * metres, 51) : null;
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
			const m = noiseAt(mid, 16 * metres, u, v);
			const p = 0.6 * noiseAt(big, 4 * metres, u, v) + 0.4 * m;
			// (shaded by the stones under it; dirtier where the mid noise is low)
			const shade = 0.9 + (grain ? 0.3 : 0.16) * (g - 0.5);
			const dirt = w.dirt * (0.6 + 0.8 * (0.5 - m));
			const mix = (c: number) => Math.round(Math.min(255, Math.max(0, (c * (1 - dirt) + ASPHALT_GREY * dirt) * shade)));
			let a = w.alpha;
			// (the grain's pits: the asphalt there; worn patches: the paint thin there)
			a *= 0.25 + 0.75 * smoothstep(pits - 0.08, pits + 0.04, g);
			if (w.patches > 0) a *= 1 - 0.85 * smoothstep(1 - w.patches - 0.1, 1 - w.patches + 0.1, 1 - p);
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

/** a material's sheen of its own where none is given: its strength and tightness */
const WORN_SHEEN = { specular: 0.04, exp: 6 };

/** A material of its own (its picture in the model), drawn over the floor as the paint is: blended, not writing the depth; with the sheen given (its strength
 * and tightness, and its ambient where not the diffuse's share). */
export function wornMaterial(
	name: string,
	picture: string,
	diffuse: number,
	sheen: { specular: number; exp: number; ambient?: number } = WORN_SHEEN,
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
		shader: "ksPerPixel",
		blend: 1,
		alpha_tested: 0,
		depth_mode: 1,
		props: props.map(([n, value]) => ({ name: n, value, rest: new Uint8Array(36) })),
		textures: [{ sampler: "txDiffuse", slot: 0, name: picture }],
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
	width = WEAR_PICTURE,
): Promise<boolean> {
	if (k.materials.some((m) => m.name === material)) return true;
	const px = rgba();
	if (!px) return false;
	// (width wide, as many rows as it has)
	if (!k.textures.some((t) => t.name === picture)) k.textures.push({ name: picture, active: 1, data: await pngRgba(px, width, px.length / 4 / width) });
	k.materials.push(wornMaterial(material, picture, diffuse, sheen));
	return true;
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
