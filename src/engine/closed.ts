// Models closed for the games, which draw a face from its front only: seen from behind it is not there, so a wall's open end, a roof sheet from under it or a
// parapet from across its roof is a hole to look through (the editor's own pictures draw both sides, and hide it). closeMeshes() takes a model's solid parts
// (not those cut out of a picture or seen through, which stay as they are made) and, only where a face's back can be seen from outside the model:
//
// - caps the thing's small flat openings (a wall's end, a post's top, a beam's end: its rim in one plane, no wider than CAP_WIDTH or larger than CAP_AREA) with
//   a face of the part beside it, turned outwards;
// - gives each face whose back is still seen (a sheet, a band round a roof, a shed's wall across its doorway) a back, the same face turned round;
// - turns outwards a thin closed thing that is inside out, or the faces of it that are (a beam whose sides face one way and its ends the other, a window's
//   frame; a room seen through a window is inside out by design, and is not thin).
//
// Things are told apart by their points' places alone (parts and materials aside): faces that share an edge are one thing, an edge of one face alone is a rim;
// a rim on or under the ground is no opening. A back is seen when a straight line from just behind the face leaves the model's box, a metre wider, over the
// ground with nothing of the model in its way: from inside a closed building nothing is, from under a tent's roof or across a parapet it is. So what was closed
// stays as it was made, to the triangle, and what nobody can see behind gets nothing.
//
// The model scripts call it as they write each model, and scripts/closed.ts runs it on a model's file (one with no script).

/** One part of a model: its points (3 a point), normals (3), UVs (2), tangents (4 a point, or none at all) and triangles (3 points each). */
export interface Mesh {
	P: number[];
	N: number[];
	U: number[];
	T: number[];
	I: number[];
}
/** What was done, in triangles: faces added over small openings, backs added, faces of inside-out things turned outwards. */
export interface Closed {
	caps: number;
	backs: number;
	turned: number;
}

/** a rim's points on or under this (m) are in the ground: no opening; nothing is seen from under it */
const GROUND = 0.005;
/** points nearer than this are one */
const WELD = 1e4;
/** an opening is capped when its rim is flat within this, and narrow or small */
const FLAT = 0.002;
const CAP_WIDTH = 0.6;
const CAP_AREA = 1.0;
/** an inside-out closed thing thinner than this is a beam, not a room */
const THIN = 0.6;
/** the model's box, this much wider: a line that leaves it over the ground reaches an eye */
const MARGIN = 1.0;
/** a line starts this far behind its face, and leans from it at least so much (the sine of its angle) */
const BEHIND = 0.002;
const LEAN = 0.05;
/** and from this far inside each of an open face's rims */
const INSET = 0.02;
/** the ways looked along, all round */
const WAYS = 160;

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const mix = (a: V3, b: V3, c: V3, u: number, v: number): V3 =>
	[0, 1, 2].map((k) => (a[k] as number) * u + (b[k] as number) * v + (c[k] as number) * (1 - u - v)) as V3;

const DIRS: V3[] = Array.from({ length: WAYS }, (_, i) => {
	const y = 1 - (2 * (i + 0.5)) / WAYS;
	const r = Math.sqrt(1 - y * y);
	const a = i * Math.PI * (3 - Math.sqrt(5));
	return [r * Math.cos(a), y, r * Math.sin(a)];
});

/** What hides: the model's triangles in a grid of cells, for a line's way through them. */
class Scene {
	private readonly v: number[] = [];
	private readonly cells = new Map<number, number[]>();
	private readonly cell: number;
	private readonly n: V3;
	constructor(
		private readonly lo: V3,
		private readonly hi: V3,
	) {
		const ext = sub(hi, lo);
		this.cell = Math.max(Math.max(...ext) / 48, 0.02);
		this.n = ext.map((e) => Math.max(1, Math.ceil(e / this.cell))) as V3;
	}
	private at(p: V3): V3 {
		return [0, 1, 2].map((k) => Math.min(Math.max(Math.floor(((p[k] as number) - (this.lo[k] as number)) / this.cell), 0), (this.n[k] as number) - 1)) as V3;
	}
	add(a: V3, b: V3, c: V3) {
		const index = this.v.length / 9;
		this.v.push(...a, ...b, ...c);
		const from = this.at([0, 1, 2].map((k) => Math.min(a[k] as number, b[k] as number, c[k] as number) - 1e-6) as V3);
		const to = this.at([0, 1, 2].map((k) => Math.max(a[k] as number, b[k] as number, c[k] as number) + 1e-6) as V3);
		for (let x = from[0]; x <= to[0]; x++)
			for (let y = from[1]; y <= to[1]; y++)
				for (let z = from[2]; z <= to[2]; z++) {
					const key = (x * this.n[1] + y) * this.n[2] + z;
					const of = this.cells.get(key);
					if (of) of.push(index);
					else this.cells.set(key, [index]);
				}
	}
	/** Whether a line from o along d (of length one) leaves the box over the ground with nothing in its way. */
	reaches(o: V3, d: V3): boolean {
		if (o[1] <= GROUND) return false;
		let exit = Infinity;
		for (let k = 0; k < 3; k++) {
			const dk = d[k] as number;
			if (dk > 1e-12) exit = Math.min(exit, ((this.hi[k] as number) - (o[k] as number)) / dk);
			else if (dk < -1e-12) exit = Math.min(exit, ((this.lo[k] as number) - (o[k] as number)) / dk);
		}
		if (d[1] < 0 && o[1] / -d[1] <= exit) return false;
		// (cell by cell along it)
		const i = this.at(o);
		const step: V3 = [0, 0, 0];
		const next: V3 = [Infinity, Infinity, Infinity];
		const delta: V3 = [Infinity, Infinity, Infinity];
		for (let k = 0; k < 3; k++) {
			const dk = d[k] as number;
			if (Math.abs(dk) < 1e-12) continue;
			step[k] = dk > 0 ? 1 : -1;
			next[k] = ((this.lo[k] as number) + ((i[k] as number) + (dk > 0 ? 1 : 0)) * this.cell - (o[k] as number)) / dk;
			delta[k] = this.cell / Math.abs(dk);
		}
		const v = this.v;
		for (;;) {
			const of = this.cells.get((i[0] * this.n[1] + i[1]) * this.n[2] + i[2]);
			if (of)
				for (const t of of) {
					// (Möller and Trumbore's, from either side)
					const b = t * 9;
					const [ax, ay, az] = [v[b] as number, v[b + 1] as number, v[b + 2] as number];
					const [e1x, e1y, e1z] = [(v[b + 3] as number) - ax, (v[b + 4] as number) - ay, (v[b + 5] as number) - az];
					const [e2x, e2y, e2z] = [(v[b + 6] as number) - ax, (v[b + 7] as number) - ay, (v[b + 8] as number) - az];
					const [px, py, pz] = [d[1] * e2z - d[2] * e2y, d[2] * e2x - d[0] * e2z, d[0] * e2y - d[1] * e2x];
					const det = e1x * px + e1y * py + e1z * pz;
					if (Math.abs(det) < 1e-12) continue;
					const [tx, ty, tz] = [o[0] - ax, o[1] - ay, o[2] - az];
					const u = (tx * px + ty * py + tz * pz) / det;
					if (u < -1e-9 || u > 1 + 1e-9) continue;
					const [qx, qy, qz] = [ty * e1z - tz * e1y, tz * e1x - tx * e1z, tx * e1y - ty * e1x];
					const w = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
					if (w < -1e-9 || u + w > 1 + 1e-9) continue;
					const far = (e2x * qx + e2y * qy + e2z * qz) / det;
					if (far > 1e-5 && far < exit) return false;
				}
			const k = next[0] <= next[1] && next[0] <= next[2] ? 0 : next[1] <= next[2] ? 1 : 2;
			if ((next[k] as number) > exit) return true;
			i[k] = (i[k] as number) + (step[k] as number);
			if ((i[k] as number) < 0 || (i[k] as number) >= (this.n[k] as number)) return true;
			next[k] = (next[k] as number) + (delta[k] as number);
		}
	}
}

interface Tri {
	mesh: number;
	/** where its three points are named in its mesh's triangles; they, and as welded ones */
	k: number;
	i: [number, number, number];
	g: [number, number, number];
}

export function closeMeshes(meshes: Mesh[]): Closed {
	const out: Closed = { caps: 0, backs: 0, turned: 0 };
	// ---- the points welded, the triangles, the edges
	const ids = new Map<string, number>();
	const at: V3[] = [];
	const weld = (m: Mesh, i: number): number => {
		const p: V3 = [m.P[i * 3] as number, m.P[i * 3 + 1] as number, m.P[i * 3 + 2] as number];
		const key = `${Math.round(p[0] * WELD)},${Math.round(p[1] * WELD)},${Math.round(p[2] * WELD)}`;
		let id = ids.get(key);
		if (id === undefined) {
			id = at.length;
			ids.set(key, id);
			at.push(p);
		}
		return id;
	};
	const tris: Tri[] = [];
	meshes.forEach((m, mi) => {
		for (let k = 0; k + 2 < m.I.length; k += 3) {
			const i: [number, number, number] = [m.I[k] as number, m.I[k + 1] as number, m.I[k + 2] as number];
			const g: [number, number, number] = [weld(m, i[0]), weld(m, i[1]), weld(m, i[2])];
			if (g[0] === g[1] || g[1] === g[2] || g[0] === g[2]) continue;
			tris.push({ mesh: mi, k, i, g });
		}
	});
	if (!tris.length) return out;
	const n = at.length;
	const edgeKey = (a: number, b: number) => (a < b ? a * n + b : b * n + a);
	const edges = new Map<number, number[]>();
	tris.forEach((t, ti) => {
		for (let k = 0; k < 3; k++) {
			const key = edgeKey(t.g[k] as number, t.g[(k + 1) % 3] as number);
			const of = edges.get(key);
			if (of) of.push(ti);
			else edges.set(key, [ti]);
		}
	});
	// ---- the things: triangles joined by their edges
	const parent = tris.map((_, i) => i);
	const find = (i: number): number => {
		let r = i;
		while (parent[r] !== r) r = parent[r] as number;
		while (parent[i] !== r) {
			const next = parent[i] as number;
			parent[i] = r;
			i = next;
		}
		return r;
	};
	for (const of of edges.values()) for (let k = 1; k < of.length; k++) parent[find(of[k] as number)] = find(of[0] as number);
	const things = new Map<number, number[]>();
	tris.forEach((_, ti) => {
		const r = find(ti);
		const of = things.get(r);
		if (of) of.push(ti);
		else things.set(r, [ti]);
	});
	const y = (g: number) => (at[g] as V3)[1];
	const corners = (t: Tri): [V3, V3, V3] => [at[t.g[0]] as V3, at[t.g[1]] as V3, at[t.g[2]] as V3];
	const normalOf = (t: Tri): V3 => {
		const [a, b, c] = corners(t);
		return cross(sub(b, a), sub(c, a));
	};

	// ---- what hides, and whether a face's back is seen from outside
	const lo: V3 = [Infinity, Infinity, Infinity];
	const hi: V3 = [-Infinity, -Infinity, -Infinity];
	for (const p of at)
		for (let k = 0; k < 3; k++) {
			lo[k] = Math.min(lo[k] as number, (p[k] as number) - MARGIN);
			hi[k] = Math.max(hi[k] as number, (p[k] as number) + MARGIN);
		}
	const scene = new Scene(lo, hi);
	for (const t of tris) scene.add(...corners(t));
	const seenBehind = (a: V3, b: V3, c: V3, more: V3[] = []): boolean => {
		const raw = cross(sub(b, a), sub(c, a));
		const area = len(raw) / 2;
		if (area < 1e-10) return false;
		const nrm = scale(raw, 1 / (2 * area));
		// (from its middle; a larger face from more of it)
		const from: [number, number][] = [[1 / 3, 1 / 3]];
		if (area > 0.05) from.push([2 / 3, 1 / 6], [1 / 6, 2 / 3], [1 / 6, 1 / 6]);
		if (area > 2) from.push([0.4, 0.4], [0.4, 0.2], [0.2, 0.4], [0.8, 0.1], [0.1, 0.8], [0.1, 0.1]);
		for (const p of [...from.map(([u, v]) => mix(a, b, c, u, v)), ...more]) {
			const o = sub(p, scale(nrm, BEHIND));
			for (const d of DIRS) if (dot(d, nrm) < -LEAN && scene.reaches(o, d)) return true;
		}
		return false;
	};
	// (and from just inside each of its rims: a thin gap along an edge, a roof's two sheets at its eave, shows the back only there)
	const rimsOf = new Map<number, [V3, V3][]>();
	const seen = (ti: number) => {
		const [a, b, c] = corners(tris[ti] as Tri);
		const middle = mix(a, b, c, 1 / 3, 1 / 3);
		const more = (rimsOf.get(ti) ?? []).flatMap(([p0, q0]) => {
			// (of its part over the ground)
			const [p, q] = p0[1] >= q0[1] ? [p0, q0] : [q0, p0];
			if (p[1] <= GROUND) return [];
			const down = q[1] < GROUND ? (p[1] - GROUND) / (p[1] - q[1]) : 1;
			return [0.04, 0.2, 0.5, 0.8, 0.96].map((t0) => {
				const t = t0 * down;
				const on: V3 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
				const inwards = sub(middle, on);
				return sub(on, scale(inwards, -Math.min(INSET / (len(inwards) || 1), 0.5)));
			});
		});
		return seenBehind(a, b, c, more);
	};
	// (a face with its own back already, the same three points the other way round, is left out)
	const ways = new Map<string, number>();
	const wayOf = (g: [number, number, number]): [string, number] => {
		const least = Math.min(...g);
		const k = g.indexOf(least);
		const [b, c] = [g[(k + 1) % 3] as number, g[(k + 2) % 3] as number];
		return [`${least},${Math.min(b, c)},${Math.max(b, c)}`, b < c ? 1 : 2];
	};
	for (const t of tris) {
		const [key, way] = wayOf(t.g);
		ways.set(key, (ways.get(key) ?? 0) | way);
	}
	const backed = (t: Tri) => ways.get(wayOf(t.g)[0]) === 3;

	const twins = new Map<Mesh, Map<number, number>>();
	/** A point's twin, facing the other way. */
	const twin = (m: Mesh, v: number): number => {
		let of = twins.get(m);
		if (!of) {
			of = new Map();
			twins.set(m, of);
		}
		let w = of.get(v);
		if (w === undefined) {
			w = m.P.length / 3;
			of.set(v, w);
			m.P.push(m.P[v * 3] as number, m.P[v * 3 + 1] as number, m.P[v * 3 + 2] as number);
			m.N.push(-(m.N[v * 3] as number), -(m.N[v * 3 + 1] as number), -(m.N[v * 3 + 2] as number));
			m.U.push(m.U[v * 2] as number, m.U[v * 2 + 1] as number);
			if (m.T.length) m.T.push(m.T[v * 4] as number, m.T[v * 4 + 1] as number, m.T[v * 4 + 2] as number, -(m.T[v * 4 + 3] as number));
		}
		return w;
	};
	const back = (m: Mesh, i: [number, number, number]) => {
		const [a, b, c] = i.map((v) => twin(m, v)) as [number, number, number];
		m.I.push(a, c, b);
		out.backs++;
	};
	const turned = new Map<Mesh, Set<number>>();

	for (const of of things.values()) {
		// ---- its rims: the edges of one face alone (of an odd number), as that face runs along them; those in the ground set aside
		const rim: [number, number, number][] = []; // from, to, triangle
		let tangled = false;
		for (const ti of of) {
			const t = tris[ti] as Tri;
			for (let k = 0; k < 3; k++) {
				const [a, b] = [t.g[k] as number, t.g[(k + 1) % 3] as number];
				const sharing = edges.get(edgeKey(a, b)) as number[];
				if (sharing.length % 2 === 0) continue;
				if (sharing.length > 1) tangled = true;
				if (y(a) <= GROUND && y(b) <= GROUND) continue;
				rim.push([a, b, ti]);
				const list = rimsOf.get(ti);
				if (list) list.push([at[a] as V3, at[b] as V3]);
				else rimsOf.set(ti, [[at[a] as V3, at[b] as V3]]);
			}
		}
		if (!rim.length && !tangled) {
			// ---- closed: inside out if its volume (about a point at its foot: a foot left open in the ground counts for nothing then) is less than nothing
			const tl: V3 = [Infinity, Infinity, Infinity];
			const th: V3 = [-Infinity, -Infinity, -Infinity];
			for (const ti of of)
				for (const g of (tris[ti] as Tri).g)
					for (let k = 0; k < 3; k++) {
						tl[k] = Math.min(tl[k] as number, (at[g] as V3)[k] as number);
						th[k] = Math.max(th[k] as number, (at[g] as V3)[k] as number);
					}
			const o: V3 = [(tl[0] + th[0]) / 2, tl[1], (tl[2] + th[2]) / 2];
			const against = turnedRound(of, tris, edges, edgeKey);
			let volume = 0;
			for (const ti of of) {
				const [a, b, c] = corners(tris[ti] as Tri);
				volume += ((against.has(ti) ? -1 : 1) * dot(sub(a, o), cross(sub(b, o), sub(c, o)))) / 6;
			}
			const size = sub(th, tl);
			if (Math.min(...size) > THIN) continue;
			const inside = volume < -1e-9 && volume <= -0.02 * size[0] * size[1] * size[2];
			const wrong = inside ? of.filter((ti) => !against.has(ti)) : [...against];
			if (!wrong.some((ti) => !backed(tris[ti] as Tri) && seen(ti))) continue;
			// (a point a face to turn shares with one to stay: one of its own for it)
			const right = new Set(of);
			for (const ti of wrong) right.delete(ti);
			const kept = new Map<Mesh, Set<number>>();
			for (const ti of right) {
				const t = tris[ti] as Tri;
				const m = meshes[t.mesh] as Mesh;
				const held = kept.get(m) ?? new Set();
				kept.set(m, held);
				for (const v of t.i) held.add(v);
			}
			for (const ti of wrong) {
				const t = tris[ti] as Tri;
				const m = meshes[t.mesh] as Mesh;
				const i = t.i.map((v) => (kept.get(m)?.has(v) ? twin(m, v) : v));
				m.I[t.k] = i[0] as number;
				m.I[t.k + 1] = i[2] as number;
				m.I[t.k + 2] = i[1] as number;
				let done = turned.get(m);
				if (!done) {
					done = new Set();
					turned.set(m, done);
				}
				t.i.forEach((v, j) => {
					if (i[j] !== v || done.has(v)) return;
					done.add(v);
					for (let k = 0; k < 3; k++) m.N[v * 3 + k] = -(m.N[v * 3 + k] as number);
					if (m.T.length) m.T[v * 4 + 3] = -(m.T[v * 4 + 3] as number);
				});
				out.turned++;
			}
			continue;
		}
		// ---- open: the faces whose backs are seen
		let shown = of.filter((ti) => !backed(tris[ti] as Tri) && seen(ti));
		if (!shown.length) continue;
		// ---- its rims run into rings, or into lines from the ground to the ground; each flat, narrow or small one capped
		const from = new Map<number, [number, number, number][]>();
		const into = new Map<number, number>();
		for (const e of rim) {
			const list = from.get(e[0]);
			if (list) list.push(e);
			else from.set(e[0], [e]);
			into.set(e[1], (into.get(e[1]) ?? 0) + 1);
		}
		for (const list of from.values()) if (list.length > 1) tangled = true;
		for (const c of into.values()) if (c > 1) tangled = true;
		const capped: [V3, V3, V3][] = [];
		if (!tangled) {
			const used = new Set<[number, number, number]>();
			for (const start of [...rim.filter((e) => !into.has(e[0])), ...rim]) {
				if (used.has(start)) continue;
				const ring = [start[0]];
				const beside: number[] = [];
				let e: [number, number, number] | undefined = start;
				while (e && !used.has(e)) {
					used.add(e);
					ring.push(e[1]);
					beside.push(e[2]);
					e = from.get(e[1])?.[0];
				}
				if (ring[ring.length - 1] === ring[0]) ring.pop();
				else if (y(ring[0] as number) > GROUND || y(ring[ring.length - 1] as number) > GROUND) continue;
				// (an opening's faces stand off its plane; a hole through a flat face, a window's, has them in it: no cap for that)
				const pts = ring.map((g) => at[g] as V3);
				const across = plane(pts)?.nrm;
				if (ring.length < 3 || !across || !cappable(pts)) continue;
				if (beside.some((ti) => Math.abs(dot(normalOf(tris[ti] as Tri), across)) > 0.9 * len(normalOf(tris[ti] as Tri)))) continue;
				// (against the way the faces beside it run along its rim: turned outwards)
				pts.reverse();
				const m = meshes[(tris[start[2]] as Tri).mesh] as Mesh;
				for (const i of cap(m, pts)) {
					const tri = i.map((v) => [m.P[v * 3] as number, m.P[v * 3 + 1] as number, m.P[v * 3 + 2] as number] as V3) as [V3, V3, V3];
					scene.add(...tri);
					capped.push(tri);
					out.caps++;
				}
			}
		}
		// ---- a back to each face still seen from behind
		if (capped.length) shown = shown.filter(seen);
		for (const ti of shown) back(meshes[(tris[ti] as Tri).mesh] as Mesh, (tris[ti] as Tri).i);
	}
	return out;
}

/** The faces of a closed thing that face the other way than its first does (two faces that share an edge run along it opposite ways, or one is turned round);
 * none where an edge has more than two faces, which says nothing. */
function turnedRound(of: number[], tris: Tri[], edges: Map<number, number[]>, edgeKey: (a: number, b: number) => number): Set<number> {
	const way = new Map<number, boolean>();
	const runs = (t: Tri, a: number, b: number) => t.g.some((v, k) => v === a && t.g[(k + 1) % 3] === b);
	for (const first of of) {
		if (way.has(first)) continue;
		way.set(first, false);
		const next = [first];
		for (let ti = next.pop(); ti !== undefined; ti = next.pop()) {
			const t = tris[ti] as Tri;
			for (let k = 0; k < 3; k++) {
				const [a, b] = [t.g[k] as number, t.g[(k + 1) % 3] as number];
				const sharing = edges.get(edgeKey(a, b)) as number[];
				if (sharing.length === 1) continue; // (a foot open in the ground)
				if (sharing.length > 2) return new Set();
				const other = (sharing[0] === ti ? sharing[1] : sharing[0]) as number;
				if (way.has(other)) continue;
				way.set(other, (way.get(ti) as boolean) !== runs(tris[other] as Tri, a, b));
				next.push(other);
			}
		}
	}
	return new Set(of.filter((ti) => way.get(ti)));
}

/** A ring's own normal (Newell's), not of length one. */
function ringNormal(pts: V3[]): V3 {
	const nrm: V3 = [0, 0, 0];
	pts.forEach((p, i) => {
		const q = pts[(i + 1) % pts.length] as V3;
		nrm[0] += (p[1] - q[1]) * (p[2] + q[2]);
		nrm[1] += (p[2] - q[2]) * (p[0] + q[0]);
		nrm[2] += (p[0] - q[0]) * (p[1] + q[1]);
	});
	return nrm;
}

/** The ring's plane: its normal of length one, and two ways along it. */
function plane(pts: V3[]): { nrm: V3; ax: V3; ay: V3 } | null {
	const raw = ringNormal(pts);
	if (len(raw) < 1e-9) return null;
	const nrm = scale(raw, 1 / len(raw));
	const seed: V3 = Math.abs(nrm[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
	const side = cross(seed, nrm);
	const ax = scale(side, 1 / len(side));
	return { nrm, ax, ay: cross(nrm, ax) };
}

/** Whether a rim is one to cap: flat, bulging nowhere inwards, and narrow or small. */
function cappable(pts: V3[]): boolean {
	const pl = plane(pts);
	if (!pl) return false;
	const o = pts[0] as V3;
	if (pts.some((p) => Math.abs(dot(sub(p, o), pl.nrm)) > FLAT)) return false;
	const q = pts.map((p) => [dot(sub(p, o), pl.ax), dot(sub(p, o), pl.ay)] as [number, number]);
	let area = 0;
	let turnsBack = false;
	q.forEach((a, i) => {
		const b = q[(i + 1) % q.length] as [number, number];
		const c = q[(i + 2) % q.length] as [number, number];
		area += (a[0] * b[1] - b[0] * a[1]) / 2;
		if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < -1e-9) turnsBack = true;
	});
	if (turnsBack || area < 1e-8) return false;
	// (its width: the least it measures across, over the ways its own edges run)
	let width = Infinity;
	q.forEach((a, i) => {
		const b = q[(i + 1) % q.length] as [number, number];
		const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
		if (l < 1e-6) return;
		const across = q.map((p) => ((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / l);
		width = Math.min(width, Math.max(...across) - Math.min(...across));
	});
	return width <= CAP_WIDTH || area <= CAP_AREA;
}

/** A flat face over a ring (anticlockwise seen from outside), added to a mesh: its picture by the metre, as a box's. Its triangles. */
function cap(m: Mesh, pts: V3[]): [number, number, number][] {
	const pl = plane(pts) as { nrm: V3; ax: V3; ay: V3 };
	const b = m.P.length / 3;
	for (const p of pts) {
		m.P.push(...p);
		m.N.push(...pl.nrm);
		m.U.push(dot(p, pl.ax), -dot(p, pl.ay));
		if (m.T.length) m.T.push(...pl.ax, 1);
	}
	const made: [number, number, number][] = [];
	for (let i = 1; i + 1 < pts.length; i++) {
		m.I.push(b, b + i, b + i + 1);
		made.push([b, b + i, b + i + 1]);
	}
	return made;
}
