import { describe, expect, it } from "vitest";
import { closeMeshes, type Mesh } from "./closed";

type V3 = [number, number, number];
const empty = (): Mesh => ({ P: [], N: [], U: [], T: [], I: [] });

/** A rectangle from its lower left corner, right along r and up along u: seen from where r x u points. */
function rect(m: Mesh, o: V3, r: V3, u: V3) {
	const b = m.P.length / 3;
	const n: V3 = [r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0]];
	const l = Math.hypot(...n);
	for (const [a, c] of [
		[0, 0],
		[1, 0],
		[1, 1],
		[0, 1],
	] as [number, number][]) {
		m.P.push(o[0] + r[0] * a + u[0] * c, o[1] + r[1] * a + u[1] * c, o[2] + r[2] * a + u[2] * c);
		m.N.push(n[0] / l, n[1] / l, n[2] / l);
		m.U.push(a, c);
		m.T.push(1, 0, 0, 1);
	}
	m.I.push(b, b + 1, b + 2, b, b + 2, b + 3);
}

/** A box from lo to hi, the sides named in open left out (of "xXyYzZ", a small letter its low side); inside out when asked. */
function box(m: Mesh, lo: V3, hi: V3, open = "", insideOut = false) {
	const [x0, y0, z0] = lo;
	const [x1, y1, z1] = hi;
	const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
	const from = m.I.length;
	const points = m.N.length;
	if (!open.includes("Z")) rect(m, [x0, y0, z1], [w, 0, 0], [0, h, 0]);
	if (!open.includes("z")) rect(m, [x1, y0, z0], [-w, 0, 0], [0, h, 0]);
	if (!open.includes("X")) rect(m, [x1, y0, z1], [0, 0, -d], [0, h, 0]);
	if (!open.includes("x")) rect(m, [x0, y0, z0], [0, 0, d], [0, h, 0]);
	if (!open.includes("Y")) rect(m, [x0, y1, z1], [w, 0, 0], [0, 0, -d]);
	if (!open.includes("y")) rect(m, [x0, y0, z0], [w, 0, 0], [0, 0, d]);
	if (insideOut) {
		for (let k = from; k < m.I.length; k += 3) [m.I[k + 1], m.I[k + 2]] = [m.I[k + 2] as number, m.I[k + 1] as number];
		for (let k = points; k < m.N.length; k++) m.N[k] = -(m.N[k] as number);
	}
}

/** What the mesh's faces hold between them and a point, in all: more than nothing when they face outwards. */
function volume(m: Mesh): number {
	let v = 0;
	for (let k = 0; k < m.I.length; k += 3) {
		const [a, b, c] = [0, 1, 2].map((j) => [0, 1, 2].map((x) => m.P[(m.I[k + j] as number) * 3 + x] as number) as V3) as [V3, V3, V3];
		v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
	}
	return v;
}

describe("closeMeshes", () => {
	it("leaves a closed box as it is", () => {
		const m = empty();
		box(m, [0, 0.5, 0], [3, 1.5, 0.2]);
		expect(closeMeshes([m])).toEqual({ caps: 0, backs: 0, turned: 0 });
		expect(m.I.length).toBe(36);
	});

	it("caps a wall's open end, once", () => {
		const m = empty();
		box(m, [0, 0.5, 0], [3, 1.5, 0.2], "X");
		expect(closeMeshes([m])).toEqual({ caps: 2, backs: 0, turned: 0 });
		expect(volume(m)).toBeCloseTo(3 * 1 * 0.2, 6);
		expect(closeMeshes([m])).toEqual({ caps: 0, backs: 0, turned: 0 });
	});

	it("caps a wall's ends that stand into the ground, its foot left open", () => {
		const m = empty();
		box(m, [0, -1, 0], [3, 1.5, 0.2], "xXy");
		expect(closeMeshes([m])).toEqual({ caps: 4, backs: 0, turned: 0 });
	});

	it("gives a sheet standing alone its back", () => {
		const m = empty();
		rect(m, [0, 0.5, 0], [4, 0, 0], [0, 2, 0]);
		expect(closeMeshes([m])).toEqual({ caps: 0, backs: 2, turned: 0 });
		// (its back's normals turned round, its picture kept)
		expect(m.N.slice(12, 15)).toEqual([-0, -0, -1]);
		expect(m.U.slice(8)).toEqual(m.U.slice(0, 8));
		expect(closeMeshes([m])).toEqual({ caps: 0, backs: 0, turned: 0 });
	});

	it("leaves alone a building with its foot open on the ground, a sheet lying on it, and a room inside out", () => {
		const walls = empty();
		box(walls, [0, 0, 0], [6, 3, 5], "y");
		const ground = empty();
		rect(ground, [8, 0.02, 4], [4, 0, 0], [0, 0, -4]);
		const room = empty();
		box(room, [1, 0.1, 1], [5, 2.8, 4], "", true);
		expect(closeMeshes([walls, ground, room])).toEqual({ caps: 0, backs: 0, turned: 0 });
	});

	it("gives a parapet round a roof its inner faces, and no lid", () => {
		const walls = empty();
		box(walls, [0, 0, 0], [6, 3, 5], "y");
		const band = empty();
		box(band, [-0.05, 3, -0.05], [6.05, 3.4, 5.05], "yY");
		expect(closeMeshes([walls, band])).toEqual({ caps: 0, backs: 8, turned: 0 });
	});

	it("turns a beam that is inside out", () => {
		const m = empty();
		box(m, [0, 2, 0], [4, 2.1, 0.1], "", true);
		expect(volume(m)).toBeLessThan(0);
		expect(closeMeshes([m])).toEqual({ caps: 0, backs: 0, turned: 12 });
		expect(volume(m)).toBeCloseTo(4 * 0.1 * 0.1, 6);
		// (its normals with it: the top's up)
		const top = m.P.findIndex((v, i) => i % 3 === 1 && v === 2.1 && m.N[i] !== 0);
		expect(m.N[top]).toBe(1);
	});

	it("turns only the faces of a beam or a post that face in, its sides one way and its ends the other", () => {
		for (const sidesIn of [false, true]) {
			const m = empty();
			box(m, [0, 2, 0], [4, 2.1, 0.1], "xX", sidesIn);
			box(m, [0, 2, 0], [4, 2.1, 0.1], "yYzZ", !sidesIn);
			expect(closeMeshes([m])).toEqual({ caps: 0, backs: 0, turned: sidesIn ? 8 : 4 });
			expect(volume(m)).toBeCloseTo(4 * 0.1 * 0.1, 6);
			// (each face's normal the way it faces)
			for (let k = 0; k < m.I.length; k += 3) {
				const [a, b, c] = [0, 1, 2].map((j) => [0, 1, 2].map((x) => m.P[(m.I[k + j] as number) * 3 + x] as number) as V3) as [V3, V3, V3];
				const [p, q] = [b, c].map((e) => e.map((v, x) => v - (a[x] as number)) as V3) as [V3, V3];
				const n: V3 = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
				for (let j = 0; j < 3; j++) expect(n.reduce((sum, v, x) => sum + v * (m.N[(m.I[k + j] as number) * 3 + x] as number), 0)).toBeGreaterThan(0);
			}
			expect(closeMeshes([m])).toEqual({ caps: 0, backs: 0, turned: 0 });
		}
		const post = empty();
		box(post, [0, 0, 0], [0.15, 3, 0.15], "yY");
		box(post, [0, 0, 0], [0.15, 3, 0.15], "xXyzZ", true);
		expect(closeMeshes([post])).toEqual({ caps: 0, backs: 0, turned: 2 });
	});

	it("gives a tent's roof its underside, seen from beside it", () => {
		const m = empty();
		rect(m, [-4, 2.5, 4], [8, 0, 0], [0, 0, -8]);
		expect(closeMeshes([m])).toEqual({ caps: 0, backs: 2, turned: 0 });
	});
});
