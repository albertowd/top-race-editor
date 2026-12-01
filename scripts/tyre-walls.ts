// The tyre walls' protector's materials (tyre_protector.glb: a swatch of each colour; the sheet itself is made along each wall as it is laid, laying.ts's
// protectorSheet), their own, their pictures made here, inside the file: each 2 m by 2 m of sheet, its foot at the picture's. And a loose tyre (tyre.glb), of
// the track's library's tyres' material, as the tyre stack is.
//
//   npm run model:tyre-walls   (then npm run pictures -- --track <the track> tyre)
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pngRgba } from "../src/engine/pictures";

const MODELS = join(dirname(fileURLToPath(import.meta.url)), "..", "models");
const SIZE = 512;

type V3 = [number, number, number];
type V2 = [number, number];
type Part = { name: string; material: string; P: number[]; N: number[]; U: number[]; I: number[] };

/** A flat polygon facing n, its corners in order round it, its UVs given. */
function face(p: Part, pts: V3[], n: V3, uv: V2[]) {
	const b = p.P.length / 3;
	const [a, c, e] = pts as [V3, V3, V3];
	const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as V3;
	const v = [e[0] - a[0], e[1] - a[1], e[2] - a[2]] as V3;
	const out = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2] >= 0;
	pts.forEach((q, i) => {
		p.P.push(...q);
		p.N.push(...n);
		p.U.push(...(uv[i] as V2));
	});
	for (let i = 1; i + 1 < pts.length; i++) p.I.push(b, ...(out ? [b + i, b + i + 1] : [b + i + 1, b + i]));
}

// ---- the pictures -------------------------------------------------------------------------------------------------

function hash(i: number, j: number, k: number): number {
	let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
	h = Math.imul(h ^ (h >>> 13), 1103515245);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}
/** Tiling value noise, -1..1: across and down so many cells. */
function noise(x: number, y: number, across: number, down: number, k: number): number {
	const u = (x / SIZE) * across;
	const v = (y / SIZE) * down;
	const i = Math.floor(u);
	const j = Math.floor(v);
	const smooth = (f: number) => f * f * (3 - 2 * f);
	const [su, sv] = [smooth(u - i), smooth(v - j)];
	const h = (a: number, b: number) => hash(((a % across) + across) % across, ((b % down) + down) % down, k);
	return ((h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv) * 2 - 1;
}
const grain = (x: number, y: number, k: number) => 0.5 * noise(x, y, 64, 64, k) + 0.3 * noise(x, y, 16, 16, k + 1) + 0.2 * noise(x, y, 4, 4, k + 2);
function picture(at: (x: number, y: number) => V3): Uint8Array {
	const out = new Uint8Array(SIZE * SIZE * 4);
	for (let y = 0; y < SIZE; y++)
		for (let x = 0; x < SIZE; x++) {
			const c = at(x, y).map((v) => Math.max(0, Math.min(255, Math.round(v))));
			out.set([...c, 255], (y * SIZE + x) * 4);
		}
	return out;
}
/** metres along the sheet, and up it */
const along = (x: number) => (x / SIZE) * 2;
const above = (y: number) => 2 - ((y + 0.5) / SIZE) * 2;
/** A sheet's light: its ripples, long up and down it, slack along it. */
const folds = (x: number, y: number) => 0.05 * noise(x, y, 12, 4, 3) + 0.03 * noise(x, y, 6, 12, 7) + 0.015 * grain(x, y, 11);
/** How dirty it is there, 0 to 1: splashed along its foot, rubbed by what hit it. */
function dirt(x: number, y: number): number {
	const up = above(y);
	const foot = Math.max(0, 1 - up / (0.16 + 0.08 * noise(x, y, 10, 2, 41)));
	const rub = Math.max(0, noise(x, y, 3, 40, 51) - 0.35) * Math.max(0, 1 - Math.abs(up - 0.32) / 0.3);
	const blots = Math.max(0, noise(x, y, 7, 14, 61) - 0.4) * Math.max(0, 1 - up / 0.7);
	return Math.min(1, 0.75 * foot * foot + 1.1 * rub + 0.5 * blots + 0.05 * (1 + grain(x, y, 71)));
}
/** Its seams (a piece's end over the next one's, its lower band's top under its upper's): how much of the light is left. */
function seam(x: number, y: number): number {
	const a = along(x);
	const up = above(y);
	if (a < 0.012) return 0.55;
	if (a < 0.03) return 1.06;
	if (Math.abs(up - 0.62) < 0.008 || Math.abs(up - 1.24) < 0.008) return 0.7;
	return 1;
}
/** Its bolts: every half a metre, along its foot and under its bands' tops. */
function bolt(x: number, y: number): boolean {
	const a = ((along(x) + 0.35) % 0.5) - 0.25;
	const up = above(y);
	return [0.12, 0.52, 0.74, 1.12].some((h) => Math.hypot(a, up - h) < 0.011);
}
const sheetOf = (colour: V3, ripple: number, grime: V3) =>
	picture((x, y) => {
		const s = (1 + ripple * folds(x, y)) * seam(x, y) * (bolt(x, y) ? 0.45 : 1);
		const d = dirt(x, y);
		return colour.map((c, i) => (c * (1 - d) + (grime[i] as number) * d) * s) as V3;
	});

const pictures: Record<string, Uint8Array> = {
	ProtectorWhite: sheetOf([222, 223, 222], 1, [70, 66, 62]),
	ProtectorBlack: sheetOf([36, 36, 38], 2, [92, 88, 82]),
	ProtectorYellow: sheetOf([232, 190, 22], 1, [70, 62, 40]),
	ProtectorBlue: sheetOf([38, 108, 196], 1, [48, 52, 58]),
};

// ---- the models ---------------------------------------------------------------------------------------------------

const part = (name: string, material: string): Part => ({ name, material, P: [], N: [], U: [], I: [] });

/** A swatch of each of the protector's materials: what the build takes them from. */
const swatches = (["white", "black", "yellow", "blue"] as const).map((colour) => {
	const p = part(colour, `Protector${colour[0]?.toUpperCase()}${colour.slice(1)}`);
	face(
		p,
		[
			[-0.5, 0, 0],
			[0.5, 0, 0],
			[0.5, 1, 0],
			[-0.5, 1, 0],
		],
		[0, 0, 1],
		[
			[0, 1],
			[1, 1],
			[1, 0],
			[0, 0],
		],
	);
	return p;
});

/** A tyre lying down: its section (out, up, where in the tyres' picture: round it, or out from its sidewall's middle) from its bore's foot, under it, up its
 * tread and over it, back down its bore. */
const ROUND = 24;
const TYRE = part("tyre", "TyreBarrier");
const TREAD = { across: 4, from: 0.994, to: 0.791 };
const SIDE: V2 = [0.241, 0.222];
{
	const side = (out: number) => (out / 0.31) * 0.2;
	const rings: { a: V2; b: V2; side: boolean; inner?: boolean }[] = [
		{ a: [0.165, 0.03], b: [0.2, 0.004], side: true },
		{ a: [0.2, 0.004], b: [0.285, 0.006], side: true },
		{ a: [0.285, 0.006], b: [0.31, 0.026], side: true },
		{ a: [0.31, 0.026], b: [0.312, 0.1], side: false },
		{ a: [0.312, 0.1], b: [0.31, 0.174], side: false },
		{ a: [0.31, 0.174], b: [0.285, 0.194], side: true },
		{ a: [0.285, 0.194], b: [0.2, 0.196], side: true },
		{ a: [0.2, 0.196], b: [0.165, 0.17], side: true },
		{ a: [0.165, 0.17], b: [0.165, 0.03], side: false, inner: true },
	];
	for (const g of rings) {
		const l = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
		const [no, ny] = [(g.b[1] - g.a[1]) / l, (g.a[0] - g.b[0]) / l];
		const first = TYRE.P.length / 3;
		for (let i = 0; i <= ROUND; i++) {
			const t = (i / ROUND) * 2 * Math.PI;
			for (const [o, y] of [g.a, g.b]) {
				TYRE.P.push(o * Math.cos(t), y, o * Math.sin(t));
				TYRE.N.push(no * Math.cos(t), ny, no * Math.sin(t));
				if (g.side) TYRE.U.push(SIDE[0] + side(o) * Math.cos(t), SIDE[1] + side(o) * Math.sin(t));
				else TYRE.U.push((i / ROUND) * (g.inner ? 2 : TREAD.across), TREAD.from + (TREAD.to - TREAD.from) * (y / 0.2));
			}
		}
		for (let i = 0; i < ROUND; i++) {
			const q = first + i * 2;
			TYRE.I.push(q, q + 1, q + 3, q, q + 3, q + 2);
		}
	}
}
/** What is hit of it: a solid of so many sides. */
const HULL_ROUND = 10;
const hull = part("hull", "TyreBarrier");
{
	const at = (i: number, y: number): V3 => {
		const t = (i / HULL_ROUND) * 2 * Math.PI;
		return [0.31 * Math.cos(t), y, 0.31 * Math.sin(t)];
	};
	const zero = (n: number) => Array.from({ length: n }, (): V2 => [0, 0]);
	const ring = Array.from({ length: HULL_ROUND }, (_, i) => i);
	for (const i of ring) {
		const t = ((i + 0.5) / HULL_ROUND) * 2 * Math.PI;
		face(hull, [at(i, 0), at(i + 1, 0), at(i + 1, 0.198), at(i, 0.198)], [Math.cos(t), 0, Math.sin(t)], zero(4));
	}
	for (const [y, n] of [
		[0, -1],
		[0.198, 1],
	] as V2[])
		face(
			hull,
			ring.map((i) => at(i, y)),
			[0, n, 0],
			zero(HULL_ROUND),
		);
}

// ---- written ------------------------------------------------------------------------------------------------------

/** A part's points' tangents: level, square to their normals (round it, for one that stands upright). */
const tangents = (p: Part): number[] =>
	Array.from({ length: p.P.length / 3 }, (_, i) => {
		const [x, z] = [p.P[i * 3] as number, p.P[i * 3 + 2] as number];
		const l = Math.hypot(x, z) || 1;
		return [-z / l, 0, x / l, 1];
	}).flat();

/** library: its materials named only (the track's library's), its points with their tangents. */
async function write(file: string, parts: Part[], library = false) {
	const chunks: Buffer[] = [];
	let size = 0;
	const bufferViews: object[] = [];
	const accessors: object[] = [];
	const view = (b: Buffer, target?: number) => {
		const pad = Buffer.alloc((4 - (b.length % 4)) % 4);
		bufferViews.push({ buffer: 0, byteOffset: size, byteLength: b.length, ...(target ? { target } : {}) });
		chunks.push(b, pad);
		size += b.length + pad.length;
		return bufferViews.length - 1;
	};
	const floats = (v: number[], n: 2 | 3 | 4) => {
		const a = Float32Array.from(v);
		const bounds = (f: (...l: number[]) => number) => [0, 1, 2].map((c) => f(...a.filter((_, i) => i % 3 === c)));
		accessors.push({
			bufferView: view(Buffer.from(a.buffer), 34962),
			componentType: 5126,
			count: v.length / n,
			type: `VEC${n}`,
			...(n === 3 ? { min: bounds(Math.min), max: bounds(Math.max) } : {}),
		});
		return accessors.length - 1;
	};
	const names = [...new Set(parts.map((p) => p.material))];
	const meshes = parts.map((p) => {
		const attributes = {
			POSITION: floats(p.P, 3),
			NORMAL: floats(p.N, 3),
			TEXCOORD_0: floats(p.U, 2),
			...(library ? { TANGENT: floats(tangents(p), 4) } : {}),
		};
		accessors.push({ bufferView: view(Buffer.from(Uint16Array.from(p.I).buffer), 34963), componentType: 5123, count: p.I.length, type: "SCALAR" });
		return { name: p.name, primitives: [{ attributes, indices: accessors.length - 1, material: names.indexOf(p.material) }] };
	});
	const images: object[] = [];
	for (const n of library ? [] : names)
		images.push({ name: n, mimeType: "image/png", bufferView: view(Buffer.from(await pngRgba(pictures[n] as Uint8Array, SIZE, SIZE))) });
	const doc = {
		asset: { version: "2.0", generator: "top-race-editor" },
		scene: 0,
		scenes: [{ nodes: parts.map((_, i) => i) }],
		nodes: parts.map((p, i) => ({ name: p.name, mesh: i })),
		meshes,
		materials: names.map((name, i) =>
			library ? { name } : { name, pbrMetallicRoughness: { baseColorTexture: { index: i }, metallicFactor: 0, roughnessFactor: 0.8 } },
		),
		...(library ? {} : { samplers: [{ magFilter: 9729, minFilter: 9987 }], textures: names.map((_, i) => ({ source: i, sampler: 0 })), images }),
		accessors,
		bufferViews,
		buffers: [{ byteLength: size }],
	};
	const text = Buffer.from(JSON.stringify(doc));
	const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
	const head = Buffer.alloc(20);
	head.writeUInt32LE(0x46546c67, 0);
	head.writeUInt32LE(2, 4);
	head.writeUInt32LE(28 + json.length + size, 8);
	head.writeUInt32LE(json.length, 12);
	head.writeUInt32LE(0x4e4f534a, 16);
	const binHead = Buffer.alloc(8);
	binHead.writeUInt32LE(size, 0);
	binHead.writeUInt32LE(0x004e4942, 4);
	writeFileSync(join(MODELS, file), Buffer.concat([head, json, binHead, ...chunks]));
	console.log(`models/${file}: ${parts.reduce((n, p) => n + p.I.length / 3, 0)} faces`);
}

await write("tyre_protector.glb", swatches);
await write("tyre.glb", [TYRE, hull], true);
