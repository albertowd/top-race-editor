import { describe, expect, it } from "vitest";
import { SCAN_METRES, scanFile } from "../groundpicture";
import {
	baseUvs,
	fillUnknown,
	GRASS,
	grassCovers,
	grassMaterials,
	LAYERS,
	MUD,
	terFile,
	terrainLayers,
	terrainMaterials,
	terrainScans,
	terrainShape,
	UNDER,
	VERGE,
} from "./terrain";

/** A flat square of ground (two triangles) from x0, y0 to x1, y1 at height z(x, y), its uvs its x, y over the size. */
function square(x0: number, y0: number, x1: number, y1: number, z: (x: number, y: number) => number, size = 10): { T: Float64Array; UV: Float64Array } {
	const c = [
		[x0, y0],
		[x1, y0],
		[x1, y1],
		[x0, y1],
	] as const;
	const tri = [0, 1, 2, 0, 2, 3];
	const T = new Float64Array(tri.flatMap((k) => [c[k]?.[0] as number, c[k]?.[1] as number, z(c[k]?.[0] as number, c[k]?.[1] as number)]));
	const UV = new Float64Array(tri.flatMap((k) => [(c[k]?.[0] as number) / size, (c[k]?.[1] as number) / size]));
	return { T, UV };
}

describe("terrainShape", () => {
	it("is the ground's height at each point, the ground's extent its frame", () => {
		const s = terrainShape([square(0, 0, 10, 10, (x) => 0.1 * x)], [], 11);
		expect(s).not.toBeNull();
		if (!s) return;
		expect(s.square).toBeCloseTo(1);
		expect(s.origin).toEqual([0, 0]);
		expect(s.heights[5 * 11 + 3]).toBeCloseTo(0.3);
		expect(s.bottom).toBeCloseTo(0);
		expect(s.top).toBeCloseTo(1);
		expect(s.under.every((u) => u === 0)).toBe(true);
	});

	it("lies under a cover, under its lowest a point round, and its own beside it", () => {
		// (the ground with a hole for a road 2 m wide along x = 4..6, the road 3 cm over it, rising 10 cm across)
		const ground = [square(0, 0, 4, 10, () => 0), square(6, 0, 10, 10, () => 0)];
		const road = square(4, 0, 6, 10, (x) => 0.03 + 0.05 * (x - 4)).T;
		const s = terrainShape(ground, [road], 11);
		if (!s) throw new Error("no terrain");
		const at = (i: number, j: number) => s.heights[j * 11 + i] as number;
		// (under the road: its lowest within a point round (its edge at x = 4, 3 cm up), less UNDER; under its edge, the ground's, lower still)
		expect(at(5, 5)).toBeCloseTo(0.03 - UNDER);
		expect(at(6, 5)).toBeCloseTo(0);
		expect(s.under[5 * 11 + 6]).toBe(1);
		// (on its edge: the ground's, which meets it there; beside it: the ground's own, a verge)
		expect(at(3, 5)).toBeCloseTo(0);
		expect(s.under[5 * 11 + 3]).toBe(1);
		expect(s.under[5 * 11 + 1]).toBe(0);
	});

	it("takes its neighbours' heights where nothing lies", () => {
		const ground = [square(0, 0, 10, 4, () => 1), square(0, 6, 10, 10, () => 3)];
		const s = terrainShape(ground, [], 11);
		if (!s) throw new Error("no terrain");
		const mid = s.heights[5 * 11 + 5] as number;
		expect(mid).toBeGreaterThan(1);
		expect(mid).toBeLessThan(3);
		expect(s.under[5 * 11 + 5]).toBe(2);
	});

	it("is none without ground", () => {
		expect(terrainShape([], [], 16)).toBeNull();
	});
});

describe("fillUnknown", () => {
	it("fills from the known out, as their mean", () => {
		const known = new Uint8Array(9);
		const v = new Float32Array(9);
		known[0] = 1;
		v[0] = 2;
		known[8] = 1;
		v[8] = 4;
		expect(fillUnknown(3, known, [v])).toBe(7);
		expect(v[4]).toBeGreaterThanOrEqual(2);
		expect(v[4]).toBeLessThanOrEqual(4);
		expect(known.every((k) => k === 1)).toBe(true);
	});
});

describe("terrain layers and file", () => {
	it("lays the verge under and beside covers, the ground's cover elsewhere", () => {
		const ground = [square(0, 0, 4, 10, () => 0), square(6, 0, 10, 10, () => 0)];
		const s = terrainShape(ground, [square(4, 0, 6, 10, () => 0.02).T], 11);
		if (!s) throw new Error("no terrain");
		const layers = terrainLayers(s, () => GRASS);
		expect(layers[5 * 11 + 5]).toBe(VERGE);
		expect(layers[5 * 11 + 1]).toBe(GRASS);
	});

	it("writes BeamNG's .ter: version 9, size, heights over maxHeight, layers, names", () => {
		const s = terrainShape([square(0, 0, 3, 3, (x) => x)], [], 4);
		if (!s) throw new Error("no terrain");
		const layers = new Uint8Array(16).fill(2);
		const b = terFile(s, layers, ["a", "bc"], 3);
		const dv = new DataView(b.buffer);
		expect(b[0]).toBe(9);
		expect(dv.getUint32(1, true)).toBe(4);
		expect(dv.getUint16(5, true)).toBe(0);
		expect(dv.getUint16(5 + 3 * 2, true)).toBe(65535);
		expect(b[5 + 16 * 2]).toBe(2);
		const names = 5 + 16 * 3;
		expect(dv.getUint32(names, true)).toBe(2);
		expect(Array.from(b.subarray(names + 4))).toEqual([1, 97, 2, 98, 99]);
		expect(b.length).toBe(names + 4 + 2 + 3);
	});

	it("maps the base picture's pixels to the ground's uvs", () => {
		const ground = [square(0, 0, 10, 10, () => 0)];
		const s = terrainShape(ground, [], 11);
		if (!s) throw new Error("no terrain");
		const uvs = baseUvs(s, ground, 4);
		// (pixel centres: the base picture spans the terrain's size squares; its first pixel's centre 11 / 4 / 2 m in)
		expect(uvs.U[0]).toBeCloseTo(11 / 8 / 10);
		expect(uvs.V[0]).toBeCloseTo(11 / 8 / 10);
	});
});

describe("the terrain's materials", () => {
	type Mat = { internalName?: string; annotation?: string; baseColorDetailTex?: string; baseColorDetailTexSize?: number; normalDetailTex?: string };
	const mats = Object.values(
		terrainMaterials(
			"lv",
			4096,
			() => "GRASS",
			(k) => k,
		).materials,
	) as Mat[];
	const of = (layer: string) => mats.find((m) => m.internalName === `lv_${layer}`) as Mat;

	it("has a mud layer, BeamNG's MUD, its detail the mud's scan at its own size", () => {
		expect(LAYERS[MUD]).toBe("mud");
		expect(of("mud").annotation).toBe("MUD");
		expect(of("mud").baseColorDetailTex).toBe(`/levels/lv/art/terrains/${scanFile("mud")}`);
		expect(of("mud").normalDetailTex).toBe(`/levels/lv/art/terrains/${scanFile("mud", "nm")}`);
		expect(of("mud").baseColorDetailTexSize).toBe(SCAN_METRES.mud);
	});

	it("takes the grass's and the dirt's details from the scans too, the paving's from BeamNG's own", () => {
		expect(of("grass").baseColorDetailTex).toBe(`/levels/lv/art/terrains/${scanFile("grass")}`);
		expect(of("earth").baseColorDetailTex).toBe(`/levels/lv/art/terrains/${scanFile("dirt")}`);
		expect(of("paved").baseColorDetailTex?.startsWith("/assets/materials/terrain/")).toBe(true);
		expect(of("paved").baseColorDetailTexSize).toBeUndefined();
		// (every scan's picture the materials name is one the level is given)
		const given = new Set(terrainScans());
		for (const m of mats)
			for (const [k, v] of Object.entries(m))
				if (typeof v === "string" && k.endsWith("DetailTex") && v.startsWith("/levels/lv/art/terrains/"))
					expect(given.has(v.split("/").pop() as string)).toBe(true);
		expect(given.size).toBe(15);
	});
});

describe("BeamNG's grass on the terrain", () => {
	it("grows of materials named as its covers ask for them", () => {
		const materials = grassMaterials("lv", (k) => k) as Record<string, { name: string; mapTo: string }>;
		for (const [key, m] of Object.entries(materials)) {
			expect(m.name).toBe(key);
			expect(m.mapTo).toBe(key);
		}
		const names = new Set(Object.values(materials).map((m) => m.name));
		for (const cover of grassCovers("lv") as { material: string }[]) expect(names.has(cover.material)).toBe(true);
	});
});
