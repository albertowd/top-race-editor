// Triangles in a bounding volume hierarchy, to cast rays at: whether a ray hits any of them before a distance (what stands between a camera and a car), and
// whether any is within a distance of a point (room round a camera). Boxes split at the middle of their triangles' middles along their longest side, LEAF
// triangles at most a leaf; the tree flat in typed arrays, walked with a stack.

const LEAF = 4;

export class Bvh {
	/** nine numbers a triangle, reordered as the tree has them */
	private readonly T: Float32Array;
	/** each node's box: min x y z, max x y z */
	private readonly box: Float32Array;
	/** each node's first child (its second the next), or (a leaf) -1 - its first triangle */
	private readonly first: Int32Array;
	/** a leaf's triangles (0: an inner node) */
	private readonly count: Int32Array;
	readonly triangles: number;

	constructor(tris: ArrayLike<number>) {
		const n = Math.floor(tris.length / 9);
		this.triangles = n;
		const mid = new Float32Array(n * 3);
		for (let t = 0; t < n; t++)
			for (let c = 0; c < 3; c++) mid[t * 3 + c] = ((tris[t * 9 + c] as number) + (tris[t * 9 + 3 + c] as number) + (tris[t * 9 + 6 + c] as number)) / 3;
		const order = new Int32Array(n);
		for (let t = 0; t < n; t++) order[t] = t;
		const most = Math.max(1, 2 * Math.ceil(n / LEAF) * 2);
		const box = new Float32Array(most * 6);
		const first = new Int32Array(most);
		const count = new Int32Array(most);
		let nodes = 1;
		const stack: [number, number, number][] = [[0, 0, n]];
		while (stack.length) {
			const [node, a, b] = stack.pop() as [number, number, number];
			const lo = [Infinity, Infinity, Infinity];
			const hi = [-Infinity, -Infinity, -Infinity];
			const clo = [Infinity, Infinity, Infinity];
			const chi = [-Infinity, -Infinity, -Infinity];
			for (let k = a; k < b; k++) {
				const t = order[k] as number;
				for (let v = 0; v < 3; v++)
					for (let c = 0; c < 3; c++) {
						const x = tris[t * 9 + v * 3 + c] as number;
						if (x < (lo[c] as number)) lo[c] = x;
						if (x > (hi[c] as number)) hi[c] = x;
					}
				for (let c = 0; c < 3; c++) {
					const x = mid[t * 3 + c] as number;
					if (x < (clo[c] as number)) clo[c] = x;
					if (x > (chi[c] as number)) chi[c] = x;
				}
			}
			box.set([...lo, ...hi], node * 6);
			const axis = [0, 1, 2].reduce((p, c) => ((chi[c] as number) - (clo[c] as number) > (chi[p] as number) - (clo[p] as number) ? c : p), 0);
			const split = ((clo[axis] as number) + (chi[axis] as number)) / 2;
			let m = a;
			if (b - a > LEAF && (chi[axis] as number) > (clo[axis] as number)) {
				for (let k = a; k < b; k++)
					if ((mid[(order[k] as number) * 3 + axis] as number) < split) {
						const s = order[m] as number;
						order[m] = order[k] as number;
						order[k] = s;
						m++;
					}
				if (m === a || m === b) m = (a + b) >> 1;
			}
			if (b - a <= LEAF || m === a || m === b) {
				first[node] = -1 - a;
				count[node] = b - a;
				continue;
			}
			first[node] = nodes;
			stack.push([nodes, a, m], [nodes + 1, m, b]);
			nodes += 2;
		}
		this.box = box.slice(0, nodes * 6);
		this.first = first.slice(0, nodes);
		this.count = count.slice(0, nodes);
		this.T = new Float32Array(n * 9);
		for (let k = 0; k < n; k++) for (let j = 0; j < 9; j++) this.T[k * 9 + j] = tris[(order[k] as number) * 9 + j] as number;
	}

	/** Whether the ray from o along the unit way d hits a triangle within far (metres). */
	hits(o: readonly number[], d: readonly number[], far: number): boolean {
		const [ox, oy, oz] = o as [number, number, number];
		const [dx, dy, dz] = d as [number, number, number];
		// (a ray of no number would be in every box: tried against every triangle, hitting none)
		if (!this.triangles || [ox, oy, oz, dx, dy, dz, far].some(Number.isNaN)) return false;
		const inv = [1 / dx, 1 / dy, 1 / dz];
		const B = this.box;
		const T = this.T;
		const stack = [0];
		while (stack.length) {
			const node = stack.pop() as number;
			const b = node * 6;
			// (the slab test: where the ray is inside the box on each axis, overlapping)
			let tmin = 0;
			let tmax = far;
			for (let c = 0; c < 3 && tmin <= tmax; c++) {
				const lo = B[b + c] as number;
				const hi = B[b + 3 + c] as number;
				const oc = o[c] as number;
				// (along none of this axis: inside its slab or not at all)
				if (inv[c] === Infinity || inv[c] === -Infinity) {
					if (oc < lo || oc > hi) tmin = Infinity;
					continue;
				}
				const t1 = (lo - oc) * (inv[c] as number);
				const t2 = (hi - oc) * (inv[c] as number);
				tmin = Math.max(tmin, Math.min(t1, t2));
				tmax = Math.min(tmax, Math.max(t1, t2));
			}
			if (tmin > tmax) continue;
			const f = this.first[node] as number;
			if (f >= 0) {
				stack.push(f, f + 1);
				continue;
			}
			const a = -1 - f;
			for (let k = a; k < a + (this.count[node] as number); k++) {
				const p = k * 9;
				const e1x = (T[p + 3] as number) - (T[p] as number);
				const e1y = (T[p + 4] as number) - (T[p + 1] as number);
				const e1z = (T[p + 5] as number) - (T[p + 2] as number);
				const e2x = (T[p + 6] as number) - (T[p] as number);
				const e2y = (T[p + 7] as number) - (T[p + 1] as number);
				const e2z = (T[p + 8] as number) - (T[p + 2] as number);
				const px = dy * e2z - dz * e2y;
				const py = dz * e2x - dx * e2z;
				const pz = dx * e2y - dy * e2x;
				const det = e1x * px + e1y * py + e1z * pz;
				if (Math.abs(det) < 1e-12) continue;
				const inv = 1 / det;
				const sx = ox - (T[p] as number);
				const sy = oy - (T[p + 1] as number);
				const sz = oz - (T[p + 2] as number);
				const u = (sx * px + sy * py + sz * pz) * inv;
				if (u < 0 || u > 1) continue;
				const qx = sy * e1z - sz * e1y;
				const qy = sz * e1x - sx * e1z;
				const qz = sx * e1y - sy * e1x;
				const v = (dx * qx + dy * qy + dz * qz) * inv;
				if (v < 0 || u + v > 1) continue;
				const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
				if (t > 0 && t <= far) return true;
			}
		}
		return false;
	}

	/** Whether a triangle comes within r metres of p. */
	near(p: readonly number[], r: number): boolean {
		if (!this.triangles) return false;
		const B = this.box;
		const stack = [0];
		while (stack.length) {
			const node = stack.pop() as number;
			const b = node * 6;
			let d2 = 0;
			for (let c = 0; c < 3; c++) {
				const x = p[c] as number;
				const lo = B[b + c] as number;
				const hi = B[b + 3 + c] as number;
				if (x < lo) d2 += (lo - x) ** 2;
				else if (x > hi) d2 += (x - hi) ** 2;
			}
			if (d2 > r * r) continue;
			const f = this.first[node] as number;
			if (f >= 0) {
				stack.push(f, f + 1);
				continue;
			}
			const a = -1 - f;
			for (let k = a; k < a + (this.count[node] as number); k++) if (pointTriangle(p, this.T, k * 9) <= r) return true;
		}
		return false;
	}
}

/** How far p is from the triangle at T[o..o+9] (Ericson's closest point on a triangle). */
function pointTriangle(p: readonly number[], T: Float32Array, o: number): number {
	const a = [T[o], T[o + 1], T[o + 2]] as number[];
	const b = [T[o + 3], T[o + 4], T[o + 5]] as number[];
	const c = [T[o + 6], T[o + 7], T[o + 8]] as number[];
	const sub = (u: number[], v: readonly number[]) => [
		(u[0] as number) - (v[0] as number),
		(u[1] as number) - (v[1] as number),
		(u[2] as number) - (v[2] as number),
	];
	const dot = (u: number[], v: number[]) => (u[0] as number) * (v[0] as number) + (u[1] as number) * (v[1] as number) + (u[2] as number) * (v[2] as number);
	const dist = (q: number[]) => Math.hypot(...sub(q, p));
	const ab = sub(b, a);
	const ac = sub(c, a);
	const ap = sub(p as number[], a);
	const d1 = dot(ab, ap);
	const d2 = dot(ac, ap);
	if (d1 <= 0 && d2 <= 0) return dist(a);
	const bp = sub(p as number[], b);
	const d3 = dot(ab, bp);
	const d4 = dot(ac, bp);
	if (d3 >= 0 && d4 <= d3) return dist(b);
	const vc = d1 * d4 - d3 * d2;
	const on = (u: number[], w: number[], t: number) => u.map((x, i) => x + (w[i] as number) * t);
	if (vc <= 0 && d1 >= 0 && d3 <= 0) return dist(on(a, ab, d1 / (d1 - d3)));
	const cp = sub(p as number[], c);
	const d5 = dot(ab, cp);
	const d6 = dot(ac, cp);
	if (d6 >= 0 && d5 <= d6) return dist(c);
	const vb = d5 * d2 - d1 * d6;
	if (vb <= 0 && d2 >= 0 && d6 <= 0) return dist(on(a, ac, d2 / (d2 - d6)));
	const va = d3 * d6 - d5 * d4;
	if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return dist(on(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))));
	const denom = 1 / (va + vb + vc);
	return dist(on(on(a, ab, vb * denom), ac, vc * denom));
}
