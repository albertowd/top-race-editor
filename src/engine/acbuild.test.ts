// @vitest-environment node
// The track built for AC (acbuild.ts): its folder's name and its nodes turned.
import { describe, expect, it } from "vitest";
import { acFolder, overlapNear, placeMatrix } from "./acbuild";
import type { Kn5 } from "./kn5tree";

describe("the track built for AC", () => {
	it("names its folder and turns its nodes", () => {
		expect(acFolder("Techspeed Velopark")).toBe("techspeed_velopark");
		// (a letter with an accent is its letter)
		expect(acFolder("Techspeed Tarumã")).toBe("techspeed_taruma");
		const m = placeMatrix(1, 2, 3, Math.PI / 2);
		// (its +z along (sin, 0, cos): east)
		expect(m.slice(8, 11).map((v) => Math.round(v * 1e12) / 1e12)).toEqual([1, 0, 0]);
		expect(m.slice(12)).toEqual([1, 2, 3, 1]);
	});

	it("draws a near mesh a little past where its far one starts", () => {
		const mesh = (lod_in: number, lod_out: number) => ({ kind: 2, name: "m", children: [], lod_in, lod_out });
		const children = [mesh(0, 45), mesh(45, 2000), mesh(0, 60), mesh(0, 0)];
		overlapNear({ root: { kind: 1, name: "root", matrix: placeMatrix(0, 0, 0, 0), children } } as unknown as Kn5);
		// (the one with nothing to take over from it, and those always drawn, as they were)
		expect(children.map((n) => [n.lod_in, Math.round(n.lod_out * 10) / 10])).toEqual([
			[0, 49.5],
			[45, 2000],
			[0, 60],
			[0, 0],
		]);
	});
});
