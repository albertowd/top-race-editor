// The track made by the engine from the editor's data alone (TRACK_FORMAT's "Source and what is made from it": track/ from the track's data): nothing of a
// hand-made model. One ground over the track's map (its satellite's square, the picture laid over it), merged with the roads described, their rumbles and the
// paved areas (trackfloor.ts); the paint laid on it (the roads' edge lines, the marks, the start lines); the objects laid on it (into the shared model and the
// layouts' own: trackobjects.ts; the start gantries each a model of its own, working over the start and finish lines they stand by, still elsewhere:
// gantries.ts); the trees; the layouts' places and the objects' lights (places.json). Every model written to the track's made models (track/models), nothing
// else left there; each layout's model list in the track file, made here: the shared models, its own and its gantries' (each working or still).

import { ClipType } from "clipper2-js";
import type { AiSettings, RubberMark, SurfaceRoughness, TrackWear } from "../domain/types";
import { loadBumps } from "./bumpsfile";
import { readPicture } from "./dds";
import { trackPictureOf } from "./editorlibrary";
import { farLand } from "./farland";
import { meshNode } from "./floorwrite";
import { GANTRIES, gantryFeet, gantryModel, startLine, stillMaterials, workingGantries, writeGantry } from "./gantries";
import { GENERATOR, type MaterialLibrary, toGltf, writeGlb } from "./gltf";
import { generatedFar, generatedGround, matteGround } from "./groundpicture";
import type { Kn5 } from "./kn5tree";
import { type LaidObject, layObject, otherModels, type PlacedObject } from "./laying";
import { libraryOf } from "./materials";
import { type Filler, type MergeOptions, type Pt, polysOf, toPaths } from "./merge";
import { byCodePoint } from "./order";
import { LINE_LIFT, layPaint, type Mark, type Roads, startLinePaint } from "./paint";
import type { TerrainDoc } from "./place";
import { type HostFiles, type PlaceHost, placeOf, placeSource } from "./placehost";
import { layoutPlaces, type ObjectsIn, type PlacesDoc, SPOT_LIFT } from "./places";
import { earClip } from "./polygon";
import { dumpPyJson, type PyJson, plain, readPyJson } from "./pyjson";
import { cutRoads } from "./roadcut";
import type { RoadDesc } from "./roads";
import { floorOf, surfaceOf } from "./roadshost";
import { layRubber } from "./rubber";
import type { Surface } from "./surface";
import { type CatalogueModel, type CatalogueSource, catalogue, editorModelsOf, loadTemplate, PROTECTOR, type TemplatePart } from "./templates";
import { changeTrack, readPart, TERRAIN_DIR, trackRoads } from "./trackdoc";
import { settingsOf, settingsPaths, type TrackSettings } from "./trackfiles";
import { buildFloor, type FarOptions, type FloorMade, GROUND } from "./trackfloor";
import { type ModelLight, writeLines, writeObjects } from "./trackobjects";
import { TREE_KINDS, type TreesWritten, writeTrees } from "./tracktrees";
import { loadTrees, type TreePlacement } from "./treesfile";
import type { Triangle } from "./triangle";
import {
	CONCRETE_DIFFUSE,
	giveMaterial,
	ownPaintPictures,
	PAINT_DIFFUSE,
	PAINT_NORMAL,
	PAINT_PICTURE,
	PAINT_WORN,
	paintGrain,
	paintNormal,
	paintNormalName,
	paintOwn,
	paintPicture,
	RUBBER_DIFFUSE,
	RUBBER_SHEEN,
	rubberPage,
} from "./wear";

export interface TrackBuildOptions {
	project: string;
	/** the editor's own models (their .glb and catalogue.json) */
	editorModels?: string;
	log?: (line: string) => void;
	/** where the models are written (by default the track file's models: track/models) */
	out?: string;
	more?: Omit<MergeOptions, "cache" | "log">;
	/** a triangulator: the far ground's, where the terrain has far land (none: no far ground) */
	triangle?: Triangle;
}

export interface TrackBuilt {
	out: string;
	models: string[];
	floor: { regions: number; faces: number };
	lines: number;
	objects: Record<string, number>;
	/** the trees planted (by model), cleared, off the floor; null where the track has none */
	trees: { count: Record<string, number>; cleared: number; offFloor: number } | null;
	places: { layouts: number; spots: number; objects: number; lights: number };
	/** by layout, the start gantries' models it lists (each working or still: <gantry>, <gantry>_still) */
	gantries: Record<string, string[]>;
	ms: number;
}

const text = (b: Uint8Array) => new TextDecoder().decode(b);
/** the made models' names: <MODEL>.glb (the floor), _kerbs (its rumbles), _lines (the paint), _objects, _trees; and each layout's, <layout>.glb */
export const MODEL = "track";

/** A paved area as the build has it (the objects' areas). */
interface PavedAreaIn {
	name: string;
	material: string;
	points: [number, number][];
}

/** metres: a paved area's cells (its mesh's points at most this far apart, so it lies on the ground as the ground lies, not flat between its corners) */
export const AREA_CELL = 2;
/** a paved area's points on the clipping's grid: so many to the metre */
const AREA_UNITS = 1000;

/** A paved area's mesh (its heights the floor's, laid by it at each of its points): its shape cut by a grid of AREA_CELL squares, each piece cut into
 * triangles facing up, mapped every metres metres; null where it has no area. (Its corners alone, a large area lay flat over the ground between them, its
 * edges a step up or down from the ground beside them.) */
export function areaMesh(points: [number, number][], metres: number): { P: Float64Array; UV: Float64Array; F: Int32Array } | null {
	if (points.length < 3) return null;
	const U = AREA_UNITS;
	const shape = toPaths([{ outer: points.map(([x, z]) => [Math.round(x * U), Math.round(z * U)] as Pt), holes: [] }]);
	const xs = points.map((p) => p[0]);
	const zs = points.map((p) => p[1]);
	const x0 = Math.floor(Math.min(...xs) / AREA_CELL);
	const x1 = Math.ceil(Math.max(...xs) / AREA_CELL);
	const z0 = Math.floor(Math.min(...zs) / AREA_CELL);
	const z1 = Math.ceil(Math.max(...zs) / AREA_CELL);
	const P: number[] = [];
	const UV: number[] = [];
	const F: number[] = [];
	const C = AREA_CELL * U;
	for (let i = x0; i < x1; i++) {
		for (let j = z0; j < z1; j++) {
			const cell = toPaths([
				{
					outer: [
						[i * C, j * C],
						[(i + 1) * C, j * C],
						[(i + 1) * C, (j + 1) * C],
						[i * C, (j + 1) * C],
					],
					holes: [],
				},
			]);
			for (const piece of polysOf(ClipType.Intersection, shape, cell)) {
				const ring = piece.outer.map(([x, z]) => [x / U, z / U] as [number, number]);
				const idx = earClip(ring);
				const base = P.length / 3;
				for (const [x, z] of ring) {
					P.push(x, 0, z);
					UV.push(x / metres, z / metres);
				}
				// (facing up: (b - a) x (c - a) its y over 0)
				for (let f = 0; f + 2 < idx.length; f += 3) {
					const [a, b, c] = [idx[f] as number, idx[f + 1] as number, idx[f + 2] as number];
					const pa = ring[a] as [number, number];
					const pb = ring[b] as [number, number];
					const pc = ring[c] as [number, number];
					const y = (pb[1] - pa[1]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[1] - pa[1]);
					F.push(base + a, ...(y < 0 ? [base + c, base + b] : [base + b, base + c]));
				}
			}
		}
	}
	if (!F.length) return null;
	return { P: Float64Array.from(P), UV: Float64Array.from(UV), F: Int32Array.from(F) };
}

type Log = (line: string) => void;
type Height = (x: number, z: number) => number;

/** The objects' part of the track file as the build reads it. */
interface ObjectsDoc {
	marks?: Mark[];
	rubber?: RubberMark[];
	layouts?: Record<string, Parameters<typeof startLinePaint>[0][string]>;
	objects?: PlacedObject[];
	areas?: PavedAreaIn[];
	wear?: TrackWear;
	ai?: AiSettings;
	surface?: SurfaceRoughness;
}

/** The material library's materials as the build reads them: each one's picture, and the metres its picture is mapped every. */
type LibraryDoc = Record<string, { colour?: string; normal?: string; metres?: number }>;

/** The track file's layouts: each one's model list, and the layout it is made from. */
type TrackLayouts = Record<string, { models?: string[]; from?: string }>;

/** A path without the slashes it ends with. */
function withoutTrailingSlashes(p: string): string {
	let end = p.length;
	while (end > 0 && (p[end - 1] === "/" || p[end - 1] === "\\")) end--;
	return p.slice(0, end);
}

/** A model with nothing in it yet. */
const blank = (): Kn5 => ({
	version: 6,
	extra: 0,
	textures: [],
	materials: [],
	root: { kind: 1, name: "", active: 1, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], children: [] },
});

/** The ground's own picture, generated from the photo's covers where the track asks it (its photo Google's, or anyone's not to be handed on): made, or made
 * again, before the library is read, its material in it (its earth's mud in the terrain's hollows, where the track has a terrain); that material, null where
 * the track does not ask it. */
async function groundPicture(host: PlaceHost, project: string, s: TrackSettings, log: Log): Promise<string | null> {
	const files = host.files;
	const asked = plain(((await readPart(files, s, "objects")) ?? {}) as PyJson) as { ground?: { picture?: string; covers?: string } };
	if (asked.ground?.picture !== "generated") return null;
	const p0 = settingsPaths(s);
	const libDoc = JSON.parse(text(await files.read(`${project}/source/materials.json`))) as {
		materials?: Record<string, { colour?: string }>;
	};
	const photoName = p0.satellite.split("/").pop() ?? "";
	const photoMaterial = Object.entries(libDoc.materials ?? {}).find(([, m]) => m.colour === photoName)?.[0];
	if (!photoMaterial) throw new Error(`the material library (source/materials.json) has no material of the track's picture (${photoName})`);
	const place = (await readPart(files, s, "terrain")) === null ? null : await placeOf(host, project);
	const heights = place ? { height: (x: number, z: number) => place.ground.y(x, z), key: place.key } : null;
	// (what covers the ground where read from a picture of the track's own where it has one: a photo corrected by hand, its shadows and trees painted out)
	const covers = asked.ground.covers ? `${project}/${asked.ground.covers}` : p0.satellite;
	return await generatedGround(files, project, covers, photoMaterial, p0.span, log, heights);
}

/** how much farther apart the far ground's points are, for each metre farther out (FarOptions' grow) */
export const FAR_GROW = 0.03;

/** The far ground's pictures' materials: FarGround, FarGround_2 and on, by the pictures' order. */
export const farMaterial = (i: number) => (i ? `FarGround_${i + 1}` : "FarGround");

/** The far ground of the terrain's far land, where it has one: its pictures painted from its photos (where they changed: generatedFar), each a material of the library
 * (the track's picture's, drawn plain: its own picture, no ground of its own); its heights. Undefined where the terrain has none, or no triangulator is given. */
async function farFloor(host: PlaceHost, project: string, s: TrackSettings, triangle: Triangle | undefined, log: Log): Promise<FarOptions | undefined> {
	const saved = await readPart(host.files, s, "terrain");
	const doc = (saved === null ? null : plain(saved)) as TerrainDoc | null;
	if (!doc?.far) return undefined;
	if (!triangle) {
		log("the terrain's far land left out: no triangulator here");
		return undefined;
	}
	const files = host.files;
	const lib = `${project}/source/materials.json`;
	const libDoc = readPyJson(text(await files.read(lib))) as { materials: Record<string, PyJson>; textures?: Record<string, PyJson> };
	const before = dumpPyJson(libDoc as unknown as PyJson, 1);
	const photoName = settingsPaths(s).satellite.split("/").pop() ?? "";
	const photo = Object.values(libDoc.materials).find((m) => (m as { colour?: string }).colour === photoName) as { targets?: { ac?: Record<string, PyJson> } };
	if (!photo) throw new Error(`the material library (source/materials.json) has no material of the track's picture (${photoName})`);
	const pictures: NonNullable<FarOptions["pictures"]> = [];
	for (const [i, p] of doc.far.pictures.entries()) {
		const material = farMaterial(i);
		// (painted from the photo as the ground's picture is: none of the photo's detail handed on)
		const [[xa, xb]] = p.area_x_z;
		const file = await generatedFar(files, project, p.file, material, xb - xa, log);
		// (the track's picture's material, its own picture plain over it: no ground (it is only seen), no details)
		const base = readPyJson(dumpPyJson(photo as unknown as PyJson)) as Record<string, unknown>;
		base.colour = file;
		delete base.surface;
		const ac = (base.targets as { ac?: { shader?: string; props?: [unknown, unknown][]; textures?: unknown[] } } | undefined)?.ac;
		if (ac) {
			ac.shader = "ksPerPixel";
			ac.props = matteGround(ac.props ?? []);
			ac.textures = [["txDiffuse", 0, file]];
		}
		libDoc.materials[material] = base as PyJson;
		if (libDoc.textures) libDoc.textures[file] = (libDoc.textures[photoName] ?? { ac: "DXT1", normal: false }) as PyJson;
		pictures.push({ area: p.area_x_z, material });
	}
	if (dumpPyJson(libDoc as unknown as PyJson, 1) !== before)
		await files.write(lib, new TextEncoder().encode(`${dumpPyJson(libDoc as unknown as PyJson, 1)}\n`));
	const place = await placeOf(host, project);
	const land = await farLand(doc, placeSource(host, project, TERRAIN_DIR), place.ground.y);
	if (!land) return undefined;
	const [[xa, xb], [za, zb]] = doc.far.area_x_z;
	log(`the far land: ${xb - xa} by ${zb - za} m, ${pictures.length} pictures`);
	return { area: doc.far.area_x_z, triangle, height: land.height, pictures, grow: FAR_GROW };
}

/** The asphalt the paint lies on: the grain of the asphalt most of the roads are of, as the paint's picture takes it (paintGrain), and its relief, as the
 * paint's normal map (paintNormal): its pictures as the library has them, PAINT_METRES of each; none where the library gives it no picture or metres (the
 * paint's own noise then, and no relief). */
interface PaintGround {
	grain: Float32Array | null;
	normal: Uint8Array | null;
}

/** The paint's ground: asphaltGrain's grain and the asphalt's relief of the same metres (its normal map's, where the library gives one). */
async function paintGround(files: HostFiles, project: string, roads: RoadDesc[], lib: LibraryDoc, log: Log): Promise<PaintGround> {
	const grain = await asphaltGrain(files, project, roads, lib, log);
	const most = mostAsphalt(roads, lib);
	const nm = most ? lib[most]?.normal : undefined;
	const path = nm ? `${project}/source/textures/${nm}` : "";
	if (!grain || !most || !nm || !(await files.exists(path))) return { grain, normal: null };
	const pic = await readPicture(await files.read(path));
	const channels = pic.data.length / (pic.width * pic.height);
	log(`the paint's relief: ${most}'s (${nm})`);
	return { grain, normal: paintNormal(pic.data as Uint8Array, pic.width, pic.height, channels, lib[most]?.metres as number) };
}

/** The material most of the roads are of that the library gives a picture and metres. */
function mostAsphalt(roads: RoadDesc[], lib: LibraryDoc): string | undefined {
	const count = new Map<string, number>();
	for (const r of roads) if (r.material && lib[r.material]?.colour && lib[r.material]?.metres) count.set(r.material, (count.get(r.material) ?? 0) + 1);
	return [...count.entries()].sort((a, b) => b[1] - a[1] || byCodePoint(a[0], b[0]))[0]?.[0];
}

/** The grain of the asphalt most of the roads are of, as the paint's picture takes it (paintGrain): its picture as the library has it, PAINT_METRES of it; none
 * where the library gives it no picture or metres (the paint's own noise then). */
async function asphaltGrain(files: HostFiles, project: string, roads: RoadDesc[], lib: LibraryDoc, log: Log): Promise<Float32Array | null> {
	const most = mostAsphalt(roads, lib);
	if (!most) return null;
	const { colour, metres } = lib[most] as { colour: string; metres: number };
	const path = `${project}/source/textures/${colour}`;
	if (!(await files.exists(path))) return null;
	const pic = await readPicture(await files.read(path));
	const channels = pic.data.length / (pic.width * pic.height);
	log(`the paint's grain: ${most}'s (${colour}, ${metres} m)`);
	return paintGrain(pic.data as Uint8Array, pic.width, pic.height, channels, metres);
}

/** The material library's materials (source/materials.json), as the build reads them. */
async function libraryDoc(files: HostFiles, project: string): Promise<LibraryDoc> {
	return (
		(
			JSON.parse(text(await files.read(`${project}/source/materials.json`))) as {
				materials?: LibraryDoc;
			}
		).materials ?? {}
	);
}

/** The paved areas (car parks, lanes): paved floors of their own shape in the floor's model (main), merged as paving. */
function layAreas(models: Record<string, Kn5>, main: string, areas: PavedAreaIn[] | undefined, lib: LibraryDoc, log: Log) {
	for (const a of areas ?? []) {
		const m = areaMesh(a.points, lib[a.material]?.metres ?? 4);
		if (m) (models[main] as Kn5).root.children.push(meshNode(models[main] as Kn5, `1ROAD_${a.name}`, m, a.material, null, models));
	}
	if (areas?.length) log(`${areas.length} paved areas into ${main}`);
}

/** The ground's material: the generated picture's where there is one, else the library's material of the track's picture. */
function groundMaterialOf(generated: string | null, lib: LibraryDoc, picture: string): string {
	const groundMaterial = generated ?? Object.entries(lib).find(([, m]) => m.colour === picture)?.[0];
	if (!groundMaterial) throw new Error(`the material library (source/materials.json) has no material of the track's picture (${picture})`);
	return groundMaterial;
}

/** metres from the middle (either way) the far ground's faces are of the floor things stand on: past it nothing does, and its faces filed by the floor's
 * small cells would be more than a map holds */
export const FAR_FLOOR = 2000;

/** A mesh's faces all within reach of the middle (either way), with all its points. */
function facesWithin(m: { P: Float64Array; F: Int32Array }, reach: number): { P: Float64Array; F: Int32Array } {
	const near = (v: number) => Math.abs(m.P[v * 3] as number) <= reach && Math.abs(m.P[v * 3 + 2] as number) <= reach;
	const F: number[] = [];
	for (let f = 0; f < m.F.length; f += 3) {
		const c = [m.F[f] as number, m.F[f + 1] as number, m.F[f + 2] as number];
		if (c.every(near)) F.push(...c);
	}
	return { P: m.P, F: Int32Array.from(F) };
}

/** The floor as merged, all of it (the far ground too, within FAR_FLOOR: trees stand on it). */
function wholeFloor(floor: FloorMade): Surface {
	const parts = [...Object.values(floor.meshes), ...(floor.far ? [facesWithin(floor.far, FAR_FLOOR)] : [])];
	const P = new Float64Array(parts.reduce((a, m) => a + m.P.length, 0));
	const F = new Int32Array(parts.reduce((a, m) => a + m.F.length, 0));
	let p = 0;
	let f = 0;
	for (const m of parts) {
		const base = p / 3;
		P.set(m.P, p);
		for (let i = 0; i < m.F.length; i++) F[f + i] = (m.F[i] as number) + base;
		p += m.P.length;
		f += m.F.length;
	}
	return surfaceOf({ P, F });
}

/** A floor's height where a point is, 0 past it. */
const heightOn =
	(all: Surface): Height =>
	(x, z) => {
		const y = all.y(x, z);
		return Number.isNaN(y) ? 0 : y;
	};

/** The paint: the edge lines and the marks, painted as one where they meet, on the roads and rumbles as merged; the start lines; into the paint's model
 * (paintFile), in the track's wear (its own pictures, the asphalt's grain showing through, worn and dirtied as it is used). Its lines. */
async function paintRoads(
	paintFile: string,
	byName: Roads,
	roadsOnly: Surface,
	objects: ObjectsDoc | null,
	top: Height,
	models: Record<string, Kn5>,
	log: Log,
	ground: PaintGround = { grain: null, normal: null },
) {
	const { grain } = ground;
	const lines = await layPaint(byName, roadsOnly, objects?.marks ?? []);
	if (objects) lines.push(...startLinePaint(objects.layouts ?? {}, byName, top));
	const paintModel = models[paintFile] as Kn5;
	const wear = objects?.wear ?? {};
	const paintWear = wear.paint ?? "new";
	for (const c of ["white", "yellow", "red", "green", "concrete", "grey", "black"] as const) {
		// (the red's, the green's, the concrete's, the grey's and the black's only where some is laid; the last four dark as the road is)
		const asRoad = c === "green" || c === "concrete" || c === "grey" || c === "black";
		if ((asRoad || c === "red") && !lines.some((l) => l.colour === c)) continue;
		await giveMaterial(
			paintModel,
			PAINT_WORN[c].material,
			PAINT_WORN[c].picture,
			() => paintPicture(c, asRoad && c !== "green" ? "almost_new" : paintWear, undefined, grain),
			asRoad ? CONCRETE_DIFFUSE : PAINT_DIFFUSE,
			undefined,
			// (its picture PAINT_PICTURE wide: taken WEAR_PICTURE wide, each row of it came out as four, the picture four times as tall, stretched and cut)
			PAINT_PICTURE,
			paintRelief(ground, PAINT_WORN[c].picture),
		);
	}
	const { white, yellow, red, green, concrete, grey, black } = PAINT_WORN;
	writeLines(paintModel, lines, models, {
		white: white.material,
		yellow: yellow.material,
		red: red.material,
		green: green.material,
		concrete: concrete.material,
		grey: grey.material,
		black: black.material,
	});
	log(`the paint: ${lines.length} lines into ${paintFile}, ${paintWear.replace("_", " ")}`);
	return lines;
}

/** A paint picture's normal map as giveMaterial takes it (none where the asphalt has no relief). */
const paintRelief = (ground: PaintGround, picture: string) =>
	ground.normal ? { picture: paintNormalName(picture), rgba: () => ground.normal, width: PAINT_NORMAL.size } : undefined;

/** millimetres a pixel of a track's own picture painted on a road (paintOwn's): about the paint's normal map's */
const OWN_PAINT_MM = 2;

/** The objects that are paint on a road (their catalogue's shows: a track's own picture, a sponsor's name or logo), painted as the lines are: into the paint's
 * model (paintFile) before the rubber, so the rubber lies over them; their pictures worn as the paint is (paintOwn), LINE_LIFT over the roads (the floor where
 * no road is), the paint's relief under them. How many. */
async function paintObjects(
	paintFile: string,
	objects: ObjectsDoc | null,
	cat: Record<string, CatalogueModel>,
	partsOf: (model: string) => Promise<TemplatePart[]>,
	roadsOnly: Surface,
	top: Height,
	models: Record<string, Kn5>,
	ground: PaintGround,
	log: Log,
): Promise<number> {
	const paintModel = models[paintFile] as Kn5;
	const wear = objects?.wear?.paint ?? "new";
	let n = 0;
	for (const ob of objects?.objects ?? []) {
		const meta = cat[ob.model];
		if (!meta?.shows || !ob.curve?.length) continue;
		const parts = await partsOf(ob.model);
		const laid = layObject(ob, meta, parts, top);
		const names = ownPaintPictures(meta.shows);
		const material = names.colour.slice(0, -4);
		const [wide, , deep] = meta.size as number[];
		const sw = (ob.scale?.[0] ?? 1) * (wide as number);
		const sd = (ob.scale?.[2] ?? 1) * (deep as number);
		let made = paintModel.materials.some((m) => m.name === material);
		for (const p of laid.parts) {
			const src = parts.find((q) => q.part === p.part);
			if (!made && src?.from) {
				const own = ownPictureOf(src.from, src.material);
				if (!own) continue;
				const pic = await readPicture(own);
				const ch = pic.data.length / (pic.width * pic.height);
				const rgba = ch === 4 ? (pic.data as Uint8Array) : withAlpha(pic.data as Uint8Array, ch);
				const width = 2 ** Math.round(Math.log2(Math.min(4096, (sw * 1000) / OWN_PAINT_MM)));
				const height = 2 ** Math.round(Math.log2(Math.min(4096, (sd * 1000) / OWN_PAINT_MM)));
				const worn = paintOwn(rgba, pic.width, pic.height, sw, sd, wear, ground.grain, ground.normal, width, height);
				made = await giveMaterial(
					paintModel,
					material,
					names.colour,
					() => worn.colour,
					PAINT_DIFFUSE,
					undefined,
					width,
					worn.normal ? { picture: names.normal, rgba: () => worn.normal, width } : undefined,
				);
			}
			if (!made) continue;
			const nv = p.V.length / 11;
			const P = new Float64Array(nv * 3);
			const UV = new Float64Array(nv * 2);
			for (let i = 0; i < nv; i++) {
				const x = p.V[i * 11] as number;
				const z = p.V[i * 11 + 2] as number;
				const y = roadsOnly.y(x, z);
				P.set([x, (Number.isNaN(y) ? top(x, z) : y) + LINE_LIFT, z], i * 3);
				UV.set([p.V[i * 11 + 6] as number, p.V[i * 11 + 7] as number], i * 2);
			}
			const node = meshNode(paintModel, `PAINT_${ob.name}_${p.part}`.toUpperCase(), { P, UV, F: p.F }, material, null, models);
			node.cast_shadows = 0;
			paintModel.root.children.push(node);
		}
		n++;
	}
	if (n) log(`the paint on the roads: ${n} pictures of the track's own, ${wear.replace("_", " ")}`);
	return n;
}

/** A model's material's picture (its colour's: txDiffuse), as it holds it. */
function ownPictureOf(k: Kn5, material: string): Uint8Array | null {
	const m = k.materials.find((x) => x.name === material);
	const name = m?.textures.find((t) => t.sampler === "txDiffuse")?.name;
	return k.textures.find((t) => t.name === name)?.data ?? null;
}

/** RGB (or grey) pixels made RGBA, whole. */
function withAlpha(px: Uint8Array, ch: number): Uint8Array {
	const n = px.length / ch;
	const out = new Uint8Array(n * 4);
	for (let i = 0; i < n; i++) {
		for (let c = 0; c < 3; c++) out[i * 4 + c] = px[i * ch + Math.min(c, ch - 1)] as number;
		out[i * 4 + 3] = 255;
	}
	return out;
}

/** The rubber the cars have laid on the roads, each mark a band over the road, its paint and its rumbles, its pictures its own all along; in the paint's
 * model, as the paint is: every layout's. */
async function layRubberMarks(rubber: RubberMark[], roadsOnly: Surface, paintModel: Kn5, models: Record<string, Kn5>, log: Log) {
	const t0 = performance.now();
	const onFloor = (x: number, z: number) => roadsOnly.y(x, z);
	// (all at once: where marks lie over one another, the road shown as their blend there, never darker)
	const laid = layRubber(rubber, onFloor);
	for (const [n, pg] of laid.pages.entries()) {
		const { material, picture } = rubberPage(n);
		await giveMaterial(paintModel, material, picture, () => pg.rgba, RUBBER_DIFFUSE, RUBBER_SHEEN, pg.width);
	}
	const count = new Map<number, number>();
	for (const piece of laid.pieces) {
		const r = rubber[piece.mark] as RubberMark;
		const i = count.get(piece.mark) ?? 0;
		count.set(piece.mark, i + 1);
		const { material } = rubberPage(piece.page);
		const suffix = i ? `_${i + 1}` : "";
		const node = meshNode(paintModel, `${r.name}${suffix}`, piece.mesh, material, null, models);
		node.cast_shadows = 0;
		paintModel.root.children.push(node);
	}
	const shown = rubber.filter((_, k) => count.has(k)).length;
	const sizes = laid.pages.map((p) => `${p.width} x ${p.height}`).join(", ") || "no";
	log(
		`the rubber: ${laid.pieces.length} pieces of ${shown} of ${rubber.length} rubber marks (the others under them), ` +
			`${sizes} pictures, ${((performance.now() - t0) / 1000).toFixed(1)} s`,
	);
}

/** The editor's catalogue, and its models' parts, each model's loaded once. */
async function catalogueOf(files: HostFiles, project: string, editorModels: string | undefined, library: MaterialLibrary) {
	const csrc: CatalogueSource = {
		read: (f) => files.read(f),
		exists: (f) => files.exists(f),
		editorModels: editorModelsOf(project, editorModels),
		library,
		textures: `${project}/source/textures`,
		ownPicture: (name) => trackPictureOf(files, `${project}/source/textures/models`, name),
	};
	const cat = await catalogue(csrc);
	const parts = new Map<string, Promise<TemplatePart[]>>();
	const partsOf = (model: string) => {
		let t = parts.get(model);
		if (!t) {
			t = loadTemplate(csrc, cat[model] as CatalogueModel);
			parts.set(model, t);
		}
		return t;
	};
	let sheet: Promise<TemplatePart[]> | undefined;
	const sheetOf = () => {
		sheet ??= loadTemplate(csrc, PROTECTOR);
		return sheet;
	};
	return { cat, partsOf, sheetOf };
}

/** What the objects and the trees are laid with: the models made, the layouts, the editor's catalogue (its models' parts), the library, the floor's height. */
interface Laying {
	models: Record<string, Kn5>;
	layoutNames: string[];
	cat: Record<string, CatalogueModel>;
	partsOf: (model: string) => Promise<TemplatePart[]>;
	/** the tyre walls' protector's parts */
	sheetOf: () => Promise<TemplatePart[]>;
	library: MaterialLibrary;
	top: Height;
	log: Log;
}

/** The objects laid: each one laid, how many of each model, their lights; by layout, the start gantries' models it lists, and the gantries' model files. */
interface ObjectsLaid {
	laid: LaidObject[];
	count: Record<string, number>;
	lights: unknown[];
	gantryLists: Record<string, string[]>;
	gantryFiles: Set<string>;
}

/** The objects, of the editor's catalogue: laid on the floor, into the shared model and the layouts' own; the start gantries each a model of its own. */
async function layObjects(b: Laying, objects: ObjectsDoc | null): Promise<ObjectsLaid> {
	const out: ObjectsLaid = { laid: [], count: {}, lights: [], gantryLists: {}, gantryFiles: new Set<string>() };
	if (!objects?.objects?.length) return out;
	const { models, cat } = b;
	const isGantry = (l: LaidObject) => cat[l.model]?.kind === GANTRIES && l.parts.length > 0;
	for (const ob of objects.objects) {
		const meta = cat[ob.model];
		// (paint on a road: with the lines, paintObjects)
		if (!meta || meta.shows || !ob.curve?.length) continue;
		const others = await otherModels(ob, cat, b.partsOf);
		const l = layObject(ob, meta, await b.partsOf(ob.model), b.top, ob.protector ? await b.sheetOf() : undefined, others);
		// (a static gantry's collision round its feet, the way under it left free)
		if (isGantry(l) && l.collision === "static") l.boxes = gantryFeet(l);
		out.laid.push(l);
	}
	const sharedFile = `${MODEL}_objects.glb`;
	models[sharedFile] = blank();
	const w = writeObjects(
		out.laid,
		models[sharedFile] as Kn5,
		Object.fromEntries(b.layoutNames.map((l) => [l, models[`${l}.glb`] as Kn5])),
		models,
		(m) => cat[m]?.lights as ModelLight[] | undefined,
		b.top,
		{ old: Object.values(models), apart: isGantry },
	);
	out.count = w.count;
	out.lights = w.lights;
	writeGantries(b, objects, out.laid.filter(isGantry), out);
	const each = Object.entries(out.count)
		.map(([m, n]) => `${n} ${m}`)
		.join(", ");
	b.log(`the objects: ${each}`);
	return out;
}

/** The start gantries: each a model of its own, working or still in each layout, each written once; by layout, the gantries' models it lists. */
function writeGantries(b: Laying, objects: ObjectsDoc, gantries: LaidObject[], out: ObjectsLaid) {
	const { models, layoutNames } = b;
	const working = workingGantries(
		gantries,
		Object.fromEntries(
			layoutNames.map((l) => {
				const lay = objects.layouts?.[l];
				return [l, lay ? startLine(lay) : null];
			}),
		),
	);
	const still = (m: string) => stillMaterials(m).find((n) => b.library.get(n)) ?? null;
	for (const g of gantries)
		for (const l of layoutNames) {
			if (g.layouts && !g.layouts.includes(l)) continue;
			const on = working[l] === g.name;
			const f = `${gantryModel(MODEL, g.name, on)}.glb`;
			if (!models[f]) {
				models[f] = blank();
				writeGantry(g, models[f] as Kn5, models, on, still);
				out.gantryFiles.add(f);
			}
			out.gantryLists[l] = [...(out.gantryLists[l] ?? []), f.slice(0, -".glb".length)];
		}
	if (gantries.length) {
		const each = layoutNames.map((l) => `${l} ${working[l] ?? "none"} working`).join(", ");
		b.log(`the gantries: ${each}`);
	}
}

/** The trees, of the catalogue's trees: into the trees' model, those on a solid object's ground (laid) left out; where each stands written beside its model
 * (another game's forest stands them so, BeamNG's). What was planted; null where the track has no trees. */
async function plantTrees(b: Laying, files: HostFiles, s: TrackSettings, out: string, all: Surface, laid: LaidObject[]): Promise<TreesWritten | null> {
	const trees = plain((await loadTrees(files, s)) as PyJson) as TreePlacement[];
	if (!trees.length) return null;
	const { cat, models } = b;
	const treeModels = [...new Set(trees.map((t) => t.model))].filter((m) => TREE_KINDS.has(cat[m]?.kind ?? ""));
	const shapes = new Map(await Promise.all(treeModels.map(async (m) => [m, await b.partsOf(m)] as const)));
	const treesFile = `${MODEL}_trees.glb`;
	models[treesFile] = blank();
	const planted = writeTrees(trees, models[treesFile] as Kn5, cat, shapes, (x, z) => all.y(x, z), laid, models);
	const n = Object.values(planted.count).reduce((sum, k) => sum + k, 0);
	b.log(
		`the trees: ${n} into ${treesFile} (${planted.meshes} meshes), ${planted.cleared} cleared` +
			(planted.offFloor ? `, ${planted.offFloor} off the floor` : "") +
			(planted.unknown.length ? `; not trees of the catalogue: ${planted.unknown.join(", ")}` : ""),
	);
	await files.write(`${out}/${treesFile.replace(/\.glb$/, ".json")}`, new TextEncoder().encode(JSON.stringify({ version: 1, trees: planted.planted })));
	return planted;
}

/** Every model written into out: a texture the track's source/textures holds (as X.png, or as named) pointed at there; one it does not (an editor's model's
 * own pictures) kept in the model itself. The files written. */
async function writeModels(files: HostFiles, project: string, out: string, models: Record<string, Kn5>, library: MaterialLibrary): Promise<string[]> {
	const inSource = new Map<string, boolean>();
	for (const k of Object.values(models))
		for (const t of k.textures)
			if (!inSource.has(t.name)) {
				const png = t.name.replace(/\.dds$/i, ".png");
				const dir = `${project}/source/textures`;
				inSource.set(t.name, (await files.exists(`${dir}/${png}`)) || (await files.exists(`${dir}/${t.name}`)));
			}
	const written: string[] = [];
	for (const [f, k] of Object.entries(models)) {
		const { doc, bin } = toGltf(k, (t) => (inSource.get(t.name) ? `../textures/${t.name.replace(/\.dds$/i, ".png")}` : null), library);
		doc.asset = { version: "2.0", generator: GENERATOR };
		await files.write(`${out}/${f}`, writeGlb(doc, bin));
		written.push(f);
	}
	return written;
}

/** Nothing in out but what is kept: a model or a file of a build before (the old hand-made models' copies) taken out. */
async function clearOut(files: HostFiles, out: string, keep: Set<string>) {
	if (!files.remove) return;
	for (const f of await files.list(out)) if ((f.endsWith(".glb") || f.endsWith(".json")) && !keep.has(f)) await files.remove(`${out}/${f}`);
}

/** Each layout's model list in the track file: the shared models and its own (the track's own models only: not where written elsewhere), its gantries'; the
 * track file changed where they are not so already. */
async function writeLayoutLists(
	files: HostFiles,
	s: TrackSettings,
	backups: string,
	written: string[],
	layoutNames: string[],
	trackLayouts: TrackLayouts,
	o: ObjectsLaid,
) {
	const main = `${MODEL}.glb`;
	const stem = (f: string) => f.replace(/\.glb$/, "");
	const shared = written.filter((f) => !layoutNames.some((l) => f === `${l}.glb`) && !o.gantryFiles.has(f)).map(stem);
	const lists = Object.fromEntries(
		layoutNames.map((l) => {
			const was = trackLayouts[l];
			const own = written.includes(`${l}.glb`) ? [l] : [];
			return [
				l,
				{
					models: [stem(main), ...own, ...shared.filter((m) => m !== stem(main)), ...(o.gantryLists[l] ?? [])],
					...(was?.from ? { from: was.from } : {}),
				},
			];
		}),
	);
	if (JSON.stringify(lists) !== JSON.stringify(Object.fromEntries(layoutNames.map((l) => [l, trackLayouts[l]]))))
		await changeTrack(files, s, backups, (doc) => {
			doc.layouts = lists as unknown as PyJson;
		});
}

/** The track's models made from its source (see the module's note). */
export async function buildTrack(host: PlaceHost, filler: Filler, o: TrackBuildOptions): Promise<TrackBuilt> {
	const t0 = performance.now();
	const log = o.log ?? (() => {});
	const files = host.files;
	const project = withoutTrailingSlashes(o.project);
	const s = await settingsOf(files, project);
	const out = o.out ?? settingsPaths(s).models;
	const generated = await groundPicture(host, project, s, log);
	const far = await farFloor(host, project, s, o.triangle, log);
	const library = (await libraryOf(files, project)) as MaterialLibrary;
	if (!library) throw new Error("the track has no material library (source/materials.json)");
	// (the models, every one made here: the floor, its rumbles, the paint, each layout's own; the objects' and the trees' after)
	const main = `${MODEL}.glb`;
	const kerbsFile = `${MODEL}_kerbs.glb`;
	const linesFile = `${MODEL}_lines.glb`;
	const models: Record<string, Kn5> = { [main]: blank(), [kerbsFile]: blank(), [linesFile]: blank() };
	const objectsDoc = await readPart(files, s, "objects");
	const objects = (objectsDoc === null ? null : plain(objectsDoc)) as ObjectsDoc | null;
	const trackLayouts = (s.track.layouts ?? {}) as TrackLayouts;
	const layoutNames = [...new Set([...Object.keys(trackLayouts), ...Object.keys(objects?.layouts ?? {})])].sort(byCodePoint);
	for (const lay of layoutNames) models[`${lay}.glb`] = blank();
	const roads = plain((await trackRoads(files, s)) as PyJson) as unknown as RoadDesc[];
	const lib = await libraryDoc(files, project);
	// (the paved areas (car parks, lanes): paved floors of their own shape in the floor's model, merged as paving)
	layAreas(models, main, objects?.areas, lib, log);
	// (the paint's: each road by its name)
	const byName = Object.fromEntries(roads.map((r) => [r.name, r])) as Roads;
	// (the ground: the track's map, its satellite's square round the middle, the picture laid over it as the editor shows it; in the library's material of that
	// picture)
	const paths = settingsPaths(s);
	const half = paths.span / 2;
	const groundMaterial = groundMaterialOf(generated, lib, paths.satellite.split("/").pop() ?? "");
	const areaFloors = (objects?.areas ?? []).map((a) => `1ROAD_${a.name}`);
	const floor = await buildFloor(
		host,
		filler,
		{
			project,
			models: { [main]: models[main] as Kn5, [kerbsFile]: models[kerbsFile] as Kn5 },
			rumbles: kerbsFile,
			roads,
			log,
			own: areaFloors,
			window: { x0: -half, z0: -half, x1: half, z1: half },
			ground: { material: groundMaterial, uv: (x, z) => [0.5 - x / paths.span, 0.5 - z / paths.span] },
			bumps: await loadBumps(files, project),
			surface: objects?.surface,
			far: far && {
				...far,
				paved: (objects?.areas ?? []).map((a) => ({ name: a.name, points: a.points, metres: lib[a.material]?.metres ?? 4, material: a.material })),
			},
		},
		o.more,
	);
	log(`the floor: ${floor.regions} regions, ${floor.faces} faces`);
	// (the floor as merged: the roads' and rumbles' own; all of it, its height where a point is, 0 past it)
	const roadsOnly = floorOf(Object.fromEntries(Object.entries(floor.meshes).filter(([n]) => n !== GROUND)));
	const all = wholeFloor(floor);
	const top = heightOn(all);
	const ground = await paintGround(files, project, roads, lib, log);
	const lines = await paintRoads(linesFile, byName, roadsOnly, objects, top, models, log, ground);
	// (the objects, of the editor's catalogue; those that are paint on a road painted with the lines, under the rubber)
	const { cat, partsOf, sheetOf } = await catalogueOf(files, project, o.editorModels, library);
	await paintObjects(linesFile, objects, cat, partsOf, roadsOnly, top, models, ground, log);
	const rubber = objects?.rubber ?? [];
	if (rubber.length) await layRubberMarks(rubber, roadsOnly, models[linesFile] as Kn5, models, log);
	const known = (m: string): boolean => m in cat;
	const laying: Laying = { models, layoutNames, cat, partsOf, sheetOf, library, top, log };
	const laid = await layObjects(laying, objects);
	const { count, lights } = laid;
	const planted = await plantTrees(laying, files, s, out, all, laid.laid);
	// (the layouts' places, on the floor; the objects' lights with them)
	const places: PlacesDoc = objects
		? { ...layoutPlaces(objects as ObjectsIn, top, known, null, SPOT_LIFT, (m) => cat[m]?.stack?.pitch), lights }
		: { version: 1, layouts: {}, lights };
	// (a road of more faces than AC's physics finds: in equal lengths, cut straight across as where roads join)
	for (const [road, n] of Object.entries(cutRoads(models[main] as Kn5, byName))) log(`${road}: cut into ${n} equal lengths`);
	// (written: every model, the places, what the merge made; the layouts' model lists with the shared model)
	const written = await writeModels(files, project, out, models, library);
	await files.write(`${out}/places.json`, new TextEncoder().encode(dumpPyJson(places, 1)));
	await files.write(`${out}/merged_floors.json`, new TextEncoder().encode(dumpPyJson(floor.merged, 1)));
	// (nothing else there: a model or a file of a build before (the old hand-made models' copies) out)
	await clearOut(files, out, new Set([...written, "places.json", "merged_floors.json", `${MODEL}_trees.json`]));
	// (each layout's model list: the shared models and its own (the track's own models only: not where written elsewhere))
	if (!o.out) await writeLayoutLists(files, s, paths.backups, written, layoutNames, trackLayouts, laid);

	const ms = Math.round(performance.now() - t0);
	const lay = Object.values(places.layouts);
	log(`the track made in ${(ms / 1000).toFixed(1)} s: ${written.length} models in ${out}`);
	return {
		out,
		models: written,
		floor: { regions: floor.regions, faces: floor.faces },
		lines: lines.length,
		objects: count,
		trees: planted && { count: planted.count, cleared: planted.cleared, offFloor: planted.offFloor },
		places: {
			layouts: lay.length,
			spots: lay.reduce((a, L) => a + L.spots.length, 0),
			objects: lay.reduce((a, L) => a + L.objects.length, 0),
			lights: lights.length,
		},
		gantries: laid.gantryLists,
		ms,
	};
}
