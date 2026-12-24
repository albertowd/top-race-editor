// @vitest-environment node
import { describe, expect, it } from "vitest";
import { triangle } from "./fixture";
import { farGround } from "./trackfloor";

describe("what is paved on the far ground", () => {
	it("is cut out of it along its outline, on its heights, up to the window's edge and not inside it", async () => {
		const tri = await triangle();
		const height = (x: number, z: number) => x / 10 + z / 50;
		// (the merged floor's edge: a point every 10 m round a window of 100 m, and where the street leaves it)
		const at: [number, number][] = [];
		for (let i = -50; i < 50; i += 10) at.push([i, -50], [50, i], [-i, 50], [-50, -i]);
		at.push([50, -3], [50, 3]);
		const merged = { ground: { P: Float64Array.from(at.flatMap(([x, z]) => [x, height(x, z), z])), UV: new Float64Array(0), F: new Int32Array(0) } };
		const street: [number, number][] = [
			[0, -3],
			[120, -3],
			[120, 3],
			[0, 3],
		];
		const yard: [number, number][] = [
			[-150, 100],
			[-100, 100],
			[-100, 140],
			[-150, 140],
		];
		const area: [[number, number], [number, number]] = [
			[-300, 300],
			[-300, 300],
		];
		const g = farGround(merged, { x0: -50, z0: -50, x1: 50, z1: 50 }, area, height, tri, undefined, [street, yard]);
		const size = [0, 0, 0];
		for (let f = 0; f < g.on.length; f++) {
			const [a, b, c] = [g.F[f * 3] as number, g.F[f * 3 + 1] as number, g.F[f * 3 + 2] as number].map((v) => [g.P[v * 3] as number, g.P[v * 3 + 2] as number]);
			const [p, q, r] = [a, b, c] as [number, number][] as [[number, number], [number, number], [number, number]];
			const k = (g.on[f] as number) + 1;
			size[k] = (size[k] as number) + Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / 2;
		}
		expect(size[1]).toBeCloseTo(70 * 6, 3);
		expect(size[2]).toBeCloseTo(50 * 40, 3);
		expect(size[0]).toBeCloseTo(600 * 600 - 100 * 100 - 70 * 6 - 50 * 40, 3);
		for (let i = 0; i < g.P.length; i += 3) expect(g.P[i + 1]).toBeCloseTo(height(g.P[i] as number, g.P[i + 2] as number), 6);
	});
});
