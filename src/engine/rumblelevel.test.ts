import { describe, expect, it } from "vitest";
import type { Region } from "./merge";
import { LEVEL_EASE, levelWithRumbles } from "./rumblelevel";

/** A flat strip as a region's triangles: x0..x1 by z0..z1 at y, cut every step metres along x. */
function strip(name: string, x0: number, x1: number, z0: number, z1: number, y: number, step = 0.5): Region {
	const t: number[] = [];
	for (let x = x0; x < x1 - 1e-9; x += step) {
		const xb = Math.min(x + step, x1);
		t.push(x, y, z0, xb, y, z0, xb, y, z1, x, y, z0, xb, y, z1, x, y, z1);
	}
	return { name, tris: Float64Array.from(t), uvs: new Float64Array((t.length / 9) * 6) };
}

/** A region's height at a corner of it nearest (x, z). */
function heightAt(g: Region, x: number, z: number): number {
	const T = g.tris as Float64Array;
	let best = 0;
	let bd = Infinity;
	for (let i = 0; i < T.length; i += 3) {
		const d = Math.hypot((T[i] as number) - x, (T[i + 2] as number) - z);
		if (d < bd) {
			bd = d;
			best = T[i + 1] as number;
		}
	}
	return best;
}

// (a rumble of MAIN's 5 cm high along x 0..10; a path 2 m wide behind it, at the road's height, longer than it both ways)
const kerb = () => strip("1ROAD_KERB_E_MAIN_0", 0, 10, 0, 0.5, 0.05);
const path = () => strip("1ROAD_PATH", -8, 18, 0.5, 2.5, 0);
const roads = (level: boolean) => ({
	"1ROAD_MAIN": { name: "1ROAD_MAIN" },
	"1ROAD_PATH": { name: "1ROAD_PATH", curve: [{ p: [0, 1.5], left: 1, right: 1 }], ...(level ? { rumble_level: true } : {}) },
});

describe("levelWithRumbles", () => {
	it("leaves the regions as they are where no road says so", () => {
		const regions = [kerb(), path()];
		expect(levelWithRumbles(regions, roads(false))).toBe(regions);
	});

	it("lays a path as high as the rumble's back beside it, all its width, and eases it down past the rumble's end", () => {
		const regions = [kerb(), path()];
		const before = Float64Array.from(regions[1]?.tris as Float64Array);
		const out = levelWithRumbles(regions, roads(true));
		const p = out[1] as Region;
		// (beside the rumble: level with it, at its edge and across its width)
		expect(heightAt(p, 5, 0.5)).toBeCloseTo(0.05, 6);
		expect(heightAt(p, 5, 2.5)).toBeCloseTo(0.05, 6);
		// (past its end: down to its own height within its width and LEVEL_EASE)
		expect(heightAt(p, 10 + 2 + LEVEL_EASE + 0.5, 1.5)).toBe(0);
		expect(heightAt(p, -2 - LEVEL_EASE - 0.5, 1.5)).toBe(0);
		const mid = heightAt(p, 10 + 2 + LEVEL_EASE / 2 + 0.5, 0.5);
		expect(mid).toBeGreaterThan(0);
		expect(mid).toBeLessThan(0.05);
		// (the rumble as it was; the path's triangles new, the ones handed in untouched)
		expect(out[0]).toBe(regions[0]);
		expect(regions[1]?.tris).toEqual(before);
	});

	it("takes a rumble's foot along the path's edge up to it, not its top", () => {
		// (the rumble's back face: from its top at z 0.48 down to its foot at 0.5, the point it shares with the path)
		const face = strip("1ROAD_KERB_E_MAIN_0_FACE", 0, 10, 0.48, 0.5, 0.05);
		const T = face.tris as Float64Array;
		for (let i = 0; i < T.length; i += 3) if (Math.abs((T[i + 2] as number) - 0.5) < 1e-9) T[i + 1] = 0;
		const top = strip("1ROAD_KERB_E_MAIN_0", 0, 10, 0, 0.48, 0.05);
		const out = levelWithRumbles([top, face, path()], roads(true));
		expect(out[0]).toBe(top);
		expect(heightAt(out[1] as Region, 5, 0.5)).toBeCloseTo(0.05, 6);
		expect(heightAt(out[1] as Region, 5, 0.48)).toBeCloseTo(0.05, 6);
		expect(heightAt(out[2] as Region, 5, 0.5)).toBeCloseTo(0.05, 6);
	});

	it("never lowers a path, and takes its own rumbles up with it", () => {
		const own = strip("1ROAD_KERB_E_PATH_0", 0, 10, 2.5, 3, 0.05);
		const high = strip("1ROAD_PATH", -8, 18, 0.5, 2.5, 0.2);
		const out = levelWithRumbles([kerb(), high, own], roads(true));
		expect(heightAt(out[1] as Region, 5, 1.5)).toBeCloseTo(0.2, 6);
		const low = levelWithRumbles([kerb(), path(), own], roads(true));
		expect(heightAt(low[2] as Region, 5, 2.75)).toBeCloseTo(0.1, 6);
	});
});
