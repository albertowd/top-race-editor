import { produce } from "immer";
import { describe, expect, it } from "vitest";
import type { LayoutObjects, RacingLine, TrackObjects } from "../domain/types";
import { cleanObjects, ObjectsError } from "../engine/objectsfile";
import { type PyJson, plain } from "../engine/pyjson";
import { ring } from "../test/fixtures";
import { cameraName, filmedLine, lengthOf, moveStretch, newCamera, STRETCH, stretches, stretchStart } from "./cameras";
import { addObject, countOf, moveObject, objectAt, positionOf, removeObject, sharing } from "./objects";

const layout = (cameras?: LayoutObjects["cameras"]): LayoutObjects => ({
	grid: [],
	pits: [],
	hotlap: null,
	timing: [],
	lines: { fast: ring() },
	...(cameras ? { cameras } : {}),
});

describe("TV cameras", () => {
	it("film a stretch each, from its start to the next one's, round the lap", () => {
		const cams = [
			{ x: 0, z: 0, height: 4, from: 200 },
			{ x: 0, z: 0, height: 4, from: 20 },
			{ x: 0, z: 0, height: 4, from: 100 },
		];
		expect(stretches(cams, 300)).toEqual([
			{ i: 1, from: 20, to: 100 },
			{ i: 2, from: 100, to: 200 },
			{ i: 0, from: 200, to: 320 },
		]);
		// (one: the whole lap; a start past the lap's end: round again)
		expect(stretches([{ x: 0, z: 0, height: 4, from: 350 }], 300)).toEqual([{ i: 0, from: 50, to: 350 }]);
	});

	it("start their stretch at the fast line's point nearest where they are put", () => {
		const lay = layout();
		const L = lengthOf(filmedLine(lay) as RacingLine);
		expect(L).toBeCloseTo(2 * Math.PI * 50, 0);
		const c = newCamera(lay, 70, 0);
		expect(c).toMatchObject({ name: "Camera 1", x: 70, z: 0, height: 4 });
		// (a quarter of the way round, at (50, 0))
		expect(c.from).toBeCloseTo(L / 4, 0);
		const at = stretchStart(lay, c) as [number, number];
		expect(at[0]).toBeCloseTo(50, 0);
		expect(at[1]).toBeCloseTo(0, 0);
		moveStretch(lay, c, 0, 60);
		expect(c.from).toBeCloseTo(L / 2, 0);
		// (no fast line: from its start; names not taken)
		expect(newCamera({ ...lay, lines: {} }, 1, 1).from).toBe(0);
		expect(cameraName([{ name: "Camera 1", x: 0, z: 0, height: 4, from: 0 }])).toBe("Camera 2");
	});

	it("are added, picked, moved and taken away as a layout's own", () => {
		let o: TrackObjects = { layouts: { a: layout(), b: layout() }, objects: [], marks: [] } as unknown as TrackObjects;
		o = produce(o, (d) => {
			expect(addObject(d, "a", "cameras", 70, 0, 0)).toEqual({ kind: "cameras", i: 0, j: -1 });
		});
		expect(countOf(o, "a", "cameras")).toBe(1);
		expect(countOf(o, "b", "cameras")).toBe(0);
		expect(objectAt(o, "a", 70.5, 0, 0.5, ["cameras"])).toEqual({ kind: "cameras", i: 0, j: -1 });
		// (its stretch's start, picked with it, dragged along the line)
		const start = { kind: "cameras" as const, i: 0, j: STRETCH };
		expect(objectAt(o, "a", 50, 0.2, 0.5, ["cameras"], { picked: { kind: "cameras", i: 0, j: -1 } })).toEqual(start);
		const L = lengthOf(ring());
		o = produce(o, (d) => {
			moveObject(d, "a", start, -50, 50);
		});
		expect(o.layouts.a?.cameras?.[0]?.from).toBeCloseTo(L / 2, 0);
		expect(o.layouts.a?.cameras?.[0]).toMatchObject({ x: 70, z: 0 });
		const p = positionOf(o, "a", start) as { x: number; z: number };
		expect(p.x).toBeCloseTo(0, 0);
		expect(p.z).toBeCloseTo(50, 0);
		o = produce(o, (d) => {
			moveObject(d, "a", { kind: "cameras", i: 0, j: -1 }, 1, 2);
		});
		expect(o.layouts.a?.cameras?.[0]).toMatchObject({ x: 71, z: 2 });
		// (b's set no longer a's)
		expect(sharing(o, "a", "cameras")).toEqual([]);
		o = produce(o, (d) => {
			expect(removeObject(d, "a", { kind: "cameras", i: 0, j: -1 })).toBe(true);
		});
		expect("cameras" in (o.layouts.a as object)).toBe(false);
		expect(sharing(o, "a", "cameras")).toEqual(["b"]);
	});

	it("are written checked and rounded, and kept", () => {
		const base = { version: 3, objects: [], marks: [] };
		const lay = { grid: [], pits: [], hotlap: null, timing: [] };
		const cam = { name: "Turn 1", x: 1.23456, z: 2, height: 4, from: 10.00049, fov: [40, 12], locked: true };
		const out = plain(cleanObjects({ ...base, layouts: { a: { ...lay, cameras: [cam] } } }) as PyJson) as unknown as { layouts: { a: LayoutObjects } };
		expect(out.layouts.a.cameras).toEqual([{ name: "Turn 1", x: 1.235, z: 2, height: 4, from: 10, fov: [12, 40], locked: true }]);
		const none = cleanObjects({ ...base, layouts: { a: { ...lay, cameras: [] } } }) as { layouts: { a: object } };
		expect("cameras" in none.layouts.a).toBe(false);
		expect(() => cleanObjects({ ...base, layouts: { a: { ...lay, cameras: [{ x: 0, z: 0, height: 4, from: -1 }] } } })).toThrow(ObjectsError);
		expect(() => cleanObjects({ ...base, layouts: { a: { ...lay, cameras: [{ x: 0, z: 0, height: 4, from: 0, fov: [0, 10] }] } } })).toThrow(ObjectsError);
	});
});
