// The grass pavers behind a ramp + pavers rumble (src/engine/paint.ts's RAMP_PAVERS), in the editor's library (models/library/textures): KerbPavers, its colour,
// and KerbPavers_nm, its normals (OpenGL's, as the rumbles' others). Concrete blocks 60 by 45 cm, their pockets in rows, each row half a pocket along from the
// next, filled with earth and grass, a concrete edge along its foot; as Farroupilha's and Velopark's are in their videos. Drawn here: its concrete's grain is
// the library's KerbGrain, its grass's and earth's the library's GroundGrass and GroundDirt.
//
// The picture is RAMP_PAVERS.tile metres each way: along the rumble (u) it goes round; across it (v, down) the pavers, then their edge. KerbRibs, the ribbed
// concrete there may be between the ramp and them, is the floor rumble's picture unpainted (its normals, KerbRibs_nm, the floor rumble's as they are).
//
//   npm run model:kerb-pavers
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writePng } from "../src/engine/beamng/images";
import { RAMP_PAVERS } from "../src/engine/paint";
import { decodePng, type RGBA } from "./scans";

const TEXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "models", "library", "textures");
/** pixels a side */
const N = 2048;
const { tile, edge } = RAMP_PAVERS;
/** metres: a block along and across, the joint round it, its pockets' pitch along and across, their half sizes, how round their corners are */
const BLOCK = { along: 0.6, across: 0.45, joint: 0.008 };
const POCKET = { along: 0.2, across: 0.15, half: [0.066, 0.048] as [number, number], round: 0.025 };
/** metres deep: a pocket's earth under the concrete's top, a joint */
const DEEP = 0.02;

type Rgb = [number, number, number];
const CONCRETE: Rgb = [146, 141, 130];
const EDGE: Rgb = [158, 153, 143];
const EARTH: Rgb = [126, 96, 70];
const GRASS: [Rgb, Rgb] = [
	[78, 86, 48],
	[112, 114, 70],
];

const clamp = (v: number, a = 0, b = 1) => Math.min(Math.max(v, a), b);
const smooth = (a: number, b: number, v: number) => {
	const t = clamp((v - a) / (b - a));
	return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A number of a lattice's point, 0 to 1, always the same. */
function lattice(x: number, y: number, seed: number): number {
	let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)) | 0;
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise, 0 to 1, going round every n of its cells both ways. */
function noise(u: number, v: number, n: number, seed: number): number {
	const x = u * n;
	const y = v * n;
	const i = Math.floor(x);
	const j = Math.floor(y);
	const at = (a: number, b: number) => lattice(((a % n) + n) % n, ((b % n) + n) % n, seed);
	const tx = smooth(0, 1, x - i);
	const ty = smooth(0, 1, y - j);
	return mix(mix(at(i, j), at(i + 1, j), tx), mix(at(i, j + 1), at(i + 1, j + 1), tx), ty);
}

const picture = (name: string): RGBA => decodePng(readFileSync(join(TEXTURES, `${name}.png`)));
const grain = picture("KerbGrain");
const grass = picture("GroundGrass");
const dirt = picture("GroundDirt");
/** A picture's lightness at (u, v), over again `times` times each way, about 1 in the middle (each is grey about 128). */
const light = (p: RGBA, u: number, v: number, times: number): number => {
	const x = Math.floor(u * times * p.w) % p.w;
	const y = Math.floor(v * times * p.h) % p.h;
	const k = (y * p.w + x) * 4;
	return ((p.px[k] as number) + (p.px[k + 1] as number) + (p.px[k + 2] as number)) / 3 / 0.502;
};

/** Metres from (x, y) to a rounded box's edge, its middle at 0 (inside, less than 0). */
function boxEdge(x: number, y: number, [hx, hy]: [number, number], r: number): number {
	const dx = Math.abs(x) - hx + r;
	const dy = Math.abs(y) - hy + r;
	return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

const colour = new Uint8Array(N * N * 3);
const height = new Float32Array(N * N);
const whole = tile - edge;
for (let j = 0; j < N; j++)
	for (let i = 0; i < N; i++) {
		const u = (i + 0.5) / N;
		const v = (j + 0.5) / N;
		const x = u * tile;
		const y = v * tile;
		const k = j * N + i;
		const fine = light(grain, u, v, 1);
		const worn = noise(u, v, 12, 1) * 0.6 + noise(u, v, 48, 2) * 0.4;
		const put = (c: Rgb, l: number) => {
			for (let q = 0; q < 3; q++) colour[k * 3 + q] = Math.round(clamp(((c[q] as number) * l) / 255) * 255);
		};
		const mown = light(grass, u, v, 2);
		// (how lush it is here: patches a metre or so across, some pockets bare earth, some overgrown)
		const lush = noise(u, v, 5, 3) * 0.55 + noise(u, v, 16, 4) * 0.45;
		const ragged = (noise(u, v, 128, 5) - 0.5) * 0.02;
		const blades: Rgb = [0, 1, 2].map((q) => mix(GRASS[0][q] as number, GRASS[1][q] as number, noise(u, v, 24, 6))) as Rgb;
		if (y >= whole) {
			// (the edge: a concrete strip, its joint to the pavers, grass creeping over its foot)
			const joint = smooth(0.012, 0.004, y - whole);
			const creep = smooth(0.02, -0.01, tile - y - 0.035 * lush - ragged);
			const l = fine * (0.86 + 0.24 * worn);
			const c = EDGE.map((e, q) => mix(mix(e * l, (EARTH[q] as number) * 0.6, joint), (blades[q] as number) * mown, creep)) as Rgb;
			put(c, 1);
			height[k] = 0.004 * fine - joint * 0.012 - creep * 0.004;
			continue;
		}
		const bx = Math.min(x % BLOCK.along, BLOCK.along - (x % BLOCK.along));
		const by = Math.min(y % BLOCK.across, BLOCK.across - (y % BLOCK.across));
		const joint = smooth(BLOCK.joint, BLOCK.joint * 0.3, Math.min(bx, by));
		// (each block a little lighter or darker than the next)
		const block = lattice(Math.floor(x / BLOCK.along), Math.floor(y / BLOCK.across), 7);
		const row = Math.floor(y / POCKET.across);
		const px = x + (row % 2 ? POCKET.along / 2 : 0);
		const near = boxEdge((px % POCKET.along) - POCKET.along / 2, (y % POCKET.across) - POCKET.across / 2, POCKET.half, POCKET.round);
		const pocket = smooth(0.004, -0.006, near);
		// (the grass in a pocket, and over its sides where it is lush)
		const grown = smooth(0.35, 0.6, lush);
		const over = smooth(0.006, -0.008, near - 0.03 * smooth(0.45, 0.85, lush) - ragged) * grown;
		const concrete = fine * (0.8 + 0.22 * worn) * (0.93 + 0.14 * block) * (1 - 0.25 * smooth(0.02, 0, near));
		const earth = light(dirt, u, v, 2) * (0.8 + 0.3 * worn);
		const c = [0, 1, 2].map((q) => {
			const base = mix((CONCRETE[q] as number) * concrete, (EARTH[q] as number) * earth * 0.85, Math.max(pocket, joint * 0.7));
			return mix(base, (blades[q] as number) * mown * 1.05, over);
		}) as Rgb;
		put(c, 1);
		height[k] = 0.003 * fine - DEEP * 0.6 * Math.max(pocket, joint * 0.5) + over * (0.008 + 0.008 * (mown - 1));
	}

/** A height's normals (OpenGL's), its pixels so many a metre along and across. */
function normals(h: Float32Array, w: number, n: number, along: number, across: number): Uint8Array {
	const out = new Uint8Array(w * n * 3);
	for (let j = 0; j < n; j++)
		for (let i = 0; i < w; i++) {
			const at = (a: number, b: number) => h[((b + n) % n) * w + ((a + w) % w)] as number;
			const nx = -((at(i + 1, j) - at(i - 1, j)) / 2) * along * 0.6;
			const ny = ((at(i, j + 1) - at(i, j - 1)) / 2) * across * 0.6;
			const l = Math.hypot(nx, ny, 1);
			const k = (j * w + i) * 3;
			out[k] = Math.round((nx / l) * 127.5 + 127.5);
			out[k + 1] = Math.round((ny / l) * 127.5 + 127.5);
			out[k + 2] = Math.round((1 / l) * 127.5 + 127.5);
		}
	return out;
}
writeFileSync(join(TEXTURES, "KerbPavers.png"), await writePng(colour, N, N, 3));
writeFileSync(join(TEXTURES, "KerbPavers_nm.png"), await writePng(normals(height, N, N, N / tile, N / tile), N, N, 3));
console.log(`KerbPavers: ${N} px, ${tile} m`);

// the ribs: the floor rumble's picture unpainted (scripts/pictures/kerb_floor.png, Velopark's): its white block's bars and gaps in every block's place, their
// white toned down to the concrete's
const floor = decodePng(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "pictures", "kerb_floor.png")));
const block = floor.w / 4;
const ribs = new Uint8Array(floor.w * floor.h * 3);
for (let j = 0; j < floor.h; j++)
	for (let i = 0; i < floor.w; i++) {
		// (the two white blocks in turn, so no two blocks side by side are the same)
		const n = Math.floor(i / block);
		const from = (j * floor.w + (n % 2 ? 3 : 1) * block + (n > 1 ? block - 1 - (i % block) : i % block)) * 4;
		const l = (((floor.px[from] as number) + (floor.px[from + 1] as number) + (floor.px[from + 2] as number)) / 3) ** 1.15;
		for (let q = 0; q < 3; q++) ribs[(j * floor.w + i) * 3 + q] = Math.round(clamp((l * (EDGE[q] as number) * 1.12) / 255) * 255);
	}
writeFileSync(join(TEXTURES, "KerbRibs.png"), await writePng(ribs, floor.w, floor.h, 3));
console.log(`KerbRibs: ${floor.w} x ${floor.h} px`);
