// The level's ground as BeamNG's own terrain (a TerrainBlock), in place of the ground's meshes: what grass grows on is the terrain, drawn and driven on as it
// is, its grass BeamNG's own (GroundCover) as its own tracks grow theirs; the roads, kerbs and everything else stay the meshes they are, over it. As BeamNG's
// own levels lay theirs (Hirochi Raceway, the template):
//
//   <level>.ter            version 9 (a byte), its points a side (32 bits), each point's height (16 bits, of maxHeight over the block's foot), each point's
//                          layer (a byte, its material's place in the names; 255 a hole), then the names: how many (32 bits), each its length (a byte) and
//                          its letters. Point i, j (j northwards) is the block's position plus i, j squares.
//   art/terrains           its materials (TerrainMaterial): a base picture over the whole terrain once (its size the terrain's points), a detail over it
//                          up close (the grass's, the dirt's and the mud's the editor's scans of real ground, as Assetto Corsa's ground has them; the
//                          paving's BeamNG's own gravel) and BeamNG's own macro textures further; the base pictures' sizes (TerrainMaterialTextureSet). A
//                          base picture's top row is the terrain's north.
//
// Each point is the ground's height there (the highest of the ground's faces over it). Under what covers the ground (a road, a kerb, paving: every other
// surface) it lies UNDER below the lowest of the cover within a point round it, so it never shows through between its points; beside a cover it is the
// ground's own, so it meets the cover's edge as the ground's meshes did. A point neither is under (a building's foot the ground left open) takes its
// neighbours' heights. Its layer is the ground picture's cover there (grass, dry earth, paving, mud: its mask's), or the verge under and beside the covers,
// where no grass grows.

import { type GroundScan, SCAN_METRES, scanFile } from "../groundpicture";
import { writePng } from "./images";

/** points a side of the terrain: about 0.26 m apart over a kilometre (BeamNG's own tracks: 0.3 to 0.75 m) */
export const TERRAIN_POINTS = 4096;
/** pixels a side of the base picture the terrain is coloured with (the ground picture's, 4096 pixels over the kilometre, at half) */
export const BASE_PIXELS = 2048;
/** metres the terrain lies under the lowest of what covers it within a point round */
export const UNDER = 0.04;
/** the terrain's layers, by their place in its file: grass grows on the first only */
export const GRASS = 0;
export const EARTH = 1;
export const PAVED = 2;
export const VERGE = 3;
export const MUD = 4;
export const LAYERS = ["grass", "earth", "paved", "verge", "mud"] as const;

/** A square lattice of points: at ox + i * step, oy + j * step, n a side, j northwards. */
interface Lattice {
	ox: number;
	oy: number;
	step: number;
	n: number;
}

/** The terrain made of the ground: its points' heights (the level's, before it is lifted) and which of them lie under or beside a cover. */
export interface TerrainShape {
	size: number;
	/** metres between points */
	square: number;
	/** BeamNG's x, y of its first point (its south west) */
	origin: [number, number];
	/** its lowest and highest heights */
	bottom: number;
	top: number;
	/** each point's height, i + j * size */
	heights: Float32Array;
	/** 1: a cover's or beside one; 2: nothing over it, its neighbours' height */
	under: Uint8Array;
}

/** The ground's faces: each triangle nine numbers (x, y, z three times, BeamNG's axes); the uvs of its corners where it is pictured (six numbers each). */
export interface GroundFaces {
	T: Float64Array;
	UV?: Float64Array;
}

/** Each lattice point inside a triangle (its edges too), with its weights at the triangle's three corners. */
function eachPoint(T: Float64Array, t: number, g: Lattice, visit: (k: number, a: number, b: number, c: number) => void): void {
	const o = t * 9;
	const [ax, ay, bx, by, cx, cy] = [T[o] as number, T[o + 1] as number, T[o + 3] as number, T[o + 4] as number, T[o + 6] as number, T[o + 7] as number];
	const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
	if (Math.abs(d) < 1e-12) return;
	const e = 1e-9;
	const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - g.ox) / g.step - e));
	const i1 = Math.min(g.n - 1, Math.floor((Math.max(ax, bx, cx) - g.ox) / g.step + e));
	const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - g.oy) / g.step - e));
	const j1 = Math.min(g.n - 1, Math.floor((Math.max(ay, by, cy) - g.oy) / g.step + e));
	for (let j = j0; j <= j1; j++) {
		const y = g.oy + j * g.step;
		for (let i = i0; i <= i1; i++) {
			const x = g.ox + i * g.step;
			const l1 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d;
			const l2 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
			const l3 = 1 - l1 - l2;
			if (l1 < -e || l2 < -e || l3 < -e) continue;
			visit(j * g.n + i, l1, l2, l3);
		}
	}
}

/** The points not known given their known neighbours' mean, front by front out from the known (in place); how many were. */
export function fillUnknown(n: number, known: Uint8Array, channels: Float32Array[]): number {
	const queued = Uint8Array.from(known);
	let front: number[] = [];
	const neighbours = (k: number, f: (q: number) => void) => {
		const i = k % n;
		if (i > 0) f(k - 1);
		if (i < n - 1) f(k + 1);
		if (k >= n) f(k - n);
		if (k < n * (n - 1)) f(k + n);
	};
	const queue = (k: number) =>
		neighbours(k, (q) => {
			if (!queued[q]) {
				queued[q] = 1;
				front.push(q);
			}
		});
	for (let k = 0; k < n * n; k++) if (known[k]) queue(k);
	let filled = 0;
	while (front.length) {
		const now = front;
		front = [];
		const sums = new Float64Array(now.length * channels.length);
		now.forEach((k, w) => {
			let m = 0;
			neighbours(k, (q) => {
				if (!known[q]) return;
				m++;
				channels.forEach((c, ci) => {
					sums[w * channels.length + ci] = (sums[w * channels.length + ci] as number) + (c[q] as number);
				});
			});
			channels.forEach((c, ci) => {
				c[k] = (sums[w * channels.length + ci] as number) / Math.max(1, m);
			});
		});
		for (const k of now) {
			known[k] = 1;
			filled++;
		}
		for (const k of now) queue(k);
	}
	return filled;
}

/** The terrain's frame: the ground's extent from above, as many points a side as given (null: no ground). */
function frameOf(ground: GroundFaces[], size: number): Lattice | null {
	let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
	for (const { T } of ground)
		for (let i = 0; i < T.length; i += 3) {
			x0 = Math.min(x0, T[i] as number);
			x1 = Math.max(x1, T[i] as number);
			y0 = Math.min(y0, T[i + 1] as number);
			y1 = Math.max(y1, T[i + 1] as number);
		}
	if (!Number.isFinite(x0)) return null;
	return { ox: x0, oy: y0, step: Math.max(x1 - x0, y1 - y0) / (size - 1), n: size };
}

/** The terrain of the ground's faces, lowered under the covers' (each a mesh's triangles); null where there is no ground. */
export function terrainShape(ground: GroundFaces[], covers: Float64Array[], size = TERRAIN_POINTS): TerrainShape | null {
	const g = frameOf(ground, size);
	if (!g) return null;
	const n = size * size;
	const top = new Float32Array(n).fill(-Infinity);
	for (const { T } of ground)
		for (let t = 0; t < T.length / 9; t++)
			eachPoint(T, t, g, (k, a, b, c) => {
				const z = a * (T[t * 9 + 2] as number) + b * (T[t * 9 + 5] as number) + c * (T[t * 9 + 8] as number);
				if (z > (top[k] as number)) top[k] = z;
			});
	// (the covers' lowest at each point; and each of their corners at the point nearest it, so a cover narrower than the points are apart is found too)
	const low = new Float32Array(n).fill(Infinity);
	const at = new Uint8Array(n);
	for (const T of covers) {
		for (let t = 0; t < T.length / 9; t++)
			eachPoint(T, t, g, (k, a, b, c) => {
				const z = a * (T[t * 9 + 2] as number) + b * (T[t * 9 + 5] as number) + c * (T[t * 9 + 8] as number);
				at[k] = 1;
				if (z < (low[k] as number)) low[k] = z;
			});
		for (let p = 0; p < T.length; p += 3) {
			const i = Math.round(((T[p] as number) - g.ox) / g.step);
			const j = Math.round(((T[p + 1] as number) - g.oy) / g.step);
			if (i < 0 || j < 0 || i >= size || j >= size) continue;
			const k = j * size + i;
			if ((T[p + 2] as number) < (low[k] as number)) low[k] = T[p + 2] as number;
		}
	}
	const heights = new Float32Array(n);
	const under = new Uint8Array(n);
	const known = new Uint8Array(n);
	for (let j = 0; j < size; j++)
		for (let i = 0; i < size; i++) {
			const k = j * size + i;
			// (the covers' lowest within a point round)
			let near = Infinity;
			for (let dj = -1; dj <= 1; dj++)
				for (let di = -1; di <= 1; di++) {
					const [ii, jj] = [i + di, j + dj];
					if (ii >= 0 && jj >= 0 && ii < size && jj < size) near = Math.min(near, low[jj * size + ii] as number);
				}
			const z = top[k] as number;
			if (at[k]) {
				// (the ground's where it lies lower still, under a cover laid over it)
				heights[k] = Math.min(z > -Infinity ? z : Infinity, near - UNDER);
				under[k] = 1;
			} else if (z > -Infinity) {
				heights[k] = z;
				under[k] = near < Infinity ? 1 : 0;
			} else continue;
			known[k] = 1;
		}
	const open = Uint8Array.from(known, (x) => (x ? 0 : 1));
	fillUnknown(size, known, [heights]);
	let [bottom, highest] = [Infinity, -Infinity];
	for (let k = 0; k < n; k++) {
		if (open[k]) under[k] = 2;
		bottom = Math.min(bottom, heights[k] as number);
		highest = Math.max(highest, heights[k] as number);
	}
	return { size, square: g.step, origin: [g.ox, g.oy], bottom, top: highest, heights, under };
}

/** The ground picture's uvs at each pixel of the terrain's base picture (pixel centres, rows northwards), from the ground's faces that have them; those under
 * the covers their neighbours'. */
export function baseUvs(s: TerrainShape, ground: GroundFaces[], pixels = BASE_PIXELS): { U: Float32Array; V: Float32Array; n: number } {
	const step = (s.size * s.square) / pixels;
	const g: Lattice = { ox: s.origin[0] + step / 2, oy: s.origin[1] + step / 2, step, n: pixels };
	const U = new Float32Array(pixels * pixels);
	const V = new Float32Array(pixels * pixels);
	const known = new Uint8Array(pixels * pixels);
	for (const { T, UV } of ground) {
		if (!UV) continue;
		for (let t = 0; t < T.length / 9; t++)
			eachPoint(T, t, g, (k, a, b, c) => {
				const o = t * 6;
				U[k] = a * (UV[o] as number) + b * (UV[o + 2] as number) + c * (UV[o + 4] as number);
				V[k] = a * (UV[o + 1] as number) + b * (UV[o + 3] as number) + c * (UV[o + 5] as number);
				known[k] = 1;
			});
	}
	fillUnknown(pixels, known, [U, V]);
	return { U, V, n: pixels };
}

/** The terrain's file (.ter): its heights, each point's layer, its materials' names. */
export function terFile(s: TerrainShape, layers: Uint8Array, names: readonly string[], maxHeight: number): Uint8Array {
	const n = s.size * s.size;
	const nameBytes = names.map((x) => new TextEncoder().encode(x));
	const out = new Uint8Array(5 + n * 3 + 4 + nameBytes.reduce((a, b) => a + 1 + b.length, 0));
	const dv = new DataView(out.buffer);
	out[0] = 9;
	dv.setUint32(1, s.size, true);
	for (let k = 0; k < n; k++)
		dv.setUint16(5 + k * 2, Math.max(0, Math.min(65535, Math.round((((s.heights[k] as number) - s.bottom) / maxHeight) * 65535))), true);
	out.set(layers, 5 + n * 2);
	let at = 5 + n * 3;
	dv.setUint32(at, names.length, true);
	at += 4;
	for (const b of nameBytes) {
		out[at++] = b.length;
		out.set(b, at);
		at += b.length;
	}
	return out;
}

/** Each point's layer: the verge under and beside the covers, else the ground picture's cover there (cover: GRASS, EARTH, PAVED or MUD at BeamNG's x, y). */
export function terrainLayers(s: TerrainShape, cover: (x: number, y: number) => number): Uint8Array {
	const out = new Uint8Array(s.size * s.size);
	for (let j = 0; j < s.size; j++)
		for (let i = 0; i < s.size; i++) {
			const k = j * s.size + i;
			out[k] = s.under[k] ? VERGE : cover(s.origin[0] + i * s.square, s.origin[1] + j * s.square);
		}
	return out;
}

/** The base picture (RGB, its top row north) of the ground picture: sample(u, v) its colour at a uv. */
export async function basePicture(
	uvs: { U: Float32Array; V: Float32Array; n: number },
	sample: (u: number, v: number) => [number, number, number],
): Promise<Uint8Array> {
	const { U, V, n } = uvs;
	const rgb = new Uint8Array(n * n * 3);
	for (let j = 0; j < n; j++)
		for (let i = 0; i < n; i++) {
			const k = j * n + i;
			rgb.set(sample(U[k] as number, V[k] as number), ((n - 1 - j) * n + i) * 3);
		}
	return writePng(rgb, n, n, 3);
}

/** A picture of one colour (a flat normal, an even roughness), as the base pictures of what the ground picture does not say. */
export async function flatPicture(rgb: [number, number, number], pixels = BASE_PIXELS): Promise<Uint8Array> {
	const data = new Uint8Array(pixels * pixels * 3);
	for (let k = 0; k < pixels * pixels; k++) data.set(rgb, k * 3);
	return writePng(data, pixels, pixels, 3);
}

/** Where each layer takes its detail from up close: the editor's scans of real ground (scan: the level's copies of them, each its metres a side), or BeamNG's own
 * textures (detail, as its template level's: assets/materials/terrain); its variation further off from BeamNG's own macro textures; what its ground is; how
 * strongly its detail's colour and roughness show, near and far (the mud's as Hirochi Raceway's mud, its wet shine up close). */
const DETAILS: Record<
	(typeof LAYERS)[number],
	{ scan?: GroundScan; detail?: string; macro: string; ground: "grass" | "earth" | "paved"; colour: [number, number]; rough: [number, number] }
> = {
	grass: { scan: "grass", macro: "grass/macro_grass/t_macro_grass", ground: "grass", colour: [0.3, 0], rough: [0.3, 0.3] },
	verge: { scan: "grass", macro: "grass/macro_grass/t_macro_grass", ground: "grass", colour: [0.3, 0], rough: [0.3, 0.3] },
	earth: { scan: "dirt", macro: "soil/macro_clumply/t_macro_clumpy", ground: "earth", colour: [0.5, 0.3], rough: [0.3, 0.3] },
	paved: { detail: "soil/t_gravel/t_gravel", macro: "soil/macro_clumply/t_macro_clumpy", ground: "paved", colour: [0.25, 0], rough: [0.3, 0.3] },
	mud: { scan: "mud", macro: "soil/macro_clumply/t_macro_clumpy", ground: "earth", colour: [0.5, 0.3], rough: [1, 0.3] },
};

/** The scans' pictures the level's terrain takes (their names in the editor's library and in art/terrains): each scan's colour, normals, roughness, occlusion
 * and heights. */
export const terrainScans = (): string[] => [
	...new Set(
		Object.values(DETAILS).flatMap((d) =>
			d.scan ? [scanFile(d.scan), ...(["nm", "r", "ao", "h"] as const).map((m) => scanFile(d.scan as GroundScan, m))] : [],
		),
	),
];

/** The base pictures' names in art/terrains (b: colour, nm: normal, r: roughness, ao: occlusion, h: height). */
export const basePictureName = (level: string, kind: "b" | "nm" | "r" | "ao" | "h") => `${level}_terrain_base_${kind}.png`;

/** The terrain's materials (art/terrains/main.materials.json): each layer's, named <level>_<layer>, and their pictures' sizes. groundModel: each layer's
 * ground model, by what its ground is (all the level's grass, as the ground's meshes were). */
export function terrainMaterials(level: string, size: number, groundModel: (ground: "grass" | "earth" | "paved") => string, id: (k: string) => string) {
	const set = `${level}_TerrainTextureSet`;
	const base = (kind: "b" | "nm" | "r" | "ao" | "h") => `/levels/${level}/art/terrains/${basePictureName(level, kind)}`;
	const out: Record<string, unknown> = {
		[set]: {
			name: set,
			class: "TerrainMaterialTextureSet",
			persistentId: id("textureset"),
			baseTexSize: [BASE_PIXELS, BASE_PIXELS],
			detailTexSize: [1024, 1024],
			macroTexSize: [1024, 1024],
		},
	};
	for (const layer of LAYERS) {
		const { scan, detail, macro, ground, colour, rough } = DETAILS[layer];
		const d = (kind: "b" | "nm" | "r" | "ao" | "h") =>
			scan ? `/levels/${level}/art/terrains/${scanFile(scan, kind === "b" ? undefined : kind)}` : `/assets/materials/terrain/${detail}_${kind}.png`;
		// (a scan's its own metres a side)
		const sized = (kind: string) => (scan ? { [`${kind}DetailTexSize`]: SCAN_METRES[scan] } : {});
		const m = (kind: string) => `/assets/materials/terrain/${macro}_${kind}.png`;
		const name = `${level}_${layer}`;
		out[`${name}-${id(layer)}`] = {
			internalName: name,
			class: "TerrainMaterial",
			persistentId: id(layer),
			annotation: layer === "mud" ? "MUD" : ground === "grass" ? "GRASS" : "DIRT",
			groundmodelName: groundModel(ground),
			// (the base pictures over the whole terrain once: their size its points a side)
			baseColorBaseTex: base("b"),
			baseColorBaseTexSize: size,
			normalBaseTex: base("nm"),
			normalBaseTexSize: size,
			roughnessBaseTex: base("r"),
			roughnessBaseTexSize: size,
			aoBaseTex: base("ao"),
			aoBaseTexSize: size,
			heightBaseTex: base("h"),
			heightBaseTexSize: size,
			// (the detail as the template's has it, its colour as strong as the layer's says; the macro's variation over 64 metres, near and far)
			baseColorDetailTex: d("b"),
			baseColorDetailStrength: colour,
			...sized("baseColor"),
			normalDetailTex: d("nm"),
			normalDetailStrength: [0.7, 0.15],
			...sized("normal"),
			roughnessDetailTex: d("r"),
			roughnessDetailStrength: rough,
			...sized("roughness"),
			aoDetailTex: d("ao"),
			...sized("ao"),
			heightDetailTex: d("h"),
			...sized("height"),
			detailDistances: [0, 0, 30, 60],
			baseColorMacroTex: m("b"),
			baseColorMacroStrength: [0.05, 0.12],
			baseColorMacroTexSize: 64,
			normalMacroTex: m("nm"),
			normalMacroStrength: [0.2, 0.4],
			normalMacroTexSize: 64,
			roughnessMacroTex: m("r"),
			roughnessMacroStrength: [0.15, 0.8],
			roughnessMacroTexSize: 64,
			aoMacroTex: m("ao"),
			aoMacroTexSize: 64,
			heightMacroTex: m("h"),
			heightMacroTexSize: 64,
			macroDistances: [0, 10, 100, 3000],
		};
	}
	return { set, materials: out };
}

/** BeamNG's own short and long grass (Hirochi Raceway's, its textures in assets/materials/foliage), as the level's materials. */
export function grassMaterials(level: string, id: (k: string) => string): Record<string, unknown> {
	const tex = (name: string, kind: string, data: "color" | "normal" | "data") => `/assets/materials/foliage/grass/${name}/${name}_${kind}.${data}.png`;
	// (each named as its key: the name BeamNG finds a material by, the GroundCovers' material)
	const grass = (key: string, name: string, colour: string, alphaRef: number) => ({
		name: `${level}_${key}`,
		mapTo: `${level}_${key}`,
		class: "Material",
		persistentId: id(`grass/${name}`),
		version: 1.5,
		Stages: [
			{
				ambientOcclusionMap: tex(name, "ao", "data"),
				baseColorMap: tex(colour, "b", "color"),
				normalMap: tex(name, "nm", "normal"),
				opacityMap: tex(name, "o", "data"),
				roughnessMap: tex(name, "r", "data"),
			},
			{},
			{},
			{},
		],
		alphaRef,
		alphaTest: true,
		doubleSided: true,
		dynamicCubemap: true,
		invertBackFaceNormals: true,
		subSurface: true,
		subSurfaceIntensity: 1,
	});
	return {
		[`${level}_grass_short`]: grass("grass_short", "t_grass_green_short_01", "t_grass_green_short_02", 80),
		[`${level}_grass_long`]: grass("grass_long", "t_grass_green_long_01", "t_grass_green_long_01", 25),
	};
}

/** The grass growing on the grass layer (GroundCover): short mown grass round the camera, as Hirochi Raceway's, a few longer tufts among it, and a sparser
 * grass further out. */
export function grassCovers(level: string): Record<string, unknown>[] {
	const layer = `${level}_${LAYERS[GRASS]}`;
	const type = (uv: number[], probability: number, size: [number, number], clump: [number, number, number]) => ({
		billboardUVs: uv,
		layer,
		probability,
		sizeMin: size[0],
		sizeMax: size[1],
		clumpRadius: clump[0],
		minClumpCount: clump[1],
		maxClumpCount: clump[2],
		windScale: 0.1,
	});
	const wind = { windGustFrequency: 0.1, windGustLength: 0.5, windGustStrength: 0.2, windTurbulenceFrequency: 0.6, windTurbulenceStrength: 0.1 };
	const common = { maxBillboardTiltAngle: 40, shapesCastShadows: false, ...wind };
	return [
		{
			name: `${level}_grass_close`,
			material: `${level}_grass_short`,
			radius: 50,
			dissolveRadius: 30,
			gridSize: 6,
			maxElements: 300000,
			shapeCullRadius: 45,
			seed: 4,
			Types: [type([0, 0.0078125, 1, 0.464844], 1, [0.12, 0.22], [2, 2, 6]), type([0, 0.505125, 1, 0.472656], 0.3, [0.12, 0.22], [1, 2, 4])],
			...common,
		},
		{
			name: `${level}_grass_tufts`,
			material: `${level}_grass_long`,
			radius: 50,
			dissolveRadius: 30,
			gridSize: 6,
			maxElements: 12000,
			shapeCullRadius: 45,
			seed: 9,
			Types: [type([0, 0, 1, 0.491806], 1, [0.2, 0.32], [2, 2, 3])],
			...common,
		},
		{
			name: `${level}_grass_far`,
			material: `${level}_grass_short`,
			radius: 120,
			dissolveRadius: 80,
			gridSize: 8,
			maxElements: 150000,
			shapeCullRadius: 90,
			seed: 6,
			Types: [type([0, 0.0078125, 1, 0.464844], 1, [0.14, 0.24], [2, 2, 4])],
			...common,
		},
	];
}
