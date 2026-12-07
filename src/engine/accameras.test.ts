// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { TvCamera } from "../domain/types";
import { ring } from "../test/fixtures";
import { acCamerasText, fovAt, zoomOf } from "./accameras";

/** an AI line round the ring, every 2 m from (0, -50), on the flat at y 1 */
function aiRing() {
	const n = Math.round((2 * Math.PI * 50) / 2);
	const points = new Float32Array(n * 3);
	const along = new Float32Array(n);
	for (let k = 0; k < n; k++) {
		const a = (k / n) * 2 * Math.PI;
		// (as the ring goes: from (0, -50) towards +x)
		points.set([50 * Math.sin(a), 1, -50 * Math.cos(a)], k * 3);
		along[k] = (k / n) * 2 * Math.PI * 50;
	}
	return { fast: ring(), points, along, y: () => 0 };
}

const sections = (text: string) =>
	text
		.split(/\n(?=\[CAMERA_)/)
		.slice(1)
		.map((s) => Object.fromEntries(s.split("\n").flatMap((l) => (l.includes("=") ? [l.split(/=(.*)/s).slice(0, 2)] : []))) as Record<string, string>);

describe("AC's cameras.ini", () => {
	it("cuts the lap from 0 to 1 between the cameras, a stretch over the start in two", () => {
		const L = 2 * Math.PI * 50;
		const cams: TvCamera[] = [
			{ name: "North", x: 0, z: 70, height: 5, from: L * 0.4 },
			{ name: "Start", x: 0, z: -70, height: 3, from: L * 0.9 },
		];
		const text = acCamerasText(cams, aiRing()) as string;
		expect(text).toMatch(/^\[HEADER\]\nVERSION=3\nCAMERA_COUNT=3\nSET_NAME=TV\n/);
		const s = sections(text);
		expect(s.map((c) => c.NAME)).toEqual(["Start", "North", "Start"]);
		expect(s.map((c) => Number(c.IN_POINT))).toEqual([0, expect.closeTo(0.4, 2), expect.closeTo(0.9, 2)]);
		expect(s.map((c) => Number(c.OUT_POINT))).toEqual([expect.closeTo(0.4, 2), expect.closeTo(0.9, 2), 1]);
		// (where it stands: over the ground, its height; looking at the nearest point of its stretch, from above)
		expect(s[1]?.POSITION).toBe("0.000, 5.000, 70.000");
		const f = String(s[1]?.FORWARD).split(", ").map(Number);
		expect(f[2]).toBeLessThan(-0.9);
		expect(f[1]).toBeLessThan(0);
		// (its zoom: the car about one size, the narrower with it far)
		expect(Number(s[1]?.MIN_FOV)).toBeLessThan(Number(s[1]?.MAX_FOV));
		expect(Number(s[1]?.MAX_FOV)).toBeCloseTo(Math.min(70, fovAt(Math.hypot(20, 5 - 1.45))), 0);
	});

	it("keeps a camera's own zoom, and has none to write with no cameras", () => {
		expect(zoomOf({ x: 0, z: 0, height: 4, from: 0, fov: [30, 10] }, 5, 50)).toEqual([10, 30]);
		const [lo, hi] = zoomOf({ x: 0, z: 0, height: 4, from: 0 }, 10, 100);
		expect(lo).toBeCloseTo(fovAt(100), 6);
		expect(hi).toBeCloseTo(fovAt(10), 6);
		expect(acCamerasText([], aiRing())).toBeNull();
		const one = sections(acCamerasText([{ x: 0, z: 0, height: 4, from: 30 }], aiRing()) as string);
		expect(one.map((c) => [c.NAME, c.IN_POINT, c.OUT_POINT])).toEqual([["Camera 1", "0.0000", "1.0000"]]);
	});
});
