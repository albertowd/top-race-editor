// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ring } from "../../test/fixtures";
import { cameraShots } from "../accameras";
import { TRACK_TO_RF2 } from "./aiw";
import { ACTIVATION_STEP, rf2CamText } from "./cameras";

describe("rFactor 2's TV cameras", () => {
	it("are tracking cameras, each with activation points along its stretch", () => {
		const n = 157;
		const points = new Float32Array(n * 3);
		const along = new Float32Array(n);
		for (let k = 0; k < n; k++) {
			const a = (k / n) * 2 * Math.PI;
			points.set([50 * Math.sin(a), 0, -50 * Math.cos(a)], k * 3);
			along[k] = (k / n) * 2 * Math.PI * 50;
		}
		const L = 2 * Math.PI * 50;
		const shots = cameraShots(
			[
				{ name: "North", x: 0, z: 70, height: 5, from: L * 0.25 },
				{ name: "South", x: 0, z: -70, height: 3, from: L * 0.75 },
			],
			{ fast: ring(), points, along, y: () => 0 },
		);
		const text = rf2CamText(shots, points, along, TRACK_TO_RF2);
		expect(text.startsWith("//[[gMa1.002f")).toBe(true);
		expect(text.split("\r\n").filter((l) => l.startsWith("TrackingCam=")).length).toBe(3);
		// (the north one's: z turned round, as the AIW's; its activation points every ACTIVATION_STEP metres of its half lap)
		const north = text.split("TrackingCam=").find((b) => b.includes("Position=(0.000000, 5.000000, -70.000000)")) as string;
		expect(north).toBeDefined();
		const acts = north.split("\r\n").filter((l) => l.startsWith("  ActivationLocation="));
		expect(acts.length).toBeGreaterThanOrEqual(Math.floor(L / 2 / ACTIVATION_STEP));
		expect(acts.length).toBeLessThanOrEqual(Math.ceil(L / 2 / ACTIVATION_STEP) + 1);
		expect(north).toMatch(/Flags1=\(1\)/);
		expect(text.split("{").length).toBe(text.split("}").length);
	});
});
