// The generated ground's details up close (see src/engine/groundpicture.ts), in the editor's library (models/library/textures), made from scans of real
// ground (CC0), fetched once into the editor's build folder (scans.ts):
//
//   Grass004          ambientCG's lawn (1.4 m a side): GroundGrass, under the grass's blades
//   red_dirt_mud_01   Poly Haven's red dirt and gravel (1.5 m): GroundDirt, the dry earth (where the ground is higher than round it)
//   muddy_tracks      Poly Haven's wet mud and its wheels' ruts (2.25 m): GroundMud, the wet earth (in the ground's hollows)
//
// Each is its scan's lightness in bands (its grit, stones, clods and hand-wide hollows, each its own spread: the coarser lasts in the mipmaps a few metres
// off) and a little of its tint, grey round the middle (128): Assetto Corsa's ground material doubles the
// ground's picture by it, as BeamNG's terrain lays its detail over the terrain's colour, so far off the ground is its picture's colour and up close the scan's
// grain. BeamNG's terrain takes each one's normals (OpenGL's, as its own), roughness, occlusion and heights too: <name>_nm, _r, _ao, _h.
//
// And the kerbs' grain (KerbGrain), from Poly Haven's concrete_floor_painted (2 m, at 2k: a millimetre a pixel, as the asphalt's scan): its lightness only, laid
// over the kerbs' pictures by the world's metres (their material ksMultilayer_fresnel_nm), as the same grain whatever a kerb's size.
//
//   npm run model:ground-details
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writePng } from "../src/engine/beamng/images";
import type { GroundScan } from "../src/engine/groundpicture";
import { ambientCg, decodePng, type RGBA, scan } from "./scans";

const TEXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "models", "library", "textures");

/** where each scan's maps are: its colour, normals (OpenGL's), roughness, occlusion and heights */
const SOURCES: Record<GroundScan, (map: "colour" | "nm" | "r" | "ao" | "h") => Promise<Buffer>> = {
	grass: (m) => ambientCg("Grass004", { colour: "Color.png", nm: "NormalGL.png", r: "Roughness.png", ao: "AmbientOcclusion.png", h: "Displacement.png" }[m]),
	dirt: (m) => polyHaven("red_dirt_mud_01", m),
	mud: (m) => polyHaven("muddy_tracks", m),
};

function polyHaven(asset: string, map: "colour" | "nm" | "r" | "ao" | "h"): Promise<Buffer> {
	const file = { colour: "diff", nm: "nor_gl", r: "rough", ao: "ao", h: "disp" }[map];
	return scan("Textures", asset, `${asset}_${file}_1k.png`);
}

/** how much of a scan's tint its detail keeps (the rest its lightness only: the ground's picture gives the colour); the grass's little, its blue so faint
 * that its tint is mostly noise */
const COLOUR: Record<GroundScan, number> = { grass: 0.12, dirt: 0.35, mud: 0.35 };
/** Its lightness's grain at each size, each band the pixels between two blurs (radius, pixels of 1024) and how far it varies there (one standard deviation,
 * of its log): the sand's grit, the stones, the clods, the hollows a hand across. The scans vary most at their finest, which a game's smaller pictures (its
 * mipmaps) average away a few metres off, so that their ground looked smooth, a picture blurred; each band evened to its own spread, what is coarser lasts
 * further off. */
const BANDS: { r: number; spread: number }[] = [
	{ r: 2, spread: 0.07 },
	{ r: 8, spread: 0.08 },
	{ r: 32, spread: 0.09 },
	{ r: 128, spread: 0.05 },
];
/** pixels round a pixel its colour is measured over (wrapping round: the scans tile) */
const ROUND = 48;

/** Each channel's mean within r pixels of each pixel, wrapping round (a square picture of n pixels a side, c channels). */
function blurred(v: Float32Array, n: number, c: number, r: number): Float32Array {
	const a = Float32Array.from(v);
	const t = new Float32Array(n * c);
	const pass = (at: (line: number, i: number) => number) => {
		for (let line = 0; line < n; line++)
			for (let ch = 0; ch < c; ch++) {
				let acc = 0;
				for (let i = -r; i <= r; i++) acc += a[at(line, (i + n) % n) * c + ch] as number;
				for (let i = 0; i < n; i++) {
					t[i * c + ch] = acc / (2 * r + 1);
					acc += (a[at(line, (i + r + 1) % n) * c + ch] as number) - (a[at(line, (i - r + n) % n) * c + ch] as number);
				}
				for (let i = 0; i < n; i++) a[at(line, i) * c + ch] = t[i * c + ch] as number;
			}
	};
	pass((y, x) => y * n + x);
	pass((x, y) => y * n + x);
	return a;
}

/** A scan's colour as its detail (RGB, 8 bits): its lightness's grain in BANDS (so strong), so much of its tint kept (its colour over that round it). */
function detail(p: RGBA, colour: number, strength = 1): Uint8Array {
	const n = p.w;
	const rgb = new Float32Array(n * n * 3);
	for (let k = 0; k < n * n; k++) for (let ch = 0; ch < 3; ch++) rgb[k * 3 + ch] = (p.px[k * 4 + ch] as number) + 1e-3;
	const round = blurred(rgb, n, 3, ROUND);
	const rel = new Float32Array(n * n * 3);
	const light = new Float32Array(n * n);
	for (let k = 0; k < n * n; k++) {
		let l = 0;
		for (let ch = 0; ch < 3; ch++) {
			rel[k * 3 + ch] = (rgb[k * 3 + ch] as number) / (round[k * 3 + ch] as number);
			l += (rgb[k * 3 + ch] as number) / 3;
		}
		light[k] = Math.log(l);
	}
	// (each band its lightness's blurs' difference, evened to its spread; what is coarser than the last, the scan's light, left out)
	const grain = new Float32Array(n * n);
	let finer = light;
	for (const { r, spread } of BANDS) {
		const coarser = blurred(light, n, 1, Math.round((r * n) / 1024));
		let sq = 0;
		for (let k = 0; k < n * n; k++) sq += ((finer[k] as number) - (coarser[k] as number)) ** 2;
		const f = (spread * strength) / Math.sqrt(Math.max(1e-12, sq / (n * n)));
		for (let k = 0; k < n * n; k++) grain[k] = (grain[k] as number) + ((finer[k] as number) - (coarser[k] as number)) * f;
		finer = coarser;
	}
	const out = new Uint8Array(n * n * 3);
	for (let k = 0; k < n * n; k++) {
		let l = 0;
		for (let ch = 0; ch < 3; ch++) l += (rel[k * 3 + ch] as number) / 3;
		for (let ch = 0; ch < 3; ch++) {
			const tint = ((rel[k * 3 + ch] as number) - l) * colour;
			out[k * 3 + ch] = Math.max(0, Math.min(255, Math.round(128 * (Math.exp(grain[k] as number) + tint))));
		}
	}
	return out;
}

/** A picture's channels as 8 bits (first: its first channel only, a grey). */
function bytes(p: RGBA, first: boolean): Uint8Array {
	const c = first ? 1 : 3;
	const out = new Uint8Array(p.w * p.h * c);
	for (let k = 0; k < p.w * p.h; k++) for (let ch = 0; ch < c; ch++) out[k * c + ch] = Math.round((p.px[k * 4 + ch] as number) * 255);
	return out;
}

for (const kind of Object.keys(SOURCES) as GroundScan[]) {
	const get = SOURCES[kind];
	const name = `Ground${kind[0]?.toUpperCase()}${kind.slice(1)}`;
	const colour = decodePng(await get("colour"));
	if (colour.w !== colour.h) throw new Error(`${kind}: not square (${colour.w} x ${colour.h})`);
	writeFileSync(join(TEXTURES, `${name}.png`), await writePng(detail(colour, COLOUR[kind]), colour.w, colour.h, 3));
	for (const map of ["nm", "r", "ao", "h"] as const) {
		const p = decodePng(await get(map));
		writeFileSync(join(TEXTURES, `${name}_${map}.png`), await writePng(bytes(p, map !== "nm"), p.w, p.h, map === "nm" ? 3 : 1));
	}
	console.log(`${name}: ${colour.w} px`);
}

// (the kerbs' grain: its lightness only, the kerb's picture its colour; softer, not to dirty the paint)
const kerb = decodePng(await scan("Textures", "concrete_floor_painted", "concrete_floor_painted_diff_2k.png", "2k"));
writeFileSync(join(TEXTURES, "KerbGrain.png"), await writePng(detail(kerb, 0, 0.7), kerb.w, kerb.h, 3));
console.log(`KerbGrain: ${kerb.w} px`);
