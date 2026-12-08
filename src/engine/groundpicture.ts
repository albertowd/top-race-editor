// The ground's picture made by the build, in place of the satellite photo (which the editor keeps, to draw over): the photo only read for what covers the
// ground where (grass, earth, paving; a shadow or a dark canopy the cover round it), those simplified into plain shapes, and for each cover's colour over 8 or
// so metres; each cover then painted in its colour there with a texture of its own made here (noise at several scales): none of the photo's detail in it. The
// earth is dry dirt where the ground is higher than round it and wet mud, darker, in its hollows (where rain would stand: the terrain's heights read for them,
// where the track has a terrain) and in patches. Kept in the track's textures (GroundGenerated.jpg, or .png where no JPEG encoder is) with a material of the
// track's library like the photo's (BackgroundGenerated); made again when the photo, the terrain or this way of making it changes. Up close each cover has a
// detail of its own over it: scans of real ground (the editor's library's, scripts/ground-details.ts) for the grass, the dirt and the mud.

import { readPicture } from "./dds";
import { pngRgba } from "./pictures";
import { dumpPyJson, type PyJson, readPyJson } from "./pyjson";

export type GroundSource = "photo" | "generated";
export const GENERATED_MATERIAL = "BackgroundGenerated";

/** How the generated ground (and the far land's) shines in AC: hardly at all, as grass and earth do (BeamNG's ground is wholly rough). The photo's
 * material's (0.1, exponent 6) took the sun's light broadly over all of it, brighter than the grass's own colour from above: a sheen like metal's. */
export const GROUND_SHEEN = { ksSpecular: 0.02, ksSpecularEXP: 10 };

/** A ground's AC props with its shine the ground's (GROUND_SHEEN). */
export function matteGround<T extends [unknown, unknown]>(props: T[]): T[] {
	const sheen = GROUND_SHEEN as Record<string, number>;
	const out = props.map(([n, v]) => [n, typeof n === "string" && n in sheen ? sheen[n] : v] as T);
	for (const [n, v] of Object.entries(sheen)) if (!out.some(([k]) => k === n)) out.push([n, v] as T);
	return out;
}
/** pixels the generated picture is a side */
export const GROUND_SIZE = 4096;
/** what the generator is: made again when it changes */
const VERSION = 12;

/** the covers: grass (a canopy too), earth (dry ground, sand, dirt roads), paving (asphalt, concrete, roofs); unknown (a shadow) */
export const GRASS = 0;
export const EARTH = 1;
export const PAVED = 2;
/** a canopy (a wood, a forest): the far land's own cover, where no trees stand on the ground to be it */
export const CANOPY = 3;
export const UNKNOWN = 255;
const COVERS = 3;

/** Each cover's colour where the photo shows none of it (RGB 0..255), and how much its noise varies it at each scale (metres: 0.3, 1.2, 5). */
const LOOK: { rgb: [number, number, number]; vary: [number, number, number] }[] = [
	{ rgb: [96, 114, 80], vary: [0.1, 0.07, 0.06] },
	{ rgb: [160, 140, 112], vary: [0.06, 0.1, 0.1] },
	{ rgb: [128, 122, 116], vary: [0.05, 0.03, 0.03] },
	{ rgb: [52, 70, 50], vary: [0.14, 0.1, 0.08] },
];
/** how much darker and browner the mud is than the earth's colour there (RGB) */
const MUD_TONE: [number, number, number] = [0.74, 0.67, 0.62];
/** the share of the earth that is mud, about: the wettest of it */
const MUD_SHARE = 0.25;
/** the earth's colour at its lightest (its luma), and its blue at most so much of its green: the photo's earth that is paving's edge (a concrete's cream, an
 * asphalt's pink grey) made earth's */
const EARTH_LIGHTEST = 170;
const EARTH_BLUE = 0.9;
/** how gradually the earth turns to mud (in standard deviations of how wet it is) */
const MUD_EDGE = 0.35;

/** pixels the majority of covers is taken over (either side) and the covers' borders are blended over */
const SIMPLIFY = 3;
const BLEND = 2;
/** pixels a block of the covers' colours is a side */
const TONE_BLOCK = 32;
/** brightness (0..255) below which a pixel is a canopy's or a shade's, not the ground's colour */
const TONE_DARK = 88;

/** A pixel of the photo's cover (r g b 0..255). */
export function coverOf(r: number, g: number, b: number): number {
	const L = 0.299 * r + 0.587 * g + 0.114 * b;
	const sat = Math.max(r, g, b) - Math.min(r, g, b);
	// (dark: a shadow; blue-grey: the shade of a sky lit shadow; dark grey: a shadow on paving; a blue-green: a tree's canopy (grass is never as blue as red):
	// the cover round it)
	if (L < 60 || (b > g && b > r && L < 110) || (sat < 14 && L < 85)) return UNKNOWN;
	if (g > r + 4 && b >= r - 2 && L < 125) return UNKNOWN;
	if (g > r + 4 && g >= b - 2) return GRASS;
	if (sat > 30 && r > b + 25 && r >= g - 4) return EARTH;
	return PAVED;
}

/** A hash of a lattice point to 0..1. */
function hash(i: number, j: number, k: number): number {
	// (the sum made 32 bits by the ^ and >>> on it)
	const s = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177);
	let h = Math.imul(s ^ (s >>> 13), 1103515245);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}

/** Smooth gradient noise, about -1..1, on a lattice cells pixels apart: no lattice to be seen in it where it is cut at a level (value noise's squares and stars,
 * the mud's edges once). */
function gradientNoise(x: number, y: number, cell: number, k: number): number {
	const u = x / cell;
	const v = y / cell;
	const i = Math.floor(u);
	const j = Math.floor(v);
	const fu = u - i;
	const fv = v - j;
	const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
	const dot = (a: number, b: number) => {
		const g = hash(i + a, j + b, k) * 2 * Math.PI;
		return Math.cos(g) * (fu - a) + Math.sin(g) * (fv - b);
	};
	const su = fade(fu);
	const sv = fade(fv);
	return 1.4 * ((dot(0, 0) * (1 - su) + dot(1, 0) * su) * (1 - sv) + (dot(0, 1) * (1 - su) + dot(1, 1) * su) * sv);
}

/** A square picture's values (size a side) each the mean of those within radius of it either way (in place; at the picture's edges only what is in it). */
function boxBlur(v: Float32Array, size: number, radius: number): void {
	const t = new Float32Array(size);
	const pass = (at: (line: number, i: number) => number) => {
		for (let line = 0; line < size; line++) {
			let acc = 0;
			let n = 0;
			for (let i = 0; i < radius && i < size; i++) {
				acc += v[at(line, i)] as number;
				n++;
			}
			for (let i = 0; i < size; i++) {
				if (i + radius < size) {
					acc += v[at(line, i + radius)] as number;
					n++;
				}
				if (i - radius - 1 >= 0) {
					acc -= v[at(line, i - radius - 1)] as number;
					n--;
				}
				t[i] = acc / n;
			}
			for (let i = 0; i < size; i++) v[at(line, i)] = t[i] as number;
		}
	};
	pass((y, x) => y * size + x);
	pass((x, y) => y * size + x);
}

/** A photo's colours, a pixel for each block of it (RGBA, photoSize a side; size a side out): RGB. */
export function shrunk(rgba: Uint8Array, photoSize: number, size: number): Uint8Array {
	const step = photoSize / size;
	const out = new Uint8Array(size * size * 3);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			let r = 0;
			let g = 0;
			let b = 0;
			let n = 0;
			for (let dy = 0; dy < step; dy++)
				for (let dx = 0; dx < step; dx++) {
					const i = ((Math.floor(y * step) + dy) * photoSize + Math.floor(x * step) + dx) * 4;
					r += rgba[i] as number;
					g += rgba[i + 1] as number;
					b += rgba[i + 2] as number;
					n++;
				}
			out.set([Math.round(r / n), Math.round(g / n), Math.round(b / n)], (y * size + x) * 3);
		}
	return out;
}

/** The covers of a picture (RGB, size a side): its shadows given the cover round them (or, canopy, the canopy's: the far land's woods), then simplified:
 * each pixel the cover most of those within SIMPLIFY of it are, twice. */
export function coversOf(rgb: Uint8Array, size: number, canopy = false): Uint8Array {
	const c = new Uint8Array(size * size);
	for (let i = 0; i < c.length; i++) c[i] = coverOf(rgb[i * 3] as number, rgb[i * 3 + 1] as number, rgb[i * 3 + 2] as number);
	if (canopy) for (let i = 0; i < c.length; i++) if (c[i] === UNKNOWN) c[i] = CANOPY;
	fillUnknown(c, size);
	simplify(c, size, canopy ? COVERS + 1 : COVERS);
	return c;
}

/** Covers (size a side) with the unknown the cover of the known nearest them: filled outwards from the known, a ring at a time (none known: all grass). */
function fillUnknown(c: Uint8Array, size: number): void {
	const queue = new Int32Array(c.length);
	let tail = 0;
	for (let i = 0; i < c.length; i++) if (c[i] !== UNKNOWN) queue[tail++] = i;
	if (!tail) c.fill(GRASS);
	for (let head = 0; head < tail; head++) {
		const i = queue[head] as number;
		const x = i % size;
		const k = c[i] as number;
		const reach = (j: number) => {
			if (c[j] !== UNKNOWN) return;
			c[j] = k;
			queue[tail++] = j;
		};
		if (x > 0) reach(i - 1);
		if (x < size - 1) reach(i + 1);
		if (i >= size) reach(i - size);
		if (i < c.length - size) reach(i + size);
	}
}

/** A cover's share of each pixel (into share): 1 where it is, else 0, blurred over radius pixels. */
function shareOf(c: Uint8Array, k: number, share: Float32Array, size: number, radius: number): void {
	for (let i = 0; i < c.length; i++) share[i] = c[i] === k ? 1 : 0;
	boxBlur(share, size, radius);
}

/** Covers (size a side, so many kinds of them) simplified, twice: each cover's share round each pixel (within SIMPLIFY), the most of them its cover. */
function simplify(c: Uint8Array, size: number, covers = COVERS): void {
	const most = new Float32Array(size * size);
	const share = new Float32Array(size * size);
	for (let round = 0; round < 2; round++) {
		most.fill(-1);
		const next = c.slice();
		for (let k = 0; k < covers; k++) {
			shareOf(c, k, share, size, SIMPLIFY);
			for (let i = 0; i < c.length; i++)
				if ((share[i] as number) > (most[i] as number)) {
					most[i] = share[i] as number;
					next[i] = k;
				}
		}
		c.set(next);
	}
}

/** Each cover's colour block by block (TONE_BLOCK pixels a side): its pixels' mean in the picture; a block with few of them its neighbours', a cover with none
 * its LOOK. Per cover, n x n blocks of RGB. */
export interface Tones {
	n: number;
	rgb: Float32Array[];
}

/** The covers' tones of a picture (RGB, size a side); canopy: the canopy's too, of its dark (the far land's woods). */
export function tonesOf(rgb: Uint8Array, size: number, canopy = false): Tones {
	const n = Math.ceil(size / TONE_BLOCK);
	const sum = Array.from({ length: canopy ? COVERS + 1 : COVERS }, () => new Float32Array(n * n * 4));
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const i = (y * size + x) * 3;
			const r = rgb[i] as number;
			const g = rgb[i + 1] as number;
			const b = rgb[i + 2] as number;
			let k = coverOf(r, g, b);
			if (canopy && k === UNKNOWN) k = CANOPY;
			// (not a canopy's or a shade's dark: the ground's colour in the open)
			else if (k === UNKNOWN || 0.299 * r + 0.587 * g + 0.114 * b < TONE_DARK) continue;
			const s = sum[k] as Float32Array;
			const at = (Math.floor(y / TONE_BLOCK) * n + Math.floor(x / TONE_BLOCK)) * 4;
			for (let ch = 0; ch < 3; ch++) s[at + ch] = (s[at + ch] as number) + (rgb[i + ch] as number);
			s[at + 3] = (s[at + 3] as number) + 1;
		}
	const least = TONE_BLOCK * TONE_BLOCK * 0.04;
	const rgbs = sum.map((s, k) => coverTones(s, k, n, least));
	return { n, rgb: rgbs };
}

/** A cover's tones from its sums (n x n blocks of RGB and a count): each block with least pixels at least their mean, the others their known neighbours';
 * none with enough, its LOOK. */
function coverTones(s: Float32Array, k: number, n: number, least: number): Float32Array {
	const t = new Float32Array(n * n * 3);
	const known = new Uint8Array(n * n);
	let any = false;
	for (let b = 0; b < n * n; b++)
		if ((s[b * 4 + 3] as number) >= least) {
			for (let ch = 0; ch < 3; ch++) t[b * 3 + ch] = (s[b * 4 + ch] as number) / (s[b * 4 + 3] as number);
			if (k === EARTH) earthy(t, b * 3);
			known[b] = 1;
			any = true;
		}
	if (!any) {
		for (let b = 0; b < n * n; b++) t.set((LOOK[k] as (typeof LOOK)[number]).rgb, b * 3);
		return t;
	}
	// (the blocks without it their known neighbours' mean, ring after ring)
	for (let left = true; left; ) left = spreadTones(t, known, n);
	return t;
}

/** An earth's colour (at i of t) as earth's: its green no more than its red, its blue no more than EARTH_BLUE of its green, no lighter than
 * EARTH_LIGHTEST. */
export function earthy(t: Float32Array, i: number): void {
	const r = t[i] as number;
	const g = Math.min(t[i + 1] as number, r);
	const b = Math.min(t[i + 2] as number, g * EARTH_BLUE);
	const f = Math.min(1, EARTH_LIGHTEST / Math.max(1, 0.299 * r + 0.587 * g + 0.114 * b));
	t[i] = r * f;
	t[i + 1] = g * f;
	t[i + 2] = b * f;
}

/** One ring of blocks without a tone given their known neighbours' mean (those known before the ring only); whether some are left with none known near. */
function spreadTones(t: Float32Array, known: Uint8Array, n: number): boolean {
	let left = false;
	const was = known.slice();
	const m = [0, 0, 0];
	for (let by = 0; by < n; by++)
		for (let bx = 0; bx < n; bx++) {
			const b = by * n + bx;
			if (was[b]) continue;
			const c = neighboursSum(t, was, n, bx, by, m);
			if (!c) {
				left = true;
				continue;
			}
			for (let ch = 0; ch < 3; ch++) t[b * 3 + ch] = (m[ch] as number) / c;
			known[b] = 1;
		}
	return left;
}

/** The sum of a block's known neighbours' tones (into m) and how many they are. */
function neighboursSum(t: Float32Array, was: Uint8Array, n: number, bx: number, by: number, m: number[]): number {
	m.fill(0);
	let c = 0;
	for (let dy = -1; dy <= 1; dy++)
		for (let dx = -1; dx <= 1; dx++) {
			const xx = bx + dx;
			const yy = by + dy;
			if (xx < 0 || yy < 0 || xx >= n || yy >= n || !was[yy * n + xx]) continue;
			for (let ch = 0; ch < 3; ch++) m[ch] = (m[ch] as number) + (t[(yy * n + xx) * 3 + ch] as number);
			c++;
		}
	return c;
}

/** A cover's colour at a pixel (into out): its blocks' colours bilinearly between their middles. */
function toneAt(t: Float32Array, n: number, x: number, y: number, out: number[]): void {
	const u = Math.min(Math.max(x / TONE_BLOCK - 0.5, 0), n - 1);
	const v = Math.min(Math.max(y / TONE_BLOCK - 0.5, 0), n - 1);
	const i = Math.floor(u);
	const j = Math.floor(v);
	const i1 = Math.min(i + 1, n - 1);
	const j1 = Math.min(j + 1, n - 1);
	const fu = u - i;
	const fv = v - j;
	for (let ch = 0; ch < 3; ch++) {
		const a = t[(j * n + i) * 3 + ch] as number;
		const b = t[(j * n + i1) * 3 + ch] as number;
		const c = t[(j1 * n + i) * 3 + ch] as number;
		const d = t[(j1 * n + i1) * 3 + ch] as number;
		out[ch] = (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv;
	}
}

/** The ground's picture being painted: its size, the covers' tones, metres as pixels (px), each channel's colour summed (acc) and the shares summed (w), the
 * mask, the cover's share being painted and its tone at a pixel; how much of the earth is mud at each pixel (0..1). */
interface Painting {
	size: number;
	tones: Tones;
	mud: Float32Array | null;
	px: (m: number) => number;
	acc: Float32Array[];
	w: Float32Array;
	mask: Uint8Array;
	share: Float32Array;
	tone: number[];
}

/** A cover painted by its share: its channel of the mask (the earth's mud its alpha), and where it has a share its tone varied by noise at three scales
 * (the mud's darker), summed with the others'. */
function paintCover(p: Painting, k: number): void {
	const { size, tones, px, acc, w, mask, share, tone, mud } = p;
	const L = LOOK[k] as (typeof LOOK)[number];
	const t = tones.rgb[k] as Float32Array;
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const i = y * size + x;
			const s = share[i] as number;
			const wet = k === EARTH && mud ? (mud[i] as number) : 0;
			if (k < COVERS) mask[i * 4 + k] = Math.round(s * (1 - wet) * 255);
			if (wet) mask[i * 4 + 3] = Math.round(s * wet * 255);
			if (s <= 0.001) continue;
			toneAt(t, tones.n, x, y, tone);
			const shade =
				s *
				(1 +
					L.vary[0] * gradientNoise(x, y, px(0.3), k * 8 + 1) +
					L.vary[1] * gradientNoise(x, y, px(1.2), k * 8 + 2) +
					L.vary[2] * gradientNoise(x, y, px(5), k * 8 + 3));
			for (let ch = 0; ch < 3; ch++) {
				const a = acc[ch] as Float32Array;
				a[i] = (a[i] as number) + shade * (tone[ch] as number) * (1 - wet * (1 - MUD_TONE[ch]));
			}
			w[i] = (w[i] as number) + s;
		}
}

/** The ground's picture painted from its covers (size pixels a side, metres a pixel) in their tones: each cover's share of each pixel blurred over BLEND pixels
 * (soft borders), its colour there varied by noise at three scales; RGBA. mud: how much of the earth is mud at each pixel (none: all dry). */
export function paintCovers(
	c: Uint8Array,
	tones: Tones,
	size: number,
	metres: number,
	mud: Float32Array | null = null,
): { picture: Uint8Array; mask: Uint8Array } {
	const p: Painting = {
		size,
		tones,
		mud,
		px: (m: number) => Math.max(1, m / metres),
		acc: [new Float32Array(size * size), new Float32Array(size * size), new Float32Array(size * size)],
		w: new Float32Array(size * size),
		// (each cover's share, a channel of the mask: red grass, green earth (dry), blue paving, alpha the earth's mud)
		mask: new Uint8Array(size * size * 4),
		share: new Float32Array(size * size),
		tone: [0, 0, 0],
	};
	for (let k = 0; k < tones.rgb.length; k++) {
		shareOf(c, k, p.share, size, BLEND);
		paintCover(p, k);
	}
	const { acc, w, mask } = p;
	const out = new Uint8Array(size * size * 4);
	for (let i = 0; i < size * size; i++) {
		const d = (w[i] as number) || 1;
		for (let ch = 0; ch < 3; ch++) out[i * 4 + ch] = Math.max(0, Math.min(255, Math.round(((acc[ch] as Float32Array)[i] as number) / d)));
		out[i * 4 + 3] = 255;
	}
	return { picture: out, mask };
}

/** The scans of real ground the covers take their detail from up close, in the editor's library (scripts/ground-details.ts): the grass's, the dry earth's
 * (dirt) and the wet's (mud). Each its colour (grey round 128) and, for BeamNG's terrain, its normals, roughness, occlusion and heights. */
export const GROUND_SCANS = ["grass", "dirt", "mud"] as const;
export type GroundScan = (typeof GROUND_SCANS)[number];
/** metres each scan is a side, as its ground was */
export const SCAN_METRES: Record<GroundScan, number> = { grass: 1.4, dirt: 1.5, mud: 2.25 };
/** A scan's picture in the library's textures: its detail (its colour), or one of its maps (normals, roughness, occlusion, heights). */
export const scanFile = (kind: GroundScan, map?: "nm" | "r" | "ao" | "h") => `Ground${kind[0]?.toUpperCase()}${kind.slice(1)}${map ? `_${map}` : ""}.png`;

/** pixels a side of the grid the terrain's heights are read on for its hollows (over the ground's picture) */
const WET_GRID = 256;
/** metres round a point its height is compared with (its hollow: how much lower it is than round it), near and further */
const WET_ROUND: [number, number] = [15, 50];
/** metres the heights are smoothed over first: a hollow is wider than the ground's bumps */
const WET_SMOOTH = 6;

/** A grid's values (n a side) smoothed round over radius cells (in place): three box blurs, near a Gaussian (one leaves squares). */
function smoothed(v: Float32Array, n: number, radius: number): void {
	const r = Math.max(1, Math.round(radius / Math.sqrt(3)));
	for (let pass = 0; pass < 3; pass++) boxBlur(v, n, r);
}

/** How wet the earth is at each pixel of the ground's picture (size a side, span metres over it, its middle at 0, 0), 0..1: the mud's share of the earth. The
 * wettest MUD_SHARE of it, about: the hollows (how much lower each point is than the ground round it, near and further: where rain would stand, by the
 * terrain's heights where it has them) and patches (noise at 3 and 10 metres). height: the ground's height at x, z (null: patches only). */
export function wetness(height: ((x: number, z: number) => number) | null, size: number, span: number): Float32Array {
	const n = WET_GRID;
	const cell = span / n;
	const hollow = new Float32Array(n * n);
	if (height) {
		// (the picture's u, v at its pixels' middles; x, z = (0.5 - u, 0.5 - v) * span, as the ground is laid with it)
		const h = new Float32Array(n * n);
		for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = height((0.5 - (i + 0.5) / n) * span, (0.5 - (j + 0.5) / n) * span);
		// (off the terrain: its mean height, neither a hollow nor a rise)
		const known = h.filter(Number.isFinite);
		const level = known.reduce((a, b) => a + b, 0) / Math.max(1, known.length);
		for (let k = 0; k < n * n; k++) if (!Number.isFinite(h[k] as number)) h[k] = level;
		smoothed(h, n, WET_SMOOTH / cell);
		for (const [r, weight] of [
			[WET_ROUND[0], 1],
			[WET_ROUND[1], 0.5],
		] as const) {
			const round = h.slice();
			smoothed(round, n, r / cell);
			for (let k = 0; k < n * n; k++) hollow[k] = (hollow[k] as number) + weight * ((round[k] as number) - (h[k] as number));
		}
	}
	// (in standard deviations: the hollows' heights whatever the ground's)
	let [sum, sq] = [0, 0];
	for (const v of hollow) {
		sum += v;
		sq += v * v;
	}
	const mean = sum / hollow.length;
	const sd = Math.sqrt(Math.max(0, sq / hollow.length - mean * mean));
	const px = (m: number) => Math.max(1, m / (span / size));
	const score = new Float32Array(size * size);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const u = Math.min(Math.max(((x + 0.5) / size) * n - 0.5, 0), n - 1);
			const v = Math.min(Math.max(((y + 0.5) / size) * n - 0.5, 0), n - 1);
			const [i, j] = [Math.floor(u), Math.floor(v)];
			const [i1, j1] = [Math.min(i + 1, n - 1), Math.min(j + 1, n - 1)];
			const [fu, fv] = [u - i, v - j];
			const at = (a: number, b: number) => hollow[b * n + a] as number;
			const low = (at(i, j) * (1 - fu) + at(i1, j) * fu) * (1 - fv) + (at(i, j1) * (1 - fu) + at(i1, j1) * fu) * fv;
			const patches = 0.8 * gradientNoise(x, y, px(10), 41) + 0.2 * gradientNoise(x, y, px(3), 42);
			score[y * size + x] = (sd > 1e-6 ? (low - mean) / sd : 0) + patches;
		}
	// (the wettest MUD_SHARE: from the score's quantile, its edge MUD_EDGE wide)
	const sorted = Float32Array.from(score.filter((_, k) => k % 7 === 0)).sort();
	const from = sorted[Math.floor(sorted.length * (1 - MUD_SHARE))] ?? 0;
	const out = new Float32Array(size * size);
	for (let k = 0; k < out.length; k++) {
		const t = Math.min(Math.max(((score[k] as number) - from) / MUD_EDGE + 0.5, 0), 1);
		out[k] = t * t * (3 - 2 * t);
	}
	return out;
}

/** A picture encoded: JPEG where the platform has an encoder (the engine window's canvas), else PNG. */
async function encoded(rgba: Uint8Array, size: number): Promise<{ bytes: Uint8Array; ext: "jpg" | "png" }> {
	if (typeof OffscreenCanvas !== "undefined") {
		const canvas = new OffscreenCanvas(size, size);
		const g = canvas.getContext("2d");
		if (g) {
			g.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer as ArrayBuffer, rgba.byteOffset, rgba.byteLength), size, size), 0, 0);
			const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
			return { bytes: new Uint8Array(await blob.arrayBuffer()), ext: "jpg" };
		}
	}
	return { bytes: await pngRgba(rgba, size, size), ext: "png" };
}

async function digestOf(b: Uint8Array): Promise<string> {
	const d = await crypto.subtle.digest("SHA-256", b as Uint8Array<ArrayBuffer>);
	return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** the generated ground's mask, beside it (the scans are the editor's library's) */
const MASK_FILE = "GroundGeneratedMask.png";
/** A picture as AC's material names it: X.dds for the track's X.png, so the build makes it a DDS, its mips made (as the library's materials have theirs):
 * a detail tiled every metre or two, drawn as the PNG is with no mips, is noise a few metres off. */
const acDdsName = (png: string) => png.replace(/\.png$/i, ".dds");
/** what the generator made before (the paving's gravel, the grass's and the sand's in code): none now */
const MADE_BEFORE = ["GroundDetailGrass.png", "GroundDetailSand.png", "GroundDetailGravel.png"];
type AcTarget = { shader?: string; props?: [PyJson, PyJson][]; textures?: [string, number, string][]; rest?: Record<string, string> };

/** A kn5 prop's values past its first (its float2, float3 and float4, 36 bytes) as the library keeps them (hex), its float2 (x, y), the others none. */
function float2Rest(x: number, y: number): string {
	const b = new Uint8Array(36);
	const v = new DataView(b.buffer);
	v.setFloat32(0, x, true);
	v.setFloat32(4, y, true);
	return [...b].map((n) => n.toString(16).padStart(2, "0")).join("");
}

interface Files {
	read(p: string): Promise<Uint8Array>;
	exists(p: string): Promise<boolean>;
	write(p: string, b: Uint8Array): Promise<void>;
}

/** The ground's heights, for its hollows: its height at x, z (the track's), and a key that changes when they do. */
export interface GroundHeights {
	height: (x: number, z: number) => number;
	key: string;
}

/** The generated ground ready in the track (its picture in source/textures, its material in the library, made again where the photo, the terrain or the
 * generator changed): the material's name. photo: the satellite picture's path; material: the library's material of it (its look copied); span: metres the
 * photo covers; heights: the terrain's, for where its earth is wet (none: the mud in patches only). */
export async function generatedGround(
	files: Files,
	project: string,
	photo: string,
	material: string,
	span: number,
	log: (line: string) => void = () => {},
	heights: GroundHeights | null = null,
): Promise<string> {
	const dir = `${project}/source/textures`;
	const meta = `${dir}/GroundGenerated.json`;
	const lib = `${project}/source/materials.json`;
	const bytes = await files.read(photo);
	const made = { version: VERSION, photo: await digestOf(bytes), size: GROUND_SIZE, terrain: heights?.key ?? null };
	const doc = readPyJson(new TextDecoder().decode(await files.read(lib))) as {
		materials: Record<string, PyJson>;
		textures?: Record<string, PyJson>;
	};
	const was = (await files.exists(meta)) ? (JSON.parse(new TextDecoder().decode(await files.read(meta))) as typeof made & { file?: string }) : null;
	const fresh =
		was?.version === made.version &&
		was.photo === made.photo &&
		was.size === made.size &&
		(was.terrain ?? null) === made.terrain &&
		was.file &&
		(await files.exists(`${dir}/${was.file}`)) &&
		(await files.exists(`${dir}/${MASK_FILE}`)) &&
		doc.materials[GENERATED_MATERIAL];
	if (fresh) {
		// (a picture made before: its material's shine the ground's, if it had the photo's)
		const ac = (doc.materials[GENERATED_MATERIAL] as { targets?: { ac?: AcTarget } }).targets?.ac;
		if (ac?.props) {
			const before = dumpPyJson(doc as unknown as PyJson, 1);
			ac.props = matteGround(ac.props);
			const after = dumpPyJson(doc as unknown as PyJson, 1);
			if (after !== before)
				await files.write(
					lib,
					new TextEncoder().encode(`${after}
`),
				);
		}
		return GENERATED_MATERIAL;
	}
	const t0 = performance.now();
	const pic = await readPicture(bytes);
	if (pic.width !== pic.height) throw new Error(`the satellite picture is not square (${pic.width} x ${pic.height})`);
	const rgba =
		pic.mode === "RGBA"
			? pic.data
			: (() => {
					const o = new Uint8Array(pic.width * pic.height * 4);
					for (let i = 0; i < pic.width * pic.height; i++) o.set([...pic.data.subarray(i * 3, i * 3 + 3), 255], i * 4);
					return o;
				})();
	const size = Math.min(GROUND_SIZE, pic.width);
	const small = shrunk(rgba, pic.width, size);
	// (the ground's covers grass and earth only: what is paved round a track (its roads, its paved areas) is laid over the ground, so what the photo shows paved
	// elsewhere is bare earth (its tones the earth's round it))
	const covers = coversOf(small, size);
	for (let i = 0; i < covers.length; i++) if (covers[i] === PAVED) covers[i] = EARTH;
	const { picture, mask } = paintCovers(covers, tonesOf(small, size), size, span / size, wetness(heights?.height ?? null, size, span));
	const { bytes: out, ext } = await encoded(picture, size);
	const file = `GroundGenerated.${ext}`;
	await files.write(`${dir}/${file}`, out);
	await files.write(`${dir}/${MASK_FILE}`, await pngRgba(mask, size, size));
	// (its material: the photo's, its picture this one; in AC its covers' details over it up close (ksMultilayer: the picture times the details its mask mixes,
	// doubled), each tiled its own metres: the grass's, the dirt's and the mud's; the mask's blue (paving: none) the dirt's. ksMultilayer lays its details by
	// the world's x and z, not the mesh's UV: each mult is how many a metre (they were the photo's span over each's metres: a tile a millimetre or so,
	// averaged by the mipmaps to grey, the ground a blur up close). Its multA is a float2 (x and z each), the prop's second value.)
	// (copied as the library has it: its numbers with their text, as numbers again when written)
	const base = readPyJson(dumpPyJson(doc.materials[material] ?? {})) as Record<string, unknown>;
	base.colour = file;
	const ac = (base.targets as { ac?: AcTarget } | undefined)?.ac;
	if (ac) {
		const keep = (ac.props ?? []).filter(
			([n]) => typeof n === "string" && ["ksAmbient", "ksDiffuse", "ksSpecular", "ksSpecularEXP", "ksEmissive", "ksAlphaRef"].includes(n),
		);
		const tile = (d: GroundScan) => 1 / SCAN_METRES[d];
		ac.shader = "ksMultilayer";
		ac.props = [
			...matteGround(keep),
			["multR", tile("grass")],
			["multG", tile("dirt")],
			["multB", tile("dirt")],
			["multA", tile("mud")],
			["magicMult", 2],
			["boh", 0],
		];
		ac.textures = [
			["txDiffuse", 0, file],
			["txMask", 1, acDdsName(MASK_FILE)],
			["txDetailR", 2, acDdsName(scanFile("grass"))],
			["txDetailG", 3, acDdsName(scanFile("dirt"))],
			["txDetailB", 4, acDdsName(scanFile("dirt"))],
			["txDetailA", 5, acDdsName(scanFile("mud"))],
		];
		ac.rest = { ...(ac.rest ?? {}), multA: float2Rest(tile("mud"), tile("mud")) };
	}
	doc.materials[GENERATED_MATERIAL] = base as PyJson;
	const photoName = photo.split("/").pop() ?? "";
	if (doc.textures) {
		doc.textures[file] = doc.textures[photoName] ?? ({ ac: "DXT1", normal: false } as PyJson);
		// (the mask's alpha its mud: DXT5 keeps it)
		doc.textures[MASK_FILE] = { ac: "DXT5", normal: false } as PyJson;
		for (const f of GROUND_SCANS.map((d) => scanFile(d))) doc.textures[f] = { ac: "DXT1", normal: false } as PyJson;

		for (const f of MADE_BEFORE) delete doc.textures[f];
	}
	await files.write(lib, new TextEncoder().encode(`${dumpPyJson(doc as unknown as PyJson, 1)}\n`));
	await files.write(meta, new TextEncoder().encode(JSON.stringify({ ...made, file })));
	log(`the ground's picture generated from the photo's covers: ${size} px, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
	return GENERATED_MATERIAL;
}

/** what the far land's generator is: made again when it changes */
const FAR_VERSION = 1;

/** A picture of the far land made from its photo as the ground's is (generatedGround), its woods a cover of their own (no trees stand on it): none of the
 * photo's detail in it. Kept in the track's textures as <name>.jpg (or .png), with <name>.json saying what it was made from; made again where the photo or
 * this changed. photo: its path (from the project's root); span: metres it covers. The picture's file name. */
export async function generatedFar(files: Files, project: string, photo: string, name: string, span: number, log: (line: string) => void = () => {}) {
	const dir = `${project}/source/textures`;
	const meta = `${dir}/${name}.json`;
	const bytes = await files.read(`${project}/${photo}`);
	const made = { version: FAR_VERSION, photo: await digestOf(bytes) };
	const was = (await files.exists(meta)) ? (JSON.parse(new TextDecoder().decode(await files.read(meta))) as typeof made & { file?: string }) : null;
	if (was?.version === made.version && was.photo === made.photo && was.file && (await files.exists(`${dir}/${was.file}`))) return was.file;
	const t0 = performance.now();
	const pic = await readPicture(bytes);
	if (pic.width !== pic.height) throw new Error(`${photo}: not square (${pic.width} x ${pic.height})`);
	const size = pic.width;
	const rgb = new Uint8Array(size * size * 3);
	const step = pic.mode === "RGBA" ? 4 : 3;
	for (let i = 0; i < size * size; i++) rgb.set(pic.data.subarray(i * step, i * step + 3), i * 3);
	const { picture } = paintCovers(coversOf(rgb, size, true), tonesOf(rgb, size, true), size, span / size);
	const { bytes: out, ext } = await encoded(picture, size);
	const file = `${name}.${ext}`;
	await files.write(`${dir}/${file}`, out);
	await files.write(meta, new TextEncoder().encode(JSON.stringify({ ...made, file })));
	log(`${file}: the far land's picture generated from ${photo}: ${size} px, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
	return file;
}
