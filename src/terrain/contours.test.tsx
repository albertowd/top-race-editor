import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { EditorProvider } from "../store/EditorContext";
import { loadedEditor } from "../test/fixtures";
import { fakeTerrainEngine } from "../test/terrain";
import { contourStep, contours, rangeOf } from "./contours";
import { changeLabel, changeShown, TerrainRenderCache } from "./render";
import { createTerrain } from "./store";
import { TerrainProvider } from "./TerrainContext";
import { TerrainPanel } from "./TerrainPanel";
import type { Raster } from "./types";

const raster = (nx: number, nz: number, cell: number, y: (x: number, z: number) => number): Raster => ({
	x0: 0,
	z0: 0,
	cell,
	nx,
	nz,
	v: Float32Array.from({ length: nx * nz }, (_, i) => y((i % nx) * cell, Math.floor(i / nx) * cell)),
});
const EVERYWHERE = { xmin: -1e3, zmin: -1e3, xmax: 1e3, zmax: 1e3 };

describe("a change's contour lines", () => {
	it("lie where the change is as high as they say, none at 0", () => {
		const r = raster(11, 5, 0.5, (x) => x / 10);
		const lines = contours(r, 0.1, EVERYWHERE);
		expect([...lines.keys()].sort((a, b) => a - b)).not.toContain(0);
		for (const [k, pieces] of lines) for (let i = 0; i < pieces.length; i += 2) expect(pieces[i]).toBeCloseTo(k, 4);
		expect([...lines.keys()]).toEqual(expect.arrayContaining([1, 2, 3, 4]));
	});

	it("go round a hill, closed: each piece's end is another's", () => {
		const r = raster(41, 41, 0.25, (x, z) => Math.max(0, 0.4 - Math.hypot(x - 5, z - 5) / 10));
		for (const [k, pieces] of contours(r, 0.1, EVERYWHERE)) {
			const ends = new Map<string, number>();
			for (let i = 0; i < pieces.length; i += 2) {
				const key = `${pieces[i].toFixed(5)},${pieces[i + 1].toFixed(5)}`;
				ends.set(key, (ends.get(key) ?? 0) + 1);
				// (the cells are straight where the hill is round: next to its line)
				if (k < 4) expect(Math.abs(Math.hypot(pieces[i] - 5, pieces[i + 1] - 5) - (4 - k))).toBeLessThan(0.05);
			}
			for (const n of ends.values()) expect(n % 2).toBe(0);
		}
	});

	it("are below nothing where the ground is lowered, and only those of the box", () => {
		const r = raster(21, 21, 1, (x) => -x / 10);
		const all = contours(r, 0.5, EVERYWHERE);
		expect([...all.keys()].every((k) => k < 0)).toBe(true);
		const some = contours(r, 0.5, { xmin: 9, zmin: 9, xmax: 11, zmax: 11 });
		const points = (m: Map<number, number[]>) => [...m.values()].flat().length;
		expect(points(some)).toBeGreaterThan(0);
		expect(points(some)).toBeLessThan(points(all));
		expect(
			contours(
				raster(5, 5, 1, () => 0),
				0.1,
				EVERYWHERE,
			).size,
		).toBe(0);
	});

	it("are as far apart as shows the change in ten or fewer", () => {
		expect(contourStep(0.39)).toBe(0.05);
		expect(contourStep(0.05)).toBe(0.005);
		expect(contourStep(3)).toBe(0.5);
		expect(rangeOf([0.2, -0.1, 0.3])).toEqual({ lo: -0.1, hi: 0.3 });
		expect(changeLabel(0.35, 0.05)).toBe("+0.35");
		expect(changeLabel(-0.25, 0.25)).toBe("-0.25");
		expect(changeLabel(0.015, 0.005)).toBe("+0.015");
		expect(changeLabel(2, 1)).toBe("+2");
	});
});

describe("the change map", () => {
	async function painted() {
		const t = createTerrain(fakeTerrainEngine().api, { delay: 1 });
		await t.load();
		t.beginStroke([10, 10]);
		t.endStroke();
		await t.settle();
		return t;
	}

	it("is the brushed edit picked, at its own cell; the edits' lines with none picked where they are the layer shown; nothing when off", async () => {
		const t = await painted();
		const s = t.get();
		const e = s.doc?.edits.at(-1);
		const r = e?.type === "raster" ? s.rasters[e.file] : undefined;
		expect(r).toBeDefined();
		const picked = { ...s, pick: { kind: "edit" as const, i: (s.doc?.edits.length ?? 0) - 1 } };
		expect(changeShown(picked)).toEqual({ raster: r, own: true });
		expect(changeShown({ ...s, pick: null })).toBeNull();
		const change = { ...raster(3, 3, 2, () => 1), lo: 0, hi: 1 };
		expect(changeShown({ ...s, pick: null, grids: { change }, show: { ...s.show, layer: "change" } })).toEqual({ raster: change, own: false });
		expect(changeShown({ ...picked, show: { ...s.show, changeMap: false } })).toBeNull();
	});

	it("is kept while nothing changes, and made again as the brush paints", async () => {
		const t = await painted();
		t.set({ pick: { kind: "edit", i: (t.get().doc?.edits.length ?? 0) - 1 } });
		const cache = new TerrainRenderCache();
		const box = { xmin: 0, zmin: 0, xmax: 20, zmax: 20 };
		const a = cache.changeMap(t.get(), box, 10);
		expect(a?.lines.size).toBeGreaterThan(0);
		expect(cache.changeMap(t.get(), box, 10)).toBe(a);
		t.beginStroke([10, 10]);
		const b = cache.changeMap(t.get(), box, 10);
		expect(b).not.toBe(a);
		t.strokeTo([13, 10]);
		expect(cache.changeMap(t.get(), box, 10)).not.toBe(b);
		t.endStroke();
		expect(cache.changeMap(t.get(), { ...box, xmax: 15 }, 10)?.step).toBeGreaterThan(0);
	});

	it("is ticked off and its lines chosen in the panel", async () => {
		const { ed } = await loadedEditor();
		const t = createTerrain(fakeTerrainEngine().api, { delay: 1 });
		render(
			<EditorProvider editor={ed}>
				<TerrainProvider terrain={t}>
					<TerrainPanel />
				</TerrainProvider>
			</EditorProvider>,
		);
		await act(() => t.settle());
		const tick = await screen.findByRole("checkbox", { name: "Change map" });
		expect(tick).toBeChecked();
		await userEvent.selectOptions(screen.getByLabelText("The change map’s lines"), "0.05");
		expect(t.get().show.changeStep).toBe(0.05);
		await userEvent.click(tick);
		expect(t.get().show.changeMap).toBe(false);
	});
});
