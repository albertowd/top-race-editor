// @vitest-environment node
// A road of more faces than AC's physics finds, cut into equal lengths straight across it: no face lost, no hole, no point new on its sides.
import { describe, expect, it } from "vitest";
import { type Kn5Mesh, VERT } from "./kn5tree";
import { cutRoad, cutRoads } from "./roadcut";
import { centre, mesh, type RoadDesc } from "./roads";

const ROAD: RoadDesc = {
	name: "1ROAD_BEND",
	curve: [
		{ p: [0, 0], in: [0, 0], out: [20, 0], left: 4, right: 3 },
		{ p: [40, 25], in: [0, -15], out: [0, 15], left: 3, right: 4 },
		{ p: [5, 50], in: [20, 0], out: [0, 0], left: 4, right: 4 },
	] as RoadDesc["curve"],
};

/** The road as the build has it: its points moved up by a slope, flat normals. */
function made(): Kn5Mesh {
	const m = mesh(ROAD, (x, z) => x * 0.05 + z * 0.02);
	const nv = m.P.length / 3;
	const verts = new Float32Array(nv * VERT);
	for (let v = 0; v < nv; v++)
		verts.set(
			[m.P[v * 3] as number, m.P[v * 3 + 1] as number, m.P[v * 3 + 2] as number, 0, 1, 0, m.U[v * 2] as number, m.U[v * 2 + 1] as number, 1, 0, 0],
			v * VERT,
		);
	return {
		kind: 2,
		name: ROAD.name,
		active: 1,
		children: [],
		verts,
		faces: Uint32Array.from(m.F) as unknown as Uint16Array,
		material: 0,
		cast_shadows: 1,
		visible: 1,
		transparent: 0,
		layer: 0,
		lod_in: 0,
		lod_out: 0,
		sphere: [0, 0, 0, 0],
		renderable: 1,
	};
}

const corner = (n: Kn5Mesh, i: number): [number, number, number] => {
	const v = (n.faces[i] as number) * VERT;
	return [n.verts[v] as number, n.verts[v + 1] as number, n.verts[v + 2] as number];
};

/** Its area from above, each face's up. */
function area(n: Kn5Mesh): number {
	let sum = 0;
	for (let f = 0; f < n.faces.length; f += 3) {
		const [a, b, c] = [corner(n, f), corner(n, f + 1), corner(n, f + 2)];
		const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
		expect(up).toBeGreaterThan(-1e-6);
		sum += up / 2;
	}
	return sum;
}

/** The sides of the pieces no other face has, each by its two ends. */
function open(pieces: Kn5Mesh[]): Set<string> {
	const count = new Map<string, number>();
	for (const n of pieces)
		for (let f = 0; f < n.faces.length; f += 3)
			for (let c = 0; c < 3; c++) {
				const key = [corner(n, f + c).join(), corner(n, f + ((c + 1) % 3)).join()].sort().join("|");
				count.set(key, (count.get(key) ?? 0) + 1);
			}
	return new Set([...count].filter(([, n]) => n === 1).map(([k]) => k));
}

describe("a road cut for AC", () => {
	it("is left whole where it is within the most faces", () => {
		const n = made();
		expect(cutRoad(n, ROAD, n.faces.length / 3)).toEqual([n]);
	});

	it("is cut into equal lengths, straight across, whole and with no hole", () => {
		const n = made();
		const count = n.faces.length / 3;
		const pieces = cutRoad(n, ROAD, Math.ceil(count / 2.5));
		expect(pieces.length).toBe(3);
		expect(pieces.every((p) => p.name === ROAD.name && p.faces.length / 3 <= count / 2.5 + 1)).toBe(true);
		expect(pieces.reduce((s, p) => s + area(p), 0)).toBeCloseTo(area(n), 2);
		// (the sides are the whole road's own: nothing open along the cuts, no point added where the ground meets it)
		expect(open(pieces)).toEqual(open([n]));
		// (each cut: the points two pieces share, on a line across the road a third of it along)
		const { C, s } = centre(ROAD);
		const long = s.at(-1) as number;
		for (const k of [1, 2]) {
			const at = s.findIndex((d) => d >= (long * k) / 3);
			const [x, z] = C[at] as [number, number];
			const [x1, z1] = C[at + 1] as [number, number];
			const l = Math.hypot(x1 - x, z1 - z);
			const points = (p: Kn5Mesh) => new Set(Array.from(p.faces, (_, i) => corner(p, i).join()));
			const other = points(pieces[k] as Kn5Mesh);
			const shared = [...points(pieces[k - 1] as Kn5Mesh)].filter((q) => other.has(q)).map((q) => q.split(",").map(Number) as [number, number, number]);
			expect(shared.length).toBeGreaterThan(5);
			for (const q of shared) expect(Math.abs((q[0] - x) * (x1 - x) + (q[2] - z) * (z1 - z)) / l).toBeLessThan(0.1);
		}
	});

	it("takes its place in the model, the rest as it was", () => {
		const other = { ...made(), name: "1GRASS" };
		const k = {
			version: 6,
			extra: 0,
			textures: [],
			materials: [],
			root: { kind: 1 as const, name: "root", active: 1, matrix: [], children: [made(), other] },
		};
		expect(cutRoads(k, { [ROAD.name]: ROAD })).toEqual({});
		expect(k.root.children.map((n) => n.name)).toEqual([ROAD.name, "1GRASS"]);
		expect(cutRoads(k, { [ROAD.name]: ROAD }, Math.ceil(other.faces.length / 3 / 1.5))).toEqual({ [ROAD.name]: 2 });
		expect(k.root.children.map((n) => n.name)).toEqual([ROAD.name, ROAD.name, "1GRASS"]);
	});
});
