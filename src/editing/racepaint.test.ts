// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { PaintMark, TrackObjects } from "../domain/types";
import { someObjects } from "../test/fixtures";
import { countOf, isRacePaint, markIndices, objectAt, reorderObject } from "./objects";

const mark = (name: string, x: number): PaintMark => ({
	name,
	width: 0.1,
	colour: "white",
	style: "solid",
	curve: [
		{ p: [x, 0], in: [0, 0], out: [0, 0] },
		{ p: [x, 4], in: [0, 0], out: [0, 0] },
	],
});

function track(): TrackObjects {
	return {
		...someObjects(),
		marks: [mark("MARK_1", 0), mark("MARK_GRID_1", 10), mark("MARK_PIT_FLOOR_1", 20), mark("MARK_PIT_3", 30), mark("MARK_START_1", 40), mark("MARK_2", 50)],
	};
}

describe("the race's paint", () => {
	it("is the grid's and pit boxes' boxes and numbers and the start lines, by their names", () => {
		expect(["MARK_GRID_1", "MARK_GRID_NO_4", "MARK_GRID_PLATE_2", "MARK_PIT_12", "MARK_PIT_NO_3", "MARK_START_1"].every((name) => isRacePaint({ name }))).toBe(
			true,
		);
		expect(["MARK_1", "MARK_PIT_FLOOR_1", "MARK_PIT_LANE_WHITE_1", "MARK_LINE_GRID_ACROSS", "MARK_LANE_2"].some((name) => isRacePaint({ name }))).toBe(false);
	});

	it("is counted, listed and picked apart from the other paint marks, in the same list", () => {
		const o = track();
		expect(markIndices(o, "marks")).toEqual([0, 2, 5]);
		expect(markIndices(o, "racepaint")).toEqual([1, 3, 4]);
		expect(countOf(o, "vp_a", "marks")).toBe(3);
		expect(countOf(o, "vp_a", "racepaint")).toBe(3);
		// (on the grid's box: only the race's paint picks it)
		expect(objectAt(o, "vp_a", 10, 2, 0.5, ["marks"])).toBeNull();
		expect(objectAt(o, "vp_a", 10, 2, 0.5, ["racepaint"])).toMatchObject({ kind: "racepaint", i: 1 });
		expect(objectAt(o, "vp_a", 20, 2, 0.5, ["racepaint"])).toBeNull();
		expect(objectAt(o, "vp_a", 20, 2, 0.5, ["marks"])).toMatchObject({ kind: "marks", i: 2 });
	});

	it("is put in order among its own", () => {
		const o = track();
		expect(reorderObject(o, "vp_a", { kind: "racepaint", i: 1, j: -1 }, 1)).toMatchObject({ i: 3 });
		expect(o.marks.map((m) => m.name)).toEqual(["MARK_1", "MARK_PIT_3", "MARK_PIT_FLOOR_1", "MARK_GRID_1", "MARK_START_1", "MARK_2"]);
		expect(reorderObject(o, "vp_a", { kind: "marks", i: 5, j: -1 }, 1)).toBeNull();
	});
});
