// @vitest-environment node
import { describe, expect, it } from "vitest";
import { choose, corners, runsOf } from "./cameraplace";

type V3 = [number, number, number];

/** A lap of a stadium: two straights of len metres, two half circles of radius r, a point every metre. */
function stadium(len = 100, r = 30): V3[] {
	const p: V3[] = [];
	for (let s = 0; s < len; s++) p.push([s, 0, 0]);
	for (let a = 0; a < Math.PI * r; a++) p.push([len + r * Math.sin(a / r), 0, r - r * Math.cos(a / r)]);
	for (let s = 0; s < len; s++) p.push([len - s, 0, 2 * r]);
	for (let a = 0; a < Math.PI * r; a++) p.push([-r * Math.sin(a / r), 0, r + r * Math.cos(a / r)]);
	return p;
}

const row = (...v: number[]) => Float64Array.from(v);

describe("corners", () => {
	it("finds a stadium's two bends, each turning half round the same way", () => {
		const c = corners(stadium());
		expect(c).toHaveLength(2);
		for (const [a, b, ang] of c) {
			expect(b).toBeGreaterThan(a);
			expect(Math.abs(ang)).toBeGreaterThan(150);
			expect(Math.sign(ang)).toBe(Math.sign(c[0]?.[2] as number));
		}
		// (the first bend after the first straight)
		expect(c[0]?.[0]).toBeGreaterThan(80);
		expect(c[0]?.[1]).toBeLessThan(220);
	});
});

describe("choose", () => {
	it("keeps to the cheapest camera, cutting only where it pays more than a cut", () => {
		// (camera 0 sees the first half best, 1 the second; 2 never)
		const N = 40;
		const cost = [
			Float64Array.from({ length: N }, (_, i) => (i < 20 ? 0 : 1)),
			Float64Array.from({ length: N }, (_, i) => (i < 20 ? 1 : 0)),
			Float64Array.from({ length: N }, () => Infinity),
		];
		const path = choose(cost, N);
		expect(path.slice(0, 20).every((c) => c === 0)).toBe(true);
		expect(path.slice(20).every((c) => c === 1)).toBe(true);
	});

	it("does not cut for a gain smaller than a cut", () => {
		// (camera 1 a little better for three samples: not worth two cuts)
		const cost = [row(0, 0, 0, 0.5, 0.5, 0.5, 0, 0), row(1, 1, 1, 0, 0, 0, 1, 1)];
		expect(choose(cost, 8)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
	});

	it("takes a camera that sees where the others are blind", () => {
		const cost = [row(0, 0, Infinity, 0, 0), row(5, 5, 5, 5, 5)];
		expect(choose(cost, 5)[2]).toBe(1);
	});
});

describe("runsOf", () => {
	it("gives a short run to the neighbour that sees it cheapest", () => {
		const N = 40;
		const path = Array.from({ length: N }, (_, i) => (i < 18 ? 0 : i < 22 ? 2 : 1));
		const cost = [Float64Array.from({ length: N }, () => 1), Float64Array.from({ length: N }, () => 0.5), Float64Array.from({ length: N }, () => 0)];
		expect(runsOf(path, cost)).toEqual([
			[0, 0, 18],
			[1, 18, 40],
		]);
	});

	it("keeps a short run no neighbour sees", () => {
		const N = 40;
		const path = Array.from({ length: N }, (_, i) => (i < 18 ? 0 : i < 22 ? 2 : 1));
		const blind = Float64Array.from({ length: N }, (_, i) => (i >= 18 && i < 22 ? Infinity : 0));
		expect(runsOf(path, [blind, blind, Float64Array.from({ length: N }, () => 0)])).toHaveLength(3);
	});
});
