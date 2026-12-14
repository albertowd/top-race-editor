// @vitest-environment node
// A paved area's mesh (trackbuild.ts's areaMesh): its shape whole, cut in cells small enough that the area lies on the ground as the ground lies (laid at each
// of its points), not flat between its corners.
import { describe, expect, it } from "vitest";
import { AREA_CELL, areaMesh } from "./trackbuild";

/** the mesh's triangles: their area (each facing up: positive) and their longest edge */
function measure(m: { P: Float64Array; F: Int32Array }) {
	let area = 0;
	let longest = 0;
	let down = 0;
	for (let f = 0; f < m.F.length; f += 3) {
		const [a, b, c] = [m.F[f] as number, m.F[f + 1] as number, m.F[f + 2] as number].map((i) => [m.P[i * 3] as number, m.P[i * 3 + 2] as number]);
		const [ax, az] = a as number[];
		const [bx, bz] = b as number[];
		const [cx, cz] = c as number[];
		// (facing up, as areaMesh turns them: (b - a) x (c - a) its y over 0)
		const y = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
		if (y < 0) down++;
		area += Math.abs(y) / 2;
		for (const [p, q] of [
			[a, b],
			[b, c],
			[c, a],
		] as number[][][])
			longest = Math.max(longest, Math.hypot((p as number[])[0] - (q as number[])[0], (p as number[])[1] - (q as number[])[1]));
	}
	return { area, longest, down };
}

describe("a paved area's mesh", () => {
	it("keeps its whole shape, its points no farther apart than a cell", () => {
		// (Farroupilha's paddock, as drawn: a large L, concave)
		const ring: [number, number][] = [
			[-136.136, -9.385],
			[-128.033, 92.73],
			[-159.049, 93.623],
			[-163.476, -27.465],
			[-122.401, -25.25],
			[-57.608, -24.878],
			[-29.184, -8.777],
		];
		let shoelace = 0;
		ring.forEach(([x, z], i) => {
			const [u, v] = ring[(i + 1) % ring.length] as [number, number];
			shoelace += x * v - u * z;
		});
		const m = areaMesh(ring, 4);
		expect(m).not.toBeNull();
		const got = measure(m as NonNullable<typeof m>);
		expect(got.area).toBeCloseTo(Math.abs(shoelace) / 2, 0);
		expect(got.longest).toBeLessThanOrEqual(AREA_CELL * Math.SQRT2 + 1e-6);
		expect(got.down).toBe(0);
	});

	it("is none where the shape has no area", () => {
		expect(
			areaMesh(
				[
					[0, 0],
					[1, 1],
				],
				4,
			),
		).toBeNull();
		expect(
			areaMesh(
				[
					[0, 0],
					[1, 1],
					[2, 2],
				],
				4,
			),
		).toBeNull();
	});
});
