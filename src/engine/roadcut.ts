// A road of more faces than AC's physics finds them all in (COLLIDER_FACES), cut into equal lengths, each cut straight across it, as where two roads join: not
// left to be filled piece by piece as its faces come (gltf.ts's chunks), a ragged line wherever the count ran out.
import { COLLIDER_FACES } from "./gltf";
import { type Kn5, type Kn5Mesh, type Kn5Node, VERT } from "./kn5tree";
import { sphere } from "./mesh";
import { asBuilt, centre, fine, fineAt, type RoadDesc } from "./roads";

/** A corner nearer a cut than this (metres) is on it: no sliver made beside it. */
const ON = 0.005;
/** The most pieces a road is cut into; past it, it is left as it is (gltf.ts cuts it). */
const MOST = 64;

/** A cut across a road: how far along it, the middle's point there, the way along it (unit). */
interface Cut {
	s: number;
	x: number;
	z: number;
	tx: number;
	tz: number;
}

/** A mesh as it is cut: its corners (VERT numbers each), how far along the road each is, the cuts' own after them. */
interface Corners {
	v: number[];
	s: number[];
}

/** How far along the road each corner is: its middle's nearest point's. */
function alongOf(verts: Float32Array, road: RoadDesc): number[] {
	const f = fine(road);
	const out: number[] = [];
	for (let v = 0; v < verts.length; v += VERT) {
		const x = verts[v] as number;
		const z = verts[v + 2] as number;
		let best = Infinity;
		let at = 0;
		for (let i = 0; i < f.at.length; i++) {
			const dx = x - (f.mx[i] as number);
			const dz = z - (f.mz[i] as number);
			const d = dx * dx + dz * dz;
			if (d < best) {
				best = d;
				at = i;
			}
		}
		// (between the rows: as far on as the corner is along the road there; its way along is its left's, turned)
		const on = (x - (f.mx[at] as number)) * (f.lz[at] as number) - (z - (f.mz[at] as number)) * (f.lx[at] as number);
		out.push((f.at[at] as number) + Math.min(Math.max(on, -0.1), 0.1));
	}
	return out;
}

/** The faces' edges by their two corners, and how many faces have each. */
function edgesOf(faces: number[]): Map<string, number> {
	const out = new Map<string, number>();
	for (let f = 0; f < faces.length; f += 3)
		for (let c = 0; c < 3; c++) {
			const key = edgeKey(faces[f + c] as number, faces[f + ((c + 1) % 3)] as number);
			out.set(key, (out.get(key) ?? 0) + 1);
		}
	return out;
}

const edgeKey = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);

/** How far from a (before the cut) to b (after it) the cut crosses, 0 to 1. */
function crossing(m: Corners, cut: Cut, a: number, b: number): number {
	const off = (v: number) => ((m.v[v * VERT] as number) - cut.x) * cut.tx + ((m.v[v * VERT + 2] as number) - cut.z) * cut.tz;
	const da = off(a);
	const db = off(b);
	return da < 0 && db > 0 ? da / (da - db) : 0.5;
}

/** Each corner's side of a cut: -1 before it, 1 after it, 0 on it. An edge on the road's side crossed has its nearer end taken as on it, so the ground beside,
 * which shares that edge, gets no point it doesn't have. */
function sidesOf(m: Corners, faces: number[], cut: Cut): Int8Array {
	const side = Int8Array.from(m.s, (s) => (Math.abs(s - cut.s) < ON ? 0 : Math.sign(s - cut.s)));
	const near = faces.filter((_, i) => {
		const f = i - (i % 3);
		const sides = [0, 1, 2].map((c) => side[faces[f + c] as number] as number);
		return sides.includes(1) && sides.includes(-1);
	});
	// (an edge crossed is only of faces crossed: these alone tell whether it is the road's side)
	for (const [key, n] of edgesOf(near)) {
		if (n !== 1) continue;
		const [p, q] = key.split(",").map(Number) as [number, number];
		if ((side[p] as number) * (side[q] as number) !== -1) continue;
		const [a, b] = side[p] === -1 ? [p, q] : [q, p];
		side[crossing(m, cut, a, b) <= 0.5 ? a : b] = 0;
	}
	return side;
}

/** A corner where the cut crosses from a to b, between them in everything it has, its normal and tangent one long. */
function cornerAt(m: Corners, cut: Cut, a: number, b: number): number {
	const t = crossing(m, cut, a, b);
	const row = Array.from({ length: VERT }, (_, i) => (m.v[a * VERT + i] as number) * (1 - t) + (m.v[b * VERT + i] as number) * t);
	for (const i of [3, 8]) {
		const l = Math.hypot(row[i] as number, row[i + 1] as number, row[i + 2] as number) || 1;
		for (let j = i; j < i + 3; j++) row[j] = (row[j] as number) / l;
	}
	m.s.push(cut.s);
	return m.v.push(...row) / VERT - 1;
}

/** The faces before a cut and those after it, those it crosses cut along it (their new corners added to the mesh's). */
function cutAt(m: Corners, faces: number[], cut: Cut): [number[], number[]] {
	const side = sidesOf(m, faces, cut);
	const before: number[] = [];
	const after: number[] = [];
	const made = new Map<string, number>();
	const between = (a: number, b: number): number => {
		const key = edgeKey(a, b);
		let v = made.get(key);
		if (v === undefined) {
			v = side[a] === -1 ? cornerAt(m, cut, a, b) : cornerAt(m, cut, b, a);
			made.set(key, v);
		}
		return v;
	};
	for (let f = 0; f < faces.length; f += 3) {
		const tri = [faces[f] as number, faces[f + 1] as number, faces[f + 2] as number];
		const of = tri.map((v) => side[v] as number);
		if (!(of.includes(1) && of.includes(-1))) {
			const sum = (of[0] as number) + (of[1] as number) + (of[2] as number);
			const on = sum || tri.reduce((a, v) => a + (m.s[v] as number) - cut.s, 0);
			(on < 0 ? before : after).push(...tri);
			continue;
		}
		// (round the face, each side's corners with the cut's: three or four of them)
		const parts: Record<-1 | 1, number[]> = { [-1]: [], 1: [] };
		for (let c = 0; c < 3; c++) {
			const a = tri[c] as number;
			const b = tri[(c + 1) % 3] as number;
			const sa = side[a] as -1 | 0 | 1;
			if (sa === 0) {
				parts[-1].push(a);
				parts[1].push(a);
			} else parts[sa].push(a);
			if (sa * (side[b] as number) === -1) {
				const v = between(a, b);
				parts[-1].push(v);
				parts[1].push(v);
			}
		}
		for (const [p, out] of [
			[parts[-1], before],
			[parts[1], after],
		] as const)
			for (let i = 1; i + 1 < p.length; i++) out.push(p[0] as number, p[i] as number, p[i + 1] as number);
	}
	return [before, after];
}

/** A piece as a mesh of its own, all else as the whole's. */
function pieceOf(n: Kn5Mesh, m: Corners, faces: number[]): Kn5Mesh {
	const at = new Map<number, number>();
	for (const v of faces) if (!at.has(v)) at.set(v, at.size);
	const verts = new Float32Array(at.size * VERT);
	for (const [v, i] of at) for (let j = 0; j < VERT; j++) verts[i * VERT + j] = m.v[v * VERT + j] as number;
	const index = faces.map((v) => at.get(v) as number);
	const out: Kn5Mesh = { ...n, children: [], verts, faces: (at.size < 65536 ? Uint16Array.from(index) : Uint32Array.from(index)) as Uint16Array };
	sphere(out);
	return out;
}

/** A road's mesh (in the track's space) in as few equal lengths of it as keep each within most faces, cut straight across; as it is where it already is, or no
 * number of cuts does. */
export function cutRoad(n: Kn5Mesh, road: RoadDesc, most = COLLIDER_FACES): Kn5Mesh[] {
	const count = n.faces.length / 3;
	if (count <= most) return [n];
	const long = centre(road).s.at(-1) as number;
	const along = alongOf(n.verts, road);
	for (let pieces = Math.ceil(count / most); pieces <= MOST; pieces++) {
		const m: Corners = { v: Array.from(n.verts), s: [...along] };
		const at = Array.from({ length: pieces - 1 }, (_, i) => (long * (i + 1)) / pieces);
		const f = fineAt(road, at);
		const parts: number[][] = [];
		let rest: number[] = Array.from(n.faces);
		at.forEach((s, i) => {
			const cut = { s, x: f.mx[i] as number, z: f.mz[i] as number, tx: f.lz[i] as number, tz: -(f.lx[i] as number) };
			const [before, after] = cutAt(m, rest, cut);
			parts.push(before);
			rest = after;
		});
		parts.push(rest);
		if (parts.every((p) => p.length / 3 <= most)) return parts.filter((p) => p.length).map((p) => pieceOf(n, m, p));
	}
	return [n];
}

/** The roads of a model too large for AC's physics, cut (see cutRoad), each piece named as its road and in its place; what was cut, into how many. */
export function cutRoads(k: Kn5, roads: Record<string, RoadDesc>, most = COLLIDER_FACES): Record<string, number> {
	const cut: Record<string, number> = {};
	k.root.children = k.root.children.flatMap((n): Kn5Node[] => {
		const road = roads[n.name];
		if (n.kind !== 2 || !road) return [n];
		const pieces = cutRoad(n, asBuilt(road, roads), most);
		if (pieces.length > 1) cut[n.name] = pieces.length;
		return pieces;
	});
	return cut;
}
