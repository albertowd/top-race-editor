// @vitest-environment node
// What AC collides with, as the build writes it: a mesh of more faces than AC's physics finds them all in cut into pieces of COLLIDER_FACES, named as it is;
// one only seen kept whole; an empty one a dummy, one only seen kept an empty mesh.
import { describe, expect, it } from "vitest";
import { COLLIDER_FACES, fromGltf, isCollider, toGltf } from "./gltf";
import { type Kn5, type Kn5Mesh, type Kn5Node, VERT } from "./kn5tree";

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** A flat grid of n by n squares, two faces each. */
function grid(name: string, n: number): Kn5Mesh {
	const verts = new Float32Array((n + 1) * (n + 1) * VERT);
	for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) verts.set([i, 0, j, 0, 1, 0, i / n, j / n, 1, 0, 0], (i * (n + 1) + j) * VERT);
	const faces: number[] = [];
	for (let i = 0; i < n; i++)
		for (let j = 0; j < n; j++) {
			const a = i * (n + 1) + j;
			faces.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
		}
	return mesh(name, verts, Uint16Array.from(faces));
}

function mesh(name: string, verts: Float32Array, faces: Uint16Array): Kn5Mesh {
	return {
		kind: 2,
		name,
		active: 1,
		children: [],
		verts,
		faces,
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

async function roundTrip(children: Kn5Node[]): Promise<Kn5Node[]> {
	const k: Kn5 = {
		version: 6,
		extra: 0,
		textures: [],
		materials: [{ name: "m", shader: "ksPerPixel", blend: 0, alpha_tested: 0, depth_mode: 0, props: [], textures: [] }],
		root: { kind: 1, name: "root", active: 1, matrix: [...IDENTITY], children },
	};
	const { doc, bin } = toGltf(k, () => null);
	const back = await fromGltf(doc, bin, async () => new Uint8Array(0));
	return back.root.children;
}

const faceCount = (n: Kn5Node) => (n.kind === 2 ? n.faces.length / 3 : 0);

describe("what AC collides with", () => {
	it("knows a collider by its name", () => {
		expect(["1ROAD_17", "1GRASS_0", "1KERB_X", "1WALL_TREE", "10ROAD"].every(isCollider)).toBe(true);
		expect(["ROAD", "AC_POBJECT_1", "1road", "GRASS_1ROAD"].some(isCollider)).toBe(false);
	});

	it("cuts a mesh of more faces than COLLIDER_FACES into pieces, each named as it is; one only seen stays whole", async () => {
		// (200 by 200 squares: 40401 points, 80000 faces)
		const out = await roundTrip([grid("1ROAD_BIG", 200), grid("BIG", 200)]);
		const road = out.filter((n) => n.name === "1ROAD_BIG");
		expect(road.length).toBe(2);
		expect(road.every((n) => faceCount(n) <= COLLIDER_FACES)).toBe(true);
		expect(road.reduce((s, n) => s + faceCount(n), 0)).toBe(80000);
		const seen = out.filter((n) => n.name === "BIG");
		expect(seen.map(faceCount)).toEqual([80000]);
	});

	it("keeps an empty collider as a dummy, and an empty mesh only seen as an empty mesh", async () => {
		const empty = (name: string) => mesh(name, new Float32Array(0), new Uint16Array(0));
		const out = await roundTrip([empty("1ROAD_EMPTY"), empty("EMPTY")]);
		expect(out.find((n) => n.name === "1ROAD_EMPTY")?.kind).toBe(1);
		expect(out.find((n) => n.name === "EMPTY")?.kind).toBe(2);
	});
});
