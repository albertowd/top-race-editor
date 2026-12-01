// The track at night: what every lamp lit (the objects' models' own, as each object has them, in the layout shown; those standing alone in the track's
// source/lights.json) lays on the ground, and the map darkened to it. The ground is taken as level under each lamp, and nothing casts a shadow (the track's lights
// cast none). Each lamp fades with how far it reaches, how widely it shines and how the ground is turned to it, as its series says; how bright the sum looks is
// made to fit the eye, as the game's exposure does: it shows where the light falls and which lamps overlap, not the game's own brightness.

import type { StandingLight } from "../api/types";
import type { TrackCatalogue } from "../domain/models";
import type { PlacedObject, TrackObjects, Vec2 } from "../domain/types";
import { along, inLayout } from "../editing/objects";
import { type LightSeries, lightValues, objectLit } from "../engine/lightoptions";
import { placesOf } from "./objects";
import { type Size, toScreen, type View } from "./viewport";

/** A lamp lit: where it is (metres over its ground), the way it shines (none: all round), its light. */
export interface Lamp {
	x: number;
	z: number;
	up: number;
	/** x, up, z: one long */
	way: [number, number, number] | null;
	colour: [number, number, number];
	strength: number;
	range: number;
	/** the cosines of half its beam: at its edge, and where it is whole */
	edge: number;
	whole: number;
	/** how much of its reach is lit whole before it fades (0 to 1) */
	offset: number;
	/** how much the ground's turn to it counts (0 to 1) */
	turn: number;
}

/** the light there is with no lamp near: red, green, blue */
export const DARK: readonly [number, number, number] = [0.15, 0.17, 0.24];
/** how bright the brightly lit ground (all but the brightest twentieth of what is lit) looks, of the way from the dark to day */
const BRIGHT = 0.8;
const BRIGHTEST = 0.05;
/** light less than this is not lit ground */
const LIT = 0.02;
/** what a series is without (Custom Shaders Patch's own) */
const OFFSET = 0.2;
const TURN = 0.88;
const SPOT = 180;
const SHARPNESS = 0.5;

const number = (v: unknown, or: number): number => (typeof v === "number" && Number.isFinite(v) ? v : or);
const share = (v: number): number => Math.min(Math.max(v, 0), 1);

/** A lamp of a series (its own values where its object has them). */
function lamp(at: [number, number, number], facing: readonly number[] | undefined, s: LightSeries | undefined, own: Parameters<typeof lightValues>[1]): Lamp {
	const v = lightValues(s, own);
	const ac = s?.targets?.ac ?? {};
	const half = (Math.min(Math.max(number(s?.spot, SPOT), 1), 360) / 2) * (Math.PI / 180);
	const f = facing ?? s?.facing;
	const long = f ? Math.hypot(...f) : 0;
	return {
		x: at[0],
		up: Math.max(at[1], 0.2),
		z: at[2],
		way: f && long > 1e-6 ? [(f[0] as number) / long, (f[1] as number) / long, (f[2] as number) / long] : null,
		colour: v.colour,
		strength: v.strength,
		range: v.range,
		edge: Math.cos(half),
		whole: 1 - (1 - Math.cos(half)) * share(number(s?.sharpness, SHARPNESS)),
		offset: Math.min(share(number(ac.RANGE_GRADIENT_OFFSET, OFFSET)), 0.99),
		turn: share(number(ac.DIFFUSE_CONCENTRATION, TURN)),
	};
}

/** An object's lamps lit, at each of its copies. */
export function objectLamps(it: PlacedObject, catalogue: TrackCatalogue, series: Record<string, LightSeries>): Lamp[] {
	const lights = objectLit(catalogue[it.model]?.lights ?? [], it.lights);
	if (!lights.length) return [];
	const [sr, su, sf] = it.scale ?? [1, 1, 1];
	return placesOf(it).flatMap(([x, z, heading]) => {
		const [fx, fz] = along(heading);
		const [rx, rz] = [fz, -fx];
		return lights.map((l) => {
			const [r, u, f] = [l.at[0] * sr, l.at[1] * su, l.at[2] * sf];
			const way = l.facing && [rx * l.facing[0] + fx * l.facing[2], l.facing[1], rz * l.facing[0] + fz * l.facing[2]];
			return lamp([x + rx * r + fx * f, u, z + rz * r + fz * f], way, series[l.series], l);
		});
	});
}

/** Every lamp lit in a layout: its objects', and those standing alone. */
export function lampsOf(
	o: TrackObjects,
	layout: string,
	catalogue: TrackCatalogue,
	series: Record<string, LightSeries>,
	standing: readonly StandingLight[] = [],
): Lamp[] {
	return [
		...o.objects.filter((it) => inLayout(it, layout)).flatMap((it) => objectLamps(it, catalogue, series)),
		...standing.map((l) => lamp(l.at, l.facing, series[l.series], l)),
	].filter((l) => l.strength > 0 && l.range > l.up);
}

/** A lamp's light on level ground, a way across and along from under it (its strength in, not its colour). */
export function lightAt(l: Lamp, dx: number, dz: number): number {
	const d = Math.hypot(dx, l.up, dz);
	if (d >= l.range) return 0;
	let cone = 1;
	if (l.way && l.edge > -1) {
		const c = (dx * l.way[0] - l.up * l.way[1] + dz * l.way[2]) / d;
		if (c <= l.edge) return 0;
		cone = l.whole > l.edge ? share((c - l.edge) / (l.whole - l.edge)) : 1;
	}
	const fade = share((1 - d / l.range) / (1 - l.offset));
	return l.strength * cone * fade * fade * (1 - l.turn + (l.turn * l.up) / d);
}

/** of its brightest, the light at the edge of what a pole lights up */
const EDGE = 0.15;
const RAYS = 72;

/** The edge of what lamps light up by themselves (an object's): round the ground they light the most, as far as their light is EDGE of it. */
export function litEdge(lamps: readonly Lamp[]): Vec2[] {
	const e = (x: number, z: number) => lamps.reduce((sum, l) => sum + lightAt(l, x - l.x, z - l.z), 0);
	let [top, tx, tz] = [0, 0, 0];
	for (const l of lamps)
		for (let d = 0; d < Math.min(l.range, 60); d++) {
			const [x, z] = [l.x + (l.way?.[0] ?? 0) * d, l.z + (l.way?.[2] ?? 0) * d];
			const v = e(x, z);
			if (v > top) [top, tx, tz] = [v, x, z];
		}
	if (!top) return [];
	const far = Math.max(...lamps.map((l) => l.range)) * 2;
	return Array.from({ length: RAYS }, (_, i) => {
		const a = (i / RAYS) * 2 * Math.PI;
		const [ax, az] = [Math.cos(a), Math.sin(a)];
		let d = 0;
		while (d < far && e(tx + ax * (d + 1), tz + az * (d + 1)) >= top * EDGE) d++;
		return [tx + ax * d, tz + az * d];
	});
}

/** The light on the ground as a picture seen from above (as the map has it: x to the left, z up): its corner (the greatest x and z), its cells. */
export interface LightMap {
	x: number;
	z: number;
	cell: number;
	w: number;
	h: number;
	/** red, green, blue, 255 */
	px: Uint8ClampedArray<ArrayBuffer>;
}

/** metres a cell is across, and cells a map has at most (a larger one's cells are larger) */
const CELL = 1;
const MOST = 2_500_000;

/** A lamp's light over the cells it reaches. */
interface Patch {
	col: number;
	row: number;
	w: number;
	h: number;
	e: Float32Array;
}

function patchOf(l: Lamp, cell: number): Patch {
	const r = Math.sqrt(Math.max(l.range * l.range - l.up * l.up, 0));
	const [x0, x1, z0, z1] = [Math.floor((l.x - r) / cell), Math.ceil((l.x + r) / cell), Math.floor((l.z - r) / cell), Math.ceil((l.z + r) / cell)];
	const [w, h] = [x1 - x0 + 1, z1 - z0 + 1];
	const e = new Float32Array(w * h);
	for (let j = 0; j < h; j++) {
		const dz = (z0 + j) * cell - l.z;
		for (let i = 0; i < w; i++) e[j * w + i] = lightAt(l, (x0 + i) * cell - l.x, dz);
	}
	return { col: x0, row: z0, w, h, e };
}

/** How bright a light looks (0 the dark there is, 1 day): the light fitted to the eye by the brightest there is, whole steps of it so it does not waver as a
 * lamp is moved. */
function eyeOf(sums: Float32Array): (e: number) => number {
	const steps = new Uint32Array(1024);
	let n = 0;
	for (let i = 0; i < sums.length; i += 3) {
		const e = Math.max(sums[i] as number, sums[i + 1] as number, sums[i + 2] as number);
		if (e < LIT) continue;
		const at = Math.min(Math.floor(e * 32), 1023);
		steps[at] = (steps[at] as number) + 1;
		n++;
	}
	let over = n * BRIGHTEST;
	let top = 1023;
	while (top > 0 && over >= (steps[top] as number)) over -= steps[top--] as number;
	const k = -Math.log(1 - BRIGHT) / Math.max((top + 1) / 32, 0.25);
	const table = Float32Array.from({ length: 2049 }, (_, i) => 1 - Math.exp((-k * i) / 64));
	return (e) => table[Math.min(Math.round(e * 64), 2048)] as number;
}

/** Cells a map's sides are whole steps of (so it stays the same as a lamp is moved a little). */
const STEP = 64;

/** The lamps summed: the cells they are over, each lamp there (how many the same), their light by colour. */
interface Sum {
	cell: number;
	col: number;
	row: number;
	w: number;
	h: number;
	lamps: Map<string, { l: Lamp; p: Patch; n: number }>;
	e: Float32Array;
	px: Uint8ClampedArray<ArrayBuffer>;
}

/** A lamp's light added to a sum, so many times (taken out of it: fewer than none). */
function addTo(m: Sum, { l, p }: { l: Lamp; p: Patch }, times: number) {
	const [r, g, b] = l.colour.map((c) => c * times) as [number, number, number];
	for (let j = 0; j < p.h; j++) {
		// (the picture's first row the greatest z, its first column the greatest x)
		let at = ((m.h - 1 - (p.row + j - m.row)) * m.w + (m.w - 1 - (p.col - m.col))) * 3;
		for (let i = j * p.w; i < (j + 1) * p.w; i++, at -= 3) {
			const e = p.e[i] as number;
			if (!e) continue;
			m.e[at] = (m.e[at] as number) + e * r;
			m.e[at + 1] = (m.e[at + 1] as number) + e * g;
			m.e[at + 2] = (m.e[at + 2] as number) + e * b;
		}
	}
}

/** The lamps' light on the ground: only the lamps changed worked out again. */
export class NightLight {
	private of: readonly unknown[] = [];
	private map: LightMap | null = null;
	private sum: Sum | null = null;

	/** The light of the lamps these make (o, layout, catalogue, series, standing), as it was if they are the same; null where none is lit. */
	light(...given: Parameters<typeof lampsOf>): LightMap | null {
		if (given.length !== this.of.length || given.some((v, i) => v !== this.of[i])) {
			this.of = given;
			const lamps = lampsOf(...given);
			this.sum = lamps.length ? this.summed(lamps) : null;
			this.map = this.sum && seenOf(this.sum);
		}
		return this.map;
	}

	private summed(all: readonly Lamp[]): Sum {
		const wide = (a: (l: Lamp) => number) => Math.max(...all.map((l) => a(l) + l.range)) - Math.min(...all.map((l) => a(l) - l.range));
		let cell = CELL;
		while ((wide((l) => l.x) / cell) * (wide((l) => l.z) / cell) > MOST) cell *= 2;
		const was = this.sum?.cell === cell ? this.sum : null;
		const lamps: Sum["lamps"] = new Map();
		for (const l of all) {
			const key = JSON.stringify(l);
			const had = lamps.get(key);
			if (had) had.n++;
			else lamps.set(key, { l, p: was?.lamps.get(key)?.p ?? patchOf(l, cell), n: 1 });
		}
		const list = [...lamps.values()];
		const down = (v: number) => Math.floor(v / STEP) * STEP;
		const col = down(Math.min(...list.map(({ p }) => p.col)) - 1);
		const row = down(Math.min(...list.map(({ p }) => p.row)) - 1);
		const w = down(Math.max(...list.map(({ p }) => p.col + p.w)) + STEP) - col;
		const h = down(Math.max(...list.map(({ p }) => p.row + p.h)) + STEP) - row;
		if (was && was.col === col && was.row === row && was.w === w && was.h === h) {
			const m = { ...was, lamps };
			for (const [key, o] of was.lamps) if (!lamps.has(key)) addTo(m, o, -o.n);
			for (const [key, o] of lamps) {
				const more = o.n - (was.lamps.get(key)?.n ?? 0);
				if (more) addTo(m, o, more);
			}
			return m;
		}
		const m: Sum = { cell, col, row, w, h, lamps, e: new Float32Array(w * h * 3), px: new Uint8ClampedArray(w * h * 4).fill(255) };
		for (const o of list) addTo(m, o, o.n);
		return m;
	}
}

/** A sum as it is seen. */
function seenOf({ cell, col, row, w, h, e, px }: Sum): LightMap {
	const seen = eyeOf(e);
	for (let n = 0; n < w * h; n++)
		for (let k = 0; k < 3; k++) {
			const dark = DARK[k] as number;
			px[n * 4 + k] = 255 * (dark + (1 - dark) * seen(Math.max(e[n * 3 + k] as number, 0)));
		}
	return { x: (col + w - 0.5) * cell, z: (row + h - 0.5) * cell, cell, w, h, px };
}

/** A canvas to draw aside on (none where there is no drawing: null). */
export type MakeCanvas = (w: number, h: number) => { canvas: CanvasImageSource; g: CanvasRenderingContext2D } | null;

export const domCanvas: MakeCanvas = (w, h) => {
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const g = canvas.getContext("2d");
	return g && { canvas, g };
};

/** The night drawn over a map: its light kept as a picture, and the sheet laid over the map. */
export class NightLayer {
	private readonly lit = new NightLight();
	private of: LightMap | null = null;
	private picture: ReturnType<MakeCanvas> = null;
	private sheet: ReturnType<MakeCanvas> = null;
	private sheetOf = "";

	constructor(private readonly make: MakeCanvas = domCanvas) {}

	private pictureOf(m: LightMap) {
		if (m !== this.of) {
			this.of = m;
			this.picture = this.make(m.w, m.h);
			this.picture?.g.putImageData(new ImageData(m.px, m.w, m.h), 0, 0);
		}
		return this.picture;
	}

	/** What is drawn so far (g, in pixels) darkened to the light there is. */
	draw(g: CanvasRenderingContext2D, view: View, size: Size, given: Parameters<typeof lampsOf>) {
		const key = `${size.w}x${size.h}`;
		if (key !== this.sheetOf) {
			this.sheetOf = key;
			this.sheet = this.make(Math.max(Math.round(size.w), 1), Math.max(Math.round(size.h), 1));
		}
		if (!this.sheet) return;
		const { canvas, g: on } = this.sheet;
		on.fillStyle = `rgb(${DARK.map((v) => Math.round(v * 255)).join(",")})`;
		on.fillRect(0, 0, size.w, size.h);
		const m = this.lit.light(...given);
		const picture = m && this.pictureOf(m);
		if (m && picture) {
			const [x, y]: Vec2 = toScreen(view, size, m.x, m.z);
			on.imageSmoothingEnabled = true;
			on.drawImage(picture.canvas, x, y, m.w * m.cell * view.ppm, m.h * m.cell * view.ppm);
		}
		g.globalCompositeOperation = "multiply";
		g.drawImage(canvas, 0, 0, size.w, size.h);
		g.globalCompositeOperation = "source-over";
	}
}
