// @vitest-environment node
// A tyre wall of several colours and heights: one curve, each node saying what its stacks are from it on (their model, how many tyres high), laid as one
// object, each model's parts its own; and what the objects' file takes of it.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { COLLISION_OVER, isMixed, layObject, type OtherModels, otherModels, type PlacedObject, stackNodes, wallRuns, wallStacks } from "./laying";
import { cleanObjects, ObjectsError } from "./objectsfile";
import { type CatalogueModel, catalogue, loadTemplate, PROTECTOR, type TemplatePart } from "./templates";

const models = join(__dirname, "..", "..", "models");
const src = {
	read: async (p: string) => new Uint8Array(readFileSync(p)),
	exists: async (p: string) => existsSync(p),
	size: async (p: string) => statSync(p).size,
	editorModels: models,
};

let cat: Record<string, CatalogueModel>;
let meta: CatalogueModel;
let stack: TemplatePart[];
let sheet: TemplatePart[];
let others: OtherModels;
const partsOf = (model: string) => loadTemplate(src, cat[model] as CatalogueModel);
beforeAll(async () => {
	cat = await catalogue(src);
	meta = cat.tyre_stack as CatalogueModel;
	stack = await partsOf("tyre_stack");
	sheet = await loadTemplate(src, PROTECTOR);
	others = {
		tyre_stack_blue: { meta: cat.tyre_stack_blue as CatalogueModel, template: await partsOf("tyre_stack_blue") },
		tyre_stack_white: { meta: cat.tyre_stack_white as CatalogueModel, template: await partsOf("tyre_stack_white") },
	};
});

type Node = PlacedObject["curve"][number];
/** A wall 6.2 m along x in two pieces of 3.1 m, a stack each 0.62 m (eleven of them, the sixth at its middle node), on flat ground at 2 m. */
const wall = (second: Partial<Node> = {}, extra: Partial<PlacedObject> = {}, first: Partial<Node> = {}): PlacedObject => ({
	name: "TYRES_1",
	model: "tyre_stack",
	curve: [
		{ p: [0, 0], in: [0, 0], out: [1, 0], ...first },
		{ p: [3.1, 0], in: [-1, 0], out: [1, 0], ...second },
		{ p: [6.2, 0], in: [-1, 0], out: [0, 0] },
	],
	spacing: 0.62,
	rows: 1,
	collision: "wall",
	...extra,
});
const named = <P extends TemplatePart>(parts: P[], name: string) => parts.find((p) => p.part === name) as P;
const span = (p: TemplatePart, c: number) => {
	let lo = Infinity;
	let hi = -Infinity;
	for (let i = c; i < p.V.length; i += 11) {
		lo = Math.min(lo, p.V[i] as number);
		hi = Math.max(hi, p.V[i] as number);
	}
	return [lo, hi] as [number, number];
};
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

describe("the node a stack belongs to", () => {
	it("is the last one it stands at or past; an open wall’s last stack its last piece’s", () => {
		expect(stackNodes(wall())).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1]);
		expect(stackNodes(wall()).length).toBe(wallStacks(wall()).length);
	});
	it("goes round a ring to its last piece, back to its first node", () => {
		const ring: PlacedObject = {
			...wall(),
			closed: true,
			curve: [
				{ p: [0, 0], in: [0, 0], out: [0, 0] },
				{ p: [6.2, 0], in: [0, 0], out: [0, 0] },
				{ p: [6.2, 6.2], in: [0, 0], out: [0, 0] },
				{ p: [0, 6.2], in: [0, 0], out: [0, 0] },
			],
		};
		const of = stackNodes(ring);
		expect(of.length).toBe(40);
		expect(of).toEqual([0, 1, 2, 3].flatMap((n) => Array.from({ length: 10 }, () => n)));
	});
});

describe("a wall’s stacks by what they are", () => {
	it("are all its own where no node says", () => {
		expect(isMixed(wall())).toBe(false);
		expect(wallRuns(wall(), 11)).toEqual([{ model: "tyre_stack", stacks: range(0, 11) }]);
		expect(wallRuns(wall({}, { tyres: 5 }), 11)).toEqual([{ model: "tyre_stack", tyres: 5, stacks: range(0, 11) }]);
	});
	it("take a node’s model and tyres from it on, each alone, till the next that says", () => {
		const w = wall({ model: "tyre_stack_blue", tyres: 4 });
		expect(isMixed(w)).toBe(true);
		expect(wallRuns(w, 11)).toEqual([
			{ model: "tyre_stack", stacks: range(0, 5) },
			{ model: "tyre_stack_blue", tyres: 4, stacks: range(5, 11) },
		]);
		// (its tyres only: the colour before it kept; its colour only: the wall's height kept)
		expect(wallRuns(wall({ tyres: 2 }), 11)[1]).toEqual({ model: "tyre_stack", tyres: 2, stacks: range(5, 11) });
		expect(wallRuns(wall({ model: "tyre_stack_blue" }, { tyres: 5 }), 11)[1]).toEqual({ model: "tyre_stack_blue", tyres: 5, stacks: range(5, 11) });
		// (its first node's: the whole wall's, till the next)
		expect(wallRuns(wall({ model: "tyre_stack" }, {}, { model: "tyre_stack_white" }), 11).map((r) => [r.model, r.stacks.length])).toEqual([
			["tyre_stack_white", 5],
			["tyre_stack", 6],
		]);
	});
	it("are every row’s alike, and those alike one run though apart", () => {
		const w = wall({ model: "tyre_stack_blue" }, { rows: 2 });
		expect(wallRuns(w, 22)).toEqual([
			{ model: "tyre_stack", stacks: [...range(0, 5), ...range(11, 16)] },
			{ model: "tyre_stack_blue", stacks: [...range(5, 11), ...range(16, 22)] },
		]);
		const back: PlacedObject = { ...wall({ model: "tyre_stack_blue" }) };
		back.curve = [...back.curve, { p: [9.3, 0], in: [-1, 0], out: [0, 0] }];
		(back.curve[2] as Node).model = "tyre_stack";
		(back.curve[2] as Node).out = [1, 0];
		expect(wallRuns(back, 16).map((r) => [r.model, r.stacks])).toEqual([
			["tyre_stack", [...range(0, 5), ...range(10, 16)]],
			["tyre_stack_blue", range(5, 10)],
		]);
	});
	it("leave a model that is not known as the stacks before it", () => {
		expect(wallRuns(wall({ model: "nothing" }), 11, (m) => m !== "nothing")).toEqual([{ model: "tyre_stack", stacks: range(0, 11) }]);
	});
});

describe("a wall of several colours laid", () => {
	it("is one object: each model’s parts its own, where its stacks are", () => {
		const o = wall({ model: "tyre_stack_blue" });
		const laid = layObject(o, meta, stack, () => 2, undefined, others);
		expect(laid.parts.map((p) => p.part).sort()).toEqual(["fill", "fill_tyre_stack_blue", "tyres", "tyres_tyre_stack_blue"]);
		expect(laid.places.length).toBe(11);
		expect(laid.model).toBe("tyre_stack");
		const own = named(laid.parts, "tyres");
		const blue = named(laid.parts, "tyres_tyre_stack_blue");
		expect(own.V.length).toBe(named(stack, "tyres").V.length * 5);
		expect(blue.V.length).toBe(named(others.tyre_stack_blue?.template as TemplatePart[], "tyres").V.length * 6);
		expect(blue.material).not.toBe(own.material);
		expect(span(own, 0)[1]).toBeLessThan(2.48 + 0.35);
		expect(span(blue, 0)[0]).toBeGreaterThan(3.1 - 0.35);
		// (drawn near and far as their models are)
		expect(blue.lod).toEqual(cat.tyre_stack_blue?.lods?.tyres);
		expect(named(laid.parts, "fill_tyre_stack_blue").lod).toEqual(cat.tyre_stack_blue?.lods?.fill);
		// (every face of its own points)
		for (const p of laid.parts) expect(Math.max(...p.F)).toBe(p.V.length / 11 - 1);
		// (each as far into the ground as the one model's are)
		const plain = layObject(wall(), meta, stack, () => 2);
		expect(span(blue, 1)[0]).toBeCloseTo(span(named(plain.parts, "tyres"), 1)[0], 5);
		expect(laid.wall?.P.length).toBe(plain.wall?.P.length);
	});
	it("has each run as high as it says, and is hit as high as its highest", () => {
		const laid = layObject(wall({ tyres: 5 }), meta, stack, () => 2, undefined, others);
		expect(laid.parts.map((p) => p.part).sort()).toEqual(["fill", "tyres"]);
		const high = (meta.size[1] as number) + 2 * 0.2;
		expect(laid.size[1]).toBeCloseTo(high, 9);
		const tyres = named(laid.parts, "tyres");
		expect(span(tyres, 1)[1]).toBeCloseTo(2 - 0.03 + high, 2);
		let top = -Infinity;
		const P = laid.wall?.P as Float64Array;
		for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i] as number);
		expect(top).toBeCloseTo(2 + high + COLLISION_OVER, 9);
		// (the stacks before the node: as the wall's own, three high)
		let low = -Infinity;
		for (let i = 0; i < tyres.V.length; i += 11) if ((tyres.V[i] as number) < 2.7) low = Math.max(low, tyres.V[i + 1] as number);
		expect(low).toBeCloseTo(2 - 0.03 + (meta.size[1] as number), 2);
	});
	it("is laid as before where its nodes say nothing, or name a model it was not given", () => {
		const plain = layObject(wall(), meta, stack, () => 2);
		const same = layObject(wall({ model: "tyre_stack_blue" }), meta, stack, () => 2);
		expect(same.parts.map((p) => p.part)).toEqual(plain.parts.map((p) => p.part));
		expect(Array.from(named(same.parts, "tyres").V)).toEqual(Array.from(named(plain.parts, "tyres").V));
		expect(same.size).toEqual(plain.size);
	});
	it("takes its protector over all of it where it is one height, along its foot as high as its lowest where it is not", () => {
		const protector = { side: "left", colour: "white" } as const;
		const top = (o: PlacedObject) => {
			const laid = layObject(o, meta, stack, () => 2, sheet, others);
			return span(named(laid.parts, "protector"), 1)[1];
		};
		expect(top(wall({ model: "tyre_stack_blue" }, { protector }))).toBeCloseTo(top(wall({}, { protector })), 9);
		expect(top(wall({ tyres: 5 }, { protector }))).toBeCloseTo(2 + 3 * 0.2 + 0.004, 6);
		expect(top(wall({ tyres: 5 }, { protector: { ...protector, tyres: 2 } }))).toBeCloseTo(2 + 2 * 0.2 + 0.004, 6);
		expect(top(wall({ tyres: 2 }, { protector, tyres: 5 }))).toBeCloseTo(2 + 2 * 0.2 + 0.004, 6);
	});
});

describe("the other models a wall names", () => {
	it("are those of its own kind the catalogue has, each read once; none for a wall of one", async () => {
		expect(await otherModels(wall(), cat, partsOf)).toEqual({});
		let read = 0;
		const counted = (m: string) => {
			read++;
			return partsOf(m);
		};
		const w = wall({ model: "tyre_stack_blue" }, {}, { model: "tyre_stack_blue" });
		(w.curve[2] as Node).model = "cone";
		const got = await otherModels({ ...w, curve: [...w.curve, { p: [9, 0], model: "nothing" }, { p: [12, 0], model: "tyre_stack" }] }, cat, counted);
		expect(Object.keys(got)).toEqual(["tyre_stack_blue"]);
		expect(read).toBe(1);
	});
});

describe("what the objects’ file takes of a wall’s nodes", () => {
	const clean = (curve: unknown[], extra: object = {}) => {
		const doc = cleanObjects({ version: 3, layouts: {}, objects: [{ ...wall(), curve, ...extra }], marks: [] }) as { objects: { curve: object[] }[] };
		return doc.objects[0]?.curve as Record<string, unknown>[];
	};
	it("keeps a node’s model and tyres, after its handles", () => {
		const curve = clean([{ p: [0, 0] }, { p: [3.1, 0], model: "tyre_stack_blue", tyres: 4, corner: true }, { p: [6.2, 0], tyres: 2 }]);
		expect("model" in (curve[0] as object) || "tyres" in (curve[0] as object)).toBe(false);
		expect(Object.keys(curve[1] as object)).toEqual(["p", "in", "out", "corner", "model", "tyres"]);
		expect(curve[1]?.model).toBe("tyre_stack_blue");
		expect(Number(curve[1]?.tyres)).toBe(4);
		expect(Number(curve[2]?.tyres)).toBe(2);
	});
	it("refuses what is neither", () => {
		for (const bad of [{ model: 3 }, { model: "" }, { tyres: 0 }, { tyres: 11 }, { tyres: 2.5 }, { tyres: "3" }])
			expect(() => clean([{ p: [0, 0] }, { p: [3.1, 0], ...bad }])).toThrow(ObjectsError);
	});
	it("has neither on one alone", () => {
		const curve = clean([{ p: [0, 0], model: "tyre_stack_blue", tyres: 4 }], { heading: 0, collision: "static" });
		expect(Object.keys(curve[0] as object)).toEqual(["p", "in", "out"]);
	});
});
