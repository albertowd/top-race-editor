// @vitest-environment node
import { describe, expect, it } from "vitest";
import { Bvh } from "./bvh";

/** a wall of many small triangles across x from -10 to 10, y 0 to 4, at z 5 */
function wall(): number[] {
	const T: number[] = [];
	for (let x = -10; x < 10; x++) for (let y = 0; y < 4; y++) T.push(x, y, 5, x + 1, y, 5, x, y + 1, 5, x + 1, y, 5, x + 1, y + 1, 5, x, y + 1, 5);
	return T;
}

describe("a BVH", () => {
	it("tells whether a ray hits before a distance", () => {
		const b = new Bvh(wall());
		expect(b.triangles).toBe(160);
		expect(b.hits([0, 2, 0], [0, 0, 1], 10)).toBe(true);
		expect(b.hits([0, 2, 0], [0, 0, 1], 4.9)).toBe(false);
		expect(b.hits([0, 2, 0], [0, 0, -1], 100)).toBe(false);
		// (over it, past its top)
		const d = [0, 3, 5].map((v) => v / Math.hypot(3, 5));
		expect(b.hits([0, 2, 0], d, 100)).toBe(false);
		expect(b.hits([15, 2, 0], [0, 0, 1], 100)).toBe(false);
	});

	it("tells whether a triangle is within a distance of a point", () => {
		const b = new Bvh(wall());
		expect(b.near([0, 2, 4.5], 1)).toBe(true);
		expect(b.near([0, 2, 3.5], 1)).toBe(false);
		// (past its corner: to the corner itself)
		expect(b.near([10.6, 4.6, 5], 1)).toBe(true);
		expect(b.near([11, 5, 5], 1)).toBe(false);
		expect(new Bvh([]).hits([0, 0, 0], [0, 0, 1], 10)).toBe(false);
		// (a ray of no number: no hit, at once)
		expect(b.hits([Number.NaN, 2, 0], [0, 0, 1], 100)).toBe(false);
		expect(b.hits([0, 2, 0], [0, Number.NaN, 1], 100)).toBe(false);
	});
});
