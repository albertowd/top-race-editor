// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ring } from "../../test/fixtures";
import { writeAiFile } from "../acai";
import { acCamerasText } from "../accameras";
import { cameraObjects, TRIGGER_STEP } from "./cameras";
import type { V3 } from "./races";

describe("BeamNG's TV cameras", () => {
	it("are observer bookmarks, switched to by trigger boxes along each one's stretch", () => {
		const n = 157;
		const points = new Float32Array(n * 3);
		const along = new Float32Array(n);
		for (let k = 0; k < n; k++) {
			const a = (k / n) * 2 * Math.PI;
			points.set([50 * Math.sin(a), 0, -50 * Math.cos(a)], k * 3);
			along[k] = (k / n) * 2 * Math.PI * 50;
		}
		const L = 2 * Math.PI * 50;
		const ini = acCamerasText(
			[
				{ name: "North", x: 0, z: 70, height: 5, from: L * 0.25 },
				{ name: "South", x: 0, z: -70, height: 3, from: L * 0.75 },
			],
			{ fast: ring(), points, along, y: () => 0 },
		) as string;
		const toLevel = (x: number, y: number, z: number): V3 => [-x, z, y];
		const objs = cameraObjects("lay", ini, writeAiFile(points, along, new Float32Array(n * 18), true), toLevel, (p) => [p[0], p[1], 0], "SimGroup_", 50);
		const marks = objs.filter((o) => o.class === "CameraBookmark");
		expect(marks.map((m) => m.internalName)).toEqual(["South", "North", "South"]);
		expect(marks[1]).toMatchObject({ name: "tv_lay_1", observer: "1", position: [-0, 70, 55], __parent: "SimGroup_" });
		const boxes = objs.filter((o) => o.class === "BeamNGTrigger");
		// (about one a TRIGGER_STEP round the lap, each switching to its stretch's camera)
		expect(boxes.length).toBeGreaterThan(L / TRIGGER_STEP - 4);
		expect(boxes.length).toBeLessThan(L / TRIGGER_STEP + 4);
		expect(new Set(boxes.map((b) => b.cameraOnEnter))).toEqual(new Set(["tv_lay_0", "tv_lay_1", "tv_lay_2"]));
		for (const b of boxes) expect(b).toMatchObject({ TriggerType: "Box", defaultOnLeave: "0" });
	});
});
