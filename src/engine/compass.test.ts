import { describe, expect, it } from "vitest";
import { bearingOf, enu, enuFlat, fromEnu, headingOf, northOf, northUpFrame, pixelOf, placeOf, toTrueNorth } from "./compass";
import { mapPoint } from "./layoutmap";
import type { HostFiles } from "./placehost";
import { acPoint } from "./trackrender";

const memory = (m: Record<string, string> = {}): HostFiles =>
	({
		exists: async (p: string) => p in m,
		read: async (p: string) => new TextEncoder().encode(m[p] ?? ""),
	}) as unknown as HostFiles;

describe("the compass", () => {
	it("turns the track's axes (x west, y up, z north) to east, north, up, and back", () => {
		expect(enu(3, 5, 7)).toEqual([-3, 7, 5]);
		expect(fromEnu(...enu(3, 5, 7))).toEqual([3, 5, 7]);
		expect(enuFlat(3, 7)).toEqual([-3, 7]);
		// (west is west, north north)
		expect(enu(1, 0, 0)[0]).toBeLessThan(0);
		expect(enu(0, 0, 1)[1]).toBeGreaterThan(0);
	});

	it("keeps a turn a turn: right-handed both ways (no mirror)", () => {
		const [a, b] = [enu(1, 0, 0), enu(0, 1, 0)];
		const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
		// (the track's x cross its y is its z: so too once turned)
		for (const [i, v] of enu(0, 0, 1).entries()) expect(c[i]).toBeCloseTo(v, 12);
	});

	it("reads a heading (from north towards west) as a bearing (from north towards east)", () => {
		// (heading a quarter turn: facing +x, west; a bearing of three quarters)
		const h = Math.PI / 2;
		const [e, n] = enuFlat(Math.sin(h), Math.cos(h));
		expect(Math.atan2(e, n)).toBeCloseTo(bearingOf(h), 9);
		expect(headingOf(bearingOf(0.4))).toBe(0.4);
	});

	it("lays a picture from above north up, west on the left", () => {
		const f = northUpFrame([-10, -5], [10, 5], 1);
		expect([f.cols, f.rows]).toEqual([20, 10]);
		// (its north-west corner its first pixel's corner; the south-east its last's)
		expect(pixelOf(f, -10, 5)).toEqual([0, 0]);
		expect(pixelOf(f, 10, -5)).toEqual([20, 10]);
		expect(placeOf(f, 20, 10)).toEqual([10, -5]);
	});
});

describe("true north", () => {
	it("is the grid's where the track has no location", async () => {
		expect(await northOf(memory(), "P")).toEqual([0, 1]);
		expect(toTrueNorth([3, 7], [0, 1])).toEqual([3, 7]);
	});

	it("is turned as the track's location says (east, north = R(theta) (-x, z))", async () => {
		const t = 0.3;
		const north = await northOf(memory({ "P/tools/reference/elevation/location.json": JSON.stringify({ theta: t }) }), "P");
		const [x, z] = [3, 7];
		const [e, n] = toTrueNorth(enuFlat(x, z), north);
		expect(e).toBeCloseTo(Math.cos(t) * -x - Math.sin(t) * z, 9);
		expect(n).toBeCloseTo(Math.sin(t) * -x + Math.cos(t) * z, 9);
	});
});

describe("the map's axes and back", () => {
	it("come back to the track's own point (the renders' cameras where the map says)", () => {
		expect(acPoint(mapPoint(3, 5, 7))).toEqual([3, 5, 7]);
		expect(mapPoint(...acPoint([3, 5, 7]))).toEqual([3, 5, 7]);
	});
});
