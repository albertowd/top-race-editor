// What is bent along a curve (a grandstand, a wall, a fence): its front the side the map shows it on and the build lays it on, a node added to one that bends
// and to no building that does not.
import { describe, expect, it } from "vitest";
import { MODELS } from "../domain/models";
import type { TrackObjects } from "../domain/types";
import { layObject, type PlacedObject } from "../engine/laying";
import type { TemplatePart } from "../engine/templates";
import { addObject, laidAlong } from "./objects";
import { addObjectNode, strandOf } from "./strands";

const empty = (): TrackObjects => ({ layouts: {}, objects: [], marks: [] }) as unknown as TrackObjects;

/** A panel 3 m along x, 1 m deep: one face at its front (z 0.5), one at its back. */
const panel: TemplatePart[] = [
	{
		part: "p",
		material: "m",
		V: Float64Array.from(
			[
				[-1.5, 0, 0.5],
				[1.5, 0, 0.5],
				[1.5, 1, 0.5],
				[-1.5, 0, -0.5],
			].flatMap((p) => [...p, 0, 0, 1, 0, 0, 1, 0, 0]),
		),
		F: Int32Array.from([0, 1, 2]),
	},
];

describe("what is bent along a curve", () => {
	it("has its front to the right going along it, on the ground", () => {
		// (going north, +z: x grows to the west, so the right hand is -x)
		const o: PlacedObject = { name: "A", model: "x", curve: [{ p: [0, 0] }, { p: [0, 9] }], fit: "bend", collision: "wall" };
		const laid = layObject(o, { size: [3, 1, 1] }, panel, () => 7);
		const V = laid.parts[0]?.V as Float64Array;
		const front = [0, 1, 2].map((i) => V[i * 11] as number);
		for (const x of front) expect(x).toBeCloseTo(-0.5, 6);
		expect(V[3 * 11]).toBeCloseTo(0.5, 6);
		// (its normals face that way too)
		expect(V[3]).toBeCloseTo(-1, 6);
		expect(V[1]).toBeCloseTo(7, 6);
	});

	it("stands level on the ground at its front, where its model says so (a grandstand cut into a bank)", () => {
		const o: PlacedObject = { name: "A", model: "x", curve: [{ p: [0, 0] }, { p: [0, 9] }], fit: "bend", collision: "wall" };
		// (a bank rising to the back, which is at +x)
		const bank = (x: number) => (x > 0 ? 3 : 1);
		const ys = (footing?: "front") => {
			const V = layObject(o, { size: [3, 1, 1], footing }, panel, bank).parts[0]?.V as Float64Array;
			return [0, 1, 2, 3].map((i) => V[i * 11 + 1]);
		};
		expect(ys()).toEqual([1, 1, 2, 3]);
		expect(ys("front")).toEqual([1, 1, 2, 1]);
	});

	it("is longer than it is deep, every model that bends (the build turns it along its curve)", () => {
		const bends = MODELS.filter((m) => m.fits?.[0] === "bend");
		expect(bends.map((m) => m.id)).toContain("grandstand_steps");
		for (const m of bends) expect((m.size[0] as number) > (m.size[2] as number), m.id).toBe(true);
	});

	it("may be a building whose model bends, and no other", () => {
		expect(laidAlong("grandstand_steps")).toBe(true);
		expect(laidAlong("fence_bent")).toBe(true);
		expect(laidAlong("tyre_stack")).toBe(true);
		expect(laidAlong("race_tower")).toBe(false);
		const o = empty();
		addObject(o, "a", "sheds", 0, 0, 0, { model: "grandstand_steps" });
		addObject(o, "a", "sheds", 50, 0, 0, { model: "race_tower" });
		const picked = (i: number) => strandOf({ obj: { kind: "sheds", i, j: -1 }, sel: { r: -1 }, focus: "buildings", objects: o });
		expect(picked(0)).toEqual({ of: "object", kind: "sheds", i: 0 });
		expect(picked(1)).toBeNull();
		expect(addObjectNode(o, "a", "sheds", 1, 60, 0, 0.5)).toBeNull();
		expect(addObjectNode(o, "a", "sheds", 0, 12, 0, 0.5)).toMatchObject({ kind: "sheds", i: 0 });
		expect(o.objects[0]).toMatchObject({ fit: "bend", rows: 1, closed: false });
		expect(o.objects[0]?.curve).toHaveLength(2);
		expect(o.objects[0]?.heading).toBeUndefined();
	});
});
