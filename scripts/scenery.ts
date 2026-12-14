// Buildings and scenery round a track, first made for Tarumã from its satellite picture and two onboard videos: the race direction's tower, the concrete grandstand, the
// pit's two long roofs and its low wall with its banners, the lounge and its veranda, the sheds, the white kiosk, the water tower, the fence of concrete posts
// bent at their tops, a utility pole, the drums, the ambulance parked by the pit exit, the podium and its backdrop, the pines, and the start light on its arm
// that stood over the start line until the light was taken down (from a 2018 onboard). Each at its own origin, its
// foot on the ground, its front along +z, metres; its own materials, their pictures made here, inside its file. A panel (the grandstand, the walls, the fence)
// lies along x, to be bent along a curve.
//
//   npm run model:scenery   (then npm run pictures -- race_tower grandstand_steps ...)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { convert, readPng } from "../src/engine/dds";
import { pngRgba } from "../src/engine/pictures";

const MODELS = join(dirname(fileURLToPath(import.meta.url)), "..", "models");
type V2 = [number, number];
type V3 = [number, number, number];
/** A model's part: its mesh, named after the model (<id>_<name>), or by its own name where it has one (node: a start lamp, which the games find by it). */
type Part = { name: string; material: string; P: number[]; N: number[]; U: number[]; T: number[]; I: number[]; node?: string };
type Model = Map<string, Part>;

const part = (m: Model, material: string): Part => {
	let p = m.get(material);
	if (!p) {
		p = { name: material, material, P: [], N: [], U: [], T: [], I: [] };
		m.set(material, p);
	}
	return p;
};
/** A part named as the games know it (KS_START_LIGHT_0...), of a material. */
const named = (m: Model, node: string, material: string): Part => {
	let p = m.get(node);
	if (!p) {
		p = { name: node, material, P: [], N: [], U: [], T: [], I: [], node };
		m.set(node, p);
	}
	return p;
};

// ---- faces ---------------------------------------------------------------------------------------------------------

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
	const l = Math.hypot(...a) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};

/** A flat polygon, its corners anticlockwise as seen from outside it, its UVs given. */
function face(p: Part, pts: V3[], uv: V2[]) {
	const b = p.P.length / 3;
	const [a, c, d] = pts as [V3, V3, V3];
	const n = unit(cross(sub(c, a), sub(d, a)));
	const t = unit(sub(c, a));
	pts.forEach((q, i) => {
		p.P.push(...q);
		p.N.push(...n);
		p.T.push(...t, 1);
		p.U.push(...(uv[i] as V2));
	});
	for (let i = 1; i + 1 < pts.length; i++) p.I.push(b, b + i, b + i + 1);
}

/** The whole picture over a rectangle, its corners anticlockwise from its lower left. */
const WHOLE: V2[] = [
	[0, 1],
	[1, 1],
	[1, 0],
	[0, 0],
];

/** A rectangle from its lower left corner, seen from outside: right along r, up along u; tile metres a picture (0: the whole picture over it). */
function rect(p: Part, o: V3, r: V3, u: V3, tile = 1) {
	const w = tile ? Math.hypot(...r) / tile : 1;
	const h = tile ? Math.hypot(...u) / tile : 1;
	const at = (a: number, b: number): V3 => [o[0] + r[0] * a + u[0] * b, o[1] + r[1] * a + u[1] * b, o[2] + r[2] * a + u[2] * b];
	face(
		p,
		[at(0, 0), at(1, 0), at(1, 1), at(0, 1)],
		WHOLE.map(([a, b]): V2 => [a * w, b * h]),
	);
}

/** A box from lo to hi; tile metres a picture; open: the sides left out (of "xXyYzZ", a small letter its low side). */
function box(m: Model, material: string, lo: V3, hi: V3, tile = 1, open = "") {
	const p = part(m, material);
	const [x0, y0, z0] = lo;
	const [x1, y1, z1] = hi;
	const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
	if (!open.includes("Z")) rect(p, [x0, y0, z1], [w, 0, 0], [0, h, 0], tile);
	if (!open.includes("z")) rect(p, [x1, y0, z0], [-w, 0, 0], [0, h, 0], tile);
	if (!open.includes("X")) rect(p, [x1, y0, z1], [0, 0, -d], [0, h, 0], tile);
	if (!open.includes("x")) rect(p, [x0, y0, z0], [0, 0, d], [0, h, 0], tile);
	if (!open.includes("Y")) rect(p, [x0, y1, z1], [w, 0, 0], [0, 0, -d], tile);
	if (!open.includes("y")) rect(p, [x0, y0, z0], [w, 0, 0], [0, 0, d], tile);
}

/** A sheet roof sloping in z, t thick: its under heights at z0 and z1. */
function slope(m: Model, material: string, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, t = 0.08) {
	const p = part(m, material);
	const L = Math.hypot(z1 - z0, y1 - y0);
	const uv = WHOLE.map(([a, b]): V2 => [(a * (x1 - x0)) / 2, (b * L) / 2]);
	const at = (x: number, front: boolean, over: boolean): V3 => [x, (front ? y1 : y0) + (over ? t : 0), front ? z1 : z0];
	const quad = (...c: [number, boolean, boolean][]) =>
		face(
			p,
			c.map((q) => at(...q)),
			uv,
		);
	quad([x0, true, true], [x1, true, true], [x1, false, true], [x0, false, true]);
	quad([x0, false, false], [x1, false, false], [x1, true, false], [x0, true, false]);
	quad([x0, true, false], [x1, true, false], [x1, true, true], [x0, true, true]);
	quad([x1, false, false], [x0, false, false], [x0, false, true], [x1, false, true]);
	quad([x1, true, false], [x1, false, false], [x1, false, true], [x1, true, true]);
	quad([x0, false, false], [x0, true, false], [x0, true, true], [x0, false, true]);
}

/** A round post (its sides, its top), n sides, from one point to another, its radius at its foot and its top. */
function round(m: Model, material: string, from: V3, to: V3, r0: number, r1 = r0, n = 8, cap = true) {
	const p = part(m, material);
	const axis = unit(sub(to, from));
	const side = unit(cross(axis, Math.abs(axis[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0]));
	const up = cross(axis, side);
	const at = (c: V3, r: number, i: number): V3 => {
		const a = (2 * Math.PI * i) / n;
		return [0, 1, 2].map((k) => (c[k] as number) + r * (Math.cos(a) * (side[k] as number) + Math.sin(a) * (up[k] as number))) as V3;
	};
	const L = Math.hypot(...sub(to, from));
	for (let i = 0; i < n; i++)
		face(
			p,
			[at(from, r0, i), at(from, r0, i + 1), at(to, r1, i + 1), at(to, r1, i)],
			[
				[i / n, L],
				[(i + 1) / n, L],
				[(i + 1) / n, 0],
				[i / n, 0],
			],
		);
	if (!cap) return;
	const turn = Array.from({ length: n }, (_, i) => (2 * Math.PI * i) / n);
	face(
		p,
		turn.map((_, i) => at(to, r1, i)),
		turn.map((a): V2 => [0.5 + Math.cos(a) / 2, 0.5 + Math.sin(a) / 2]),
	);
}

// ---- the pictures --------------------------------------------------------------------------------------------------

type RGB = [number, number, number];
type RGBA = [number, number, number, number];
interface Pic {
	w: number;
	h: number;
	px: Uint8Array;
	mask?: boolean;
	/** seen through as its alpha says (glass), not cut out */
	blend?: boolean;
	/** a PNG of the same size laid over it (its own see-through) */
	over?: string;
}

/** The ambulance's sides' lettering: the blue star of life over AMBULÂNCIA, on nothing (drawn by the track's tools/ambulance_lettering.py, 512 by 256). */
const AMBULANCE_WORDS = join(dirname(fileURLToPath(import.meta.url)), "pictures", "ambulance_lettering.png");
/** The podium's places' numbers (4 2 1 3 5, a cell 128 square each, 640 by 128), on nothing (drawn by Tarumã's tools/podium_art.py). */
const PODIUM_NUMBERS = join(dirname(fileURLToPath(import.meta.url)), "pictures", "podium_numbers.png");

/** A picture's pixels, with its PNG laid over them where it has one. */
async function pixelsOf(pic: Pic): Promise<Uint8Array> {
	if (!pic.over) return pic.px;
	const top = convert(await readPng(new Uint8Array(readFileSync(pic.over))), "RGBA");
	if (top.width !== pic.w || top.height !== pic.h) throw new Error(`${pic.over}: ${top.width} x ${top.height}, not ${pic.w} x ${pic.h}`);
	const out = pic.px.slice();
	for (let i = 0; i < pic.w * pic.h; i++) {
		const a = (top.data[i * 4 + 3] as number) / 255;
		for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round((out[i * 4 + c] as number) * (1 - a) + (top.data[i * 4 + c] as number) * a);
	}
	return out;
}

function hash(i: number, j: number, k: number): number {
	let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
	h = Math.imul(h ^ (h >>> 13), 1103515245);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}
/** Tiling value noise, -1..1, u and v 0..1. */
function noise(u: number, v: number, cells: number, k: number): number {
	const [x, y] = [u * cells, v * cells];
	const [i, j] = [Math.floor(x), Math.floor(y)];
	const s = (f: number) => f * f * (3 - 2 * f);
	const [su, sv] = [s(x - i), s(y - j)];
	const w = (a: number) => ((a % cells) + cells) % cells;
	const h = (a: number, b: number) => hash(w(a), w(b), k);
	return ((h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv) * 2 - 1;
}
const grain = (u: number, v: number, k: number) => 0.5 * noise(u, v, 64, k) + 0.3 * noise(u, v, 16, k + 1) + 0.2 * noise(u, v, 4, k + 2);

function picture(w: number, h: number, at: (u: number, v: number, x: number, y: number) => RGB | RGBA, mask = false): Pic {
	const px = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const c = at((x + 0.5) / w, (y + 0.5) / h, x, y);
			const rgb = c.slice(0, 3).map((q) => Math.max(0, Math.min(255, Math.round(q))));
			px.set([...rgb, c[3] ?? 255], (y * w + x) * 4);
		}
	return { w, h, px, mask };
}
/** A picture drawn, a PNG (over) laid over it when it is written. */
const overlaid = (over: string, w: number, h: number, at: (u: number, v: number, x: number, y: number) => RGB | RGBA): Pic => ({ ...picture(w, h, at), over });
/** A plain colour with its grain (amount of it). */
const plain = (c: RGB, k: number, amount = 0.06) =>
	picture(256, 256, (u, v) => {
		const s = 1 + amount * grain(u, v, k) + 0.03 * noise(u, v, 2, k + 7);
		return [c[0] * s, c[1] * s, c[2] * s];
	});
/** Corrugated sheets: so many waves across the picture. */
const corrugated = (c: RGB, k: number, waves: number, dirt: number) =>
	picture(256, 256, (u, v) => {
		const s = 1 + 0.16 * Math.sin(u * waves * 2 * Math.PI) + dirt * grain(u, v, k) + 0.08 * noise(u, v, 3, k + 4);
		return [c[0] * s, c[1] * s, c[2] * s];
	});

/** Wire mesh: n lines across and down the picture, nothing between them. */
const wires = (n: number, c: RGB, thick: number) => {
	const on = (t: number) => Math.abs(((t * n) % 1) - 0.5) > 0.5 - thick;
	return picture(256, 256, (u, v): RGBA => [...c, on(u) || on(v) ? 255 : 0], true);
};

/** A spray of pine needles on its twigs, on nothing. */
function needles(): Pic {
	const S = 256;
	const px = new Uint8Array(S * S * 4);
	for (let i = 0; i < S * S; i++) px.set([52, 74, 40, 0], i * 4);
	const dot = (x: number, y: number, c: RGB) => {
		const [a, b] = [Math.round(x), Math.round(y)];
		if (a >= 0 && b >= 0 && a < S && b < S) px.set([...c, 255], (b * S + a) * 4);
	};
	for (let t = 0; t < 340; t++) {
		const a = hash(t, 1, 5) * 2 * Math.PI;
		const r = Math.sqrt(hash(t, 2, 5)) * 98;
		const [cx, cy] = [S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r];
		const l = 0.7 + 0.5 * hash(t, 3, 5);
		const c: RGB = [50 * l, 76 * l, 40 * l];
		for (let k = 0; k < 16; k++) {
			const b = hash(t, k, 9) * 2 * Math.PI;
			const len = 10 + 16 * hash(t, k, 10);
			for (let s = 0; s < len; s += 0.5) for (const o of [0, 0.7]) dot(cx + Math.cos(b) * s + o, cy + Math.sin(b) * s * 0.8 + o * 0.5, c);
		}
	}
	return { w: S, h: S, px, mask: true };
}

const PICS: Record<string, Pic> = {
	SiteWallBlue: plain([124, 142, 156], 1, 0.07),
	SiteWallWhite: plain([226, 224, 216], 11, 0.05),
	SiteWallDark: plain([74, 82, 90], 21, 0.07),
	// (the lounge's plastered walls: a plain mid grey, as in the onboards)
	SiteWallGrey: plain([122, 126, 128], 23, 0.07),
	SiteConcrete: plain([158, 152, 140], 31, 0.12),
	SiteSlab: plain([186, 182, 172], 35, 0.1),
	SiteBrick: picture(256, 256, (u, v) => {
		const row = Math.floor(v * 16);
		const f = (v * 16) % 1;
		const g = (u * 8 + (row % 2) / 2) % 1;
		const s = 1 + 0.1 * grain(u, v, 41);
		return f < 0.1 || g < 0.05 ? [150 * s, 138 * s, 124 * s] : [142 * s, 92 * s, 68 * s];
	}),
	// (the grandstand's planks: grey brown, a joint every 0.2 m of its 2 m)
	SitePlank: picture(256, 256, (u, v) => {
		const f = (v * 10) % 1;
		const s = (f < 0.12 ? 0.62 : 1) * (1 + 0.14 * grain(u, v, 51) + 0.1 * noise(u, v, 5, 53));
		return [152 * s, 138 * s, 112 * s];
	}),
	SiteRoof: corrugated([112, 108, 102], 61, 12, 0.16),
	SiteRoofLight: corrugated([196, 192, 182], 63, 12, 0.08),
	// (old fibre cement weathered grey: the lounge's own roof, darker than its veranda's, as from above)
	SiteRoofGrey: corrugated([150, 148, 142], 69, 12, 0.12),
	// (the pit roofs' trapezoidal sheets, fibre cement, a light grey beige: their ribs are in the model)
	SiteRoofSheet: plain([178, 174, 162], 67, 0.12),
	SiteDoor: corrugated([128, 136, 142], 65, 18, 0.06),
	SitePost: plain([88, 100, 110], 71, 0.06),
	SiteSteel: plain([132, 136, 138], 73, 0.08),
	// (the pit roofs' posts and beams, painted dark grey)
	SiteSteelDark: plain([64, 68, 72], 79, 0.08),
	SiteWood: plain([104, 88, 72], 75, 0.16),
	SiteTiles: picture(256, 256, (u, v) => {
		const s = (0.72 + 0.36 * Math.abs(Math.sin(u * 8 * Math.PI))) * ((v * 8) % 1 < 0.1 ? 0.7 : 1) * (1 + 0.14 * grain(u, v, 85));
		return [158 * s, 104 * s, 72 * s];
	}),
	SiteGreen: plain([74, 140, 112], 77, 0.1),
	SiteRed: plain([186, 60, 46], 79, 0.08),
	SiteBark: plain([92, 72, 58], 81, 0.25),
	SiteGround: plain([120, 110, 96], 83, 0.14),
	// (a window: four panes, the sky in them)
	SiteWindow: picture(128, 128, (u, v) => {
		const bar = [0, 0.5, 1].some((b) => Math.abs(u - b) < 0.035 || Math.abs(v - b) < 0.045);
		if (bar) return [176, 182, 186];
		const s = 1 + 0.25 * (1 - v) + 0.1 * noise(u, v, 4, 91);
		return [62 * s, 74 * s, 84 * s];
	}),
	// (the tower's windows: glass, a little blue and dim, seen through; their aluminium frames; its rooms' plaster; a ceiling lamp's diffuser, which the
	// track's Custom Shaders Patch config lights at night)
	SiteGlass: {
		...picture(64, 64, (u, v): RGBA => {
			const s = 1 + 0.05 * noise(u, v, 2, 93);
			return [70 * s, 86 * s, 96 * s, 92];
		}),
		blend: true,
	},
	SiteFrame: plain([196, 198, 196], 97, 0.05),
	SitePlaster: plain([214, 208, 194], 99, 0.08),
	SiteLamp: plain([246, 242, 230], 101, 0.01),
	SiteWire: wires(10, [132, 134, 132], 0.035),
	SiteNeedles: needles(),
	// (a banner, 6 m by 1.2 m: navy, its orange corners; a track's own words on it are its library's SiteBanner)
	SiteBanner: picture(1024, 205, (_u, _v, x, y) => {
		const s = 1 + 0.03 * grain(x / 1024, y / 205, 95);
		const orange: RGB = [226 * s, 84 * s, 40 * s];
		if (x < 120 - y * 0.35 && x > 14 && y > 18 + x * 0.6) return orange;
		if (x > 700 + (205 - y) * 2.6 && y > 130) return orange;
		return [30 * s, 38 * s, 56 * s];
	}),
	// (the ambulance: a white van, its sides lettered, its bumpers and tyres black)
	SiteVan: plain([236, 236, 232], 103, 0.02),
	SiteVanSide: overlaid(AMBULANCE_WORDS, 512, 256, (_u, _v, x, y) => {
		const s = 1 + 0.02 * grain(x / 512, y / 256, 103);
		return [236 * s, 236 * s, 232 * s];
	}),
	SiteRubber: plain([34, 34, 36], 107, 0.08),
	// (its seats, its cab's lining, its indicators)
	SiteSeat: plain([58, 60, 64], 113, 0.1),
	SiteCabin: plain([128, 130, 132], 115, 0.04),
	SiteAmber: plain([236, 146, 36], 119, 0.03),
	// (its wheels' black steel rims; its back doors' windows, tinted dark)
	SiteRim: plain([54, 56, 58], 121, 0.06),
	SiteTint: plain([26, 30, 34], 123, 0.03),
	// (the water tower's tank: pale green; the drums by the pit wall: blue plastic)
	SiteTank: plain([164, 204, 190], 109, 0.08),
	SiteBlue: plain([34, 104, 186], 111, 0.05),
	// (the podium: black, its numbers white; its backdrop black, plain: a track's own brand on it is its library's SiteBackdrop)
	SitePodium: plain([30, 31, 34], 125, 0.06),
	SitePodiumNumbers: overlaid(PODIUM_NUMBERS, 640, 128, (_u, _v, x, y) => {
		const s = 1 + 0.06 * grain(x / 640, y / 128, 125);
		return [30 * s, 31 * s, 34 * s];
	}),
	SiteBackdrop: picture(1024, 492, (_u, _v, x, y) => {
		const s = 1 + 0.03 * grain(x / 1024, y / 492, 127);
		return [20 * s, 20 * s, 22 * s];
	}),
	// (the start light's arm: white paint gone dull, grime run down it in streaks)
	StartArmPaint: picture(256, 256, (u, v) => {
		const streak = Math.max(0, noise(u, 0.5, 24, 131)) * (0.5 + 0.5 * noise(u, v, 3, 133));
		const s = 1 + 0.05 * grain(u, v, 135) - 0.2 * streak;
		return [210 * s, 208 * s, 200 * s];
	}),
	// (its lamps' housings, black; their lenses, dark as when they are off (the games light them): the start lamps' red glass, a green one and an amber
	// one, rings in the glass)
	StartArmHousing: plain([30, 31, 33], 137, 0.06),
	StartArmLamp: picture(64, 64, (u, v) => {
		const s = 0.8 + 0.2 * Math.cos(Math.hypot(u - 0.5, v - 0.5) * 50);
		return [92 * s, 16 * s, 14 * s];
	}),
	StartArmAmber: picture(64, 64, (u, v) => {
		const s = 0.8 + 0.2 * Math.cos(Math.hypot(u - 0.5, v - 0.5) * 50);
		return [118 * s, 72 * s, 22 * s];
	}),
	StartArmGreen: picture(64, 64, (u, v) => {
		const s = 0.8 + 0.2 * Math.cos(Math.hypot(u - 0.5, v - 0.5) * 50);
		return [22 * s, 72 * s, 40 * s];
	}),
	// (its two signs, plain: a white one with a chequered band along its top and its foot, and a white one with a blue band along its foot; a track's own
	// words on them are its own StartArmSign and StartArmSign2, in its source/textures/models)
	StartArmSign: picture(512, 220, (_u, _v, x, y) => {
		const s = 1 + 0.03 * grain(x / 512, y / 220, 139);
		const band = y < 34 || y >= 186;
		const yy = y < 34 ? y : y - 186;
		if (band && yy >= 6 && yy < 28) return (Math.floor(x / 11) + Math.floor((yy - 6) / 11)) % 2 ? [24 * s, 24 * s, 26 * s] : [236 * s, 236 * s, 232 * s];
		return [236 * s, 236 * s, 232 * s];
	}),
	StartArmSign2: picture(512, 168, (_u, _v, x, y) => {
		const s = 1 + 0.03 * grain(x / 512, y / 168, 141);
		return y > 146 ? [62 * s, 150 * s, 206 * s] : [236 * s, 236 * s, 232 * s];
	}),
};

// ---- the models ----------------------------------------------------------------------------------------------------

/** metres a building's walls go into the ground, for the slopes they stand on */
const BELOW = -0.6;
const MADE: Record<string, Model> = {};
const model = (id: string, fill: (m: Model) => void) => {
	const m: Model = new Map();
	fill(m);
	MADE[id] = m;
};

/** A window (its whole picture) or a door on a wall facing +z, -z, +x or -x: its middle along the wall, its sill, its width and height, the wall's plane. */
function pane(m: Model, way: "Z" | "z" | "X" | "x", mid: number, y: number, w: number, h: number, plane: number, material = "SiteWindow", tile = 0) {
	const o = 0.03;
	const p = part(m, material);
	if (way === "Z") rect(p, [mid - w / 2, y, plane + o], [w, 0, 0], [0, h, 0], tile);
	if (way === "z") rect(p, [mid + w / 2, y, plane - o], [-w, 0, 0], [0, h, 0], tile);
	if (way === "X") rect(p, [plane + o, y, mid + w / 2], [0, 0, -w], [0, h, 0], tile);
	if (way === "x") rect(p, [plane - o, y, mid - w / 2], [0, 0, w], [0, h, 0], tile);
}

/** metres a wall's top goes into the roof over it, so none shows between them */
const INTO = 0.03;
/** A sloping roof's under height at z: y0 at z0, y1 at z1. */
const underOf = (z0: number, z1: number, y0: number, y1: number) => (z: number) => y0 + ((y1 - y0) * (z - z0)) / (z1 - z0);

/** Walls round a rectangle, from y up into the roof over them (its under height at z); open: the sides left out (as box's). */
function wallsUnder(m: Model, material: string, x0: number, x1: number, z0: number, z1: number, y: number, under: (z: number) => number, tile = 2, open = "") {
	const p = part(m, material);
	const [f, b] = [under(z1) + INTO, under(z0) + INTO];
	if (!open.includes("Z")) rect(p, [x0, y, z1], [x1 - x0, 0, 0], [0, f - y, 0], tile);
	if (!open.includes("z")) rect(p, [x1, y, z0], [x0 - x1, 0, 0], [0, b - y, 0], tile);
	const side = (x: number, out: boolean) => {
		const q: V3[] = [
			[x, y, z1],
			[x, y, z0],
			[x, b, z0],
			[x, f, z1],
		];
		const uv = q.map(([, h, z]): V2 => [z / tile, -h / tile]);
		face(p, out ? q : q.toReversed(), out ? uv : uv.toReversed());
	};
	if (!open.includes("X")) side(x1, true);
	if (!open.includes("x")) side(x0, false);
}

// ---- windows you see into ------------------------------------------------------------------------------------------

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A flat quad facing want (its corners turned round if they face away), its UVs the world's metres over tile along its plane. */
function quad(p: Part, pts: V3[], want: V3, tile = 2) {
	const [a, , c, d] = pts as [V3, V3, V3, V3];
	const q = dot(cross(sub(c, a), sub(d, a)), want) < 0 ? pts.toReversed() : pts;
	const flat = Math.abs(want[1]) > 0.7;
	const u: V3 = flat ? [1, 0, 0] : unit(cross([0, 1, 0], want));
	const v: V3 = flat ? [0, 0, 1] : [0, 1, 0];
	face(
		p,
		q,
		q.map((k): V2 => [dot(k, u) / tile, -dot(k, v) / tile]),
	);
}

/** A side of a box round the origin (x and z its half sizes, as the walls' Z, z, X and x name them): its corner on its left seen from outside, along it,
 * out of it, its length. */
type Side = "Z" | "X" | "z" | "x";
function sideOf(s: Side, x: number, z: number): { a: V3; along: V3; n: V3; L: number } {
	if (s === "Z") return { a: [-x, 0, z], along: [1, 0, 0], n: [0, 0, 1], L: 2 * x };
	if (s === "X") return { a: [x, 0, z], along: [0, 0, -1], n: [1, 0, 0], L: 2 * z };
	if (s === "z") return { a: [x, 0, -z], along: [-1, 0, 0], n: [0, 0, -1], L: 2 * x };
	return { a: [-x, 0, -z], along: [0, 0, 1], n: [-1, 0, 0], L: 2 * z };
}
/** A point on a side: s along it, at height h, o out of its outer face (in: less than 0). */
const onSide = (sd: ReturnType<typeof sideOf>, s: number, h: number, o = 0): V3 => [
	sd.a[0] + sd.along[0] * s + sd.n[0] * o,
	h,
	sd.a[2] + sd.along[2] * s + sd.n[2] * o,
];

/** A hole in a wall: from s0 to s1 along its side, from its sill h0 to its head h1. */
type Hole = [number, number, number, number];
/** a window's frame, its side; the walls' thickness where they have windows */
const FRAME = 0.06;
const WALL = 0.15;

/** Walls round a box from y0 to y1, holes in them: outside of the material out, inside (WALL in) of inside, the holes' reveals between. */
function holedWalls(m: Model, out: string, inside: string, x: number, z: number, y0: number, y1: number, holes: Partial<Record<Side, Hole[]>>) {
	const [po, pi] = [part(m, out), part(m, inside)];
	for (const s of ["Z", "X", "z", "x"] as Side[]) {
		const sd = sideOf(s, x, z);
		const hs = holes[s] ?? [];
		for (const [s0, s1, h0, h1] of hs) {
			const at = (a: number, h: number, o: number) => onSide(sd, a, h, o);
			quad(po, [at(s0, h0, 0), at(s1, h0, 0), at(s1, h0, -WALL), at(s0, h0, -WALL)], [0, 1, 0], 1);
			quad(po, [at(s0, h1, 0), at(s1, h1, 0), at(s1, h1, -WALL), at(s0, h1, -WALL)], [0, -1, 0], 1);
			quad(po, [at(s0, h0, 0), at(s0, h1, 0), at(s0, h1, -WALL), at(s0, h0, -WALL)], sd.along, 1);
			quad(po, [at(s1, h0, 0), at(s1, h1, 0), at(s1, h1, -WALL), at(s1, h0, -WALL)], mulOf(sd.along, -1), 1);
		}
		const xs = [...new Set([0, sd.L, ...hs.flatMap((h) => [h[0], h[1]])])].sort((a, b) => a - b);
		const ys = [...new Set([y0, y1, ...hs.flatMap((h) => [h[2], h[3]])])].sort((a, b) => a - b);
		for (let i = 0; i + 1 < xs.length; i++)
			for (let j = 0; j + 1 < ys.length; j++) {
				const [xa, xb, ya, yb] = [xs[i] as number, xs[i + 1] as number, ys[j] as number, ys[j + 1] as number];
				const [xm, ym] = [(xa + xb) / 2, (ya + yb) / 2];
				if (hs.some(([s0, s1, h0, h1]) => s0 < xm && xm < s1 && h0 < ym && ym < h1)) continue;
				const cell = (o: number): V3[] => [onSide(sd, xa, ya, o), onSide(sd, xb, ya, o), onSide(sd, xb, yb, o), onSide(sd, xa, yb, o)];
				quad(po, cell(0), sd.n, 3);
				quad(pi, cell(-WALL), mulOf(sd.n, -1), 3);
			}
	}
}
const mulOf = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

/** A bar of the frame from one point to another, FRAME square. */
function bar(p: Part, from: V3, to: V3) {
	const axis = unit(sub(to, from));
	const s1 = unit(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
	const s2 = cross(axis, s1);
	const f = FRAME / 2;
	const off = (q: V3, a: number, b: number): V3 => [0, 1, 2].map((k) => (q[k] as number) + (s1[k] as number) * a + (s2[k] as number) * b) as V3;
	for (const [a, b, n] of [
		[f, 0, s1],
		[-f, 0, mulOf(s1, -1)],
		[0, f, s2],
		[0, -f, mulOf(s2, -1)],
	] as [number, number, V3][]) {
		const [c, d] = a ? [b - f, b + f] : [a - f, a + f];
		const [e0, e1] = a ? [off(from, a, c), off(from, a, d)] : [off(from, c, b), off(from, d, b)];
		const [e2, e3] = a ? [off(to, a, d), off(to, a, c)] : [off(to, d, b), off(to, c, b)];
		quad(p, [e0, e1, e2, e3], n, 0.5);
	}
}

/** A pane of glass on four points, both its faces. */
function glass(m: Model, pts: V3[]) {
	const p = part(m, "SiteGlass");
	const [a, , c, d] = pts as [V3, V3, V3, V3];
	const n = unit(cross(sub(c, a), sub(d, a)));
	quad(p, pts, n, 1);
	quad(p, pts, mulOf(n, -1), 1);
}

/** A window in a hole of a side: its frame round it, bars down it between its bays (at s), a transom across (at h); over the transom, when top is given
 * (its height, and how far each bay's top light is open, degrees), each bay's top light, hinged at the hole's top and opened out (as the tower's are). */
function windowIn(m: Model, sd: ReturnType<typeof sideOf>, hole: Hole, bars: number[], top?: [number, number[]]) {
	const [s0, s1, h0, h1] = hole;
	const fr = part(m, "SiteFrame");
	// (the frame and its glass a little in from the wall's face, so its reveal shows round it)
	const IN = -0.05;
	const at = (s: number, h: number, o = IN) => onSide(sd, s, h, o);
	const f = FRAME / 2;
	const fixedTop = top ? h1 - top[0] : h1;
	for (const [p, q] of [
		[at(s0, h0), at(s1, h0)],
		[at(s0, h1), at(s1, h1)],
		[at(s0, h0), at(s0, h1)],
		[at(s1, h0), at(s1, h1)],
	] as [V3, V3][])
		bar(fr, p, q);
	if (top) bar(fr, at(s0, fixedTop), at(s1, fixedTop));
	for (const s of bars) bar(fr, at(s, h0), at(s, h1));
	const ss = [s0, ...bars, s1];
	for (let i = 0; i + 1 < ss.length; i++) {
		const [a, b] = [(ss[i] as number) + f, (ss[i + 1] as number) - f];
		glass(m, [at(a, h0 + f), at(b, h0 + f), at(b, fixedTop - f), at(a, fixedTop - f)]);
		if (!top) continue;
		const th = top[0] - 2 * f;
		const r = ((top[1][i] ?? 0) * Math.PI) / 180;
		// (its top light: down from the hinge at the hole's head, its foot swung out)
		const tl = (s: number, k: number) => at(s, h1 - f - k * th * Math.cos(r), IN + k * th * Math.sin(r));
		const c = [tl(a, 1), tl(b, 1), tl(b, 0), tl(a, 0)];
		if (r > 0) for (let k = 0; k < 4; k++) bar(fr, c[k] as V3, c[(k + 1) % 4] as V3);
		const g = r > 0 ? [tl(a + f, 1 - f / th), tl(b - f, 1 - f / th), tl(b - f, f / th), tl(a + f, f / th)] : c;
		glass(m, g);
	}
}

/** A room inside a box's walls: its floor and ceiling, and its ceiling lamps, at lamps along x (its middle unless said; lit at night: their lights are the
 * catalogue's, each under its lamp). */
function room(m: Model, x: number, z: number, floor: number, ceiling: number, lamps = [0]) {
	const [ix, iz] = [x - WALL, z - WALL];
	const corners = (y: number): V3[] => [
		[-ix, y, -iz],
		[ix, y, -iz],
		[ix, y, iz],
		[-ix, y, iz],
	];
	quad(part(m, "SiteConcrete"), corners(floor), [0, 1, 0], 2);
	quad(part(m, "SitePlaster"), corners(ceiling), [0, -1, 0], 2);
	for (const l of lamps) box(m, "SiteLamp", [l - 0.3, ceiling - 0.08, -0.3], [l + 0.3, ceiling, 0.3], 0, "Y");
}

/** A window's hole on a side of a box (as pane() places a window): its middle along the wall (x on Z and z, z on X and x), its sill, width and height. */
function holeAt(way: Side, x: number, z: number, mid: number, y: number, w: number, h: number): Hole {
	const s = way === "Z" ? mid + x : way === "z" ? x - mid : way === "X" ? z - mid : mid + z;
	return [s - w / 2, s + w / 2, y, y + h];
}

/** A gabled house with windows you see into: half as long and deep; its walls round it from y, holes in them, up into its roof, its gable ends up to its ridge, its
 * roof; inside, a ceiling at the walls' top. Each window two panes, but for the holes left bare (a hatch). The walls' top. */
function gableHoled(
	m: Model,
	wall: string,
	x: number,
	z: number,
	y: number,
	eave: number,
	ridge: number,
	over: number,
	holes: Partial<Record<Side, Hole[]>>,
	roof = "SiteRoofLight",
	bare: Hole[] = [],
) {
	const top = underOf(0, z + over, ridge, eave)(z) + INTO;
	holedWalls(m, wall, "SitePlaster", x, z, y, top, holes);
	const p = part(m, wall);
	for (const s of [1, -1]) {
		const X = s * x;
		const tri: V3[] = [
			[X, top - INTO, s * z],
			[X, top - INTO, -s * z],
			[X, ridge + INTO, 0],
		];
		face(
			p,
			tri,
			tri.map((q): V2 => [q[2] / 3, -q[1] / 3]),
		);
	}
	slope(m, roof, -x - over, x + over, 0, z + over, ridge, eave);
	slope(m, roof, -x - over, x + over, -z - over, 0, eave, ridge);
	for (const [s, hs] of Object.entries(holes) as [Side, Hole[]][])
		for (const h of hs) if (!bare.includes(h)) windowIn(m, sideOf(s, x, z), h, [h[0] + (h[1] - h[0]) / 2]);
	return top;
}

// the race direction's tower: two storeys of blue grey plaster, a roof slab over it. Its upper room's windows in a band round three sides, each bay's top
// light hinged at its top and opened out (as in the March onboard's first still), the lower room's two windows and its door; glass you see the rooms
// through, plastered, a lamp in each ceiling.
const TOWER_OPEN: Partial<Record<Side, number[]>> = { Z: [28, 0, 35, 12], X: [0, 30, 18], x: [22, 0, 0] };
model("race_tower", (m) => {
	const [x, z] = [2.4, 2.1];
	const upper = (s: Side): Hole => {
		const L = sideOf(s, x, z).L;
		return [0.35, L - 0.35, 3.75, 5.3];
	};
	const holes: Partial<Record<Side, Hole[]>> = {
		Z: [upper("Z"), [0.6, 2.6, 1.2, 2.3]],
		X: [upper("X")],
		x: [upper("x"), [1.65, 2.95, 1.45, 2.3]],
	};
	holedWalls(m, "SiteWallBlue", "SitePlaster", x, z, BELOW, 5.8, holes);
	wallsUnder(m, "SiteWallBlue", -x, x, -z, z, 5.8, underOf(-z - 0.45, z + 0.55, 5.8, 6.2), 3);
	slope(m, "SiteSlab", -x - 0.45, x + 0.45, -z - 0.45, z + 0.55, 5.8, 6.2, 0.18);
	for (const [s, hs] of Object.entries(holes) as [Side, Hole[]][]) {
		const sd = sideOf(s, x, z);
		const [u, ...low] = hs as [Hole, ...Hole[]];
		const bays = (TOWER_OPEN[s] ?? []).length;
		windowIn(
			m,
			sd,
			u,
			Array.from({ length: bays - 1 }, (_, i) => u[0] + ((u[1] - u[0]) * (i + 1)) / bays),
			[0.75, TOWER_OPEN[s] ?? []],
		);
		for (const h of low) windowIn(m, sd, h, [h[0] + (h[1] - h[0]) / 2]);
	}
	pane(m, "X", -0.9, 0, 0.9, 2.1, x, "SiteDoor", 2);
	room(m, x, z, 0.02, 2.95);
	room(m, x, z, 3.1, 5.75);
	// (a band between the storeys)
	box(m, "SiteWallDark", [-x - 0.04, 2.95, -z - 0.04], [x + 0.04, 3.1, z + 0.04], 2);
});

// the grandstand: seven concrete steps with planked risers: a panel 6 m long (longer than it is deep, so it is turned along its
// curve), its lowest row to the front
const ROWS = 7;
const TREAD = 0.8;
const RISE = 0.37;
model("grandstand_steps", (m) => {
	const L = 6;
	const D = ROWS * TREAD;
	const concrete = part(m, "SiteConcrete");
	const plank = part(m, "SitePlank");
	for (let i = 0; i < ROWS; i++) {
		const front = D / 2 - i * TREAD;
		const y = i ? i * RISE : BELOW;
		const top = (i + 1) * RISE;
		rect(plank, [-L / 2, y, front], [L, 0, 0], [0, top - y, 0], 2);
		rect(concrete, [-L / 2, top, front], [L, 0, 0], [0, 0, -TREAD], 2);
		box(m, "SiteConcrete", [-L / 2, top - 0.06, front - 0.02], [L / 2, top + 0.02, front + 0.06], 2, "xX");
		// (its ends: each step's side)
		rect(concrete, [L / 2, BELOW, front], [0, 0, -TREAD], [0, top - BELOW, 0], 2);
		rect(concrete, [-L / 2, BELOW, front - TREAD], [0, 0, TREAD], [0, top - BELOW, 0], 2);
	}
	rect(plank, [L / 2, BELOW, -D / 2], [-L, 0, 0], [0, ROWS * RISE - BELOW, 0], 2);
});

/** An end of it, 8 m long: its rows ending one by one, the lowest farthest out, as where it runs into a bank; to: the way it ends (-1: at -x, 1: at +x). */
function standEnd(m: Model, to: 1 | -1) {
	const L = 8;
	const D = ROWS * TREAD;
	const concrete = part(m, "SiteConcrete");
	const plank = part(m, "SitePlank");
	const reach = (i: number) => L / 2 - (i * L) / ROWS;
	for (let i = 0; i < ROWS; i++) {
		const front = D / 2 - i * TREAD;
		const y = i ? i * RISE : BELOW;
		const top = (i + 1) * RISE;
		const [x0, x1] = to < 0 ? [-reach(i), L / 2] : [-L / 2, reach(i)];
		rect(plank, [x0, y, front], [x1 - x0, 0, 0], [0, top - y, 0], 2);
		rect(concrete, [x0, top, front], [x1 - x0, 0, 0], [0, 0, -TREAD], 2);
		box(m, "SiteConcrete", [x0, top - 0.06, front - 0.02], [x1, top + 0.02, front + 0.06], 2, to < 0 ? "X" : "x");
		// (its end, and its back where the row over it has ended)
		if (to < 0) rect(concrete, [x0, BELOW, front - TREAD], [0, 0, TREAD], [0, top - BELOW, 0], 2);
		else rect(concrete, [x1, BELOW, front], [0, 0, -TREAD], [0, top - BELOW, 0], 2);
		const [b0, b1] = to < 0 ? [x0, i + 1 < ROWS ? -reach(i + 1) : x1] : [i + 1 < ROWS ? reach(i + 1) : x0, x1];
		rect(plank, [b1, BELOW, front - TREAD], [b0 - b1, 0, 0], [0, top - BELOW, 0], 2);
	}
}
model("grandstand_start", (m) => standEnd(m, -1));
model("grandstand_end", (m) => standEnd(m, 1));

/** Trapezoidal sheets sloping in z, their ribs from back to front (their ends a row of teeth along the front and the back), from x0 to x1: under, the
 * height of their foot at z. Seen from above and from below. */
function ribbed(m: Model, material: string, x0: number, x1: number, z0: number, z1: number, under: (z: number) => number) {
	const p = part(m, material);
	const [PITCH, DEEP] = [1, 0.12];
	// (one rib across: its foot, up, its top, down)
	const prof: V2[] = [
		[0, 0],
		[0.32, 0],
		[0.44, DEEP],
		[0.88, DEEP],
		[1, 0],
	];
	const n = Math.max(1, Math.round((x1 - x0) / PITCH));
	const w = (x1 - x0) / n;
	const L = Math.hypot(z1 - z0, under(z1) - under(z0));
	for (let i = 0; i < n; i++)
		for (let k = 0; k + 1 < prof.length; k++) {
			const [[a, ya], [b, yb]] = [prof[k] as V2, prof[k + 1] as V2];
			const [xa, xb] = [x0 + (i + a) * w, x0 + (i + b) * w];
			const q: V3[] = [
				[xa, under(z1) + ya, z1],
				[xb, under(z1) + yb, z1],
				[xb, under(z0) + yb, z0],
				[xa, under(z0) + ya, z0],
			];
			const uv: V2[] = [
				[xa / 2, 0],
				[xb / 2, 0],
				[xb / 2, L / 2],
				[xa / 2, L / 2],
			];
			face(p, q, uv);
			face(p, q.toReversed(), uv.toReversed());
		}
}

/** A canopy's lamps, one in the middle of each bay: "tubes", a batten of two fluorescent tubes 2.4 m long across the roof, under the middle of its sheets;
 * round, a round lamp under its sheets, at z round(x). Lit at night: their lights are the catalogue's (Building lamps), under each lamp. */
type CanopyLamps = "tubes" | { round: (x: number) => number };

/** A long roof of sheets on two rows of posts, low to its front: L by D. Its sheets light trapezoidal fibre cement, a deep beam under their front and back edges;
 * its lamps, if it has them, in the middle of its bays. */
function canopy(m: Model, L: number, D: number, low: number, high: number, lamps?: CanopyLamps) {
	const bays = Math.round(L / 3.8);
	const under = (z: number) => high + ((low - high) * (z + D / 2)) / D;
	ribbed(m, "SiteRoofSheet", -L / 2, L / 2, -D / 2, D / 2, under);
	for (const z of [-D / 2 + 0.05, D / 2 - 0.05]) box(m, "SiteSteelDark", [-L / 2, under(z) - 0.42, z - 0.05], [L / 2, under(z) - 0.005, z + 0.05], 1);
	for (let i = 0; i <= bays; i++) {
		const x = -L / 2 + 0.25 + ((L - 0.5) * i) / bays;
		for (const z of [-D / 2 + 0.9, D / 2 - 0.9]) box(m, "SiteSteelDark", [x - 0.12, BELOW, z - 0.12], [x + 0.12, under(z) + INTO, z + 0.12], 1, "yY");
		// (a beam under the sheets, from back to front, dropping with them)
		const [b, f] = [-D / 2 + 0.3, D / 2 - 0.3];
		for (const s of [1, -1]) {
			const X = x + s * 0.07;
			const q: V3[] = [
				[X, under(f) - 0.3, f],
				[X, under(b) - 0.3, b],
				[X, under(b), b],
				[X, under(f), f],
			];
			face(part(m, "SiteSteelDark"), s > 0 ? q : q.toReversed(), WHOLE);
		}
	}
	for (const z of [-D / 2 + 0.9, D / 2 - 0.9]) box(m, "SiteSteelDark", [-L / 2 + 0.1, under(z) - 0.3, z - 0.06], [L / 2 - 0.1, under(z) - 0.05, z + 0.06], 1);
	if (!lamps) return;
	for (let i = 0; i < bays; i++) {
		const x = -L / 2 + 0.25 + ((L - 0.5) * (i + 0.5)) / bays;
		if (lamps !== "tubes") {
			const z = lamps.round(x);
			round(m, "SiteLamp", [x, under(z) + INTO, z], [x, under(z) - 0.07, z], 0.13, 0.13, 10);
			continue;
		}
		// (its housing, white metal, along the sheets' slope; its two tubes under it)
		const [z0, z1, w] = [-1.2, 1.2, 0.08];
		const housing = part(m, "SiteFrame");
		const at = (dx: number, z: number, dy: number): V3 => [x + dx, under(z) + dy, z];
		quad(housing, [at(-w, z0, -0.07), at(w, z0, -0.07), at(w, z1, -0.07), at(-w, z1, -0.07)], [0, -1, 0], 1);
		for (const s of [-1, 1]) quad(housing, [at(s * w, z0, INTO), at(s * w, z0, -0.07), at(s * w, z1, -0.07), at(s * w, z1, INTO)], [s, 0, 0], 1);
		for (const [z, s] of [
			[z0, -1],
			[z1, 1],
		] as const)
			quad(housing, [at(-w, z, INTO), at(w, z, INTO), at(w, z, -0.07), at(-w, z, -0.07)], [0, 0, s], 1);
		for (const s of [-1, 1]) round(m, "SiteLamp", at(s * 0.04, z0 + 0.05, -0.085), at(s * 0.04, z1 - 0.05, -0.085), 0.016, 0.016, 6, false);
	}
}

// the pit's roof along the pit lane: open all round, a batten of two tubes in each bay (the onboards of 15 March and 17 May 2026)
model("pit_canopy", (m) => canopy(m, 45.6, 7.3, 2.9, 3.6, "tubes"));

// the pit's other roof: a low wall along its back, metal doors shut at one end of it; a round lamp in each bay, in the middle of the roof (seen from the lane
// under its front beam), before the doors over the boxes
model("pit_boxes", (m) => {
	const [L, D] = [46.3, 7.1];
	canopy(m, L, D, 2.9, 3.6, { round: (x) => (x > L / 2 - 11.6 ? 2.1 : 0) });
	box(m, "SiteWallDark", [-L / 2 + 0.2, BELOW, -D / 2 + 0.4], [L / 2 - 0.2, 1.1, -D / 2 + 0.6], 2, "y");
	wallsUnder(m, "SiteWallDark", L / 2 - 11.6, L / 2 - 0.2, -D / 2 + 0.6, 1.6, BELOW, underOf(-D / 2, D / 2, 3.6, 2.9));
	for (let i = 0; i < 3; i++) pane(m, "Z", L / 2 - 2.1 - i * 3.8, 0, 3.4, 2.5, 1.6, "SiteDoor", 2);
});

// the lounge: a long gabled house of grey plaster under an old grey roof, its rooms seen through their windows: at its east end the bar in front (to the
// track, under the roof's north slope: its counter out through a hatch, a roller shutter rolled up over it, stools before it) and the office behind it, then
// the men's and the women's locker rooms (their windows high), a store at its west end; the veranda out of the middle of its front, open, its light roof on
// posts out to the fence, where people watch at its tables; a lean-to on the house's back at its west end (as the satellite and the onboards have them)
model("lounge", (m) => {
	const [x, z, eave] = [17.5, 4.85, 2.85];
	const WALLS = "SiteWallGrey";
	const win = (way: Side, mid: number) => holeAt(way, x, z, mid, 1.1, 1.8, 1.1);
	// (a locker room's: high, narrow)
	const high = (way: Side, mid: number) => holeAt(way, x, z, mid, 1.85, 1.2, 0.5);
	// (the bar's hatch, near the veranda's east end)
	const hatch = holeAt("Z", x, z, -8.8, 1.0, 2.6, 1.05);
	const top = gableHoled(
		m,
		WALLS,
		x,
		z,
		BELOW,
		eave,
		4.1,
		0.5,
		{
			Z: [win("Z", -15.4), hatch, high("Z", -1.6), high("Z", 6.6), win("Z", 15)],
			z: [win("z", -14), win("z", -9.5), high("z", -4), high("z", 0), high("z", 4), high("z", 8), win("z", 14)],
			X: [win("X", 1.8)],
			x: [win("x", 3.4)],
		},
		"SiteRoofGrey",
		[hatch],
	);
	const ceiling = top - INTO - 0.05;
	room(m, x, z, 0.02, ceiling, [-14, -7, 0, 7, 14]);
	// (its doors: the bar's, the locker rooms', the store's to the yard, at its west end; the office's at its east end)
	for (const X of [-12.6, -4.4, 4, 12.6]) pane(m, "Z", X, 0, 0.9, 2.1, z, "SiteDoor", 2);
	pane(m, "X", -2.4, 0, 0.9, 2.1, x, "SiteDoor", 2);
	pane(m, "x", -2.4, 0, 0.9, 2.1, -x, "SiteDoor", 2);
	// (inside: the walls between its rooms, the bar's to the office along the house, a door through it; the locker rooms' lockers along their back walls, a
	// bench before them; the office's desk and cabinet)
	const [ix, iz] = [x - WALL, z - WALL];
	for (const X of [-6.5, 2, 10.4]) box(m, "SitePlaster", [X - 0.05, 0.02, -iz], [X + 0.05, ceiling, iz], 2);
	const bz = 0.6;
	box(m, "SitePlaster", [-ix, 0.02, bz - 0.05], [-6.55, ceiling, bz + 0.05], 2);
	pane(m, "Z", -7.6, 0, 0.8, 2.0, bz + 0.05, "SiteDoor", 2);
	pane(m, "z", -7.6, 0, 0.8, 2.0, bz - 0.05, "SiteDoor", 2);
	for (const [a, b] of [
		[-6.2, -0.6],
		[2.4, 9.6],
	] as V2[]) {
		box(m, "SiteSteel", [a, 0.02, -iz], [b, 1.85, -iz + 0.45], 0.5, "z");
		box(m, "SiteWood", [a + 0.3, 0.02, -iz + 1.4], [b - 0.3, 0.45, -iz + 1.75], 1);
	}
	box(m, "SiteWood", [-15.8, 0.72, -3.4], [-14, 0.77, -2.6], 1);
	box(m, "SiteSteelDark", [-15.7, 0.02, -3.3], [-15.6, 0.72, -2.7], 1);
	box(m, "SiteSteelDark", [-14.2, 0.02, -3.3], [-14.1, 0.72, -2.7], 1);
	box(m, "SiteSteel", [-ix, 0.02, -1.4], [-ix + 0.5, 1.3, -0.4], 0.5, "x");

	// (the bar: its lamp; the counter through the hatch, its top out over the sill, the shutter's box over it outside; two fridges, the drinks' red one, along
	// the wall to the office, shelves of bottles beside them; a dark board of its prices by its east window; stools before the hatch, outside)
	box(m, "SiteLamp", [-12.7, ceiling - 0.08, 2.4], [-12.1, ceiling, 3.0], 0, "Y");
	const [h0, h1] = [hatch[0] - x, hatch[1] - x];
	box(m, "SiteWood", [h0 - 0.05, 1.0, z - 0.6], [h1 + 0.05, 1.06, z + 0.35], 1);
	box(m, "SiteWallWhite", [h0, 0.02, z - 0.6], [h1, 1.0, z - WALL], 1, "y");
	box(m, "SiteDoor", [h0 - 0.05, 2.05, z], [h1 + 0.05, 2.3, z + 0.18], 1);
	box(m, "SiteWallWhite", [-16.6, 0.02, bz + 0.05], [-15.8, 1.85, bz + 0.75], 1, "y");
	box(m, "SiteRed", [-15.6, 0.02, bz + 0.05], [-14.8, 1.85, bz + 0.75], 1, "y");
	pane(m, "Z", -15.2, 0.25, 0.6, 1.45, bz + 0.75, "SiteGlass", 1);
	for (const y of [1.35, 1.75]) {
		box(m, "SiteWood", [-14.4, y, bz + 0.05], [-10.2, y + 0.04, bz + 0.33], 1);
		for (let k = 0; k < 14; k++) {
			const X = -14.25 + k * 0.29;
			const c = ["SiteGreen", "SiteAmber", "SiteRed", "SiteTint"][k % 4] as string;
			box(m, c, [X - 0.04, y + 0.04, bz + 0.15], [X + 0.04, y + 0.32, bz + 0.23], 0, "y");
		}
	}
	pane(m, "X", 1.6, 1.2, 0.75, 0.85, -ix, "SiteTint", 1);
	for (const X of [h0 + 0.5, (h0 + h1) / 2, h1 - 0.5]) {
		round(m, "SiteSteelDark", [X, -0.1, z + 0.75], [X, 0.72, z + 0.75], 0.03, 0.03, 6, false);
		round(m, "SiteSeat", [X, 0.72, z + 0.75], [X, 0.77, z + 0.75], 0.18, 0.18, 10);
	}

	// (the veranda: its floor, its posts up into its low roof, which leans on the house's wall under its eaves; along the middle of the house, its eave out to
	// the fence before it: the fence runs straight across the yard where the house is turned, so the veranda is deeper to the west, its eave at z = edge(x))
	const [a, b] = [-6.3, 9.4];
	const bx0 = b + 0.4;
	const edge = (X: number) => 9.38 + 0.0996 * (X + 6.25);
	const under = underOf(z, edge(b + 0.4), 2.76, 2.42);
	{
		const p = part(m, "SiteRoofLight");
		const t = 0.08;
		const [x0, x1] = [a - 0.4, b + 0.4];
		const at = (X: number, front: boolean, over: number): V3 => {
			const Z = front ? edge(X) : z;
			return [X, under(Z) + over, Z];
		};
		const L = Math.hypot(edge(x1) - z, under(edge(x1)) - under(z));
		const uv = WHOLE.map(([u, v]): V2 => [(u * (x1 - x0)) / 2, (v * L) / 2]);
		const quad4 = (...c: [number, boolean, number][]) =>
			face(
				p,
				c.map((q) => at(...q)),
				uv,
			);
		quad4([x0, true, t], [x1, true, t], [x1, false, t], [x0, false, t]);
		quad4([x0, false, 0], [x1, false, 0], [x1, true, 0], [x0, true, 0]);
		quad4([x0, true, 0], [x1, true, 0], [x1, true, t], [x0, true, t]);
		quad4([x1, true, 0], [x1, false, 0], [x1, false, t], [x1, true, t]);
		quad4([x0, false, 0], [x0, true, 0], [x0, true, t], [x0, false, t]);
	}
	{
		const p = part(m, "SiteConcrete");
		const plan: V2[] = [
			[a, z],
			[bx0, z],
			[bx0, edge(bx0) - 0.05],
			[a, edge(a) - 0.05],
		];
		faceOut(
			p,
			plan.map(([X, Z]): V3 => [X, 0.15, Z]),
			plan.map(([X, Z]): V2 => [X / 2, Z / 2]),
			[0, 1, 0],
		);
		plan.forEach(([X, Z], i) => {
			const [X1, Z1] = plan[(i + 1) % plan.length] as V2;
			const s = Math.hypot(X1 - X, Z1 - Z) / 2;
			faceOut(
				p,
				[
					[X, BELOW, Z],
					[X1, BELOW, Z1],
					[X1, 0.15, Z1],
					[X, 0.15, Z],
				],
				[
					[0, BELOW / 2],
					[s, BELOW / 2],
					[s, 0.075],
					[0, 0.075],
				],
				[(Z1 - Z) * 1, 0, -(X1 - X)],
			);
		});
	}
	for (let i = 0; i <= 6; i++) {
		const X = a + 0.1 + ((b - a - 0.2) * i) / 6;
		const f = edge(X) - 0.25;
		box(m, "SitePost", [X - 0.07, 0.1, f - 0.14], [X + 0.07, under(f - 0.14) + INTO, f], 1, "yY");
	}
	for (let i = 0; i < 4; i++) {
		// (a table and its benches)
		const X = a + 1.9 + i * 3.6;
		box(m, "SiteWood", [X - 0.8, 0.82, 6.2], [X + 0.8, 0.88, 7], 1);
		box(m, "SiteWood", [X - 0.06, 0.15, 6.5], [X + 0.06, 0.82, 6.7], 1, "yY");
		for (const Z of [5.6, 7.35]) {
			box(m, "SiteWood", [X - 0.8, 0.5, Z], [X + 0.8, 0.56, Z + 0.3], 1);
			for (const s of [-0.55, 0.55]) box(m, "SiteWood", [X + s - 0.04, 0.15, Z + 0.1], [X + s + 0.04, 0.5, Z + 0.2], 1, "yY");
		}
	}

	// (the lean-to on the house's back at its west end: grey walls, a light roof, a door)
	const lu = underOf(-z - 1.95, -z, 2.3, 2.55);
	wallsUnder(m, WALLS, 13.5, x, -z - 1.95, -z, BELOW, lu, 2, "Z");
	slope(m, "SiteRoofLight", 13.35, x + 0.15, -z - 2.2, -z, lu(-z - 2.2), lu(-z));
	pane(m, "z", 15.5, 0, 0.9, 2.0, -z - 1.95, "SiteDoor", 2);
});

// a white gabled shed over a brick foot, windows along it
model("shed_gable", (m) => {
	const [x, z, eave] = [8.65, 4.85, 3.35];
	// (its brick foot a centimetre out over its white walls, which go down with it, so the room inside is walled all the way down)
	box(m, "SiteBrick", [-x - 0.01, BELOW, -z - 0.01], [x + 0.01, 1, z + 0.01], 1, "yY");
	const win = (way: Side, mid: number) => holeAt(way, x, z, mid, 1.5, 1.6, 1.1);
	const top = gableHoled(m, "SiteWallWhite", x, z, BELOW, eave, 4.5, 0.35, {
		Z: [-6, -2, 2, 6].map((a) => win("Z", a)),
		z: [-6, -2, 2, 6].map((a) => win("z", a)),
	});
	room(m, x, z, 0.02, top - INTO - 0.05, [-5, 0, 5]);
	pane(m, "X", 0, 0, 3.2, 2.8, x, "SiteDoor", 2);
});

// an old shed open to its front: a low roof of sheets, its back and ends walled
model("shed_open", (m) => {
	const [x, z] = [6.95, 3.5];
	const under = underOf(-z - 0.2, z + 0.5, 2.6, 3.1);
	slope(m, "SiteRoof", -x - 0.2, x + 0.2, -z - 0.2, z + 0.5, 2.6, 3.1);
	wallsUnder(m, "SiteWallDark", -x, x, -z, -z + 0.15, BELOW, under);
	for (const s of [x - 0.15, -x]) wallsUnder(m, "SiteWallDark", s, s + 0.15, -z + 0.15, z - 0.2, BELOW, under, 2, "z");
	for (let i = 0; i <= 4; i++) {
		const X = -x + 0.15 + ((2 * x - 0.3) * i) / 4;
		box(m, "SitePost", [X - 0.08, BELOW, z - 0.25], [X + 0.08, under(z - 0.25) + INTO, z - 0.1], 1, "yY");
	}
	rect(part(m, "SiteGround"), [-x, 0.04, z], [2 * x, 0, 0], [0, 0, -2 * z], 2);
});

// the white kiosk by the fence
model("kiosk", (m) => {
	const [x, z] = [1.2, 1];
	// (its window glass you see into it through, a lamp in its ceiling)
	const win = holeAt("Z", x, z, 0.65, 1.3, 0.6, 0.7);
	holedWalls(m, "SiteWallWhite", "SitePlaster", x, z, BELOW, 2.5, { Z: [win] });
	windowIn(m, sideOf("Z", x, z), win, []);
	room(m, x, z, 0.02, 2.48);
	box(m, "SiteSlab", [-x - 0.15, 2.5, -z - 0.15], [x + 0.15, 2.62, z + 0.15], 2);
	pane(m, "Z", -0.45, 0, 0.8, 2, z, "SiteDoor", 2);
	pane(m, "x", 0, 1.1, 0.55, 0.9, -x, "SiteRed", 1);
});

// the gazebo behind the grandstand: a tiled roof of four slopes on wooden posts, a rail round it
model("gazebo", (m) => {
	const [w, eave, top, over] = [1.9, 2.3, 3.5, 0.6];
	const e = w + over;
	const tiles = part(m, "SiteTiles");
	const wood = part(m, "SiteWood");
	for (let k = 0; k < 4; k++) {
		const [c, s] = [Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)];
		const at = (x: number, y: number, z: number): V3 => [x * c + z * s, y, -x * s + z * c];
		const uv: V2[] = [
			[0, 2.5],
			[e * 2, 2.5],
			[e, 0],
		];
		face(tiles, [at(-e, eave, e), at(e, eave, e), at(0, top, 0)], uv);
		face(wood, [at(e, eave - 0.02, e), at(-e, eave - 0.02, e), at(0, top - 0.02, 0)], uv);
		box(m, "SiteWood", [c * w - s * w - 0.08, BELOW, s * w + c * w - 0.08], [c * w - s * w + 0.08, eave + 0.26, s * w + c * w + 0.08], 1, "yY");
		// (a rail along three sides, its front left open)
		if (k) {
			const r = at(0, 0, w);
			const [hx, hz] = [k % 2 ? 0.04 : w, k % 2 ? w : 0.04];
			box(m, "SiteWood", [r[0] - hx, 0.8, r[2] - hz], [r[0] + hx, 0.9, r[2] + hz], 1);
		}
	}
	box(m, "SiteSlab", [-w - 0.2, BELOW, -w - 0.2], [w + 0.2, 0.08, w + 0.2], 2, "y");
});

// the water tower: a pale green tank on a lattice of steel, its legs banded red and white, each bay crossed on its four sides
model("water_tower", (m) => {
	const [w, h, bays] = [1.3, 6.4, 6];
	/** the legs' half spread at y: narrowing up */
	const at = (y: number) => w * (1 - (0.15 * (y - BELOW)) / (h - BELOW));
	const level = (i: number) => (i ? (h * i) / bays : BELOW);
	for (let i = 0; i < bays; i++) {
		const [y0, y1] = [level(i), level(i + 1)];
		const [k0, k1] = [at(y0), at(y1)];
		const band = i % 2 ? "SiteWallWhite" : "SiteRed";
		for (const sx of [-1, 1]) for (const sz of [-1, 1]) round(m, band, [sx * k0, y0, sz * k0], [sx * k1, y1, sz * k1], 0.09, 0.09, 6, false);
		// (a ring of rails at the bay's top, and its four sides crossed)
		const yb = Math.max(y0, 0.2);
		const kb = at(yb);
		for (const s of [-1, 1]) {
			round(m, "SiteRed", [-k1, y1, s * k1], [k1, y1, s * k1], 0.04, 0.04, 5, false);
			round(m, "SiteRed", [s * k1, y1, -k1], [s * k1, y1, k1], 0.04, 0.04, 5, false);
			for (const t of [-1, 1]) {
				round(m, "SiteRed", [-t * kb, yb, s * kb], [t * k1, y1, s * k1], 0.03, 0.03, 4, false);
				round(m, "SiteRed", [s * kb, yb, -t * kb], [s * k1, y1, t * k1], 0.03, 0.03, 4, false);
			}
		}
	}
	box(m, "SiteSteel", [-1.4, h, -1.4], [1.4, h + 0.12, 1.4], 1);
	round(m, "SiteTank", [0, h + 0.12, 0], [0, h + 2.2, 0], 1.25, 1.2, 14, false);
	round(m, "SiteTank", [0, h + 2.2, 0], [0, h + 2.6, 0], 1.2, 0.35, 14);
});

/** A panel of the pit's low wall, L long. */
function wallPanel(m: Model, L: number) {
	box(m, "SiteWallDark", [-L / 2, BELOW, -0.1], [L / 2, 1.5, 0.1], 2, "yY");
	box(m, "SiteSlab", [-L / 2, 1.5, -0.14], [L / 2, 1.58, 0.14], 2);
}
model("wall_low", (m) => wallPanel(m, 3));
// (one with a banner on its front)
model("wall_banner", (m) => {
	wallPanel(m, 6);
	rect(part(m, "SiteBanner"), [-2.96, 0.27, 0.12], [5.92, 0, 0], [0, 1.2, 0], 0);
});

// the fence: a concrete post bent at its top, wire mesh, three wires over it: a panel 2.7 m long
model("fence_bent", (m) => {
	const L = 2.7;
	// (a post at each end: panels end to end share theirs)
	for (const at of [-L / 2, L / 2]) {
		const [x0, x1] = [at - 0.06, at + 0.06];
		box(m, "SiteConcrete", [x0, BELOW, -0.06], [x1, 2.2, 0.06], 1, "yY");
		// (its top, leaning out to the front: its profile y, z round it)
		const top: V2[] = [
			[2.2, 0.06],
			[2.65, 0.42],
			[2.72, 0.34],
			[2.2, -0.06],
		];
		const p = part(m, "SiteConcrete");
		for (const i of [0, 1, 2]) {
			const [[ya, za], [yb, zb]] = [top[i], top[i + 1]] as [V2, V2];
			face(
				p,
				[
					[x0, ya, za],
					[x1, ya, za],
					[x1, yb, zb],
					[x0, yb, zb],
				],
				WHOLE,
			);
		}
		const side = (x: number) => top.map(([y, z]): V3 => [x, y, z]);
		face(p, side(x1).toReversed(), WHOLE);
		face(p, side(x0), WHOLE);
	}
	// (the mesh both ways round, the games drawing a face from its front only: seen from inside the track as from outside)
	rect(part(m, "SiteWire"), [-L / 2, 0.02, 0], [L, 0, 0], [0, 2.1, 0], 0.9);
	rect(part(m, "SiteWire"), [L / 2, 0.02, 0], [-L, 0, 0], [0, 2.1, 0], 0.9);
	for (const [y, z] of [
		[2.36, 0.15],
		[2.5, 0.26],
		[2.64, 0.36],
	] as V2[])
		box(m, "SiteSteel", [-L / 2, y, z], [L / 2, y + 0.012, z + 0.012], 1, "xX");
});

// a utility pole: its crossarms, its transformer
model("utility_pole", (m) => {
	round(m, "SiteConcrete", [0, BELOW, 0], [0, 9.6, 0], 0.17, 0.11, 8);
	box(m, "SiteWood", [-1.1, 9, -0.06], [1.1, 9.12, 0.06], 1);
	for (const x of [-0.95, -0.3, 0.3, 0.95]) round(m, "SiteSlab", [x, 9.12, 0], [x, 9.36, 0], 0.05, 0.03, 6);
	box(m, "SiteWood", [-0.6, 8.2, -0.05], [0.6, 8.3, 0.05], 1);
	round(m, "SiteSteel", [0.02, 6.7, 0.42], [0.02, 7.7, 0.42], 0.27, 0.27, 10);
});

// a plastic drum, red with a white band, as the marshals have by the start line
model("drum", (m) => {
	round(m, "SiteRed", [0, 0, 0], [0, 0.32, 0], 0.28, 0.29, 14, false);
	round(m, "SiteWallWhite", [0, 0.32, 0], [0, 0.58, 0], 0.29, 0.29, 14, false);
	round(m, "SiteRed", [0, 0.58, 0], [0, 0.88, 0], 0.29, 0.28, 14);
});

// a blue plastic drum, a black bag over its top, as the pit has by its wall
model("drum_blue", (m) => {
	round(m, "SiteBlue", [0, 0, 0], [0, 0.44, 0], 0.28, 0.3, 14, false);
	round(m, "SiteBlue", [0, 0.44, 0], [0, 0.86, 0], 0.3, 0.28, 14);
	round(m, "SiteRubber", [0, 0.8, 0], [0, 0.9, 0], 0.31, 0.24, 14);
});

// the podium in the yard at the lounge's west end, where the drivers have their photos and their trophies: five places side by side, the first in the middle
// and highest, the second and third either side of it, the fourth and fifth at the ends; black, each place's number on its front (+z)
const PODIUM: [number, number][] = [
	[4, 0.3],
	[2, 0.55],
	[1, 0.75],
	[3, 0.45],
	[5, 0.2],
];
model("podium", (m) => {
	const [w, d] = [1, 0.9];
	PODIUM.forEach(([, h], i) => {
		const x0 = -2.5 + i * w;
		box(m, "SitePodium", [x0, BELOW / 4, -d / 2], [x0 + w, h, d / 2], 1, "y");
		// (its number on its front, a square of the cell its place has in the picture, as high as its front lets it be)
		const s = Math.min(0.32, h - 0.06);
		const y = h - 0.03 - s;
		const c = i / PODIUM.length;
		face(
			part(m, "SitePodiumNumbers"),
			[
				[x0 + (w - s) / 2, y, d / 2 + 0.004],
				[x0 + (w + s) / 2, y, d / 2 + 0.004],
				[x0 + (w + s) / 2, y + s, d / 2 + 0.004],
				[x0 + (w - s) / 2, y + s, d / 2 + 0.004],
			],
			WHOLE.map(([u, v]): V2 => [c + u / PODIUM.length, v]),
		);
	});
});

// its backdrop, on the fence behind it: a black banner 5 by 2.4 m on a frame of dark steel, plain over its front (+z), a track's brand on it its library's SiteBackdrop, its back black (as
// the track sees it)
model("podium_backdrop", (m) => {
	const [L, y0, y1] = [5, 0.2, 2.6];
	rect(part(m, "SiteBackdrop"), [-L / 2, y0, 0.02], [L, 0, 0], [0, y1 - y0, 0], 0);
	rect(part(m, "SitePodium"), [L / 2, y0, -0.02], [-L, 0, 0], [0, y1 - y0, 0], 2);
	for (const X of [-L / 2 - 0.05, 0, L / 2 + 0.05]) box(m, "SiteSteelDark", [X - 0.04, BELOW, -0.1], [X + 0.04, y1 + 0.05, -0.02], 1, "yY");
	for (const y of [y0 - 0.05, y1]) box(m, "SiteSteelDark", [-L / 2 - 0.09, y, -0.1], [L / 2 + 0.09, y + 0.05, -0.02], 1, "xX");
});

/** A flat polygon facing out (its corners turned round when they face the other way), its corners that come together dropped; uv: each corner's (else its
 * x + z, y, for a plain colour). */
function faceOut(p: Part, pts: V3[], uv: V2[] | undefined, out: V3) {
	const keep = pts.map((_, i) => i).filter((i) => Math.hypot(...sub(pts[i] as V3, pts[(i + 1) % pts.length] as V3)) > 1e-5);
	if (keep.length < 3) return;
	const q = keep.map((i) => pts[i] as V3);
	const w = uv ? keep.map((i) => uv[i] as V2) : q.map(([x, y, z]): V2 => [x + z, y]);
	// (its normal of all its corners, Newell's)
	const n = q.reduce(
		(s, a, i) => {
			const b = q[(i + 1) % q.length] as V3;
			return [s[0] + (a[1] - b[1]) * (a[2] + b[2]), s[1] + (a[2] - b[2]) * (a[0] + b[0]), s[2] + (a[0] - b[0]) * (a[1] + b[1])] as V3;
		},
		[0, 0, 0] as V3,
	);
	if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0) face(p, q, w);
	else face(p, q.toReversed(), w.toReversed());
}

// the ambulance parked by the pit's way out, as the onboards show it: a small white van of a Fiat Doblò Cargo's lines, 4.28 by 1.72 m, its nose to +z; the
// star of life and AMBULÂNCIA on its sides, the word on its back and turned round on its hood (to be read in a mirror), a red light bar over its windscreen.
// Its body one smooth skin, lofted from section to section (each a box rounded at its corners, its sides leaning in over its belt), its normals shared from
// face to face so that it is lit round, not in facets; its nose rounded seen from above and from its side, its back's corners rounded; its bumpers black, of its
// skin, round its corners to its wheels' arches. Near: its wheels in their arches, its doors' seams, handles and the sliding door's rail, its mirrors, wipers and
// plates, its cab seen through its glass (seats, a dash, a steering wheel, a wall behind them); far (its parts "_far", drawn from 45 m as the catalogue's lods
// say): its skin of fewer sections, its cab a grey block, of the same materials, so that each game swaps the one for the other.

/** Its axles' z, its wheels' radius, its arches' radius, its belt (its windows' foot), its nose and tail. */
const VAN = { axles: [1.36, -1.22], wheel: 0.3, arch: 0.37, belt: 1.12, nose: 2.14, tail: -2.14 };
/** its side's lines from its nose to its tail, [z, y or x]: its top in the middle (its bumper's face, its nose, hood, windscreen, roof and back), its foot, its
 * half width, its sides' lean in over its belt, its top corners' radius */
const VAN_TOP: V2[] = [
	[2.14, 0.55],
	[2.135, 0.6],
	[2.125, 0.645],
	[2.11, 0.69],
	[2.09, 0.74],
	[2.065, 0.79],
	[2.035, 0.84],
	[2.0, 0.88],
	[1.96, 0.91],
	[1.91, 0.935],
	[1.85, 0.955],
	[1.6, 1.025],
	[1.36, 1.1],
	[1.33, 1.115],
	[0.47, 1.715],
	[0.42, 1.75],
	[0.36, 1.778],
	[0.28, 1.798],
	[0.18, 1.812],
	[0.0, 1.82],
	[-1.9, 1.82],
	[-2.0, 1.812],
	[-2.06, 1.795],
	[-2.1, 1.77],
	[-2.125, 1.74],
	[-2.14, 1.7],
];
const VAN_FOOT: V2[] = [
	[2.14, 0.32],
	[2.13, 0.285],
	[2.1, 0.262],
	[2.05, 0.252],
	[1.9, 0.25],
	[1.73, 0.26],
	[0.99, 0.3],
	[-2.0, 0.31],
	[-2.07, 0.33],
	[-2.115, 0.36],
	[-2.14, 0.4],
];
const VAN_WIDE: V2[] = [
	[2.14, 0.56],
	[2.135, 0.62],
	[2.125, 0.67],
	[2.11, 0.715],
	[2.09, 0.75],
	[2.065, 0.78],
	[2.035, 0.805],
	[2.0, 0.823],
	[1.96, 0.837],
	[1.91, 0.848],
	[1.85, 0.855],
	[1.6, 0.861],
	[-2.0, 0.861],
	[-2.06, 0.856],
	[-2.1, 0.845],
	[-2.125, 0.825],
	[-2.135, 0.8],
	[-2.14, 0.77],
];
const VAN_LEAN: V2[] = [
	[2.14, 0],
	[1.4, 0.04],
	[1.0, 0.085],
	[0.05, 0.085],
	[-0.1, 0.06],
	[-2.14, 0.06],
];
const VAN_ROUND: V2[] = [
	[2.14, 0.05],
	[2.0, 0.08],
	[1.36, 0.1],
	[0.5, 0.12],
	[0.3, 0.16],
	[-2.0, 0.16],
	[-2.14, 0.12],
];
/** the sections it is lofted through (and its arches', added), near and far */
const VAN_AT = [
	2.14, 2.135, 2.125, 2.11, 2.09, 2.065, 2.035, 2.0, 1.96, 1.91, 1.85, 1.5, 1.36, 1.33, 1.1, 0.9, 0.7, 0.47, 0.42, 0.36, 0.28, 0.18, 0.06, 0.03, -0.3, -0.6,
	-1.75, -1.9, -2.0, -2.06, -2.1, -2.125, -2.135, -2.14,
];
const VAN_AT_FAR = [2.14, 2.125, 2.09, 2.035, 1.96, 1.85, 1.36, 1.33, 0.9, 0.47, 0.36, 0.18, 0.06, 0.03, -0.4, -1.85, -2.0, -2.1, -2.135, -2.14];
/** its windscreen, its doors' windows: from z to z */
const VAN_SCREEN: V2 = [1.33, 0.47];
const VAN_WINDOWS: V2 = [1.31, 0.045];
/** AMBULÂNCIA in its lettering's picture (the star over it): from u to u, v to v */
const VAN_WORD = { u: [0.209, 0.793], v: [0.672, 0.92] };

/** y at z along a line of [z, y], z falling */
function alongZ(line: V2[], z: number): number {
	for (let i = 0; i + 1 < line.length; i++) {
		const [[za, ya], [zb, yb]] = [line[i], line[i + 1]] as [V2, V2];
		if (z <= za && z >= zb) return ya + ((yb - ya) * (za - z)) / (za - zb || 1);
	}
	return ((z > (line[0] as V2)[0] ? line[0] : line.at(-1)) as V2)[1];
}
/** its foot at z: over a wheel, its arch's top */
const vanFoot = (z: number) =>
	VAN.axles.reduce(
		(y, a) => {
			const d = Math.abs(z - a);
			return d < VAN.arch ? Math.max(y, VAN.wheel + Math.sqrt(VAN.arch ** 2 - d * d)) : y;
		},
		alongZ(VAN_FOOT, z),
	);
/** Its lines at z: its top, foot, half width, lean, its top and foot corners' radii, its belt, the top of its bumpers (or a line along its lower side), how far
 * out it is there. */
function vanLines(z: number) {
	const [top, foot, w, lean] = [alongZ(VAN_TOP, z), vanFoot(z), alongZ(VAN_WIDE, z), alongZ(VAN_LEAN, z)];
	const h = top - foot;
	const [rt, rb] = [Math.min(alongZ(VAN_ROUND, z), h / 3), Math.min(0.06, h / 4)];
	// (its roof, hood and windscreen a little higher in their middle)
	const crown = z > 2.0 ? 0 : 0.02;
	const belt = Math.min(VAN.belt, top - crown - rt - 0.005);
	const ends = z > 1.73 || z < -1.59;
	const lo = foot + rb + 0.01;
	const mid = belt - 0.005 > lo ? Math.min(Math.max(z > 1.73 ? 0.56 : z < -1.59 ? 0.6 : 0.72, lo), belt - 0.005) : (lo + belt) / 2;
	return { top, foot, w, lean, rt, rb, crown, belt, mid, bulge: ends ? 0.012 : 0.006 };
}
/** Its section at z on its right (+x), from its foot up round its top corner, [x, y]: fine, rounder. */
function vanSection(z: number, fine: boolean): V2[] {
	const { top, foot, w, lean, rt, rb, crown, belt, mid, bulge } = vanLines(z);
	const arc = (deg: number): V2 => {
		const a = (deg * Math.PI) / 180;
		return [w - lean - rt + rt * Math.cos(a), top - crown - rt + rt * Math.sin(a)];
	};
	return fine
		? [
				[w - rb, foot],
				[w - rb + rb * Math.SQRT1_2, foot + rb - rb * Math.SQRT1_2],
				[w, foot + rb],
				[w + bulge, mid],
				[w, belt],
				[w - lean, top - crown - rt],
				arc(18),
				arc(36),
				arc(54),
				arc(72),
				[w - lean - rt, top - crown],
			]
		: [[w - rb * 0.4, foot], [w, foot + rb], [w + bulge, mid], [w, belt], [w - lean, top - crown - rt], arc(45), [w - lean - rt, top - crown]];
}
/** its whole section at z: up its right, over its top's middle, down its left */
function vanRing(z: number, fine: boolean): V2[] {
	const right = vanSection(z, fine);
	return [...right, [0, alongZ(VAN_TOP, z)], ...right.toReversed().map(([x, y]): V2 => [-x, y])];
}
/** how far out its side is at z, y (its right; to its middle over its top) */
function vanSide(z: number, y: number): number {
	const s = [...vanSection(z, true), [0, alongZ(VAN_TOP, z)] as V2];
	if (y <= (s[0] as V2)[1]) return (s[0] as V2)[0];
	for (let i = 0; i + 1 < s.length; i++) {
		const [[xa, ya], [xb, yb]] = [s[i], s[i + 1]] as [V2, V2];
		if (y <= yb) return xa + ((xb - xa) * (y - ya)) / (yb - ya || 1);
	}
	return 0;
}
/** its top's height at z, x out from its middle (its roof, hood or windscreen) */
function vanTopY(z: number, x: number): number {
	const s = [[0, alongZ(VAN_TOP, z)] as V2, ...vanSection(z, true).toReversed()];
	const ax = Math.abs(x);
	for (let i = 0; i + 1 < s.length; i++) {
		const [[xa, ya], [xb, yb]] = [s[i], s[i + 1]] as [V2, V2];
		if (ax <= xb) return ya + ((yb - ya) * (ax - xa)) / (xb - xa || 1);
	}
	return (s.at(-1) as V2)[1];
}
/** Whether its body holds x, y at z. */
const vanHolds = (z: number, x: number, y: number) => y >= vanFoot(z) && y <= alongZ(VAN_TOP, z) && Math.abs(x) <= vanSide(z, y);
/** z of its skin at x, y on its nose (end 1) or its tail (-1), searched in from its end */
function vanEnd(end: number, x: number, y: number): number {
	const z0 = end > 0 ? VAN.nose : VAN.tail;
	for (let d = 0; d < 0.6; d += 0.0025) if (vanHolds(z0 - end * d, x, y)) return z0 - end * d;
	return z0 - end * 0.6;
}

/** A polygon on its nose or tail (end 1, -1), its corners [x, y] (a quadrilateral), laid on its skin so far off it as a grid of nx by ny; uv at x, y (else a
 * plain colour's). */
function vanOnEnd(p: Part, end: number, c: V2[], off: number, nx: number, ny: number, uv?: (x: number, y: number) => V2) {
	const [a, b, cc, d] = c as [V2, V2, V2, V2];
	const at = (u: number, v: number): V2 => [
		(1 - v) * ((1 - u) * a[0] + u * b[0]) + v * ((1 - u) * d[0] + u * cc[0]),
		(1 - v) * ((1 - u) * a[1] + u * b[1]) + v * ((1 - u) * d[1] + u * cc[1]),
	];
	const on = ([x, y]: V2): V3 => [x, y, vanEnd(end, x, y) + end * off];
	for (let i = 0; i < nx; i++)
		for (let j = 0; j < ny; j++) {
			const q = [at(i / nx, j / ny), at((i + 1) / nx, j / ny), at((i + 1) / nx, (j + 1) / ny), at(i / nx, (j + 1) / ny)];
			faceOut(p, q.map(on), uv && q.map(([x, y]) => uv(x, y)), [0, 0, end]);
		}
}
/** A rectangle on its top, x0 to x1, z0 to z1, laid on its skin so far off it as a grid of nx by nz; uv at x, z (else a plain colour's). */
function vanOnTop(p: Part, x0: number, x1: number, z0: number, z1: number, off: number, nx: number, nz: number, uv?: (x: number, z: number) => V2) {
	for (let i = 0; i < nx; i++)
		for (let j = 0; j < nz; j++) {
			const q: V2[] = [
				[x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz],
				[x0 + ((x1 - x0) * (i + 1)) / nx, z0 + ((z1 - z0) * j) / nz],
				[x0 + ((x1 - x0) * (i + 1)) / nx, z0 + ((z1 - z0) * (j + 1)) / nz],
				[x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * (j + 1)) / nz],
			];
			faceOut(
				p,
				q.map(([x, z]): V3 => [x, vanTopY(z, x) + off, z]),
				uv && q.map(([x, z]) => uv(x, z)),
				[0, 1, 0],
			);
		}
}

/** A polygon, its normal at each of its corners given (anticlockwise as seen from outside it). */
function faceLit(p: Part, pts: V3[], ns: V3[], uv: V2[]) {
	const b = p.P.length / 3;
	const t = unit(sub(pts[2] as V3, pts[0] as V3));
	pts.forEach((q, i) => {
		p.P.push(...q);
		p.N.push(...(ns[i] as V3));
		p.T.push(...t, 1);
		p.U.push(...(uv[i] as V2));
	});
	for (let i = 1; i + 1 < pts.length; i++) p.I.push(b, b + i, b + i + 1);
}

/** Its body, lofted from section to section from its nose to its tail, each corner's normal shared by the faces round it; its ends closed. Glass where its
 * windscreen and its doors' windows are (seen from inside too, near); black under it, in its arches, and its bumpers. */
function vanBody(m: Model, fine: boolean) {
	const arch = fine ? 8 : 4;
	const zs = [
		...(fine ? VAN_AT : VAN_AT_FAR),
		...VAN.axles.flatMap((a) => Array.from({ length: arch + 1 }, (_, i) => a + VAN.arch * Math.cos((Math.PI * i) / arch))),
	]
		.sort((a, b) => b - a)
		.filter((z, i, all) => i === 0 || (all[i - 1] as number) - z > 1e-3);
	const rings = zs.map((z) => vanRing(z, fine).map(([x, y]): V3 => [x, y, z]));
	const n = (rings[0] as V3[]).length;
	const half = (n - 1) / 2;
	const kinds = fine
		? ["skirt", "skirt", "lower", "upper", "window", "pillar", "pillar", "pillar", "roof", "roof"]
		: ["skirt", "lower", "upper", "window", "pillar", "roof"];
	const kind = (i: number) => (i < half - 1 ? kinds[i] : i <= half ? "roof" : i < n - 1 ? kinds[n - 2 - i] : "under");
	// (each face's corners, A ahead, B behind, turned to face out; its normal)
	const quad = (j: number, i: number): V3[] => {
		const [A, B] = [rings[j] as V3[], rings[j + 1] as V3[]];
		return [A[i], B[i], B[(i + 1) % n], A[(i + 1) % n]] as V3[];
	};
	const newell = (q: V3[]): V3 =>
		unit(
			q.reduce(
				(s, a, k) => {
					const b = q[(k + 1) % q.length] as V3;
					return [s[0] + (a[1] - b[1]) * (a[2] + b[2]), s[1] + (a[2] - b[2]) * (a[0] + b[0]), s[2] + (a[0] - b[0]) * (a[1] + b[1])] as V3;
				},
				[0, 0, 0] as V3,
			),
		);
	// (which way round they go: its right side's face out to +x)
	const flip = newell(quad(0, 3))[0] < 0;
	const corners = (j: number, i: number) => (flip ? quad(j, i).toReversed() : quad(j, i));
	const normals = rings.map((r) => r.map((): V3 => [0, 0, 0]));
	for (let j = 0; j + 1 < rings.length; j++)
		for (let i = 0; i < n; i++) {
			const f = newell(corners(j, i));
			for (const [jj, ii] of [
				[j, i],
				[j + 1, i],
				[j + 1, (i + 1) % n],
				[j, (i + 1) % n],
			] as V2[]) {
				const s = (normals[jj] as V3[])[ii] as V3;
				for (const k of [0, 1, 2]) s[k] = (s[k] as number) + (f[k] as number);
			}
		}
	const normal = (q: V3): V3 => {
		const j = zs.indexOf(q[2]);
		const i = (rings[j] as V3[]).indexOf(q);
		return unit((normals[j] as V3[])[i] as V3);
	};
	const within = (z: number, [a, b]: V2) => z < a && z > b;
	for (let j = 0; j + 1 < rings.length; j++)
		for (let i = 0; i < n; i++) {
			const pts = corners(j, i);
			const mid = pts.reduce((s, q): V3 => [s[0] + q[0] / 4, s[1] + q[1] / 4, s[2] + q[2] / 4], [0, 0, 0]);
			const what = kind(i);
			const high = Math.max(...pts.map((q) => q[1])) - Math.min(...pts.map((q) => q[1]));
			const glass = (what === "roof" && within(mid[2], VAN_SCREEN)) || (what === "window" && within(mid[2], VAN_WINDOWS) && high > 0.03);
			// (its bumpers: its skin under the line along its lower side, ahead of its front wheels and behind its back ones, and the whole of its nose's foremost
			// sections; its arches' lips, a black liner)
			const low = what === "skirt" || what === "lower";
			const bumper = (mid[2] > 1.73 && (low || Math.min(...pts.map((q) => q[2])) > 2.13)) || (mid[2] < -1.59 && low);
			const liner = what === "skirt" && VAN.axles.some((a) => Math.abs(mid[2] - a) < VAN.arch);
			const material = what === "under" || bumper || liner ? "SiteRubber" : glass ? "SiteGlass" : "SiteVan";
			const ns = pts.map(normal);
			const uv = pts.map(([x, y, z]): V2 => (glass ? [x, y] : [z, y]));
			faceLit(part(m, material), pts, ns, uv);
			if (fine && glass)
				faceLit(
					part(m, material),
					pts.toReversed(),
					ns.toReversed().map(([a, b, c]): V3 => [-a, -b, -c]),
					uv.toReversed(),
				);
		}
	// (its nose: its bumper's face; its back: its doors, its bumper under them)
	faceOut(part(m, "SiteRubber"), rings[0] as V3[], undefined, [0, 0, 1]);
	const back = rings.at(-1) as V3[];
	const cut = (fine ? 3 : 2) as number;
	const up = back.slice(cut, n - cut);
	faceOut(part(m, "SiteVan"), up, undefined, [0, 0, -1]);
	faceOut(part(m, "SiteRubber"), [...back.slice(n - cut - 1), ...back.slice(0, cut + 1)], undefined, [0, 0, -1]);
}

/** Its skin's normal on its side s at z, y, as its body's faces are lit there: each corner of a section the mean of the faces either side of it, between them
 * from the one to the other. */
function vanNormal(s: number, z: number, y: number): V3 {
	const sec = [...vanSection(z, true), [0, alongZ(VAN_TOP, z)] as V2];
	const seg = (i: number): V2 => {
		const [[xa, ya], [xb, yb]] = [sec[Math.max(0, Math.min(i, sec.length - 2))], sec[Math.max(1, Math.min(i + 1, sec.length - 1))]] as [V2, V2];
		const l = Math.hypot(xb - xa, yb - ya) || 1;
		return [(yb - ya) / l, -(xb - xa) / l];
	};
	const at = (i: number): V2 => {
		const [a, b] = [seg(i - 1), seg(i)];
		return [a[0] + b[0], a[1] + b[1]];
	};
	let n: V2 = at(0);
	for (let i = 0; i + 1 < sec.length; i++) {
		const [ya, yb] = [(sec[i] as V2)[1], (sec[i + 1] as V2)[1]];
		if (y <= yb || i + 2 === sec.length) {
			const t = Math.max(0, Math.min(1, (y - ya) / (yb - ya || 1)));
			const [na, nb] = [at(i), at(i + 1)];
			n = [na[0] + (nb[0] - na[0]) * t, na[1] + (nb[1] - na[1]) * t];
			break;
		}
	}
	const dz = (vanSide(z + 0.005, y) - vanSide(z - 0.005, y)) / 0.01;
	return unit([s * n[0], n[1], -dz * n[0]]);
}

/** A piece laid on its side s (1: +x, -1: -x) from z0 to z1, y0 to y1, off it so far, lit as its skin is; uv at each corner (else a plain colour's). Cut
 * where its sections are and where they bend, so that it lies on its skin, not under it. */
function vanSkin(p: Part, s: number, z0: number, z1: number, y0: number, y1: number, uv?: (z: number, y: number) => V2, off = 0.004) {
	const zs = [z1, ...VAN_AT.filter((z) => z < z1 - 1e-3 && z > z0 + 1e-3), z0];
	for (let k = 0; k + 1 < zs.length; k++) {
		const [za, zb] = [zs[k + 1] as number, zs[k] as number];
		const cuts = vanSection((za + zb) / 2, true)
			.map(([, y]) => y)
			.filter((y) => y > y0 + 1e-3 && y < y1 - 1e-3);
		const ys = [y0, ...cuts, y1];
		for (let i = 0; i + 1 < ys.length; i++) {
			const c: V2[] = [
				[za, ys[i] as number],
				[zb, ys[i] as number],
				[zb, ys[i + 1] as number],
				[za, ys[i + 1] as number],
			];
			const q = c.map(([z, y]): V3 => [s * (vanSide(z, y) + off), y, z]);
			// (turned to face out of its side)
			const turn = cross(sub(q[1] as V3, q[0] as V3), sub(q[3] as V3, q[0] as V3))[0] * s < 0;
			const ord = turn ? [3, 2, 1, 0] : [0, 1, 2, 3];
			faceLit(
				p,
				ord.map((j) => q[j] as V3),
				ord.map((j) => vanNormal(s, (c[j] as V2)[0], (c[j] as V2)[1])),
				ord.map((j) => (uv ? uv(...(c[j] as V2)) : [(c[j] as V2)[0] + (c[j] as V2)[1], (c[j] as V2)[1]])),
			);
		}
	}
}

/** A flat piece across z (on its nose or its tail), from x0 to x1, y0 to y1, facing +z (out 1) or -z (-1); uv at each corner (else a plain colour's). */
function vanFlat(p: Part, z: number, out: number, x0: number, x1: number, y0: number, y1: number, uv?: (x: number, y: number) => V2) {
	const c: V2[] = [
		[x0, y0],
		[x1, y0],
		[x1, y1],
		[x0, y1],
	];
	faceOut(
		p,
		c.map(([x, y]): V3 => [x, y, z]),
		uv && c.map(([x, y]) => uv(x, y)),
		[0, 0, out],
	);
}
/** A block of a plan [x, z] (convex) from y0 to y1. */
function vanPrism(p: Part, plan: V2[], y0: number, y1: number) {
	const [cx, cz] = plan.reduce(([a, b], [x, z]) => [a + x / plan.length, b + z / plan.length], [0, 0]);
	faceOut(
		p,
		plan.map(([x, z]): V3 => [x, y1, z]),
		undefined,
		[0, 1, 0],
	);
	faceOut(
		p,
		plan.map(([x, z]): V3 => [x, y0, z]),
		undefined,
		[0, -1, 0],
	);
	plan.forEach(([x, z], i) => {
		const [x1, z1] = plan[(i + 1) % plan.length] as V2;
		faceOut(
			p,
			[
				[x, y0, z],
				[x1, y0, z1],
				[x1, y1, z1],
				[x, y1, z],
			],
			undefined,
			[(x + x1) / 2 - cx, 0, (z + z1) / 2 - cz],
		);
	});
}
/** A box on its side s, from x0 to x1 out from the middle. */
const vanBox = (m: Model, material: string, s: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
	box(m, material, [s > 0 ? x0 : -x1, y0, z0], [s > 0 ? x1 : -x0, y1, z1], 1);

/** A wheel on its side s, its axle at z: turned round its axle from a profile of [x out from the middle, radius, material] from its tread in to its hub, n
 * sides; each face facing out of the profile's left as it goes. */
function vanWheel(m: Model, s: number, z: number, profile: [number, number, string][], n: number) {
	for (let j = 0; j + 1 < profile.length; j++) {
		const [[x0, r0, material], [x1, r1]] = [profile[j], profile[j + 1]] as [[number, number, string], [number, number, string]];
		const p = part(m, material);
		const at = (x: number, r: number, i: number): V3 => {
			const a = (2 * Math.PI * i) / n;
			return [s * x, VAN.wheel + r * Math.sin(a), z + r * Math.cos(a)];
		};
		for (let i = 0; i < n; i++) {
			const a = (2 * Math.PI * (i + 0.5)) / n;
			faceOut(p, [at(x0, r0, i), at(x0, r0, i + 1), at(x1, r1, i + 1), at(x1, r1, i)], undefined, [
				s * -(r1 - r0),
				Math.sin(a) * (x1 - x0),
				Math.cos(a) * (x1 - x0),
			]);
		}
	}
}

/** What it has but its body and its wheels: its lights, grille, plates, back windows, lettering and light bar; near, its seams, handles, rail, mirrors, wipers
 * and cab too. */
function vanDetails(m: Model, fine: boolean) {
	const off = fine ? 0.004 : 0.008;
	// (on its nose, further off: laid across its curve, a piece's edges cut under it between the points they are laid at)
	const nose = fine ? 0.012 : 0.018;
	const rubber = part(m, "SiteRubber");
	const lens = part(m, "SiteFrame");
	const red = part(m, "SiteRed");
	const amber = part(m, "SiteAmber");
	const [gx, gy] = fine ? [6, 3] : [2, 1];
	// (its front: its headlights swept round its corners, their indicators at their outer ends; its grille between them, its plate and indicators in its bumper)
	for (const s of [-1, 1]) {
		const side = (c: V2[]) => (s > 0 ? c : c.map(([x, y]): V2 => [-x, y]).toReversed());
		vanOnEnd(
			lens,
			1,
			side([
				[0.34, 0.6],
				[0.69, 0.615],
				[0.7, 0.8],
				[0.36, 0.74],
			]),
			nose,
			gx,
			gy,
		);
		vanOnEnd(
			amber,
			1,
			side([
				[0.69, 0.615],
				[0.79, 0.63],
				[0.79, 0.83],
				[0.7, 0.8],
			]),
			nose,
			fine ? 3 : 1,
			gy,
		);
		vanOnEnd(
			amber,
			1,
			side([
				[0.48, 0.44],
				[0.62, 0.44],
				[0.62, 0.48],
				[0.48, 0.48],
			]),
			nose,
			1,
			1,
		);
	}
	vanOnEnd(
		rubber,
		1,
		[
			[-0.3, 0.6],
			[0.3, 0.6],
			[0.32, 0.73],
			[-0.32, 0.73],
		],
		nose,
		fine ? 4 : 1,
		fine ? 2 : 1,
	);
	vanFlat(part(m, "SiteWallWhite"), VAN.nose + off, 1, -0.2, 0.2, 0.32, 0.45);
	vanFlat(part(m, "SiteBlue"), VAN.nose + off + 0.002, 1, -0.2, 0.2, 0.42, 0.45);
	// (its back: its doors' windows tinted dark, the seam between its doors; its tail lights up its corners and round them, red, an amber band, white at their
	// feet; its plate)
	const B = VAN.tail - off;
	for (const [x0, x1] of [
		[0.18, 0.6],
		[-0.6, 0.08],
	] as V2[])
		vanFlat(part(m, "SiteTint"), B, -1, x0, x1, 1.2, 1.56);
	for (const s of [-1, 1])
		for (const [p, y0, y1] of [
			[red, 0.98, 1.26],
			[amber, 0.84, 0.98],
			[lens, 0.66, 0.84],
		] as [Part, number, number][]) {
			faceOut(
				p,
				(
					[
						[0.63, y0],
						[vanSide(VAN.tail, y0), y0],
						[vanSide(VAN.tail, y1), y1],
						[0.63, y1],
					] as V2[]
				).map(([x, y]): V3 => [s * x, y, B]),
				undefined,
				[0, 0, -1],
			);
			vanSkin(p, s, VAN.tail, VAN.tail + 0.05, y0, y1, undefined, off);
		}
	vanFlat(part(m, "SiteWallWhite"), B - 0.001, -1, -0.2, 0.2, 0.44, 0.57);
	vanFlat(part(m, "SiteBlue"), B - 0.003, -1, -0.2, 0.2, 0.54, 0.57);
	// (the lettering on its sides over its back wheels, read from outside: along -z on its right, +z on its left; the star of life high, the word low, the rail
	// its sliding door runs on between them, along its back panel)
	const words = part(m, "SiteVanSide");
	const decal = (s: number, mid: number, L: number, y0: number, y1: number, [ua, ub]: V2, [va, vb]: V2) =>
		vanSkin(
			words,
			s,
			mid - L / 2,
			mid + L / 2,
			y0,
			y1,
			(z, y) => {
				const t = s > 0 ? (mid + L / 2 - z) / L : (z - mid + L / 2) / L;
				return [ua + (ub - ua) * t, va + ((vb - va) * (y1 - y)) / (y1 - y0)];
			},
			off + 0.002,
		);
	for (const s of [-1, 1]) {
		decal(s, -1.27, 0.572, 1.26, 1.709, [0.32, 0.68], [0.03, 0.68]);
		decal(s, -1.27, 0.918, 1.03, 1.202, [0.2, 0.8], [0.68, 0.905]);
		if (fine) vanSkin(rubber, s, -1.95, -0.81, 1.235, 1.248, undefined, off + 0.004);
	}
	const [[u0, u1], [v0, v1]] = [VAN_WORD.u, VAN_WORD.v];
	// (the word on its back, on its wider door, to be read from behind; and on its hood turned round, to be read in a mirror from ahead of it)
	vanFlat(words, B - 0.002, -1, -0.6, 0, 0.92, 1.048, (x, y) => [u0 + ((u1 - u0) * -x) / 0.6, v0 + ((v1 - v0) * (1.048 - y)) / 0.128]);
	const [h0, h1, hw] = [1.56, 1.76, 0.42];
	vanOnTop(words, -hw, hw, h0, h1, off, fine ? 4 : 1, fine ? 2 : 1, (x, z) => [
		u0 + ((u1 - u0) * (hw - x)) / (2 * hw),
		v0 + ((v1 - v0) * (z - h0)) / (h1 - h0),
	]);
	// (the light bar over its windscreen: red, its ends rounded, white between, on a black foot)
	const foot = vanTopY(0.1, 0);
	box(m, "SiteRubber", [-0.56, foot - 0.01, -0.02], [0.56, foot + 0.035, 0.22], 1);
	for (const s of [-1, 1])
		vanPrism(
			red,
			(
				[
					[0.13, -0.02],
					[0.56, -0.02],
					[0.6, 0.01],
					[0.61, 0.1],
					[0.6, 0.19],
					[0.56, 0.22],
					[0.13, 0.22],
				] as V2[]
			).map(([x, z]): V2 => [s * x, z]),
			foot + 0.035,
			foot + 0.135,
		);
	box(m, "SiteFrame", [-0.13, foot + 0.035, 0.0], [0.13, foot + 0.12, 0.2], 1);
	if (!fine) return;
	// (its third brake light; the little black box on its roof's back left corner)
	vanFlat(red, B - 0.001, -1, -0.12, 0.12, 1.6, 1.63);
	box(m, "SiteRubber", [0.52, vanTopY(-1.95, 0.6) - 0.01, -2.0], [0.66, vanTopY(-1.95, 0.6) + 0.07, -1.9], 1);
	// (its badge; the repeaters on its wings)
	round(m, "SiteSteel", [0, 0.665, vanEnd(1, 0, 0.665) - 0.01], [0, 0.665, vanEnd(1, 0, 0.665) + 0.008], 0.04, 0.04, 12);
	for (const s of [-1, 1]) vanSkin(amber, s, 1.8, 1.86, 0.78, 0.81, undefined, off);
	// (the seams of its doors, its handles; the seam and handle of its back doors; the fuel filler's lid under the word on its left)
	for (const s of [-1, 1]) {
		vanSkin(rubber, s, 1.0, 1.008, 0.42, VAN.belt, undefined, off);
		vanSkin(rubber, s, -0.004, 0.004, 0.36, 1.74, undefined, off);
		vanSkin(rubber, s, -0.81, -0.802, 0.36, 1.72, undefined, off);
		vanSkin(rubber, s, -0.8, -0.004, 1.712, 1.72, undefined, off);
		vanSkin(rubber, s, -0.8, -0.004, 0.36, 0.368, undefined, off);
		for (const z of [0.12, -0.26]) vanSkin(rubber, s, z, z + 0.14, 0.97, 1.01, undefined, off + 0.004);
		// (the black foot of its mirror, in its window's front corner)
		vanSkin(rubber, s, 0.98, 1.12, VAN.belt - 0.01, 1.2, undefined, off + 0.002);
	}
	for (let i = 0; i < 12; i++) {
		const [a, b] = [(2 * Math.PI * i) / 12, (2 * Math.PI * (i + 1)) / 12];
		const r = 0.065;
		const ring = (t: number, k: number): V2 => [-0.95 + k * Math.cos(t), 0.97 + k * Math.sin(t)];
		const q = [ring(a, r), ring(b, r), ring(b, r - 0.006), ring(a, r - 0.006)];
		faceOut(
			rubber,
			q.map(([z, y]): V3 => [vanSide(z, y) + off + 0.002, y, z]),
			undefined,
			[1, 0, 0],
		);
	}
	vanFlat(rubber, B - 0.001, -1, 0.124, 0.134, 0.6, 1.62);
	vanFlat(rubber, B - 0.001, -1, 0.16, 0.3, 0.98, 1.02);
	// (the black under its windscreen, its wipers lying on its glass)
	vanOnTop(rubber, -0.7, 0.7, 1.33, 1.41, off, 4, 1);
	for (const [x0, x1] of [
		[-0.66, -0.06],
		[0.0, 0.6],
	] as V2[])
		vanOnTop(rubber, x0, x1, 1.26, 1.28, off + 0.008, 2, 1);
	// (its mirrors: an arm, a black housing, the glass on its back)
	for (const s of [-1, 1]) {
		const w = vanSide(1.25, 1.15);
		vanBox(m, "SiteRubber", s, w - 0.01, w + 0.06, 1.12, 1.16, 1.22, 1.27);
		vanBox(m, "SiteRubber", s, w + 0.05, w + 0.21, 1.08, 1.32, 1.18, 1.3);
		vanFlat(lens, 1.178, -1, s > 0 ? w + 0.065 : -w - 0.2, s > 0 ? w + 0.2 : -w - 0.065, 1.095, 1.305);
	}
	// (its cab, seen through its glass: its floor, the wall behind its seats, its lining, its doors' insides, its dash, the steering wheel on its left, its two
	// seats)
	const cabin = part(m, "SiteCabin");
	faceOut(
		rubber,
		[
			[-0.8, 0.45, -0.03],
			[0.8, 0.45, -0.03],
			[0.8, 0.45, 1.2],
			[-0.8, 0.45, 1.2],
		],
		undefined,
		[0, 1, 0],
	);
	faceOut(
		cabin,
		vanRing(-0.035, true).map(([x, y]): V3 => [x * 0.95, Math.max(0.45, Math.min(y, 1.79)), -0.035]),
		undefined,
		[0, 0, 1],
	);
	faceOut(
		cabin,
		[
			[-0.68, 1.765, -0.035],
			[0.68, 1.765, -0.035],
			[0.68, 1.765, 0.36],
			[-0.68, 1.765, 0.36],
		],
		undefined,
		[0, -1, 0],
	);
	for (const s of [-1, 1])
		faceOut(
			cabin,
			[
				[s * 0.825, 0.45, -0.03],
				[s * 0.825, 0.45, 0.99],
				[s * 0.825, 1.1, 0.99],
				[s * 0.825, 1.1, -0.03],
			],
			undefined,
			[-s, 0, 0],
		);
	box(m, "SiteRubber", [-0.8, 0.82, 0.92], [0.8, 1.1, 1.3], 1);
	round(m, "SiteRubber", [0.38, 0.95, 0.95], [0.38, 1.06, 0.8], 0.03, 0.03, 6);
	round(m, "SiteRubber", [0.38, 1.055, 0.79], [0.38, 1.075, 0.76], 0.18, 0.18, 16, false);
	round(m, "SiteRubber", [0.38, 1.055, 0.79], [0.38, 1.07, 0.77], 0.05, 0.05, 8);
	for (const c of [-0.4, 0.4]) {
		box(m, "SiteRubber", [c - 0.18, 0.45, 0.25], [c + 0.18, 0.6, 0.6], 1);
		box(m, "SiteSeat", [c - 0.24, 0.6, 0.18], [c + 0.24, 0.72, 0.68], 1);
		box(m, "SiteSeat", [c - 0.24, 0.72, 0.04], [c + 0.24, 1.4, 0.18], 1);
		round(m, "SiteRubber", [c, 1.38, 0.1], [c, 1.46, 0.1], 0.012, 0.012, 4, false);
		box(m, "SiteSeat", [c - 0.13, 1.44, 0.05], [c + 0.13, 1.62, 0.15], 1);
	}
}

model("ambulance", (m) => {
	// (near: its body, its wheels in their tyres, their black steel rims (holes in them) and hubs)
	vanBody(m, true);
	for (const s of [-1, 1])
		for (const z of VAN.axles) {
			vanWheel(
				m,
				s,
				z,
				[
					[0.645, 0.29, "SiteRubber"],
					[0.66, 0.3, "SiteRubber"],
					[0.815, 0.3, "SiteRubber"],
					[0.835, 0.28, "SiteRubber"],
					[0.842, 0.25, "SiteRubber"],
					[0.838, 0.205, "SiteRim"],
					[0.835, 0.19, "SiteRim"],
					[0.805, 0.185, "SiteRim"],
					[0.81, 0.07, "SiteRim"],
					[0.825, 0.06, "SiteRim"],
					[0.825, 0, "SiteRim"],
				],
				20,
			);
			for (let i = 0; i < 8; i++) {
				const a = (2 * Math.PI * (i + 0.5)) / 8;
				round(
					m,
					"SiteRubber",
					[s * 0.808, VAN.wheel + 0.13 * Math.sin(a), z + 0.13 * Math.cos(a)],
					[s * 0.809, VAN.wheel + 0.13 * Math.sin(a), z + 0.13 * Math.cos(a)],
					0.024,
					0.024,
					6,
				);
			}
		}
	vanDetails(m, true);
	// (far: its body of fewer sections, its wheels of ten sides, its cab a grey block behind its glass; the same materials, each part named so, "_far")
	const far: Model = new Map();
	vanBody(far, false);
	for (const s of [-1, 1])
		for (const z of VAN.axles)
			vanWheel(
				far,
				s,
				z,
				[
					[0.645, 0.3, "SiteRubber"],
					[0.83, 0.3, "SiteRubber"],
					[0.83, 0.2, "SiteRim"],
					[0.83, 0, "SiteRim"],
				],
				10,
			);
	box(far, "SiteSeat", [-0.74, 0.45, -0.03], [0.74, 1.1, 1.1], 1);
	box(far, "SiteSeat", [-0.66, 1.1, -0.03], [0.66, 1.7, 0.36], 1);
	vanDetails(far, false);
	for (const [k, p] of far) m.set(`${k}_far`, { ...p, name: `${k}_far` });
});

/** A pine: a bare trunk, its crown of needle sprays, high up; from: where its crown begins (of its height). */
function pine(m: Model, high: number, wide: number, from: number, sprays: number, seed: number) {
	const r = (i: number, k: number) => hash(i, k, seed);
	const lean: V2 = [(r(0, 1) - 0.5) * 0.8, (r(0, 2) - 0.5) * 0.8];
	round(m, "SiteBark", [0, BELOW, 0], [lean[0], high * 0.94, lean[1]], 0.2 + high * 0.006, 0.06, 7);
	const p = part(m, "SiteNeedles");
	for (let i = 0; i < sprays; i++) {
		const f = from + (1 - from) * Math.sqrt(r(i, 3));
		const bulge = 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, (f - from) / (1 - from) + 0.12));
		const out = wide * bulge * Math.sqrt(r(i, 4));
		const a = r(i, 5) * 2 * Math.PI;
		const c: V3 = [lean[0] * f + Math.cos(a) * out, high * f, lean[1] * f + Math.sin(a) * out];
		if (out > 0.8 && i % 3 === 0) round(m, "SiteBark", [lean[0] * f, c[1] - out * 0.35, lean[1] * f], c, 0.07, 0.03, 4, false);
		const s = 1.5 + 1.1 * r(i, 6);
		const turn = r(i, 7) * Math.PI;
		// (three upright, a third of a turn apart: from any side round the tree one of them is seen nearly whole; none laid flat, which from a kart's seat
		// is a blade across the sky)
		for (const t of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
			const [dx, dz] = [Math.cos(turn + t) * s, Math.sin(turn + t) * s];
			rect(p, [c[0] - dx / 2, c[1] - s * 0.42, c[2] - dz / 2], [dx, 0, dz], [0, s * 0.84, 0], 0);
		}
		// (one more, tilted down and out from the trunk, for what is seen from under the tree, up into it)
		const [ox, oz] = [Math.cos(a), Math.sin(a)];
		const [hx, hz] = [-oz * s * 0.8, ox * s * 0.8];
		const k = s * 0.8 * 0.7;
		rect(p, [c[0] - hx / 2 - ox * k * 0.5, c[1] - k * 0.35, c[2] - hz / 2 - oz * k * 0.5], [hx, 0, hz], [ox * k, k * 0.7, oz * k], 0);
	}
}
model("pine_0", (m) => pine(m, 15.5, 3.4, 0.55, 46, 3));
model("pine_1", (m) => pine(m, 18, 3, 0.6, 42, 7));
model("pine_2", (m) => pine(m, 12.5, 3.2, 0.42, 44, 13));

/** A box section swept along a line in the x-y plane (its points in order from its foot), deep across the line in that plane and thick along z: its two
 * faces, its two edges, and its end. */
function sweep(m: Model, material: string, line: V2[], deep: number, thick: number) {
	const p = part(m, material);
	const last = line.length - 1;
	const along = line.map((_, i) => {
		const [a, b] = [line[Math.max(0, i - 1)] as V2, line[Math.min(last, i + 1)] as V2];
		return unit([b[0] - a[0], b[1] - a[1], 0]);
	});
	// (its inner edge: to the left of the line going along it, where the arm bends to)
	const inner = along.map((t): V3 => [-t[1], t[0], 0]);
	const at = (i: number, side: number, z: number): V3 => {
		const [q, n] = [line[i] as V2, inner[i] as V3];
		return [q[0] + (n[0] * side * deep) / 2, q[1] + (n[1] * side * deep) / 2, z];
	};
	const [zf, zb] = [-thick / 2, thick / 2];
	for (let i = 0; i < last; i++) {
		const n = unit([(inner[i] as V3)[0] + (inner[i + 1] as V3)[0], (inner[i] as V3)[1] + (inner[i + 1] as V3)[1], 0]);
		quad(p, [at(i, 1, zf), at(i + 1, 1, zf), at(i + 1, -1, zf), at(i, -1, zf)], [0, 0, -1], 1);
		quad(p, [at(i, 1, zb), at(i + 1, 1, zb), at(i + 1, -1, zb), at(i, -1, zb)], [0, 0, 1], 1);
		quad(p, [at(i, 1, zf), at(i + 1, 1, zf), at(i + 1, 1, zb), at(i, 1, zb)], n, 1);
		quad(p, [at(i, -1, zf), at(i + 1, -1, zf), at(i + 1, -1, zb), at(i, -1, zb)], mulOf(n, -1), 1);
	}
	quad(p, [at(last, 1, zf), at(last, -1, zf), at(last, -1, zb), at(last, 1, zb)], along[last] as V3, 1);
}

/** A round lens facing -z, its middle at c. */
function lens(p: Part, c: V3, r: number, n = 16) {
	const turn = Array.from({ length: n }, (_, i) => (2 * Math.PI * i) / n);
	face(
		p,
		// (clockwise in x-y, so it faces -z)
		turn.map((a): V3 => [c[0] + r * Math.cos(a), c[1] - r * Math.sin(a), c[2]]),
		turn.map((a): V2 => [0.5 + Math.cos(a) / 2, 0.5 + Math.sin(a) / 2]),
	);
}

// the start light on its arm, as Tarumã had it over its start line until it was taken down (an onboard of October 2018, its first 10 s, shows it; its sizes
// measured on it against the start line, 7 m across): a white steel arm of a box section from a concrete footing beside the track, curving up and over it to
// a straight beam 3.55 m up; under the beam's end three heads of two red lamps each (the start lamps, each head lit as one, in turn from the driver's left:
// KS_START_LIGHT_0 to 2), then a green lamp and an amber one hung on short stems; two signs on its face to the grid. Its origin the post's foot, the beam
// reaching across the track to the right (-x) of a driver coming to it, the lamps facing back along -z to the karts: placed with its heading along the track,
// as the start gantry is.
const ARM = { reach: 6.8, rise: 3.34, bend: 2.4, deep: 0.42, thick: 0.25 };
model("start_arm", (m) => {
	box(m, "SiteConcrete", [-0.45, BELOW, -0.35], [0.45, 0.12, 0.35], 1, "y");
	const curve = Array.from({ length: 17 }, (_, k): V2 => {
		const t = (k / 16) * (Math.PI / 2);
		return [-ARM.bend * (1 - Math.cos(t)), ARM.rise * Math.sin(t)];
	});
	sweep(m, "StartArmPaint", [[0, BELOW], ...curve, [-ARM.reach, ARM.rise]], ARM.deep, ARM.thick);
	const under = ARM.rise - ARM.deep / 2;
	const front = -0.11;
	/** A visor over a lens: a slab out from the housing's face over its top. */
	const visor = (x: number, y: number, w: number) => box(m, "StartArmHousing", [x - w / 2, y, front - 0.13], [x + w / 2, y + 0.02, front], 1, "Z");
	// (the start lamps: three heads of two, the nearest the post first)
	[-5.5, -5.8, -6.1].forEach((x, i) => {
		box(m, "StartArmHousing", [x - 0.03, under - 0.04, -0.03], [x + 0.03, under + 0.02, 0.03], 1, "Y");
		box(m, "StartArmHousing", [x - 0.13, under - 0.55, front], [x + 0.13, under - 0.03, -front], 1);
		for (const y of [under - 0.165, under - 0.415]) {
			lens(named(m, `KS_START_LIGHT_${i}`, "StartArmLamp"), [x, y, front - 0.005], 0.09);
			visor(x, y + 0.09, 0.22);
		}
	});
	// (the green lamp and the amber one, each on a stem)
	for (const [x, colour] of [
		[-6.39, "StartArmGreen"],
		[-6.65, "StartArmAmber"],
	] as [number, string][]) {
		round(m, "StartArmHousing", [x, under + 0.02, 0], [x, under - 0.18, 0], 0.02, 0.02, 6, false);
		box(m, "StartArmHousing", [x - 0.11, under - 0.42, -0.1], [x + 0.11, under - 0.18, 0.1], 1);
		lens(part(m, colour), [x, under - 0.3, -0.105], 0.08);
		visor(x, under - 0.22, 0.18);
	}
	// (the signs on the beam's face to the grid: the chequered one, then the blue one over the lamps)
	const sign = (material: string, x: number, w: number, h: number) =>
		rect(part(m, material), [x + w / 2, ARM.rise - h / 2, -ARM.thick / 2 - 0.012], [-w, 0, 0], [0, h, 0], 0);
	sign("StartArmSign", -4.3, 0.6, 0.26);
	sign("StartArmSign2", -6.0, 0.9, 0.3);
});

// ---- the glb -------------------------------------------------------------------------------------------------------

const COLUMNS: Record<string, number> = { VEC4: 4, VEC3: 3, VEC2: 2, SCALAR: 1 };

async function write(id: string, m: Model) {
	const chunks: Buffer[] = [];
	let offset = 0;
	const bufferViews: unknown[] = [];
	const accessors: unknown[] = [];
	const view = (bytes: Uint8Array, target?: number) => {
		const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const pad = (4 - (b.length % 4)) % 4;
		chunks.push(b, Buffer.alloc(pad));
		bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: b.length, ...(target ? { target } : {}) });
		offset += b.length + pad;
		return bufferViews.length - 1;
	};
	const accessor = (arr: Float32Array | Uint16Array, type: string, bounds = false) => {
		const floats = arr instanceof Float32Array;
		const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
		const most = (pick: (a: number, b: number) => number, from: number) => [0, 1, 2].map((k) => arr.reduce((v, x, i) => (i % 3 === k ? pick(v, x) : v), from));
		accessors.push({
			bufferView: view(bytes, floats ? 34962 : 34963),
			componentType: floats ? 5126 : 5123,
			count: arr.length / (COLUMNS[type] as number),
			type,
			...(bounds ? { min: most(Math.min, Infinity), max: most(Math.max, -Infinity) } : {}),
		});
		return accessors.length - 1;
	};
	const images: unknown[] = [];
	const materials: unknown[] = [];
	const meshes: unknown[] = [];
	const nodes: unknown[] = [];
	let triangles = 0;
	const lo = [Infinity, Infinity, Infinity];
	const hi = [-Infinity, -Infinity, -Infinity];
	/** each material's index, written once however many parts have it (a model's near parts and its far ones) */
	const made = new Map<string, number>();
	for (const p of m.values()) {
		const pic = PICS[p.material];
		if (!pic) throw new Error(`${id}: no picture ${p.material}`);
		if (p.P.length / 3 > 65535) throw new Error(`${id} ${p.name}: too many points`);
		if (!made.has(p.material)) {
			images.push({ bufferView: view(await pngRgba(await pixelsOf(pic), pic.w, pic.h)), mimeType: "image/png", name: p.material });
			materials.push({
				name: p.material,
				...(pic.mask ? { alphaMode: "MASK", doubleSided: true } : pic.blend ? { alphaMode: "BLEND" } : {}),
				pbrMetallicRoughness: { baseColorTexture: { index: images.length - 1 }, metallicFactor: 0, roughnessFactor: 0.85 },
			});
			made.set(p.material, materials.length - 1);
		}
		const attributes = {
			POSITION: accessor(new Float32Array(p.P), "VEC3", true),
			NORMAL: accessor(new Float32Array(p.N), "VEC3"),
			TEXCOORD_0: accessor(new Float32Array(p.U), "VEC2"),
			TANGENT: accessor(new Float32Array(p.T), "VEC4"),
		};
		const indices = accessor(new Uint16Array(p.I), "SCALAR");
		meshes.push({ name: p.name, primitives: [{ attributes, indices, material: made.get(p.material), mode: 4 }] });
		nodes.push({ name: p.node ?? `${id}_${p.name}`.toUpperCase(), mesh: meshes.length - 1 });
		triangles += p.I.length / 3;
		p.P.forEach((v, i) => {
			lo[i % 3] = Math.min(lo[i % 3] as number, v);
			hi[i % 3] = Math.max(hi[i % 3] as number, v);
		});
	}
	const bin = Buffer.concat(chunks);
	const doc = {
		asset: { version: "2.0", generator: "top-race-editor" },
		scene: 0,
		scenes: [{ nodes: nodes.map((_, i) => i) }],
		nodes,
		meshes,
		materials,
		accessors,
		bufferViews,
		images,
		textures: images.map((_, i) => ({ sampler: 0, source: i })),
		samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
		buffers: [{ byteLength: bin.length }],
	};
	let js = Buffer.from(JSON.stringify(doc));
	js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
	const head = Buffer.alloc(12);
	head.writeUInt32LE(0x46546c67, 0);
	head.writeUInt32LE(2, 4);
	head.writeUInt32LE(28 + js.length + bin.length, 8);
	const ch = (len: number, type: number) => {
		const b = Buffer.alloc(8);
		b.writeUInt32LE(len, 0);
		b.writeUInt32LE(type, 4);
		return b;
	};
	writeFileSync(join(MODELS, `${id}.glb`), Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]));
	const size = [0, 1, 2].map((k) => Math.round(((hi[k] as number) - (k === 1 ? 0 : (lo[k] as number))) * 1000) / 1000);
	console.log(JSON.stringify({ id, size, triangles, bytes: 28 + js.length + bin.length }));
}
for (const [id, m] of Object.entries(MADE)) await write(id, m);
