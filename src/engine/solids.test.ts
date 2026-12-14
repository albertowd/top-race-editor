import { describe, expect, it } from "vitest";
import { layObject } from "./laying";
import type { TemplatePart } from "./templates";

// A static object whose model says its solid parts (a pit building's posts and partitions) collides as those, not as one box round all of it.

const corner = (x: number, y: number, z: number) => [x, y, z, 0, 1, 0, 0, 0, 1, 0, 0];
const slab: TemplatePart[] = [
	{
		part: "slab",
		material: "Slab",
		V: new Float64Array([corner(-5, 0, -3), corner(5, 0, -3), corner(0, 3, 3)].flat()),
		F: [0, 1, 2],
	} as unknown as TemplatePart,
];
const at = { name: "PITS", model: "pits", curve: [{ p: [10, 20], in: [0, 0], out: [0, 0] }], heading: 0, collision: "static", fit: "place" };
type Placed = Parameters<typeof layObject>[0];

const spans = (b: number[]) =>
	[0, 1, 2].map((c) => {
		const v = b.filter((_, i) => i % 3 === c);
		return [Math.min(...v), Math.max(...v)].map((n) => Math.round(n * 100) / 100);
	});

describe("a static object's boxes", () => {
	it("are one round all of it", () => {
		const { boxes } = layObject(at as unknown as Placed, { size: [10, 3, 6] }, slab, () => 1);
		expect(boxes).toHaveLength(1);
		expect(spans(boxes?.[0] as number[])[0]).toEqual([5, 15]);
	});

	it("are its model's solid parts where it says them, scaled as it is, on the floor", () => {
		const solids: [number[], number[]][] = [
			[
				[-5, -1, -3],
				[-4, 2, -2],
			],
			[
				[4, -1, -3],
				[5, 2, -2],
			],
		];
		const { boxes } = layObject({ ...at, scale: [2, 1, 1] } as unknown as Placed, { size: [10, 3, 6], solids }, slab, () => 1);
		expect(boxes?.map(spans)).toEqual([
			[
				[0, 2],
				[0, 3],
				[17, 18],
			],
			[
				[18, 20],
				[0, 3],
				[17, 18],
			],
		]);
	});
});
