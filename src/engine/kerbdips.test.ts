// @vitest-environment node
// A floor rumble's dips cut into meshes of their own (kerbdips.ts): the low faces in them, the bars' in the rumble's, none lost; other rumbles as they are.
import { describe, expect, it } from "vitest";
import { meshNode } from "./floorwrite";
import { DIPS, splitDips } from "./kerbdips";
import type { Kn5, Kn5Mesh } from "./kn5tree";
import { VERT } from "./kn5tree";
import { kerbGeometry } from "./paint";

const end = (x: number, inX: number, outX: number) => ({
	p: [x, 0] as [number, number],
	in: [inX, 0] as [number, number],
	out: [outX, 0] as [number, number],
	left: 4,
	right: 4,
});

function model(kind: "floor" | "ramp"): Kn5 {
	const road = { name: "R", curve: [end(0, 0, 33), end(100, -33, 0)] };
	const [g] = kerbGeometry(
		road,
		{ side: "left", kind, from: 20, to: 60, width: 1 },
		{ R: road },
		() => 0,
		() => 0.25,
	);
	if (!g) throw new Error("no rumble");
	const k: Kn5 = {
		version: 5,
		extra: null,
		textures: [],
		materials: [],
		root: { kind: 1, name: "root", active: 1, children: [], matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
	};
	k.root.children.push({
		kind: 1,
		name: "under",
		active: 1,
		children: [meshNode(k, "1KERB_KERB_E_1_0", { P: g.P, UV: g.U, F: g.F }, g.material, null)],
		matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
	});
	return k;
}
const parts = (k: Kn5) => k.root.children[0]?.children as Kn5Mesh[];
/** The heights of a mesh's faces' lowest corners. */
const lowest = (n: Kn5Mesh) =>
	Array.from({ length: n.faces.length / 3 }, (_, f) => Math.min(...[0, 1, 2].map((c) => n.verts[(n.faces[f * 3 + c] as number) * VERT + 1] as number)));
/** A face's area from above. */
function flatArea(n: Kn5Mesh, f: number): number {
	const [a, b, c] = [0, 1, 2].map((i) => {
		const v = (n.faces[f * 3 + i] as number) * VERT;
		return [n.verts[v] as number, n.verts[v + 2] as number];
	}) as [[number, number], [number, number], [number, number]];
	return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
}

describe("a floor rumble's dips", () => {
	it("are a mesh of their own, every face below the bars in it and none of the bars'", () => {
		const k = model("floor");
		const faces = parts(k)[0]?.faces.length;
		expect(splitDips(k)).toBe(1);
		const [bars, dips] = parts(k) as [Kn5Mesh, Kn5Mesh];
		expect([bars.name, dips.name]).toEqual(["1KERB_KERB_E_1_0", `1KERB_KERB_E_1_0${DIPS}`]);
		expect(dips.material).toBe(bars.material);
		expect(bars.faces.length + dips.faces.length).toBe(faces);
		expect(Math.min(...lowest(bars))).toBeCloseTo(0, 6);
		// (by their area: but the slivers at the block's frame, a dip's corners level there, and at the rumble's ends, where a dip too near them is not cut)
		const low = lowest(dips);
		const areas = low.map((_, f) => flatArea(dips, f));
		const all = areas.reduce((a, b) => a + b, 0);
		const level = areas.reduce((a, b, f) => ((low[f] as number) < -1e-4 ? a : a + b), 0);
		expect(level / all).toBeLessThan(0.04);
		expect(dips.sphere[3]).toBeGreaterThan(10);
	});

	it("are not another rumble's", () => {
		const k = model("ramp");
		expect(splitDips(k)).toBe(0);
		expect(parts(k)).toHaveLength(1);
	});
});
