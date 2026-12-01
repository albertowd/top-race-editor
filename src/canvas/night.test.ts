import { afterEach, describe, expect, it, vi } from "vitest";
import type { TrackCatalogue } from "../domain/models";
import type { PlacedObject, TrackObjects } from "../domain/types";
import type { LightSeries } from "../engine/lightoptions";
import { DARK, type LightMap, lampsOf, lightAt, litEdge, NightLayer, NightLight } from "./night";

const series: Record<string, LightSeries> = {
	flood: {
		colour: [1, 0.9, 0.8],
		strength: 2,
		range: 100,
		spot: 120,
		sharpness: 0.5,
		targets: { ac: { RANGE_GRADIENT_OFFSET: 0.5, DIFFUSE_CONCENTRATION: 0.4 } },
	},
	spill: { colour: [1, 1, 1], strength: 0.5, range: 40, facing: [0, -1, 0] },
};
const catalogue: TrackCatalogue = {
	light_pole: {
		lights: [
			{ series: "flood", at: [0, 16, 2], facing: [0, -0.6, 0.8] },
			{ series: "spill", at: [0, 16, 2] },
		],
	},
};
const at = (x: number, z: number) => [{ p: [x, z] as [number, number], in: [0, 0] as [number, number], out: [0, 0] as [number, number] }];
const pole = (extra: Partial<PlacedObject> = {}): PlacedObject => ({
	name: "POLE_1",
	model: "light_pole",
	curve: at(10, 20),
	heading: 0,
	collision: "none",
	...extra,
});
const track = (...objects: PlacedObject[]) => ({ layouts: {}, objects, marks: [] }) as unknown as TrackObjects;
const lamps = (it: PlacedObject) => lampsOf(track(it), "a", catalogue, series);

afterEach(() => vi.unstubAllGlobals());

describe("the lamps lit", () => {
	it("are each object's, where its model has them, turned and scaled as it is", () => {
		const [flood, spill] = lamps(pole());
		expect([flood?.x, flood?.up, flood?.z]).toEqual([10, 16, 22]);
		expect(flood?.way?.map((v) => Math.round(v * 10) / 10 + 0)).toEqual([0, -0.6, 0.8]);
		// (no way of its own: its series')
		expect(spill?.way).toEqual([0, -1, 0]);
		// (a quarter turned: forward is +x)
		const [turned] = lamps(pole({ heading: Math.PI / 2, scale: [1, 0.5, 2] }));
		expect([turned?.x, turned?.up, turned?.z].map((v) => Math.round((v as number) * 1e6) / 1e6)).toEqual([14, 8, 20]);
		expect(turned?.way?.[0]).toBeCloseTo(0.8, 9);
	});
	it("are not those off, of another layout, nor of no strength; its own values in place of its series'", () => {
		expect(lamps(pole({ lights: { "0": { on: false } } }))).toHaveLength(1);
		expect(lamps(pole({ layouts: ["b"] }))).toHaveLength(0);
		expect(lamps(pole({ lights: { "0": { strength: 0 }, "1": { range: 60, colour: [0, 0, 1] } } }))).toMatchObject([{ range: 60, colour: [0, 0, 1] }]);
	});
	it("are those standing alone too", () => {
		const standing = [{ series: "spill", at: [1, 5, 2] as [number, number, number], strength: 3 }];
		expect(lampsOf(track(), "a", catalogue, series, standing)).toMatchObject([{ x: 1, up: 5, z: 2, strength: 3, range: 40 }]);
	});
});

describe("a lamp's light on the ground", () => {
	type Lamps = ReturnType<typeof lamps>;
	const [flood, spill] = lamps(pole()) as [Lamps[number], Lamps[number]];
	it("falls the way it faces, and is none past its reach or out of its beam", () => {
		expect(lightAt(flood, 0, 20)).toBeGreaterThan(lightAt(flood, 0, -4));
		expect(lightAt(flood, 0, -30)).toBe(0);
		expect(lightAt(flood, 0, 99)).toBe(0);
		expect(lightAt(flood, 12, 20)).toBeCloseTo(lightAt(flood, -12, 20), 12);
	});
	it("is the most under a lamp facing down, the same all round, less the farther", () => {
		const far = [0, 5, 10, 20, 30].map((d) => lightAt(spill, d, 0));
		expect(far).toEqual([...far].sort((a, b) => b - a));
		expect(lightAt(spill, 0, 10)).toBeCloseTo(lightAt(spill, -10, 0), 12);
		expect(far[0]).toBeLessThanOrEqual(0.5);
	});
});

describe("the edge of what a pole lights up", () => {
	it("goes round what it lights, the way it faces; none where nothing is lit", () => {
		const own = lamps(pole());
		const edge = litEdge(own);
		const z = edge.map((q) => q[1]);
		expect(Math.max(...z) - 22).toBeGreaterThan(22 - Math.min(...z));
		const e = (x: number, zz: number) => own.reduce((sum, l) => sum + lightAt(l, x - l.x, zz - l.z), 0);
		const top = Math.max(...Array.from({ length: 60 }, (_, d) => e(10, 22 + d)));
		// (each point within a metre of where the light is down to its share)
		for (const [x, zz] of edge) expect(e(x, zz)).toBeGreaterThanOrEqual(top * 0.1);
		expect(litEdge([])).toEqual([]);
	});
});

describe("the light on the ground", () => {
	const light = (...objects: PlacedObject[]): LightMap => {
		const m = new NightLight().light(track(...objects), "a", catalogue, series, []);
		if (!m) throw new Error("no light");
		return m;
	};
	/** The red of the cell a place in the world is in. */
	const red = (m: LightMap, x: number, z: number) => m.px[(Math.floor((m.z - z) / m.cell) * m.w + Math.floor((m.x - x) / m.cell)) * 4] as number;
	it("is a picture as the map has it: dark but where the lamps shine, two of them more than one", () => {
		const one = light(pole());
		const two = light(pole(), pole({ name: "POLE_2", curve: at(30, 20) }));
		expect(red(one, 10, 42)).toBeGreaterThan(120);
		expect(Math.abs(red(one, 10, -40) - 255 * DARK[0])).toBeLessThan(1);
		expect(red(two, 20, 42)).toBeGreaterThan(red(one, 20, 42));
		// (mirrored right: a pole turned to +x lights that side)
		const east = light(pole({ heading: Math.PI / 2 }));
		expect(red(east, 32, 20)).toBeGreaterThan(red(east, -12, 20) + 50);
		expect([one.px.length, one.px[3]]).toEqual([one.w * one.h * 4, 255]);
	});
	it("is kept while nothing it is of changes, and none where no lamp is lit", () => {
		const n = new NightLight();
		const given: Parameters<typeof lampsOf> = [track(pole()), "a", catalogue, series, []];
		const m = n.light(...given);
		expect(n.light(...given)).toBe(m);
		expect(n.light(track(pole({ heading: 1 })), "a", catalogue, series, [])).not.toBe(m);
		expect(n.light(track(), "a", catalogue, series, [])).toBeNull();
	});
	it("is what it would be worked out afresh, however the lamps were moved, changed, added and taken out before", () => {
		const n = new NightLight();
		const pole2 = (x: number, extra: Partial<PlacedObject> = {}) => pole({ name: "POLE_2", curve: at(x, 60), ...extra });
		const steps = [
			[pole(), pole2(30)],
			[pole(), pole2(31)],
			[pole(), pole2(31), pole2(31)],
			[pole(), pole2(80, { heading: 2 })],
			[pole({ lights: { "0": { strength: 5, colour: [0.2, 0.4, 1] } } })],
			[pole(), pole2(30)],
		];
		for (const objects of steps) {
			const m = n.light(track(...objects), "a", catalogue, series, []);
			const afresh = light(...objects);
			if (!m) throw new Error("no light");
			expect([m.x, m.z, m.w, m.h, m.cell]).toEqual([afresh.x, afresh.z, afresh.w, afresh.h, afresh.cell]);
			expect(m.px.reduce((worst, v, i) => Math.max(worst, Math.abs(v - (afresh.px[i] as number))), 0)).toBeLessThanOrEqual(1);
		}
	});
	it("of a wide track has wider cells, not more of them", () => {
		const m = light(pole(), pole({ name: "POLE_2", curve: at(9000, 9000) }));
		expect(m.cell).toBeGreaterThan(1);
		expect(m.w * m.h).toBeLessThan(2_700_000);
	});
});

it("the night is laid over the map, darkening it, its picture made once", () => {
	vi.stubGlobal("ImageData", class {});
	const context = () => ({ fillRect: vi.fn(), drawImage: vi.fn(), putImageData: vi.fn() }) as unknown as CanvasRenderingContext2D;
	const made: CanvasRenderingContext2D[] = [];
	const layer = new NightLayer(() => {
		const g = context();
		made.push(g);
		return { canvas: {} as CanvasImageSource, g };
	});
	const modes: string[] = [];
	const map = context();
	vi.mocked(map.drawImage).mockImplementation(() => void modes.push(map.globalCompositeOperation));
	const given: Parameters<typeof lampsOf> = [track(pole()), "a", catalogue, series, []];
	for (let i = 0; i < 2; i++) layer.draw(map, { cx: 0, cz: 0, ppm: 2 }, { w: 80, h: 60 }, given);
	expect(modes).toEqual(["multiply", "multiply"]);
	expect(map.globalCompositeOperation).toBe("source-over");
	// (the sheet, and the light's picture)
	expect(made).toHaveLength(2);
	expect(made[1]?.putImageData).toHaveBeenCalledTimes(1);
});
