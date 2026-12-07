// The Techspeed Velopark's trees made again (the catalogue's euca_*, euca_young_*, understory_* and broad*_* models), and the pictures their materials take
// in the track's library (source/textures: euca_leaves.png, euca_shrub.png, broad_leaves.png, euca_bark.png), from scans of real leaves and bark: Poly Haven's
// (CC0), fetched once into the track's tools/reference/materials/polyhaven (kept out of its repository, as tools/scan_materials.py keeps its scans):
//
//   bark_bluegum          a blue gum's bark (a eucalyptus): its pattern kept, its tones the plantation's pale grey
//   island_tree_01        its leaves, long and pointed as a eucalyptus's are: the eucalyptus's sprays, the shrubs' and the broad leaf trees' crowns
//   tree_small_02         its leaves, round: among them in the shrubs and the broad leaf trees
//
// Each leaf is laid on its card turned, sized and shaded (darker behind, lighter in front and on top), on twigs, and what shows through takes the leaves'
// colour (no white bleeding into them as the picture is made smaller far off). Each model keeps its size, its kind's look and its hull (its trunk's wall, as it
// was): a trunk of a few sides, tapered and bent, with branches up into the crown, and the crown's leaves on cards, each both ways round, their normals between
// the card's and outward from the crown's middle, so a crown is lit round as a whole, not card by card (each way still facing its own side, as rFactor's faces
// are wound by their normals).
//
//   npm run model:velopark-trees [-- --track <the track's folder>]   (then npm run pictures -- --track <the track's folder> <the models>)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { pngRgba } from "../src/engine/pictures";
import { type CatalogueModel, catalogue, loadTemplate, type TemplatePart } from "../src/engine/templates";

const EDITOR = join(dirname(fileURLToPath(import.meta.url)), "..");
const MODELS = join(EDITOR, "models");
const args = process.argv.slice(2);
const TRACK = args.includes("--track") ? (args[args.indexOf("--track") + 1] as string) : join(EDITOR, "..", "techspeed-velopark");
const SCANS = join(TRACK, "tools", "reference", "materials", "polyhaven");
const TEXTURES = join(TRACK, "source", "textures");

type V3 = [number, number, number];
type RGBA = { w: number; h: number; px: Float32Array };

// ---- the scans ----------------------------------------------------------------------------------------------------

/** A scan's PNG (Poly Haven's 1k), fetched once. */
async function scan(kind: "Textures" | "Models", asset: string, file: string): Promise<Buffer> {
	const at = join(SCANS, file);
	if (!existsSync(at)) {
		mkdirSync(SCANS, { recursive: true });
		const url = `https://dl.polyhaven.org/file/ph-assets/${kind}/png/1k/${asset}/${file}`;
		const r = await fetch(url, { headers: { "User-Agent": "top-race-editor" } });
		if (!r.ok) throw new Error(`${url}: ${r.status}`);
		writeFileSync(at, Buffer.from(await r.arrayBuffer()));
		console.log(`fetched ${file}`);
	}
	return readFileSync(at);
}

/** A PNG of 8 or 16 bits a channel (grey, RGB, grey and alpha, RGBA; not interlaced) as RGBA, 0..1. */
function decodePng(b: Buffer): RGBA {
	let at = 8;
	let [w, h, depth, type] = [0, 0, 0, 0];
	const data: Buffer[] = [];
	while (at < b.length) {
		const len = b.readUInt32BE(at);
		const kind = b.toString("ascii", at + 4, at + 8);
		const body = b.subarray(at + 8, at + 8 + len);
		if (kind === "IHDR") [w, h, depth, type] = [body.readUInt32BE(0), body.readUInt32BE(4), body[8] as number, body[9] as number];
		if (kind === "IDAT") data.push(body);
		at += 12 + len;
	}
	const ch = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[type];
	if (!ch || (depth !== 8 && depth !== 16)) throw new Error(`a PNG of depth ${depth}, type ${type}`);
	const raw = inflateSync(Buffer.concat(data));
	const bpp = (ch * depth) / 8;
	const stride = w * bpp;
	const rows = Buffer.alloc(h * stride);
	for (let y = 0; y < h; y++) {
		const f = raw[y * (stride + 1)] as number;
		const src = y * (stride + 1) + 1;
		for (let x = 0; x < stride; x++) {
			const a = x >= bpp ? (rows[y * stride + x - bpp] as number) : 0;
			const up = y > 0 ? (rows[(y - 1) * stride + x] as number) : 0;
			const c = x >= bpp && y > 0 ? (rows[(y - 1) * stride + x - bpp] as number) : 0;
			const v = raw[src + x] as number;
			let p = v;
			if (f === 1) p = v + a;
			else if (f === 2) p = v + up;
			else if (f === 3) p = v + ((a + up) >> 1);
			else if (f === 4) {
				const q = a + up - c;
				const [pa, pb, pc] = [Math.abs(q - a), Math.abs(q - up), Math.abs(q - c)];
				p = v + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c);
			}
			rows[y * stride + x] = p & 255;
		}
	}
	const px = new Float32Array(w * h * 4);
	const at8 = (i: number) => (depth === 16 ? (rows.readUInt16BE(i * 2) as number) / 65535 : (rows[i] as number) / 255);
	for (let k = 0; k < w * h; k++) {
		const c = (i: number) => at8(k * ch + i);
		const [r, g, bl, a] = ch === 1 ? [c(0), c(0), c(0), 1] : ch === 2 ? [c(0), c(0), c(0), c(1)] : ch === 3 ? [c(0), c(1), c(2), 1] : [c(0), c(1), c(2), c(3)];
		px.set([r, g, bl, a], k * 4);
	}
	return { w, h, px };
}

/** The pieces a picture's alpha keeps apart (more than half seen), each cut out alone, as large as min pixels or more: each leaf of a sheet of them. */
function pieces(p: RGBA, min: number, keep: (x0: number, y0: number, x1: number, y1: number) => boolean = () => true): RGBA[] {
	const seen = new Uint8Array(p.w * p.h);
	const out: RGBA[] = [];
	for (let s = 0; s < p.w * p.h; s++) {
		if (seen[s] || (p.px[s * 4 + 3] as number) < 0.5) continue;
		const stack = [s];
		const mine: number[] = [];
		seen[s] = 1;
		while (stack.length) {
			const k = stack.pop() as number;
			mine.push(k);
			const [x, y] = [k % p.w, Math.floor(k / p.w)];
			for (const [dx, dy] of [
				[1, 0],
				[-1, 0],
				[0, 1],
				[0, -1],
			] as const) {
				const [xx, yy] = [x + dx, y + dy];
				if (xx < 0 || yy < 0 || xx >= p.w || yy >= p.h) continue;
				const q = yy * p.w + xx;
				if (!seen[q] && (p.px[q * 4 + 3] as number) >= 0.5) {
					seen[q] = 1;
					stack.push(q);
				}
			}
		}
		if (mine.length < min) continue;
		let [x0, y0, x1, y1] = [p.w, p.h, 0, 0];
		for (const k of mine) {
			const [x, y] = [k % p.w, Math.floor(k / p.w)];
			[x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
		}
		if (!keep(x0, y0, x1, y1)) continue;
		const [w, h] = [x1 - x0 + 3, y1 - y0 + 3];
		const px = new Float32Array(w * h * 4);
		for (const k of mine) {
			const [x, y] = [k % p.w, Math.floor(k / p.w)];
			px.set(p.px.subarray(k * 4, k * 4 + 4), ((y - y0 + 1) * w + (x - x0 + 1)) * 4);
		}
		out.push({ w, h, px });
	}
	return out;
}

/** A piece's mean colour where it shows. */
function meanOf(p: RGBA): V3 {
	const m: V3 = [0, 0, 0];
	let n = 0;
	for (let k = 0; k < p.w * p.h; k++) {
		const a = p.px[k * 4 + 3] as number;
		if (a < 0.5) continue;
		for (let c = 0; c < 3; c++) m[c] += p.px[k * 4 + c] as number;
		n++;
	}
	return m.map((x) => x / Math.max(1, n)) as V3;
}

// ---- painting the cards -------------------------------------------------------------------------------------------

/** A seeded random number, 0..1. */
function random(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
const seedOf = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

/** A card being painted: RGBA, its colour times its alpha (laid one over another so). */
class Card {
	readonly px: Float32Array;
	constructor(readonly size: number) {
		this.px = new Float32Array(size * size * 4);
	}
	/** A piece laid on: its foot (the middle of its bottom) at x, y, turned by a (0: its top up, clockwise), its length len pixels, as wide as thin of its
	 * own shape, its colour tint times its own (over its mean: the tint its mean). */
	leaf(p: RGBA, x: number, y: number, a: number, len: number, thin: number, tint: V3, mean: V3) {
		const sy = len / p.h;
		const sx = sy * thin;
		const [c, s] = [Math.cos(a), Math.sin(a)];
		// (the piece's corners about its foot, turned)
		const corners = [
			[-p.w / 2, 0],
			[p.w / 2, 0],
			[p.w / 2, -p.h],
			[-p.w / 2, -p.h],
		].map(([u, v]) => [(u as number) * sx * c - (v as number) * sy * s + x, (u as number) * sx * s + (v as number) * sy * c + y]);
		const xs = corners.map((q) => q[0] as number);
		const ys = corners.map((q) => q[1] as number);
		// (only its light and shade kept, its veins and edges, over its mean's: the scan's own hues, a stalk's yellow or a highlight's blue, not)
		const lum = (q: V3) => 0.3 * q[0] + 0.59 * q[1] + 0.11 * q[2];
		const lm = Math.max(1e-3, lum(mean));
		for (let py = Math.max(0, Math.floor(Math.min(...ys))); py <= Math.min(this.size - 1, Math.ceil(Math.max(...ys))); py++)
			for (let px = Math.max(0, Math.floor(Math.min(...xs))); px <= Math.min(this.size - 1, Math.ceil(Math.max(...xs))); px++) {
				const [dx, dy] = [px + 0.5 - x, py + 0.5 - y];
				// (back into the piece: turned back, unscaled, its foot at its bottom's middle)
				const u = (dx * c + dy * s) / sx + p.w / 2;
				const v = (-dx * s + dy * c) / sy + p.h;
				if (u < 0 || v < 0 || u >= p.w - 1 || v >= p.h - 1) continue;
				const [u0, v0] = [Math.floor(u), Math.floor(v)];
				const [fu, fv] = [u - u0, v - v0];
				const at = (q: number, ch: number) => p.px[q * 4 + ch] as number;
				const w = [(1 - fu) * (1 - fv), fu * (1 - fv), (1 - fu) * fv, fu * fv];
				const qs = [v0 * p.w + u0, v0 * p.w + u0 + 1, (v0 + 1) * p.w + u0, (v0 + 1) * p.w + u0 + 1];
				let al = 0;
				const col: V3 = [0, 0, 0];
				qs.forEach((q, i) => {
					const aq = at(q, 3) * (w[i] as number);
					al += aq;
					for (let ch = 0; ch < 3; ch++) col[ch] += at(q, ch) * aq;
				});
				if (al <= 0.002) continue;
				const f = Math.max(0.3, Math.min(1.8, lum(col.map((q) => q / al) as V3) / lm));
				this.over(py * this.size + px, [Math.min(1, tint[0] * f), Math.min(1, tint[1] * f), Math.min(1, tint[2] * f)], al);
			}
	}
	/** A twig: a line from one point to another, thick pixels at its start to thin at its end. */
	twig(a: [number, number], b: [number, number], thick: number, thin: number, col: V3) {
		const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
		for (let t = 0; t <= L; t += 0.5) {
			const f = t / Math.max(L, 1e-6);
			const [x, y] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
			const r = (thick + (thin - thick) * f) / 2;
			for (let py = Math.floor(y - r - 1); py <= Math.ceil(y + r + 1); py++)
				for (let px = Math.floor(x - r - 1); px <= Math.ceil(x + r + 1); px++) {
					if (px < 0 || py < 0 || px >= this.size || py >= this.size) continue;
					const d = Math.hypot(px + 0.5 - x, py + 0.5 - y);
					const al = Math.max(0, Math.min(1, r + 0.5 - d));
					if (al > 0) this.over(py * this.size + px, col, al);
				}
		}
	}
	private over(k: number, c: V3, a: number) {
		const o = k * 4;
		for (let ch = 0; ch < 3; ch++) this.px[o + ch] = c[ch] * a + (this.px[o + ch] as number) * (1 - a);
		this.px[o + 3] = a + (this.px[o + 3] as number) * (1 - a);
	}
	/** The card as RGBA bytes: what shows through coloured as the leaves nearest it (so a smaller picture of it, far off, keeps the leaves' colour). */
	bytes(): Uint8Array {
		const n = this.size * this.size;
		const rgb = new Float32Array(n * 3);
		const known = new Uint8Array(n);
		const sum: V3 = [0, 0, 0];
		let m = 0;
		for (let k = 0; k < n; k++) {
			const a = this.px[k * 4 + 3] as number;
			if (a < 0.02) continue;
			for (let ch = 0; ch < 3; ch++) {
				rgb[k * 3 + ch] = (this.px[k * 4 + ch] as number) / a;
				sum[ch] += rgb[k * 3 + ch] as number;
			}
			known[k] = 1;
			m++;
		}
		// (out from the leaves a pixel at a time, as their neighbours' mean; the rest their mean colour)
		let front = [...Array(n).keys()].filter((k) => !known[k]);
		for (let pass = 0; pass < 48 && front.length; pass++) {
			const set: [number, V3][] = [];
			const next: number[] = [];
			for (const k of front) {
				const [x, y] = [k % this.size, Math.floor(k / this.size)];
				const c: V3 = [0, 0, 0];
				let j = 0;
				for (const [dx, dy] of [
					[1, 0],
					[-1, 0],
					[0, 1],
					[0, -1],
				] as const) {
					const [xx, yy] = [x + dx, y + dy];
					if (xx < 0 || yy < 0 || xx >= this.size || yy >= this.size) continue;
					const q = yy * this.size + xx;
					if (!known[q]) continue;
					for (let ch = 0; ch < 3; ch++) c[ch] += rgb[q * 3 + ch] as number;
					j++;
				}
				if (j) set.push([k, c.map((v) => v / j) as V3]);
				else next.push(k);
			}
			for (const [k, c] of set) {
				rgb.set(c, k * 3);
				known[k] = 1;
			}
			front = next;
		}
		const mean = sum.map((v) => v / Math.max(1, m));
		for (const k of front) rgb.set(mean, k * 3);
		const out = new Uint8Array(n * 4);
		for (let k = 0; k < n; k++) {
			for (let ch = 0; ch < 3; ch++) out[k * 4 + ch] = Math.round(Math.max(0, Math.min(1, rgb[k * 3 + ch] as number)) * 255);
			out[k * 4 + 3] = Math.round(Math.max(0, Math.min(1, this.px[k * 4 + 3] as number)) * 255);
		}
		return out;
	}
}

/** A leaf's colour: the leaves' own, a shade lighter or darker, a little yellower or bluer. */
const shadeOf = (base: V3, light: number, rnd: () => number): V3 => {
	const hue = (rnd() - 0.5) * 0.12;
	const l = light * (0.88 + 0.24 * rnd());
	return [base[0] * l * (1 + hue), base[1] * l, base[2] * l * (1 - hue)];
};

const TWIG: V3 = [0.36, 0.27, 0.21];
/** the eucalyptus's leaves: a dark, slightly blue green, as the plantation's from the track */
const EUCA_GREEN: V3 = [0.29, 0.36, 0.25];
/** the broad leaf trees': a fuller green */
const BROAD_GREEN: V3 = [0.27, 0.37, 0.18];
/** the shrubs': a lighter, yellower green */
const SHRUB_GREEN: V3 = [0.33, 0.4, 0.22];

type Leaves = { lance: RGBA[]; round: RGBA[] };

/** A eucalyptus's spray: twigs hanging from the card's top, long leaves hanging from them, a card's fill of them. */
function eucaSpray(L: Leaves, size: number): Uint8Array {
	const card = new Card(size);
	const rnd = random(11);
	const twigs: [number, number][][] = [];
	for (let t = 0; t < 7; t++) {
		// (each from near the top's middle, curving out and down)
		const side = (t - 3) / 3;
		const pts: [number, number][] = [[size * (0.5 + side * 0.06), size * 0.04]];
		let [x, y] = pts[0] as [number, number];
		let a = side * 0.9 + (rnd() - 0.5) * 0.3;
		for (let s = 0; s < 6; s++) {
			const step = size * (0.11 + 0.03 * rnd());
			x += Math.sin(a) * step;
			y += Math.cos(a) * step * 0.9;
			a *= 0.8;
			pts.push([x, y]);
		}
		twigs.push(pts);
	}
	for (const pts of twigs)
		for (let s = 0; s + 1 < pts.length; s++) card.twig(pts[s] as [number, number], pts[s + 1] as [number, number], 6 - s * 0.8, 5 - s * 0.8, TWIG);
	// (the leaves: behind first, darker, then the front ones lighter; hanging from the twigs, turned down)
	for (const [layer, light, count] of [
		[0, 0.72, 150],
		[1, 0.92, 170],
		[2, 1.1, 120],
	] as const) {
		for (let i = 0; i < count; i++) {
			const pts = twigs[Math.floor(rnd() * twigs.length)] as [number, number][];
			const s = Math.floor(rnd() * (pts.length - 1));
			const f = rnd();
			const [a, b] = [pts[s] as [number, number], pts[s + 1] as [number, number]];
			const [x, y] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
			const leaf = L.lance[Math.floor(rnd() * L.lance.length)] as RGBA;
			// (hanging: from its foot on the twig, its tip downwards, out to either side)
			const turn = Math.PI + (rnd() < 0.5 ? -1 : 1) * (0.25 + 0.7 * rnd());
			const top = layer === 2 && y < size * 0.3 ? 0.9 : 1;
			card.leaf(leaf, x, y, turn, size * (0.11 + 0.06 * rnd()), 0.55 + 0.15 * rnd(), shadeOf(EUCA_GREEN, light * top, rnd), meanOf(leaf));
		}
	}
	return card.bytes();
}

/** A mass of leaves: round in outline (a crown's clump: round) or a bush's dome on the card's bottom (shrub), lit from above, darker inside. */
function leafMass(L: Leaves, size: number, shape: "round" | "shrub", green: V3, seed: number): Uint8Array {
	const card = new Card(size);
	const rnd = random(seed);
	const mid: [number, number] = shape === "round" ? [size / 2, size / 2] : [size / 2, size * 0.98];
	const R = shape === "round" ? size * 0.46 : size * 0.88;
	if (shape === "shrub")
		for (let t = 0; t < 9; t++) {
			const a = (rnd() - 0.5) * 2.2;
			const len = R * (0.55 + 0.3 * rnd());
			card.twig(mid, [mid[0] + Math.sin(a) * len, mid[1] - Math.cos(a) * len], 7, 2, TWIG);
		}
	const count = shape === "round" ? 900 : 700;
	for (let i = 0; i < count; i++) {
		// (front ones later: further out, lighter)
		const depth = i / count;
		const a = rnd() * 2 * Math.PI;
		const r = R * Math.sqrt(rnd()) * (0.55 + 0.45 * depth);
		const [x, y] =
			shape === "round" ? [mid[0] + Math.cos(a) * r, mid[1] + Math.sin(a) * r] : [mid[0] + Math.cos(a) * r * 0.62, mid[1] - Math.abs(Math.sin(a)) * r];
		// (lit from above: lighter up the card, darker deep inside it)
		const up = 1 - y / size;
		const light = (0.62 + 0.5 * depth) * (0.85 + 0.3 * up);
		const round = rnd() < 0.45 && L.round.length;
		const leaf = (round ? L.round[Math.floor(rnd() * L.round.length)] : L.lance[Math.floor(rnd() * L.lance.length)]) as RGBA;
		const len = size * (round ? 0.07 + 0.04 * rnd() : 0.07 + 0.05 * rnd());
		card.leaf(leaf, x, y, rnd() * 2 * Math.PI, len, round ? 1 : 0.6 + 0.2 * rnd(), shadeOf(green, light, rnd), meanOf(leaf));
	}
	return card.bytes();
}

/** The bark: the blue gum's pattern, its tones the plantation's eucalyptus's, a pale grey, a little warm, its darker flakes kept. */
function paleBark(b: RGBA): Uint8Array {
	const n = b.w * b.h;
	let mean = 0;
	for (let k = 0; k < n; k++) mean += 0.3 * (b.px[k * 4] as number) + 0.59 * (b.px[k * 4 + 1] as number) + 0.11 * (b.px[k * 4 + 2] as number);
	mean /= n;
	const pale: V3 = [0.64, 0.61, 0.55];
	const out = new Uint8Array(n * 4);
	for (let k = 0; k < n; k++) {
		const c = [b.px[k * 4], b.px[k * 4 + 1], b.px[k * 4 + 2]] as V3;
		const l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
		// (its light and shade about the pale grey, softened; a little of its own colour where it is darkest, its flakes)
		const f = 1 + (0.75 * (l - mean)) / mean;
		const own = Math.max(0, Math.min(0.35, (mean - l) * 1.5));
		for (let ch = 0; ch < 3; ch++) out[k * 4 + ch] = Math.round(Math.max(0, Math.min(1, pale[ch] * f * (1 - own) + c[ch] * 1.3 * own)) * 255);
		out[k * 4 + 3] = 255;
	}
	return out;
}

// ---- the models ---------------------------------------------------------------------------------------------------

type Part = { name: string; material: string; P: number[]; N: number[]; U: number[]; T: number[]; I: number[] };
const part = (name: string, material: string): Part => ({ name, material, P: [], N: [], U: [], T: [], I: [] });
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1));

/** metres of bark a picture covers (the scan's 1.8 m) */
const BARK_TILE = 1.8;

/** A round limb along a path: its radius at each point, sides round, its bark tiled along it; capped at its end where it is no thinner than cap. */
function limb(p: Part, path: V3[], radii: number[], sides: number) {
	let along = 0;
	const base = p.P.length / 3;
	let ref: V3 = [1, 0, 0];
	for (let k = 0; k < path.length; k++) {
		const at = path[k] as V3;
		const t = unit(sub(path[Math.min(path.length - 1, k + 1)] as V3, path[Math.max(0, k - 1)] as V3));
		if (k > 0) along += Math.hypot(...sub(at, path[k - 1] as V3));
		// (the ring's axes square to the limb, turned as little as may be from the last ring's)
		let s = cross(t, ref);
		if (Math.hypot(...s) < 1e-3) s = cross(t, [0, 0, 1]);
		s = unit(s);
		const b = cross(s, t);
		ref = b;
		const r = radii[k] as number;
		const round = Math.max(1, Math.round((2 * Math.PI * (radii[0] as number)) / BARK_TILE));
		for (let i = 0; i <= sides; i++) {
			const a = (2 * Math.PI * i) / sides;
			const n = add(mul(s, Math.cos(a)), mul(b, Math.sin(a)));
			p.P.push(...add(at, mul(n, r)));
			p.N.push(...n);
			p.U.push((i / sides) * round, along / BARK_TILE);
			p.T.push(...add(mul(s, -Math.sin(a)), mul(b, Math.cos(a))), 1);
		}
	}
	const ring = sides + 1;
	for (let k = 0; k + 1 < path.length; k++)
		for (let i = 0; i < sides; i++) {
			const [a, b, c, d] = [base + k * ring + i, base + k * ring + i + 1, base + (k + 1) * ring + i + 1, base + (k + 1) * ring + i];
			// (outward: counter-clockwise seen from outside)
			p.I.push(a, c, b, a, d, c);
		}
}

/** A card of leaves both ways round: its top's middle at top, across along right, down along down, the whole picture over it; each way's normals between
 * the card's own (that way) and out from the crown's middle. */
function card(p: Part, top: V3, right: V3, down: V3, w: number, h: number, middle: V3, round = 1) {
	const r = mul(unit(right), w / 2);
	const d = mul(unit(down), h);
	const corners: V3[] = [add(add(top, mul(r, -1)), d), add(add(top, r), d), add(top, r), add(top, mul(r, -1))];
	const uv = [
		[0, 1],
		[1, 1],
		[1, 0],
		[0, 0],
	];
	const face = unit(cross(r, mul(d, -1)));
	for (const way of [1, -1]) {
		const base = p.P.length / 3;
		const own = mul(face, way);
		corners.forEach((c, i) => {
			const out = unit(add(sub(c, middle), [0, 0.35, 0]));
			let n = unit(add(own, mul(out, round)));
			// (still facing its own side)
			if (dot(n, own) < 0.3) n = unit(add(sub(n, mul(own, dot(n, own))), mul(own, 0.3)));
			p.P.push(...c);
			p.N.push(...n);
			p.U.push(...(uv[i] as number[]));
			p.T.push(...unit(mul(r, way)), 1);
		});
		if (way === 1) p.I.push(base, base + 1, base + 2, base, base + 2, base + 3);
		else p.I.push(base, base + 2, base + 1, base, base + 3, base + 2);
	}
}

/** What a model of before was: its trunk's top, its crown's extent, its hull. */
interface Before {
	trunkTop: number;
	trunkRadius: number;
	crown: { lo: V3; hi: V3 };
	hull?: TemplatePart;
}

function before(parts: TemplatePart[], crownPart: string): Before {
	const box = (V: Float64Array) => {
		const lo: V3 = [Infinity, Infinity, Infinity];
		const hi: V3 = [-Infinity, -Infinity, -Infinity];
		for (let i = 0; i < V.length; i += 11)
			for (let c = 0; c < 3; c++) {
				lo[c] = Math.min(lo[c], V[i + c] as number);
				hi[c] = Math.max(hi[c], V[i + c] as number);
			}
		return { lo, hi };
	};
	const bark = parts.find((p) => p.part === "bark");
	const hull = parts.find((p) => p.part === "hull");
	const crown = parts.find((p) => p.part === crownPart);
	if (!crown) throw new Error(`no ${crownPart}`);
	const hb = hull ? box(hull.V) : null;
	return {
		trunkTop: bark ? box(bark.V).hi[1] : 0,
		trunkRadius: hb ? Math.max(0.12, (hb.hi[0] - hb.lo[0] + hb.hi[2] - hb.lo[2]) / 4) : 0.15,
		crown: box(crown.V),
		...(hull ? { hull } : {}),
	};
}

/** A trunk from the ground to its top, bent a little, tapered: its points along it. */
function trunkPath(top: number, rnd: () => number, lean: number): V3[] {
	const pts: V3[] = [];
	const [ph, a] = [rnd() * 2 * Math.PI, rnd() * 2 * Math.PI];
	const n = 7;
	for (let k = 0; k <= n; k++) {
		const f = k / n;
		const bend = lean * f * f + 0.12 * Math.sin(f * 5 + ph) * f;
		pts.push([Math.cos(a) * bend, -0.3 + (top + 0.3) * f, Math.sin(a) * bend]);
	}
	return pts;
}
/** The trunk's point at a height (between its points). */
function trunkAt(path: V3[], y: number): V3 {
	for (let k = 0; k + 1 < path.length; k++) {
		const [a, b] = [path[k] as V3, path[k + 1] as V3];
		if (y <= b[1] || k + 2 === path.length) {
			const f = Math.max(0, Math.min(1, (y - a[1]) / (b[1] - a[1])));
			return add(a, mul(sub(b, a), f));
		}
	}
	return path[path.length - 1] as V3;
}

/** A branch: from a point, out along a way, bent down a little at its end. */
function branch(p: Part, from: V3, way: V3, length: number, r: number, sides = 4) {
	const mid = add(from, mul(way, length * 0.55));
	const end = add(add(from, mul(way, length)), [0, -length * 0.08, 0]);
	limb(p, [from, mid, end], [r, r * 0.7, r * 0.35], sides);
	return { mid, end };
}

/** A eucalyptus of the plantation (young: its crown from lower down, more of it): its trunk bare up to its crown, branches up into it, sprays hanging from
 * them. */
function eucalyptus(b: Before, rnd: () => number, young: boolean): Part[] {
	const bark = part("bark", "EucaBark");
	const leaves = part("leaves", "EucaLeaves");
	const H = b.trunkTop;
	const path = trunkPath(H, rnd, young ? 0.25 : 0.45);
	const r0 = b.trunkRadius * (young ? 1 : 1.15);
	limb(
		bark,
		path,
		path.map((_, k) => r0 * (1 - 0.82 * (k / (path.length - 1)) ** 0.8)),
		young ? 5 : 6,
	);
	const { lo, hi } = b.crown;
	// (the crown deeper and fuller than before: from down its trunk to its old top; its branches not quite as far out as it was wide, their sprays to its edge)
	const top = hi[1];
	const bottom = young ? Math.min(lo[1], H * 0.35) : Math.min(lo[1], H * 0.64);
	const R = (Math.max(hi[0] - lo[0], hi[2] - lo[2]) / 2) * 0.85;
	const middle: V3 = [(lo[0] + hi[0]) / 2, bottom + (top - bottom) * 0.55, (lo[2] + hi[2]) / 2];
	const at = (f: number) => (R * Math.sin(Math.PI * Math.min(1, Math.max(0.08, f)) ** 0.85)) as number;
	const n = young ? 8 : 11;
	// (each spray where it hangs from, and how large: big at a branch's end, smaller along it and off the trunk between)
	const sprays: [V3, number][] = [];
	const big = young ? 1.9 : 2.5;
	for (let k = 0; k < n; k++) {
		const f = 0.06 + 0.8 * (k / (n - 1)) + (rnd() - 0.5) * 0.08;
		const y = bottom + (top - bottom - 1.5) * f;
		const from = trunkAt(path, Math.min(H, y));
		const az = k * 2.4 + rnd() * 0.9;
		const up = 0.45 + 0.6 * rnd();
		const way = unit([Math.cos(az), up, Math.sin(az)]);
		const len = Math.max(0.8, at(f) * (0.7 + 0.4 * rnd()));
		const { mid, end } = branch(bark, from, way, len, r0 * (young ? 0.32 : 0.26) * (1 - 0.5 * f), 3);
		sprays.push([end, big * (0.85 + 0.4 * rnd())], [mid, big * (0.55 + 0.3 * rnd())]);
		if (k % 2) sprays.push([add(from, [(rnd() - 0.5) * 0.6, 0.3, (rnd() - 0.5) * 0.6]), big * (0.5 + 0.25 * rnd())]);
	}
	sprays.push([add(path[path.length - 1] as V3, [0, 0.4, 0]), big * 1.1]);
	for (const [s, w] of sprays) {
		const yaw = rnd() * Math.PI;
		const at_ = add(s, [(rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5]);
		for (const q of [0, Math.PI / 2]) {
			// (crossed, each tilted and rolled its own way: no tiers of skirts round the trunk)
			const right = unit([Math.cos(yaw + q), (rnd() - 0.5) * 0.8, Math.sin(yaw + q)]);
			const lean: V3 = [(rnd() - 0.5) * 0.9, -1, (rnd() - 0.5) * 0.9];
			card(leaves, add(at_, [0, w * 0.3, 0]), right, lean, w, w * 1.15, middle, 1.2);
		}
	}
	// (the crown's top: three sprays round it, upright, a third of a turn apart; none laid flat, which from a kart's seat is a blade across the sky)
	const az0 = rnd() * Math.PI;
	for (let k = 0; k < 3; k++) {
		const az = az0 + (k * Math.PI) / 3;
		const right: V3 = [Math.cos(az), 0, Math.sin(az)];
		const lean: V3 = [(rnd() - 0.5) * 0.5, -1, (rnd() - 0.5) * 0.5];
		const c = add(path[path.length - 1] as V3, [0, (top - H) * 0.55, 0]);
		const w = R * 1.1;
		card(leaves, c, right, lean, w, w * 1.1, middle, 1);
	}
	return [bark, leaves];
}

/** A broad leaf tree: its trunk up into its crown, its limbs out to the crown's lobes, clumps of leaves round each lobe facing out (cards of about half the
 * crown's size). */
function broadLeaf(b: Before, rnd: () => number, clumps: number): Part[] {
	const bark = part("bark", "EucaBark");
	const crown = part("broad", "EucaBroad");
	const { lo, hi } = b.crown;
	const middle: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
	const half: V3 = mul(sub(hi, lo), 0.5);
	const top = Math.min(b.trunkTop, lo[1] + (hi[1] - lo[1]) * 0.55);
	const path = trunkPath(top, rnd, 0.3);
	const r0 = b.trunkRadius * 1.1;
	limb(
		bark,
		path,
		path.map((_, k) => r0 * (1 - 0.6 * (k / (path.length - 1)))),
		6,
	);
	// (its limbs from a fork up the trunk out to its crown's lobes, each a round mass of leaves; one more lobe over the trunk's top)
	const fork = trunkAt(path, lo[1] + (top - lo[1]) * 0.35);
	const size = (half[0] + half[1] + half[2]) / 3;
	const lobes: [V3, number][] = [];
	const limbs = 4 + Math.floor(rnd() * 2);
	for (let k = 0; k < limbs; k++) {
		const az = (k * 2 * Math.PI) / limbs + rnd() * 0.8;
		const out = 0.42 + 0.12 * rnd();
		const target: V3 = add(middle, [Math.cos(az) * half[0] * out, half[1] * (rnd() * 0.45 - 0.2), Math.sin(az) * half[2] * out]);
		const way = sub(target, fork);
		branch(bark, fork, unit(way), Math.hypot(...way), r0 * 0.45);
		lobes.push([target, size * (0.4 + 0.12 * rnd())]);
	}
	lobes.push([add(middle, [(rnd() - 0.5) * half[0] * 0.3, half[1] * 0.42, (rnd() - 0.5) * half[2] * 0.3]), size * 0.45]);
	// (the clumps: on each lobe, facing out from it and from the crown's middle, a little turned, lit round as their lobe is; a few inside to hide the sky)
	for (let k = 0; k < clumps; k++) {
		const [lobe, rho] = lobes[k % lobes.length] as [V3, number];
		const i = Math.floor(k / lobes.length);
		const m = Math.ceil(clumps / lobes.length);
		const z = 1 - 2 * ((i + 0.5) / m);
		const ring = Math.sqrt(Math.max(0, 1 - z * z));
		const az = i * 2.39996 + k + rnd() * 0.5;
		let d: V3 = [ring * Math.cos(az), z, ring * Math.sin(az)];
		// (none facing into the crown's middle: those out the other side)
		const away = unit(sub(lobe, middle));
		if (dot(d, away) < -0.25) d = mul(d, -1);
		const deep = i % 5 === 4 ? 0.1 : 0.45 + 0.15 * rnd();
		const c = add(lobe, mul(d, rho * deep));
		// (each clump faces out from its lobe, but never far from upright: a card laid flat is seen edge on from a kart's seat, a blade across the sky. Its
		// way out round the tree, and how far it tilts up or down, a little)
		const out = add(add(d, mul(away, 0.5)), [(rnd() - 0.5) * 0.6, 0, (rnd() - 0.5) * 0.6]);
		const round: V3 = Math.hypot(out[0], out[2]) < 1e-3 ? [Math.cos(az), 0, Math.sin(az)] : unit([out[0], 0, out[2]]);
		const tilt = Math.max(-0.5, Math.min(0.4, unit(out)[1] + (rnd() - 0.5) * 0.2));
		const face = unit(add(mul(round, Math.sqrt(1 - tilt * tilt)), [0, tilt, 0]));
		const right = unit(cross([0, 1, 0], face));
		const down = unit(cross(face, right));
		const w = size * (0.5 + 0.18 * rnd());
		card(crown, add(c, mul(down, -w / 2)), right, down, w, w, lobe, 1.3);
		// (crossed by a second, upright, a quarter turn round: from any side round the tree one of the two is seen whole)
		const w2 = w * (0.75 + 0.15 * rnd());
		card(crown, add(c, [0, w2 / 2, 0]), round, [0, -1, 0], w2, w2, lobe, 1.3);
		// (under the lobe, one more facing down and out, for what is seen from under the tree, up into it)
		if (d[1] < -0.3) {
			const under = unit(add(mul(round, 0.6), [0, -1, 0]));
			const r3 = unit(cross(under, [0, 1, 0]));
			const d3 = unit(cross(under, r3));
			card(crown, add(c, mul(d3, -w2 / 2)), r3, d3, w2, w2, lobe, 1.3);
		}
	}
	return [bark, crown];
}

/** A shrubs' mass round a tree's foot: bushes standing on the ground across its extent, crossed. */
function understory(b: Before, rnd: () => number): Part[] {
	const shrub = part("shrub", "EucaShrub");
	const { lo, hi } = b.crown;
	const middle: V3 = [(lo[0] + hi[0]) / 2, hi[1] * 0.35, (lo[2] + hi[2]) / 2];
	const H = hi[1];
	for (let k = 0; k < 6; k++) {
		// (within its extent as it was, cards and all)
		const h = H * (k === 2 ? 1 : 0.65 + 0.35 * rnd());
		const w = Math.min(h * 1.3, Math.max(hi[0] - lo[0], 2) * 0.8);
		const c: V3 = [(lo[0] + hi[0]) / 2 + (hi[0] - lo[0] - w) * (rnd() - 0.5) * 0.6, 0, lo[2] + w * 0.35 + (hi[2] - lo[2] - w * 0.7) * ((k + 0.5) / 6)];
		const yaw = rnd() * Math.PI;
		for (const q of [0, Math.PI / 2]) card(shrub, [c[0], h - 0.15, c[2]], [Math.cos(yaw + q), 0, Math.sin(yaw + q)], [0, -1, 0], w, h, middle, 0.9);
	}
	return [shrub];
}

// ---- the glb ------------------------------------------------------------------------------------------------------

/** A model's parts as a glb of the library's materials (each part a node of its name, its material named as the library's), its hull as it was. */
function glb(parts: Part[], hull: TemplatePart | undefined): Buffer {
	const all = [...parts];
	if (hull) {
		const h = part("hull", hull.material);
		for (let i = 0; i < hull.V.length; i += 11) {
			h.P.push(hull.V[i] as number, hull.V[i + 1] as number, hull.V[i + 2] as number);
			h.N.push(hull.V[i + 3] as number, hull.V[i + 4] as number, hull.V[i + 5] as number);
			h.U.push(hull.V[i + 6] as number, hull.V[i + 7] as number);
			h.T.push(hull.V[i + 8] as number, hull.V[i + 9] as number, hull.V[i + 10] as number, 1);
		}
		h.I.push(...hull.F);
		all.push(h);
	}
	const chunks: Buffer[] = [];
	let offset = 0;
	const bufferViews: unknown[] = [];
	const accessors: unknown[] = [];
	const accessor = (arr: Float32Array | Uint16Array, type: string, n: number, bounds = false) => {
		const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
		const pad = (4 - (b.length % 4)) % 4;
		chunks.push(b, Buffer.alloc(pad));
		bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: b.length, target: arr instanceof Float32Array ? 34962 : 34963 });
		offset += b.length + pad;
		const most = (pick: (a: number, b: number) => number, from: number) => [0, 1, 2].map((k) => arr.reduce((v, x, i) => (i % 3 === k ? pick(v, x) : v), from));
		accessors.push({
			bufferView: bufferViews.length - 1,
			componentType: arr instanceof Float32Array ? 5126 : 5123,
			count: arr.length / n,
			type,
			...(bounds ? { min: most(Math.min, Infinity), max: most(Math.max, -Infinity) } : {}),
		});
		return accessors.length - 1;
	};
	const materials: { name: string }[] = [];
	const meshes: unknown[] = [];
	const nodes: unknown[] = [];
	for (const p of all) {
		if (p.P.length / 3 > 65535) throw new Error(`${p.name}: too many points`);
		let m = materials.findIndex((x) => x.name === p.material);
		if (m < 0) m = materials.push({ name: p.material }) - 1;
		const attributes = {
			POSITION: accessor(new Float32Array(p.P), "VEC3", 3, true),
			NORMAL: accessor(new Float32Array(p.N), "VEC3", 3),
			TEXCOORD_0: accessor(new Float32Array(p.U), "VEC2", 2),
			TANGENT: accessor(new Float32Array(p.T), "VEC4", 4),
		};
		const indices = accessor(new Uint16Array(p.I), "SCALAR", 1);
		meshes.push({ name: p.name, primitives: [{ attributes, indices, material: m, mode: 4 }] });
		nodes.push({ name: p.name, mesh: meshes.length - 1 });
	}
	const bin = Buffer.concat(chunks);
	const doc = {
		asset: { version: "2.0", generator: "top-race-editor scripts/velopark-trees.ts" },
		scene: 0,
		scenes: [{ nodes: nodes.map((_, i) => i) }],
		nodes,
		meshes,
		materials,
		accessors,
		bufferViews,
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
	return Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]);
}

// ---- made -----------------------------------------------------------------------------------------------------------

const lance = pieces(
	decodePng(await scan("Models", "island_tree_01", "island_tree_01_leaves_diff_1k.png")),
	3000,
	(x0, y0, x1, y1) => y1 - y0 > 1.6 * (x1 - x0),
);
// (the round leaves, each alone: the sheet's left, not its twigs' sprays nor its bark)
const round = pieces(
	decodePng(await scan("Models", "tree_small_02", "tree_small_02_leaves_diff_1k.png")),
	1500,
	(x0, y0, x1, y1) => x1 < 860 && x1 - x0 < 220 && y1 - y0 < 220,
);
console.log(`${lance.length} long leaves, ${round.length} round ones`);
if (!lance.length) throw new Error("no leaves found in the scans");
const L: Leaves = { lance, round };
const SIZE = 1024;
const write = async (name: string, rgba: Uint8Array, size = SIZE) => {
	writeFileSync(join(TEXTURES, name), await pngRgba(rgba, size, size));
	console.log(`${name}`);
};
await write("euca_leaves.png", eucaSpray(L, SIZE));
await write("broad_leaves.png", leafMass(L, SIZE, "round", BROAD_GREEN, 21));
await write("euca_shrub.png", leafMass(L, SIZE, "shrub", SHRUB_GREEN, 31));
const bark = decodePng(await scan("Textures", "bark_bluegum", "bark_bluegum_diff_1k.png"));
writeFileSync(join(TEXTURES, "euca_bark.png"), await pngRgba(paleBark(bark), bark.w, bark.h));
console.log("euca_bark.png");

/** each tree's trunk and crown as the models were before this script first made them (measured once, kept: made again, a tree keeps its size) */
const MEASURED = join(EDITOR, "scripts", "velopark-trees.json");
const measured = (existsSync(MEASURED) ? JSON.parse(readFileSync(MEASURED, "utf8")) : {}) as Record<string, Omit<Before, "hull">>;
const src = { read: async (p: string) => new Uint8Array(readFileSync(p)), exists: async (p: string) => existsSync(p), editorModels: MODELS };
const cat = await catalogue(src);
const doc = JSON.parse(readFileSync(join(MODELS, "catalogue.json"), "utf8")) as {
	models: (CatalogueModel & { id: string; triangles?: number; source?: string })[];
};
const kinds: [RegExp, string, (b: Before, rnd: () => number, id: string) => Part[], string][] = [
	[/^euca_\d+$/, "leaves", (b, r) => eucalyptus(b, r, false), "A eucalyptus of the plantation"],
	[/^euca_young_\d+$/, "leaves", (b, r) => eucalyptus(b, r, true), "A young eucalyptus of the plantation"],
	[/^understory_\d+$/, "shrub", (b, r) => understory(b, r), "A mass of shrubs under the plantation's trees, round a tree's foot"],
	[/^broad_far_n\d+$/, "broad", (b, r) => broadLeaf(b, r, 28), "A broad leaf tree of the far wood"],
	[/^broad(_big)?_n?\d+$/, "broad", (b, r) => broadLeaf(b, r, 48), "A broad leaf tree"],
];
for (const entry of doc.models) {
	const kind = kinds.find(([re]) => re.test(entry.id));
	const meta = cat[entry.id];
	if (!kind || !meta) continue;
	const [, crownPart, make, what] = kind;
	const now = before(await loadTemplate(src, meta), crownPart);
	measured[entry.id] ??= { trunkTop: now.trunkTop, trunkRadius: now.trunkRadius, crown: now.crown };
	const was: Before = { ...(measured[entry.id] as Omit<Before, "hull">), ...(now.hull ? { hull: now.hull } : {}) };
	const parts = make(was, random(seedOf(entry.id)), entry.id);
	writeFileSync(join(MODELS, entry.file as string), glb(parts, was.hull));
	const lo: V3 = [Infinity, Infinity, Infinity];
	const hi: V3 = [-Infinity, -Infinity, -Infinity];
	for (const p of parts)
		for (let i = 0; i < p.P.length; i += 3)
			for (let c = 0; c < 3; c++) {
				lo[c] = Math.min(lo[c], p.P[i + c] as number);
				hi[c] = Math.max(hi[c], p.P[i + c] as number);
			}
	entry.size = [0, 1, 2].map((k) => Math.round(((hi[k] as number) - (k === 1 ? 0 : (lo[k] as number))) * 1000) / 1000);
	entry.triangles = parts.reduce((a, p) => a + p.I.length / 3, 0);
	entry.description = `${what}, ${hi[1].toFixed(1)} m (scripts/velopark-trees.ts), at the origin, unturned${was.hull ? "; its hull its trunk's wall" : ""}.`;
	entry.source = "scripts/velopark-trees.ts";
	console.log(`${entry.id.padEnd(16)} ${String(entry.triangles).padStart(4)} triangles, ${hi[1].toFixed(1)} m`);
}
writeFileSync(MEASURED, `${JSON.stringify(measured, null, "\t")}\n`);
// (the catalogue's text changed only in the trees' own fields, the rest as it is laid out)
let text = readFileSync(join(MODELS, "catalogue.json"), "utf8");
for (const entry of doc.models) {
	if (entry.source !== "scripts/velopark-trees.ts") continue;
	const from = text.indexOf(`"id": ${JSON.stringify(entry.id)},`);
	const to = text.indexOf("\n\t\t}", from);
	if (from < 0 || to < 0) throw new Error(`${entry.id}: not in the catalogue's text`);
	const block = text
		.slice(from, to)
		.replace(/"description": .*,/, `"description": ${JSON.stringify(entry.description)},`)
		.replace(/"size": \[.*?\],/, `"size": [${entry.size.join(", ")}],`)
		.replace(/"triangles": \d+,/, `"triangles": ${entry.triangles},`)
		.replace(/"source": .*/, `"source": ${JSON.stringify(entry.source)}`);
	text = text.slice(0, from) + block + text.slice(to);
}
writeFileSync(join(MODELS, "catalogue.json"), text);
