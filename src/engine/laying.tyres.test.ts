// @vitest-environment node
// A tyre wall's stacks so many tyres high, and the rubber protector over it: from the editor's own models, as the build lays them; and what the objects' file
// takes of both.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { type LaidObject, layObject, type PlacedObject, stacked } from "./laying";
import { cleanObjects, ObjectsError } from "./objectsfile";
import { layoutPlaces } from "./places";
import { type CatalogueModel, catalogue, loadTemplate, PROTECTOR, type TemplatePart } from "./templates";

const models = join(__dirname, "..", "..", "models");
const src = {
	read: async (p: string) => new Uint8Array(readFileSync(p)),
	exists: async (p: string) => existsSync(p),
	size: async (p: string) => statSync(p).size,
	editorModels: models,
};

let meta: CatalogueModel;
let stack: TemplatePart[];
let sheet: TemplatePart[];
beforeAll(async () => {
	meta = (await catalogue(src)).tyre_stack as CatalogueModel;
	stack = await loadTemplate(src, meta);
	sheet = await loadTemplate(src, PROTECTOR);
});

const named = (parts: TemplatePart[], name: string) => parts.find((p) => p.part === name) as TemplatePart;
const span = (p: TemplatePart, c: number) => {
	let lo = Infinity;
	let hi = -Infinity;
	for (let i = c; i < p.V.length; i += 11) {
		lo = Math.min(lo, p.V[i] as number);
		hi = Math.max(hi, p.V[i] as number);
	}
	return [lo, hi] as [number, number];
};

/** A wall 6.2 m along x (so its left, as seen along it, is +z), on flat ground at 2 m. */
const wall = (extra: Partial<PlacedObject> = {}): PlacedObject => ({
	name: "TYRES_1",
	model: "tyre_stack",
	curve: [
		{ p: [0, 0], in: [0, 0], out: [2, 0] },
		{ p: [6.2, 0], in: [-2, 0], out: [0, 0] },
	],
	spacing: 0.62,
	rows: 1,
	collision: "wall",
	...extra,
});
const lay = (extra: Partial<PlacedObject> = {}): LaidObject => layObject(wall(extra), meta, stack, () => 2, sheet);

describe("a stack so many tyres high", () => {
	it("is its model as it is with nothing said, or as many as its model", () => {
		expect(stacked(meta, stack, undefined).parts).toBe(stack);
		expect(stacked(meta, stack, 3).parts).toBe(stack);
		expect(stacked(meta, stack, 3).size).toEqual(meta.size);
	});

	it("is a pitch higher a tyre, its foot and its top as they were", () => {
		for (const n of [1, 2, 4, 5, 10]) {
			const { parts, size } = stacked(meta, stack, n);
			expect(size[1]).toBeCloseTo((meta.size[1] as number) + (n - 3) * 0.2, 9);
			for (const name of ["tyres", "fill"]) {
				const [lo, hi] = span(named(parts, name), 1);
				const [lo3, hi3] = span(named(stack, name), 1);
				expect(hi).toBeCloseTo(hi3 + (n - 3) * 0.2, 5);
				if (n > 1) expect(lo).toBeCloseTo(lo3, 5);
			}
			for (const p of parts) expect(Math.max(...p.F)).toBeLessThan(p.V.length / 11);
		}
	});

	it("holds one top, and a tyre more of faces for each tyre", () => {
		const faces = (n: number) => named(stacked(meta, stack, n).parts, "tyres").F.length;
		expect(faces(5) - faces(4)).toBe(faces(4) - faces(3));
		expect(faces(4)).toBeGreaterThan(faces(3));
	});

	it("is hit as high as it is", () => {
		const top = (o: LaidObject) => Math.max(...Array.from(o.wall?.P ?? []).filter((_, i) => i % 3 === 1));
		expect(top(lay({ tyres: 5 })) - top(lay())).toBeCloseTo(0.4, 9);
	});

	it("leaves any other model as it is", () => {
		const other = { ...meta, stack: undefined };
		expect(stacked(other, stack, 6).parts).toBe(stack);
	});
});

describe("a tyre wall’s protector", () => {
	it("is none unless asked for, nor over one stack alone", () => {
		expect(lay().parts.map((p) => p.part)).not.toContain("protector");
		const one = layObject({ ...wall({ protector: { side: "both", colour: "white" } }), curve: [{ p: [0, 0] }] }, meta, stack, () => 2, sheet);
		expect(one.parts.map((p) => p.part)).not.toContain("protector");
	});

	it("hangs over the side it is said to, from the ground to over the top", () => {
		for (const [side, lo, hi] of [
			["left", -0.1, 0.36],
			["right", -0.36, 0.1],
			["both", -0.36, 0.36],
		] as const) {
			const p = named(lay({ tyres: 5, protector: { side, colour: "white" } }).parts, "protector");
			// (along the wall: round its end stacks it goes on to behind them)
			const along = { ...p, V: p.V.filter((_, i) => Math.abs((p.V[i - (i % 11)] as number) - 3.1) <= 3.1) };
			const [z0, z1] = span(along, 2);
			expect(z0).toBeGreaterThanOrEqual(lo);
			expect(z1).toBeLessThanOrEqual(hi);
			if (side !== "right") expect(z1).toBeGreaterThan(0.31);
			if (side !== "left") expect(z0).toBeLessThan(-0.31);
			const [y0, y1] = span(p, 1);
			expect(y0).toBeCloseTo(2.02, 2);
			expect(y1).toBeGreaterThan(2.98);
			expect(y1).toBeLessThan(3.1);
			// (round its end stacks)
			expect(span(p, 0)[0]).toBeCloseTo(-0.332, 2);
			expect(span(p, 0)[1]).toBeCloseTo(6.532, 2);
		}
	});

	it("has no tyre show through it, its edges clear of their shoulders", () => {
		for (const tyres of [1, 3, 6]) {
			const o = lay({ tyres, protector: { side: "both", colour: "white" } });
			const p = named(o.parts, "protector");
			// (its section at the wall's start, its end stack's middle: out, up)
			const section: [number, number][] = [];
			for (let i = 0; i < p.V.length; i += 11) if (Math.abs(p.V[i] as number) < 1e-6) section.push([p.V[i + 2] as number, p.V[i + 1] as number]);
			const roof = section.filter(([, y]) => y > 2.1).sort((a, b) => a[0] - b[0]);
			const over = (z: number) => {
				for (let i = 1; i < roof.length; i++) {
					const [z0, y0] = roof[i - 1] as [number, number];
					const [z1, y1] = roof[i] as [number, number];
					if (z <= z1 && z1 > z0) return y0 + ((y1 - y0) * (z - z0)) / (z1 - z0);
				}
				return -Infinity;
			};
			const t = named(o.parts, "tyres");
			for (let i = 0; i < t.V.length; i += 11) {
				expect(Math.abs(t.V[i + 2] as number)).toBeLessThan(0.332);
				expect(t.V[i + 1] as number).toBeLessThan(over(t.V[i + 2] as number));
			}
		}
	});

	it("faces out: every face as its points' normals, its sides away from the tyres", () => {
		const p = named(lay({ protector: { side: "both", colour: "white" } }).parts, "protector");
		for (let f = 0; f < p.F.length; f += 3) {
			const [a, b, c] = [p.F[f], p.F[f + 1], p.F[f + 2]].map((i) => p.V.slice((i as number) * 11, (i as number) * 11 + 11)) as [
				Float64Array,
				Float64Array,
				Float64Array,
			];
			const u = [0, 1, 2].map((k) => (b[k] as number) - (a[k] as number)) as [number, number, number];
			const v = [0, 1, 2].map((k) => (c[k] as number) - (a[k] as number)) as [number, number, number];
			const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
			expect(n.reduce((s, x, k) => s + x * (a[3 + k] as number), 0)).toBeGreaterThan(0);
			if (Math.abs(a[2] as number) > 0.3) expect(Math.sign(a[5] as number) * Math.sign(a[2] as number)).toBeGreaterThanOrEqual(0);
			expect(Math.hypot(a[3] as number, a[4] as number, a[5] as number)).toBeCloseTo(1, 9);
		}
		expect(p.V.every(Number.isFinite)).toBe(true);
	});

	it("covers the outermost rows, and closes a ring", () => {
		const rows = named(lay({ rows: 3, protector: { side: "right", colour: "white" } }).parts, "protector");
		expect(span(rows, 2)[0]).toBeCloseTo(-(2 * 0.62 + 0.332), 2);
		const ring = named(
			layObject(
				{
					...wall({ closed: true, protector: { side: "both", colour: "black" } }),
					curve: [{ p: [0, 0] }, { p: [6, 0] }, { p: [6, 6] }, { p: [0, 6] }],
				},
				meta,
				stack,
				() => 0,
				sheet,
			).parts,
			"protector",
		);
		// (every edge of its sides between two faces, but those along its foot and its top's middle)
		const at = (i: number) => [0, 1, 2].map((k) => (ring.V[i * 11 + k] as number).toFixed(4)).join();
		const edges = new Map<string, number>();
		for (let f = 0; f < ring.F.length; f += 3)
			for (const [a, b] of [
				[0, 1],
				[1, 2],
				[2, 0],
			] as const) {
				const key = [at(ring.F[f + a] as number), at(ring.F[f + b] as number)].sort().join("|");
				edges.set(key, (edges.get(key) ?? 0) + 1);
			}
		for (const [key, n] of edges) {
			const ys = key.split("|").map((q) => Number(q.split(",")[1]));
			if (!ys.every((y) => Math.abs(y - 0.02) < 1e-3)) expect(n).toBe(2);
		}
	});

	it("covers so many tyres of it, along its foot, wrapped round its ends, its top left bare", () => {
		const of = (tyres: number, side: "left" | "both" = "left") => named(lay({ tyres: 6, protector: { side, colour: "white", tyres } }).parts, "protector");
		for (const n of [1, 3, 5]) expect(span(of(n), 1)[1]).toBeCloseTo(2 + n * 0.2 + 0.004, 6);
		// (as many as the wall has, or more: all of it, over the top)
		for (const n of [6, 9]) expect(span(of(n), 1)[1]).toBeGreaterThan(3.18);
		const p = of(3);
		expect(span(p, 0)[0]).toBeCloseTo(-0.332, 3);
		expect(span(p, 0)[1]).toBeCloseTo(6.532, 3);
		// (its one side's, and on round the end stacks to behind them; both sides': round to each other)
		expect(span(p, 2)[0]).toBeLessThan(-0.28);
		const behind = Array.from({ length: p.V.length / 11 }, (_, i) => i).filter((i) => (p.V[i * 11 + 2] as number) < -0.05);
		for (const i of behind) expect((p.V[i * 11] as number) < 0 || (p.V[i * 11] as number) > 6.2).toBe(true);
		expect(span(of(3, "both"), 2)[0]).toBeCloseTo(-0.332, 3);
	});

	it("hugs the tyres: on them at each stack, drawn in between, never through one", () => {
		const o = lay({ tyres: 6, protector: { side: "left", colour: "white", tyres: 3 } });
		const p = named(o.parts, "protector");
		const outs = new Map<string, number>();
		for (let i = 0; i < p.V.length; i += 11) {
			const x = p.V[i] as number;
			if (x < 0 || x > 6.2 || Math.abs((p.V[i + 1] as number) - 2.6) > 1e-6) continue;
			outs.set(x.toFixed(3), Math.max(outs.get(x.toFixed(3)) ?? 0, p.V[i + 2] as number));
		}
		expect(Math.max(...outs.values())).toBeCloseTo(0.332, 3);
		expect(Math.min(...outs.values())).toBeCloseTo(0.308, 3);
		for (const [x, out] of outs) {
			const d = ((Number(x) + 0.31) % 0.62) - 0.31;
			if (Math.abs(d) < 0.312) expect(out).toBeGreaterThan(Math.sqrt(0.312 ** 2 - d ** 2));
		}
	});

	it("has its colour’s material, its picture in the editor’s own model", () => {
		for (const [colour, material] of [
			["white", "ProtectorWhite"],
			["black", "ProtectorBlack"],
			["yellow", "ProtectorYellow"],
			["blue", "ProtectorBlue"],
		] as const) {
			const p = named(lay({ protector: { side: "left", colour } }).parts, "protector");
			expect(p.material).toBe(material);
			const m = p.from?.materials.find((x) => x.name === material);
			expect(m?.own).toBe(true);
			expect(p.from?.textures.some((t) => t.name === m?.textures[0]?.name && t.data.length > 100)).toBe(true);
		}
	});
});

describe("a loose tyre", () => {
	let tyre: CatalogueModel;
	let parts: TemplatePart[];
	beforeAll(async () => {
		tyre = (await catalogue(src)).tyre as CatalogueModel;
		parts = await loadTemplate(src, tyre);
	});
	it("is a tyre and the solid it is hit as, its faces out", () => {
		const hull = named(parts, "hull");
		for (const c of [0, 1, 2]) expect((span(named(parts, "tyre"), c)[1] - span(hull, c)[1]) ** 2).toBeLessThan(0.001);
		for (const p of parts)
			for (let f = 0; f < p.F.length; f += 3) {
				const [a, b, c] = [p.F[f], p.F[f + 1], p.F[f + 2]].map((i) => Array.from(p.V.slice((i as number) * 11, (i as number) * 11 + 11))) as [
					number[],
					number[],
					number[],
				];
				const d = (q: number[], r: number[], k: number) => (q[k] as number) - (r[k] as number);
				const [u, v] = [[0, 1, 2].map((k) => d(b, a, k)), [0, 1, 2].map((k) => d(c, a, k))] as [[number, number, number], [number, number, number]];
				const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
				expect(n.reduce((s, x, k) => s + x * (a[3 + k] as number), 0)).toBeGreaterThan(0);
			}
	});
	it("is a physics object of each layout, one on another each by itself", () => {
		const o = { name: "TYRE_0", model: "tyre", curve: [{ p: [5, 6] as [number, number] }], collision: "dynamic", tyres: 3 };
		const doc = layoutPlaces(
			{ layouts: { a: {}, b: {} }, objects: [o] },
			() => 2,
			() => true,
			null,
			0,
			() => 0.2,
		);
		expect(doc.layouts.b?.objects.map((p) => p.name)).toEqual(["TYRE_0", "TYRE_0_UP_1", "TYRE_0_UP_2"]);
		expect(doc.layouts.a?.objects.map((p) => p.y)).toEqual([2, 2.202, 2.404]);
		// (a model that is no stack: one, whatever it says)
		expect(
			layoutPlaces(
				{ layouts: { a: {} }, objects: [o] },
				() => 2,
				() => true,
			).layouts.a?.objects,
		).toHaveLength(1);
	});
	it("stands as high as it says where it is not knocked about", () => {
		const o = layObject({ ...wall(), model: "tyre", curve: [{ p: [0, 0] }], collision: "static", tyres: 2 }, tyre, parts, () => 2);
		expect(span(named(o.parts, "tyre"), 1)[1]).toBeCloseTo(2.396, 3);
	});
});

describe("what the objects’ file takes", () => {
	const clean = (extra: object) => {
		const doc = cleanObjects({ version: 3, layouts: {}, objects: [{ ...wall(), ...extra }], marks: [] }) as { objects: Record<string, unknown>[] };
		return doc.objects[0] as Record<string, unknown>;
	};
	it("keeps the tyres and the protector, a colour by default", () => {
		const o = clean({ tyres: 5, protector: { side: "left" } });
		expect(Number(o.tyres)).toBe(5);
		expect(o.protector).toEqual({ side: "left", colour: "white" });
		expect(JSON.stringify(clean({ tyres: 6, protector: { side: "right", colour: "black", tyres: 3 } }).protector)).toBe(
			'{"side":"right","colour":"black","tyres":3}',
		);
	});
	it("has neither where none is said", () => {
		const o = clean({});
		expect("tyres" in o).toBe(false);
		expect("protector" in o).toBe(false);
	});
	it("refuses what is neither", () => {
		for (const bad of [
			{ tyres: 0 },
			{ tyres: 11 },
			{ tyres: 2.5 },
			{ tyres: "3" },
			{ protector: true },
			{ protector: { side: "top" } },
			{ protector: { side: "left", tyres: 0 } },
		])
			expect(() => clean(bad)).toThrow(ObjectsError);
		expect(() => clean({ protector: { side: "left", colour: "pink" } })).toThrow(/colour/);
	});
});
