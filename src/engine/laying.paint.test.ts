// @vitest-environment node
// Paint on a road (the editor's road_paint_wide, its catalogue's shows) laid on the floor point by point (laying.ts objectDraped): on a road that rises
// along it and across it, every corner its own height over the floor under it, none of it floating or sunk.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { objectDraped } from "./laying";
import { type CatalogueSource, catalogue, loadTemplate } from "./templates";

const MODELS = join(__dirname, "..", "..", "models").split("\\").join("/");

describe("paint on a road", () => {
	it("lies on a sloping road at its own height everywhere, turned and moved", async () => {
		const src: CatalogueSource = {
			read: async (p) => new Uint8Array(readFileSync(p)),
			exists: async (p) => existsSync(p),
			editorModels: MODELS,
		};
		const cat = await catalogue(src);
		const meta = cat.road_paint_wide as NonNullable<(typeof cat)["road_paint_wide"]>;
		expect(meta.shows).toBe("SitePaintWide");
		const parts = await loadTemplate(src, meta);
		const floor = (x: number, z: number) => 0.2 + 0.03 * x - 0.02 * z + 0.004 * x * z;
		const laid = objectDraped(parts, [[15, 30, -2.4]], floor);
		let n = 0;
		for (const p of laid)
			for (let i = 0; i < p.V.length; i += 11) {
				const [x, y, z] = [p.V[i] as number, p.V[i + 1] as number, p.V[i + 2] as number];
				expect(y - floor(x, z)).toBeCloseTo(0.015, 4);
				expect(Math.hypot(x - 15, z - 30)).toBeLessThan(2.5);
				n++;
			}
		expect(n).toBeGreaterThanOrEqual(4);
	});
});
