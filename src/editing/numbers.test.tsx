import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { LiningPanel } from "../components/LiningPanel";
import type { PaintMark, Vec2 } from "../domain/types";
import { markPaint } from "../engine/paint";
import { EditorProvider } from "../store/EditorContext";
import { loadedEditor } from "../test/fixtures";
import { numberStrokes, numberWidth } from "./digits";
import { BOX_NUMBER, boxMarks, boxNumbers, LINE_UPS } from "./lineup";
import { markNumber, offMark, paintChains } from "./marks";

const box = { shape: "bracket", width: 1.7, length: 2.6, line: 0.1, colour: "white", number: BOX_NUMBER } as const;

/** A number's strokes as their box: its least and most of x and z. */
const bounds = (strokes: readonly { points: Vec2[] }[]) => {
	const P = strokes.flatMap((s) => s.points);
	return {
		x0: Math.min(...P.map((p) => p[0])),
		x1: Math.max(...P.map((p) => p[0])),
		z0: Math.min(...P.map((p) => p[1])),
		z1: Math.max(...P.map((p) => p[1])),
	};
};

describe("a number painted", () => {
	it("is as high and as wide as it says, its strokes' width with it, round its middle", () => {
		for (const n of [0, 90, 600]) {
			const b = bounds(numberStrokes(n, 0.6, 0.1, [10, 20], [1, 0], [0, 1]));
			expect(b.z1 - b.z0).toBeCloseTo(0.5, 9);
			// (a ring's strokes go round their middles, half their width in; open ends reach the outside)
			expect(b.x1 - b.x0).toBeGreaterThanOrEqual(numberWidth(n, 0.6) - 0.1 - 1e-9);
			expect(b.x1 - b.x0).toBeLessThanOrEqual(numberWidth(n, 0.6) + 1e-9);
			expect(Math.abs((b.x0 + b.x1) / 2 - 10)).toBeLessThan(0.03);
			expect((b.z0 + b.z1) / 2).toBeCloseTo(20, 9);
		}
	});

	it("has every digit", () => {
		for (let n = 0; n < 10; n++) expect(numberStrokes(n, 1, 0.1, [0, 0], [1, 0], [0, 1]).length).toBeGreaterThan(0);
	});

	it("is read looking the way the spot faces, its tens on the left", () => {
		// (a spot facing +z has its left at +x: the 7's bar far ahead, its foot near; the 1 of 17 on its left)
		const spots = Array.from({ length: 17 }, () => ({ x: 0, z: 0, heading: 0 }));
		const marks = boxNumbers(spots, box, "MARK_GRID_");
		const last = marks.at(-1) as PaintMark;
		expect(last).toMatchObject({ name: "MARK_GRID_NO_17", number: 17, size: 0.6, width: 0.1 });
		const s = markNumber(last);
		const [one, , seven] = s.map((k) => bounds([k]));
		expect(one?.x0).toBeGreaterThan(seven?.x1 ?? Infinity);
		const p = s[2]?.points ?? [];
		expect(p[0]?.[1]).toBeGreaterThan(p[2]?.[1] ?? Infinity);
		expect(p[0]?.[0]).toBeGreaterThan(p[1]?.[0] ?? Infinity);
		// (clear in front of the bracket's front line, by the gap)
		const all = bounds(s);
		expect(all.z0).toBeGreaterThan(1.3 + 0.05 + BOX_NUMBER.gap - 0.01);
		expect((all.x0 + all.x1) / 2).toBeCloseTo(0, 1);
	});

	it("turns with the spot", () => {
		const heading = 0.7;
		const [m] = boxNumbers([{ x: 5, z: -3, heading }], box, "X_");
		const b = bounds(markNumber(m as PaintMark));
		const ahead = 1.3 + 0.05 + 0.2 + 0.3;
		expect((b.x0 + b.x1) / 2).toBeCloseTo(5 + Math.sin(heading) * ahead, 0);
		expect((b.z0 + b.z1) / 2).toBeCloseTo(-3 + Math.cos(heading) * ahead, 0);
		expect(offMark(m as PaintMark, 5 + Math.sin(heading) * (ahead + 0.25), -3 + Math.cos(heading) * (ahead + 0.25))).toBe(0);
	});

	it("is only there where asked for", () => {
		expect(boxNumbers([{ x: 0, z: 0, heading: 0 }], { ...box, number: undefined }, "X_")).toEqual([]);
		expect(LINE_UPS.gridPaint.box?.number).toBeUndefined();
		expect(LINE_UPS.pitPaint.box?.number).toBeUndefined();
	});

	it("is joined to no other line, and is its mark's", () => {
		const spots = [{ x: 0, z: 0, heading: 0 }];
		const marks = [...boxMarks(spots, box, "B_"), ...boxNumbers(spots, box, "B_")];
		const chains = paintChains(marks);
		expect(chains.filter((c) => !c.number)).toHaveLength(1);
		expect(chains.filter((c) => c.number).every((c) => c.marks[0] === 1 && !c.cuts)).toBe(true);
	});

	it("is built: a digit no mesh of its own, all of a square's numbers one, where there is floor", async () => {
		const spots = Array.from({ length: 12 }, (_, i) => ({ x: 4 + (i % 2) * 3, z: 2 + i * 3, heading: 0 }));
		const marks = [...boxMarks(spots, box, "MARK_PIT_"), ...boxNumbers(spots, box, "MARK_PIT_")];
		const made = await markPaint(
			marks,
			() => true,
			() => 1,
		);
		expect(made).toHaveLength(12 + 1);
		expect(new Set(made.map((m) => m.name)).size).toBe(made.length);
		const numbers = made.at(-1);
		expect(numbers?.name).toBe("MARK_PIT_NO_1");
		expect(numbers?.F.length).toBeGreaterThan(0);
		// (every face up, as wide as painted: the 1's area: no more than its strokes')
		const none = await markPaint(
			marks,
			() => false,
			() => 1,
		);
		expect(none).toEqual([]);
	});
});

describe("numbering the layout's boxes", () => {
	it("paints them with their boxes, or alone in front of those there; again, in their place; off, they go", async () => {
		const { ed } = await loadedEditor();
		ed.setLining("grid", { count: 6, rows: 2, spacing: 5, across: 2, stagger: false });
		ed.set({ lining: { ...ed.get().lining, lines: { ...ed.get().lining.lines, grid: { a: [80, 0], b: [20, 0] } } } });
		ed.placeLining();
		ed.setLining("gridPaint");
		ed.paintRoundSpots();
		const of = (numbered: boolean) => (ed.get().objects?.marks ?? []).filter((m) => m.name.startsWith("MARK_GRID_") && (m.number !== undefined) === numbered);
		const boxes = of(false).map((m) => m.name);
		expect(boxes).toHaveLength(6);
		expect(of(true)).toHaveLength(0);
		ed.setLining("gridPaint", { box: { ...box } });
		ed.paintRoundSpots(true);
		expect(of(true).map((m) => m.number)).toEqual([1, 2, 3, 4, 5, 6]);
		expect(of(false).map((m) => m.name)).toEqual(boxes);
		ed.paintRoundSpots(true);
		expect(of(true)).toHaveLength(6);
		ed.paintRoundSpots();
		expect(of(true)).toHaveLength(6);
		expect(of(false)).toHaveLength(6);
		ed.setLining("gridPaint", { box: { ...box, number: undefined } });
		ed.paintRoundSpots();
		expect(of(true)).toHaveLength(0);
		expect(of(false)).toHaveLength(6);
	});

	it("is a tick in the grid paint's lay out, off till ticked", async () => {
		const { ed } = await loadedEditor();

		ed.setLining("gridPaint");
		render(
			<EditorProvider editor={ed}>
				<LiningPanel />
			</EditorProvider>,
		);
		const tick = screen.getByRole("checkbox", { name: "Number each" });
		expect(tick).not.toBeChecked();
		await userEvent.click(tick);
		expect(ed.get().lining.plans.gridPaint.box?.number).toEqual(BOX_NUMBER);
		expect(screen.getByRole("button", { name: /^Only Number/ })).toBeTruthy();
		await userEvent.click(tick);
		expect(ed.get().lining.plans.gridPaint.box?.number).toBeUndefined();
	});
});
