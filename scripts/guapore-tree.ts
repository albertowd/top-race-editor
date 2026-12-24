// Guaporé's big tree (the catalogue's guapore_bed_tree): the broad leaf tree on its round stone bed inside the long left before Guaporé's last corner, as a
// 2013 video from beside the track and the satellite picture show it. A thick short trunk forking low into five heavy limbs that spread wide and rise, each
// with its side branches, under a broad open crown about 15 m across and 10 m high, the limbs seen through it. Made as the editor's broad leaf trees are
// (scripts/trees.ts, whose pictures it takes: the library's EucaBark and EucaBroad), but its shape its own; its hull its trunk's wall.
//
//   npx jiti scripts/guapore-tree.ts   (then npm run pictures -- guapore_bed_tree)
//
// It writes models/guapore_bed_tree.glb, and its catalogue entry: added after broad_n6's the first time, its size, triangles and description kept up after.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const EDITOR = join(dirname(fileURLToPath(import.meta.url)), "..");
const MODELS = join(EDITOR, "models");
const ID = "guapore_bed_tree";

type V3 = [number, number, number];
type Part = { name: string; material: string; P: number[]; N: number[]; U: number[]; T: number[]; I: number[] };
const part = (name: string, material: string): Part => ({ name, material, P: [], N: [], U: [], T: [], I: [] });
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1));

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

/** metres of bark a picture covers (the scan's 1.8 m, as scripts/trees.ts has it) */
const BARK_TILE = 1.8;

/** A round limb along a path: its radius at each point, sides round, its bark tiled along it (as scripts/trees.ts's). */
function limb(p: Part, path: V3[], radii: number[], sides: number) {
	let along = 0;
	const base = p.P.length / 3;
	let ref: V3 = [1, 0, 0];
	for (let k = 0; k < path.length; k++) {
		const at = path[k] as V3;
		const t = unit(sub(path[Math.min(path.length - 1, k + 1)] as V3, path[Math.max(0, k - 1)] as V3));
		if (k > 0) along += Math.hypot(...sub(at, path[k - 1] as V3));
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
			p.I.push(a, c, b, a, d, c);
		}
}

/** A card of leaves both ways round, its normals between its own and out from its lobe (as scripts/trees.ts's). */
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

/** A smooth path through points (Catmull-Rom), n points between each two. */
function smooth(pts: V3[], n = 3): V3[] {
	const out: V3[] = [];
	for (let k = 0; k + 1 < pts.length; k++) {
		const [p0, p1, p2, p3] = [pts[Math.max(0, k - 1)], pts[k], pts[k + 1], pts[Math.min(pts.length - 1, k + 2)]] as V3[];
		for (let i = 0; i < n; i++) {
			const t = i / n;
			const t2 = t * t;
			const t3 = t2 * t;
			out.push(
				[0, 1, 2].map(
					(c) =>
						0.5 *
						(2 * (p1[c] as number) +
							(-(p0[c] as number) + (p2[c] as number)) * t +
							(2 * (p0[c] as number) - 5 * (p1[c] as number) + 4 * (p2[c] as number) - (p3[c] as number)) * t2 +
							(-(p0[c] as number) + 3 * (p1[c] as number) - 3 * (p2[c] as number) + (p3[c] as number)) * t3),
				) as V3,
			);
		}
	}
	out.push(pts[pts.length - 1] as V3);
	return out;
}
const taper = (path: V3[], r0: number, r1: number) => path.map((_, k) => r0 + (r1 - r0) * (k / (path.length - 1)) ** 0.9);

function tree(rnd: () => number): Part[] {
	const bark = part("bark", "EucaBark");
	const crown = part("broad", "EucaBroad");
	// (the trunk: thick and short, flared at its foot, leaning a little, up to its fork)
	const FORK = 2.2;
	const trunk: V3[] = [
		[0, -0.3, 0],
		[0.02, 0.4, 0.01],
		[0.06, 1.1, 0.04],
		[0.12, 1.8, 0.08],
		[0.16, FORK, 0.1],
	];
	limb(bark, trunk, [0.5, 0.4, 0.36, 0.34, 0.33], 9);
	const fork = trunk[trunk.length - 1] as V3;
	// (its limbs: five, heavy, out from the fork round it, rising steeply then spreading, their ends drooping a little; side branches off each; a lobe of leaves
	// at each end)
	const lobes: [V3, number][] = [];
	const LIMBS = 5;
	for (let k = 0; k < LIMBS; k++) {
		const az = (k * 2 * Math.PI) / LIMBS + (rnd() - 0.5) * 0.6;
		const out: V3 = [Math.cos(az), 0, Math.sin(az)];
		const reach = 5.3 + rnd() * 1.0;
		const rise = 3.0 + rnd() * 1.0;
		const side = unit(cross([0, 1, 0], out));
		const wob = (rnd() - 0.5) * 0.8;
		const knots: V3[] = [
			add(fork, mul(out, 0.15)),
			add(add(fork, mul(out, reach * 0.22)), [0, rise * 0.38, 0]),
			add(add(add(fork, mul(out, reach * 0.55)), mul(side, wob * 0.5)), [0, rise * 0.78, 0]),
			add(add(add(fork, mul(out, reach)), mul(side, wob)), [0, rise * 0.92, 0]),
		];
		const path = smooth(knots, 3);
		limb(bark, path, taper(path, 0.22, 0.05), 7);
		const end = knots[3] as V3;
		lobes.push([add(end, [0, 0.5, 0]), 2.3 + rnd() * 0.5]);
		// (side branches: two or three off its middle and outer part, out and up)
		const twigs = 2 + Math.floor(rnd() * 2);
		for (let j = 0; j < twigs; j++) {
			const at = path[Math.floor(path.length * (0.4 + 0.45 * (j / twigs) + rnd() * 0.1))] as V3;
			const turn = (j % 2 ? 1 : -1) * (0.7 + rnd() * 0.5);
			const way = unit(add(add(mul(out, Math.cos(turn)), mul(side, Math.sin(turn))), [0, 0.35 + rnd() * 0.3, 0]));
			const length = 2.0 + rnd() * 1.4;
			const twig = smooth([at, add(at, mul(way, length * 0.55)), add(add(at, mul(way, length)), [0, -0.25, 0])], 2);
			limb(bark, twig, taper(twig, 0.08, 0.02), 4);
			lobes.push([add(twig[twig.length - 1] as V3, [0, 0.5, 0]), 1.7 + rnd() * 0.5]);
		}
	}
	// (one more lobe over the fork, the crown's top, and a few between the limbs to close it round)
	lobes.push([add(fork, [0, 5.4, 0]), 2.6]);
	for (let k = 0; k < LIMBS; k++) {
		const az = ((k + 0.5) * 2 * Math.PI) / LIMBS;
		lobes.push([add(fork, [Math.cos(az) * 3.8, 4.4 + rnd() * 0.6, Math.sin(az) * 3.8]), 2.0]);
	}
	const middle = add(fork, [0, 3.8, 0]);
	// (the clumps: round each lobe, facing out from it and from the crown's middle, never far from upright, crossed by a second; fewer than a stock tree's,
	// so the crown stays open and its limbs show)
	const PER = 5;
	for (const [lobe, rho] of lobes) {
		const away = unit(sub(lobe, middle));
		for (let i = 0; i < PER; i++) {
			const z = 1 - 2 * ((i + 0.5) / PER);
			const ring = Math.sqrt(Math.max(0, 1 - z * z));
			const az = i * 2.39996 + rnd() * 0.6;
			let d: V3 = [ring * Math.cos(az), z, ring * Math.sin(az)];
			if (dot(d, away) < -0.25) d = mul(d, -1);
			const c = add(lobe, mul(d, rho * (0.4 + 0.2 * rnd())));
			const o = add(add(d, mul(away, 0.5)), [(rnd() - 0.5) * 0.6, 0, (rnd() - 0.5) * 0.6]);
			const round: V3 = Math.hypot(o[0], o[2]) < 1e-3 ? [Math.cos(az), 0, Math.sin(az)] : unit([o[0], 0, o[2]]);
			const tilt = Math.max(-0.5, Math.min(0.4, unit(o)[1] + (rnd() - 0.5) * 0.2));
			const face = unit(add(mul(round, Math.sqrt(1 - tilt * tilt)), [0, tilt, 0]));
			const right = unit(cross([0, 1, 0], face));
			const down = unit(cross(face, right));
			const w = rho * (1.0 + 0.3 * rnd());
			card(crown, add(c, mul(down, -w / 2)), right, down, w, w, lobe, 1.3);
			const w2 = w * (0.75 + 0.15 * rnd());
			card(crown, add(c, [0, w2 / 2, 0]), round, [0, -1, 0], w2, w2, lobe, 1.3);
			// (under the lobe, one facing down and out: the crown seen from under it)
			if (d[1] < -0.3) {
				const under = unit(add(mul(round, 0.6), [0, -1, 0]));
				const r3 = unit(cross(under, [0, 1, 0]));
				const d3 = unit(cross(under, r3));
				card(crown, add(c, mul(d3, -w2 / 2)), r3, d3, w2, w2, lobe, 1.3);
			}
		}
	}
	// (its hull: the trunk's wall, eight sides round it, from under the ground to its fork)
	const hull = part("hull", "EucaBark");
	const R = 0.42;
	for (let i = 0; i <= 8; i++) {
		const a = (2 * Math.PI * i) / 8;
		const n: V3 = [Math.cos(a), 0, Math.sin(a)];
		for (const y of [-0.3, FORK]) {
			hull.P.push(n[0] * R, y, n[2] * R);
			hull.N.push(...n);
			hull.U.push(i / 8, y);
			hull.T.push(-n[2], 0, n[0], 1);
		}
	}
	for (let i = 0; i < 8; i++) {
		const [a, b, c, d] = [2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1];
		hull.I.push(a, c, b, a, d, c);
	}
	return [bark, crown, hull];
}

/** The parts as a glb of the library's materials, each part a node of its name (as scripts/trees.ts writes its trees). */
function glb(parts: Part[]): Buffer {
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
	for (const p of parts) {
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
		asset: { version: "2.0", generator: "top-race-editor scripts/guapore-tree.ts" },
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

const parts = tree(random(20130330));
writeFileSync(join(MODELS, `${ID}.glb`), glb(parts));
const lo: V3 = [Infinity, Infinity, Infinity];
const hi: V3 = [-Infinity, -Infinity, -Infinity];
for (const p of parts)
	if (p.name !== "hull")
		for (let i = 0; i < p.P.length; i += 3)
			for (let c = 0; c < 3; c++) {
				lo[c] = Math.min(lo[c], p.P[i + c] as number);
				hi[c] = Math.max(hi[c], p.P[i + c] as number);
			}
const size = [0, 1, 2].map((k) => Math.round(((hi[k] as number) - (k === 1 ? 0 : (lo[k] as number))) * 1000) / 1000);
const triangles = parts.reduce((a, p) => a + p.I.length / 3, 0);
const description =
	`Guaporé's big tree, ${hi[1].toFixed(1)} m (scripts/guapore-tree.ts): the broad leaf tree on its round stone bed inside the long left before the last ` +
	"corner, a thick short trunk forking low into five heavy spreading limbs under a broad open crown; at the origin, unturned; its hull its trunk's wall.";
// (its entry: added once, after broad_n6's, as the catalogue lays its entries out; after, only its own fields kept up)
const FILE = join(MODELS, "catalogue.json");
let text = readFileSync(FILE, "utf8");
const nl = text.includes("\r\n") ? "\r\n" : "\n";
if (!text.includes(`"id": "${ID}",`)) {
	const after = text.indexOf('"id": "broad_n6",');
	const close = text.indexOf(`${nl}\t\t},${nl}`, after);
	if (after < 0 || close < 0) throw new Error("broad_n6: not in the catalogue's text");
	const at = close + `${nl}\t\t},${nl}`.length;
	const block = [
		"\t\t{",
		`\t\t\t"id": "${ID}",`,
		`\t\t\t"file": "${ID}.glb",`,
		'\t\t\t"kind": "trees",',
		'\t\t\t"label": "Guaporé\'s big tree",',
		`\t\t\t"description": ${JSON.stringify(description)},`,
		'\t\t\t"materials": "library",',
		`\t\t\t"size": [${size.join(", ")}],`,
		`\t\t\t"top": ${(Math.round(hi[1] * 10) / 10).toFixed(1)},`,
		`\t\t\t"triangles": ${triangles},`,
		'\t\t\t"fits": ["place"],',
		'\t\t\t"collision": ["static", "none"],',
		'\t\t\t"hull": "hull",',
		'\t\t\t"lights": [],',
		'\t\t\t"draw": [0, null],',
		'\t\t\t"source": "scripts/guapore-tree.ts"',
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
		.replace(/"size": \[.*?\],/, `"size": [${size.join(", ")}],`)
		.replace(/"top": [\d.]+,/, `"top": ${(Math.round(hi[1] * 10) / 10).toFixed(1)},`)
		.replace(/"triangles": \d+,/, `"triangles": ${triangles},`);
	text = text.slice(0, from) + block + text.slice(to);
}
writeFileSync(FILE, text);
console.log(`${ID}: ${triangles} triangles, ${size.join(" x ")} m`);
