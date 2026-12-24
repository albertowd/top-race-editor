// Guaporé's tree bed (the catalogue's guapore_tree_bed): the top of the round bed of grass the big tree stands on inside the long left before Guaporé's last
// corner, held up on the track's side by a low curved stone wall (a stone_wall of its own, 0.7 m high), as a 2013 video from beside the track shows it. The
// ground's mesh is laid in 2 m triangles, too coarse for a flat round top with a crisp edge: this is that top, flat at the wall's top inside it, and round its
// back (away from the wall) sloping down into the ground, its slope tapering off past the wall's ends. In the ground's own material (the track's library's
// BackgroundGenerated: the generated ground's picture with its grass's detail up close), mapped as the ground is, so it is the same grass as the ground round
// it. (It had a picture of its own, cut from the satellite photo: a different green from the generated ground's.)
//
// Made for that one place: its middle at the origin, unturned, standing on the ground there, where the track's tree_bed.py levels the ground at the wall's
// foot. That tool writes where it lies (tree_bed_top.json):
//
//   npx jiti scripts/guapore-tree-bed.ts <the track's tools/reference/terrain/tree_bed_top.json>   (then its pictures, as below)
//
// Its pictures need the track too, for the colour of its ground (without it they come out a plain lavender):
//
//   npm run pictures -- --track <the track's folder> guapore_tree_bed
//
// It writes models/guapore_tree_bed.glb, and its catalogue entry: added after guapore_bed_tree's the first time, its size, triangles and description kept up
// after.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const EDITOR = join(dirname(fileURLToPath(import.meta.url)), "..");
const MODELS = join(EDITOR, "models");
const ID = "guapore_tree_bed";
/** the generated ground's material in the track's library (src/engine/groundpicture.ts GENERATED_MATERIAL) */
const MATERIAL = "BackgroundGenerated";

/** where the bed is, as the track's tree_bed.py writes it */
interface Where {
	middle: [number, number];
	radius: number;
	height: number;
	/** the wall's ends: headings round the middle, in degrees (from +z toward +x) */
	ends: [number, number];
	/** metres the ground's picture covers, round the track's middle */
	span: number;
}

/** metres: the top this far inside the wall's line (within the wall, its edge hidden) */
const IN = 0.05;
/** metres: the top this far under the wall's top (its coping stones over the grass) */
const UNDER = 0.015;
/** metres round its back: the slope's width, how low it goes, then a lip straight down under the ground */
const SLOPE = 3;
const LOW = -0.6;
const LIP = [0.3, -1.5];
/** degrees: the slope begins this far inside the wall's ends (under them), and is whole this far past them */
const OVER = 10;
const TAPER = 25;
/** degrees a step round, rings in the top, steps down the slope */
const STEP = 2.5;
const RINGS = 16;
const DOWN = 10;

const ease = (t: number) => {
	const c = Math.min(Math.max(t, 0), 1);
	return c * c * (3 - 2 * c);
};

function bed(w: Where) {
	const R = w.radius - IN;
	const Y = w.height - UNDER;
	const [lo, hi] = [Math.min(...w.ends), Math.max(...w.ends)];
	// (how wide the slope is at a heading: none inside the wall's ends less OVER, whole TAPER past them)
	const outside = (deg: number) => {
		const a = ((((deg - (lo + hi) / 2) % 360) + 540) % 360) - 180;
		const half = (hi - lo) / 2 - OVER;
		return Math.max(Math.abs(a) - half, 0);
	};
	const width = (deg: number) => SLOPE * ease(outside(deg) / (OVER + TAPER));
	const n = Math.round(360 / STEP);
	const P: number[] = [];
	const I: number[] = [];
	const at = (r: number, deg: number, y: number) => {
		const a = (deg * Math.PI) / 180;
		P.push(r * Math.sin(a), y, r * Math.cos(a));
		return P.length / 3 - 1;
	};
	// (the top: its middle, then rings out to R)
	const middle = at(0, 0, Y);
	const rings: number[][] = [];
	for (let k = 1; k <= RINGS; k++) rings.push(Array.from({ length: n }, (_, i) => at((R * k) / RINGS, i * STEP, Y)));
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		I.push(middle, (rings[0] as number[])[i] as number, (rings[0] as number[])[j] as number);
		for (let k = 0; k + 1 < RINGS; k++) {
			const [a, b] = [rings[k] as number[], rings[k + 1] as number[]];
			I.push(a[i] as number, b[i] as number, b[j] as number, a[i] as number, b[j] as number, a[j] as number);
		}
	}
	// (the slope round its back: from the top's edge down, rounded over its shoulder, then its lip)
	const edge = rings[RINGS - 1] as number[];
	const steps: number[][] = [edge];
	for (let s = 1; s <= DOWN + 1; s++)
		steps.push(
			Array.from({ length: n }, (_, i) => {
				const deg = i * STEP;
				const wd = width(deg);
				if (s <= DOWN) {
					const t = s / DOWN;
					return at(R + wd * t, deg, Y + (LOW - Y) * ease(t));
				}
				return at(R + wd + (LIP[0] as number) * (wd / SLOPE), deg, LIP[1] as number);
			}),
		);
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		if (width(i * STEP) === 0 && width(j * STEP) === 0) continue;
		for (let s = 0; s + 1 < steps.length; s++) {
			const [a, b] = [steps[s] as number[], steps[s + 1] as number[]];
			I.push(a[i] as number, b[i] as number, b[j] as number, a[i] as number, b[j] as number, a[j] as number);
		}
	}
	// (its normals: its faces' round each point, by their areas; its mapping the ground's picture's, as the ground has it: u, v = 0.5 - x, z / span)
	const N = new Array(P.length).fill(0);
	for (let f = 0; f < I.length; f += 3) {
		const [a, b, c] = [I[f] as number, I[f + 1] as number, I[f + 2] as number];
		const u = [0, 1, 2].map((k) => (P[b * 3 + k] as number) - (P[a * 3 + k] as number));
		const v = [0, 1, 2].map((k) => (P[c * 3 + k] as number) - (P[a * 3 + k] as number));
		const nn = [
			(u[1] as number) * (v[2] as number) - (u[2] as number) * (v[1] as number),
			(u[2] as number) * (v[0] as number) - (u[0] as number) * (v[2] as number),
			(u[0] as number) * (v[1] as number) - (u[1] as number) * (v[0] as number),
		];
		for (const p of [a, b, c]) for (let k = 0; k < 3; k++) N[p * 3 + k] += nn[k] as number;
	}
	const U: number[] = [];
	const T: number[] = [];
	for (let p = 0; p < P.length / 3; p++) {
		const l = Math.hypot(N[p * 3], N[p * 3 + 1], N[p * 3 + 2]) || 1;
		for (let k = 0; k < 3; k++) N[p * 3 + k] /= l;
		const X = w.middle[0] + (P[p * 3] as number);
		const Z = w.middle[1] + (P[p * 3 + 2] as number);
		U.push(0.5 - X / w.span, 0.5 - Z / w.span);
		T.push(-1, 0, 0, 1);
	}
	return { P, N: N as number[], U, T, I };
}

/** The bed as a glb: one mesh, its material the ground's by its name (the track's library's). */
function glb(m: ReturnType<typeof bed>): Buffer {
	const chunks: Buffer[] = [];
	let offset = 0;
	const bufferViews: unknown[] = [];
	const accessors: unknown[] = [];
	const view = (b: Buffer, target?: number) => {
		const pad = (4 - (b.length % 4)) % 4;
		chunks.push(b, Buffer.alloc(pad));
		bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: b.length, ...(target ? { target } : {}) });
		offset += b.length + pad;
		return bufferViews.length - 1;
	};
	const accessor = (arr: Float32Array | Uint16Array, type: string, n: number, bounds = false) => {
		const v = view(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), arr instanceof Float32Array ? 34962 : 34963);
		const most = (pick: (a: number, b: number) => number, from: number) => [0, 1, 2].map((k) => arr.reduce((s, x, i) => (i % 3 === k ? pick(s, x) : s), from));
		accessors.push({
			bufferView: v,
			componentType: arr instanceof Float32Array ? 5126 : 5123,
			count: arr.length / n,
			type,
			...(bounds ? { min: most(Math.min, Infinity), max: most(Math.max, -Infinity) } : {}),
		});
		return accessors.length - 1;
	};
	if (m.P.length / 3 > 65535) throw new Error("the bed: too many points");
	const attributes = {
		POSITION: accessor(new Float32Array(m.P), "VEC3", 3, true),
		NORMAL: accessor(new Float32Array(m.N), "VEC3", 3),
		TEXCOORD_0: accessor(new Float32Array(m.U), "VEC2", 2),
		TANGENT: accessor(new Float32Array(m.T), "VEC4", 4),
	};
	const indices = accessor(new Uint16Array(m.I), "SCALAR", 1);
	const bin = Buffer.concat(chunks);
	const doc = {
		asset: { version: "2.0", generator: "top-race-editor scripts/guapore-tree-bed.ts" },
		scene: 0,
		scenes: [{ nodes: [0] }],
		nodes: [{ name: "BED", mesh: 0 }],
		meshes: [{ name: "BED", primitives: [{ attributes, indices, material: 0, mode: 4 }] }],
		materials: [{ name: MATERIAL }],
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

const given = process.argv[2];
if (!given) throw new Error("give the track's tree_bed_top.json (its tools/reference/terrain), please");
const where = JSON.parse(readFileSync(given, "utf8")) as Where;
const m = bed(where);
writeFileSync(join(MODELS, `${ID}.glb`), glb(m));
const lo = [Infinity, Infinity, Infinity];
const hi = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < m.P.length; i += 3)
	for (let c = 0; c < 3; c++) {
		lo[c] = Math.min(lo[c] as number, m.P[i + c] as number);
		hi[c] = Math.max(hi[c] as number, m.P[i + c] as number);
	}
const size = [0, 1, 2].map((k) => Math.round(((hi[k] as number) - (lo[k] as number)) * 1000) / 1000);
const triangles = m.I.length / 3;
const across = (2 * (where.radius - IN)).toFixed(1);
const description =
	`The top of Guaporé's tree bed (scripts/guapore-tree-bed.ts): a round of grass ${across} m across, flat ${(where.height - UNDER).toFixed(2)} m over its ` +
	"origin, its back sloping down into the ground, in the generated ground's own material (the same grass). Made for that one place, inside the long left before " +
	"the last corner: its middle at the origin, unturned, held up on the track's side by a curved stone wall (0.7 m) round its edge; the ground under it " +
	"levelled by the track's tree_bed.py.";
// (its entry: added once, after guapore_bed_tree's; after, only its own fields kept up)
const FILE = join(MODELS, "catalogue.json");
let text = readFileSync(FILE, "utf8");
const nl = text.includes("\r\n") ? "\r\n" : "\n";
const top = (Math.round(Math.max(size[0] as number, size[2] as number) * 10) / 10).toFixed(1);
if (!text.includes(`"id": "${ID}",`)) {
	const after = text.indexOf('"id": "guapore_bed_tree",');
	const close = text.indexOf(`${nl}\t\t},${nl}`, after);
	if (after < 0 || close < 0) throw new Error("guapore_bed_tree: not in the catalogue's text");
	const at = close + `${nl}\t\t},${nl}`.length;
	const block = [
		"\t\t{",
		`\t\t\t"id": "${ID}",`,
		`\t\t\t"file": "${ID}.glb",`,
		'\t\t\t"kind": "statics",',
		'\t\t\t"label": "Guaporé\'s tree bed",',
		`\t\t\t"description": ${JSON.stringify(description)},`,
		'\t\t\t"materials": "library",',
		`\t\t\t"size": [${size.join(", ")}],`,
		`\t\t\t"top": ${top},`,
		`\t\t\t"triangles": ${triangles},`,
		'\t\t\t"fits": ["place"],',
		'\t\t\t"collision": ["none"],',
		'\t\t\t"lights": [],',
		'\t\t\t"source": "scripts/guapore-tree-bed.ts"',
		"\t\t},",
		"",
	].join(nl);
	text = text.slice(0, at) + block + text.slice(at);
} else {
	const from = text.indexOf(`"id": "${ID}",`);
	const to = text.indexOf(`${nl}\t\t}`, from);
	const block = text
		.slice(from, to)
		.replace(/"description": .*,/, `"description": ${JSON.stringify(description)},`)
		.replace(/"materials": "\w+",/, '"materials": "library",')
		.replace(/"size": \[.*?\],/, `"size": [${size.join(", ")}],`)
		.replace(/"top": [\d.]+,/, `"top": ${top},`)
		.replace(/"triangles": \d+,/, `"triangles": ${triangles},`);
	text = text.slice(0, from) + block + text.slice(to);
}
writeFileSync(FILE, text);
console.log(`${ID}: ${triangles} triangles, ${size.join(" x ")} m`);
