import { describe, expect, it } from "vitest";
import { BLEND, curveDrop, farHeight, heightGrid, onGrid } from "./farland";
import { byPicture } from "./trackfloor";

/** A heights file's doc over a square, step apart, its heights h(x, z) plus offset; the points within skip of the middle left out. */
function file(half: number, step: number, h: (x: number, z: number) => number, offset = 0, skip = -1) {
	const rows: number[][] = [];
	for (let z = -half; z <= half + 1e-9; z += step)
		for (let x = -half; x <= half + 1e-9; x += step) if (!(Math.abs(x) < skip && Math.abs(z) < skip)) rows.push([x, z, 0, 0, h(x, z) + offset, 1]);
	return {
		grid_m: step,
		area_x_z: [
			[-half, half],
			[-half, half],
		] as [[number, number], [number, number]],
		rows,
	};
}

describe("the far land's heights", () => {
	it("are a grid's, linear between its points, less the offset; none where a point round is missing", () => {
		const g = heightGrid(
			file(100, 10, (x, z) => x + 2 * z, 50, 30),
			50,
		);
		expect(onGrid(g, 45, -62)).toBeCloseTo(45 - 124, 9);
		expect(onGrid(g, 100, 100)).toBeCloseTo(300, 9);
		expect(onGrid(g, 0, 0)).toBeNaN();
		expect(onGrid(g, 101, 0)).toBeNaN();
	});

	it("are the finest grid's that has a point, the place's within its grid, blended in from its edge; the Earth's curve off", () => {
		const fine = heightGrid(
			file(1000, 10, () => 5),
			0,
		);
		const coarse = heightGrid(
			file(20000, 100, () => 40, 0, 900),
			0,
		);
		const near = () => 1;
		const h = farHeight(
			[coarse, fine],
			[
				[-600, 600],
				[-600, 600],
			],
			near,
		);
		// (inside the place's grid by more than BLEND: the place's)
		expect(h(0, 0)).toBeCloseTo(1, 9);
		expect(h(600 - BLEND - 1, 0)).toBeCloseTo(1 - curveDrop((600 - BLEND - 1) ** 2), 9);
		// (at its edge: the far heights' own, the fine grid's where it has them)
		expect(h(600, 0)).toBeCloseTo(5 - curveDrop(600 ** 2), 9);
		expect(h(700, 0)).toBeCloseTo(5 - curveDrop(700 ** 2), 9);
		// (half way in: between the two)
		const mid = h(600 - BLEND / 2, 0) + curveDrop((600 - BLEND / 2) ** 2);
		expect(mid).toBeGreaterThan(1);
		expect(mid).toBeLessThan(5);
		// (past the fine grid: the coarse one's, the Earth's curve some metres down 10 km off)
		expect(h(10000, 0)).toBeCloseTo(40 - curveDrop(1e8), 9);
		expect(curveDrop(1e8)).toBeGreaterThan(6);
		expect(curveDrop(1e8)).toBeLessThan(8);
		// (past every grid: the coarsest's at its edge)
		expect(h(30000, 0)).toBeCloseTo(40 - curveDrop(9e8), 9);
	});
});

describe("the far ground's pictures", () => {
	it("each has the faces all in it of the finest that has them, mapped over it", () => {
		// (two faces: one within 10 m of the middle, one reaching 50 m out)
		const P = Float64Array.from([0, 0, 0, 5, 1, 0, 0, 2, 5, 50, 3, 0]);
		const F = Int32Array.from([0, 1, 2, 1, 3, 2]);
		const [a, b] = byPicture({ P, F }, [
			{
				area: [
					[-10, 10],
					[-10, 10],
				],
			},
			{
				area: [
					[-100, 100],
					[-100, 100],
				],
			},
		]);
		expect(Array.from(a?.F ?? [])).toEqual([0, 1, 2]);
		expect(b?.F.length).toBe(3);
		expect(b?.P.length).toBe(9);
		// (the first point at the small picture's middle; x max on its left, z max at its top)
		expect(Array.from(a?.UV.subarray(0, 4) ?? [])).toEqual([0.5, 0.5, 0.25, 0.5]);
		expect(Array.from(b?.P.subarray(3, 6) ?? [])).toEqual([50, 3, 0]);
		expect(Array.from(b?.UV.subarray(2, 4) ?? [])).toEqual([0.25, 0.5]);
	});
});
