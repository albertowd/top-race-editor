// @vitest-environment node
// The ground's picture generated from the photo: what covers each pixel (shadows and canopies the cover round them), the covers simplified, each painted in its
// own colour there; made into the track's textures and library once, made again when the photo changes.
import { describe, expect, it } from "vitest";
import { readPicture } from "./dds";
import {
	coverOf,
	coversOf,
	EARTH,
	earthy,
	GENERATED_MATERIAL,
	GRASS,
	GROUND_SHEEN,
	generatedGround,
	PAVED,
	paintCovers,
	SCAN_METRES,
	scanFile,
	tonesOf,
	UNKNOWN,
	wetness,
} from "./groundpicture";
import { cleanObjects, ObjectsError } from "./objectsfile";
import { pngRgba } from "./pictures";

const GRASS_RGB: [number, number, number] = [100, 118, 86];
const ASPHALT_RGB: [number, number, number] = [134, 126, 118];
const SHADOW_RGB: [number, number, number] = [30, 42, 46];

/** A picture (RGB, size a side) of one colour, with another where at(x, y). */
function picture(size: number, base: number[], other: number[], at: (x: number, y: number) => boolean): Uint8Array {
	const out = new Uint8Array(size * size * 3);
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) out.set(at(x, y) ? other : base, (y * size + x) * 3);
	return out;
}

describe("what covers the ground", () => {
	it("tells grass, earth and paving apart, and leaves a shadow or a canopy to the cover round it", () => {
		expect(coverOf(...GRASS_RGB)).toBe(GRASS);
		expect(coverOf(91, 102, 82)).toBe(GRASS);
		expect(coverOf(183, 162, 138)).toBe(EARTH);
		expect(coverOf(...ASPHALT_RGB)).toBe(PAVED);
		expect(coverOf(166, 161, 155)).toBe(PAVED);
		expect(coverOf(...SHADOW_RGB)).toBe(UNKNOWN);
		expect(coverOf(67, 84, 75)).toBe(UNKNOWN);
	});

	it("gives a shadow the cover round it, and keeps a road its own", () => {
		const size = 48;
		// (grass with a road across its lower half, a tree's shadow on the grass)
		const rgb = picture(size, GRASS_RGB, ASPHALT_RGB, (_, y) => y >= 32);
		for (let y = 8; y < 20; y++) for (let x = 10; x < 24; x++) rgb.set(SHADOW_RGB, (y * size + x) * 3);
		const c = coversOf(rgb, size);
		expect(c[14 * size + 16]).toBe(GRASS);
		expect(c[40 * size + 16]).toBe(PAVED);
		expect([...c].every((k) => k === GRASS || k === PAVED)).toBe(true);
	});

	it("simplifies a speck away", () => {
		const size = 32;
		const rgb = picture(size, GRASS_RGB, ASPHALT_RGB, (x, y) => x === 16 && y === 16);
		expect(coversOf(rgb, size)[16 * size + 16]).toBe(GRASS);
	});
});

describe("the ground painted", () => {
	it("is each cover in the colour the photo shows it there, varied, nothing of the shadows", () => {
		const size = 64;
		const rgb = picture(size, GRASS_RGB, ASPHALT_RGB, (_, y) => y >= 32);
		for (let y = 4; y < 14; y++) for (let x = 4; x < 14; x++) rgb.set(SHADOW_RGB, (y * size + x) * 3);
		const { picture: out, mask } = paintCovers(coversOf(rgb, size), tonesOf(rgb, size), size, 0.25);
		expect(out).toHaveLength(size * size * 4);
		// (its mask: grass red, paving blue, soft between them)
		expect([...mask.subarray((10 * size + 30) * 4, (10 * size + 30) * 4 + 4)]).toEqual([255, 0, 0, 0]);
		expect([...mask.subarray((50 * size + 30) * 4, (50 * size + 30) * 4 + 4)]).toEqual([0, 0, 255, 0]);
		const edge = mask.subarray((32 * size + 30) * 4, (32 * size + 30) * 4 + 3);
		expect((edge[0] as number) > 0 && (edge[2] as number) > 0).toBe(true);
		const mean = (y0: number, y1: number, ch: number) => {
			let s = 0;
			let n = 0;
			for (let y = y0; y < y1; y++)
				for (let x = 0; x < size; x++) {
					s += out[(y * size + x) * 4 + ch] as number;
					n++;
				}
			return s / n;
		};
		// (the grass, where the shadow was too, the photo's grass green; the road its grey)
		for (let ch = 0; ch < 3; ch++) {
			expect(Math.abs(mean(0, 26, ch) - (GRASS_RGB[ch] as number))).toBeLessThan(8);
			expect(Math.abs(mean(38, 64, ch) - (ASPHALT_RGB[ch] as number))).toBeLessThan(8);
		}
		const shade = out[(8 * size + 8) * 4 + 1] as number;
		expect(shade).toBeGreaterThan(90);
		// (varied: not one colour all over the grass)
		const greens = new Set<number>();
		for (let x = 0; x < size; x++) greens.add(out[(10 * size + x) * 4 + 1] as number);
		expect(greens.size).toBeGreaterThan(4);
		for (let i = 3; i < out.length; i += 4) expect(out[i]).toBe(255);
	});
});

describe("the earth's mud", () => {
	it("keeps the earth's colour earth's: a paving's pink grey browner, a concrete's cream darker, a red soil as it is", () => {
		const t = Float32Array.from([148, 117, 128, 220, 210, 186, 170, 120, 80]);
		for (let i = 0; i < t.length; i += 3) earthy(t, i);
		const [r = 0, g = 0, b = 0, cr = 0, cg = 0, cb = 0] = t;
		expect(b).toBeLessThan(g);
		expect(g).toBeLessThan(r);
		expect(0.299 * cr + 0.587 * cg + 0.114 * cb).toBeLessThan(171);
		expect([...t.subarray(6)]).toEqual([170, 120, 80]);
	});

	it("is in the earth's alpha, darker than its dry earth, where it is wet", () => {
		const size = 64;
		const EARTH_RGB = [170, 120, 80];
		const rgb = picture(size, EARTH_RGB, EARTH_RGB, () => false);
		const mud = new Float32Array(size * size);
		for (let k = 0; k < size * size; k++) mud[k] = k % size >= 32 ? 1 : 0;
		const { picture: out, mask } = paintCovers(coversOf(rgb, size), tonesOf(rgb, size), size, 0.25, mud);
		const at = (x: number) => (20 * size + x) * 4;
		expect([...mask.subarray(at(10), at(10) + 4)]).toEqual([0, 255, 0, 0]);
		expect([...mask.subarray(at(50), at(50) + 4)]).toEqual([0, 0, 0, 255]);
		for (let ch = 0; ch < 3; ch++) expect(out[at(50) + ch] as number).toBeLessThan((out[at(10) + ch] as number) * 0.8);
	});

	it("is the wettest of the earth: its hollows, lower than the ground round them, and patches", () => {
		const size = 128;
		const span = 512;
		// (a bowl at x, z = 100, 100: on the picture at u, v = 0.5 - x / span, its pixels round 39, 39)
		const bowl = (x: number, z: number) => -3 * Math.exp(-((x - 100) ** 2 + (z - 100) ** 2) / (2 * 20 ** 2));
		const wet = wetness(bowl, size, span);
		const p = (u: number, v: number) => wet[Math.round(v * size) * size + Math.round(u * size)] as number;
		expect(p(0.5 - 100 / span, 0.5 - 100 / span)).toBeGreaterThan(0.9);
		let share = 0;
		for (const w of wet) share += w;
		expect(share / wet.length).toBeGreaterThan(0.12);
		expect(share / wet.length).toBeLessThan(0.4);
		// (with no heights: patches only, as much of it)
		const patches = wetness(null, size, span);
		let some = 0;
		for (const w of patches) some += w;
		expect(some / patches.length).toBeGreaterThan(0.12);
		expect(some / patches.length).toBeLessThan(0.4);
	});
});

describe("the generated ground in a track", () => {
	const P = "D:/t";
	const lib = {
		materials: {
			Background: {
				colour: "GoogleMap.png",
				targets: {
					ac: {
						shader: "ksPerPixel",
						props: [
							["ksAmbient", 0.2],
							["ksDiffuse", 0.2],
						],
						textures: [["txDiffuse", 0, "GoogleMap.png"]],
					},
				},
			},
			Asphalt: { colour: "Asphalt.dds" },
		},
		textures: { "GoogleMap.png": { ac: "DXT1", normal: false } },
	};
	const fakeFiles = async (photo: Uint8Array) => {
		const store = new Map<string, Uint8Array>();
		store.set(`${P}/source/textures/GoogleMap.png`, photo);
		store.set(`${P}/source/materials.json`, new TextEncoder().encode(JSON.stringify(lib)));
		const writes: string[] = [];
		return {
			store,
			writes,
			files: {
				read: async (p: string) => {
					const b = store.get(p);
					if (!b) throw new Error(`no ${p}`);
					return b;
				},
				exists: async (p: string) => store.has(p),
				write: async (p: string, b: Uint8Array) => {
					store.set(p, b);
					writes.push(p);
				},
			},
		};
	};
	const photoOf = (rgb: number[]) => {
		const size = 64;
		const rgba = new Uint8Array(size * size * 4);
		for (let i = 0; i < size * size; i++) rgba.set([...rgb, 255], i * 4);
		return pngRgba(rgba, size, size);
	};

	// (it makes the ground picture twice over: slow on a busy computer)
	it("is made beside the photo, its material the photo's with its own picture, once until the photo changes", async () => {
		const f = await fakeFiles(await photoOf(GRASS_RGB));
		const photo = `${P}/source/textures/GoogleMap.png`;
		expect(await generatedGround(f.files, P, photo, "Background", 100)).toBe(GENERATED_MATERIAL);
		const made = f.store.get(`${P}/source/textures/GroundGenerated.png`) as Uint8Array;
		const pic = await readPicture(made);
		expect([pic.width, pic.height]).toEqual([64, 64]);
		const doc = JSON.parse(new TextDecoder().decode(f.store.get(`${P}/source/materials.json`)));
		expect(doc.materials.Background.colour).toBe("GoogleMap.png");
		expect(doc.materials[GENERATED_MATERIAL].colour).toBe("GroundGenerated.png");
		// (in AC: its picture with each cover's detail over it, tiled its metres: ksMultilayer lays them by the world's metres)
		const ac = doc.materials[GENERATED_MATERIAL].targets.ac;
		expect(ac.shader).toBe("ksMultilayer");
		expect(ac.textures).toEqual([
			["txDiffuse", 0, "GroundGenerated.png"],
			["txMask", 1, "GroundGeneratedMask.dds"],
			["txDetailR", 2, "GroundGrass.dds"],
			["txDetailG", 3, "GroundDirt.dds"],
			["txDetailB", 4, "GroundDirt.dds"],
			["txDetailA", 5, "GroundMud.dds"],
		]);
		// (the photo's light as plain numbers, as the kn5 takes them; its shine the ground's, hardly any: not the photo's broad sheen)
		expect(Object.fromEntries(ac.props)).toMatchObject({
			ksAmbient: 0.2,
			ksDiffuse: 0.2,
			multR: 1 / SCAN_METRES.grass,
			multG: 1 / SCAN_METRES.dirt,
			multB: 1 / SCAN_METRES.dirt,
			multA: 1 / SCAN_METRES.mud,
			magicMult: 2,
		});
		expect(Object.fromEntries(ac.props)).toMatchObject({ ksSpecular: GROUND_SHEEN.ksSpecular, ksSpecularEXP: GROUND_SHEEN.ksSpecularEXP });
		// (multA a float2, x and z: its second value, the kn5's 36 bytes past its first)
		const rest = Uint8Array.from((ac.rest.multA as string).match(/../g) ?? [], (h) => Number.parseInt(h, 16));
		const two = new DataView(rest.buffer);
		expect(rest).toHaveLength(36);
		expect([two.getFloat32(0, true), two.getFloat32(4, true)].map((v) => v.toFixed(4))).toEqual(Array(2).fill((1 / SCAN_METRES.mud).toFixed(4)));
		// (the details and the mask named X.dds for the track's X.png: AC's build makes them DDS, their mips made)
		for (const f of ["GroundGenerated.png", scanFile("dirt")]) expect(doc.textures[f]).toEqual({ ac: "DXT1", normal: false });
		// (the mask's alpha the mud's: DXT5 keeps it)
		expect(doc.textures["GroundGeneratedMask.png"]).toEqual({ ac: "DXT5", normal: false });
		// (the scans the editor's library's, not copied into it)
		expect(f.store.has(`${P}/source/textures/GroundGrass.png`)).toBe(false);
		// (the photo itself untouched, for the editor to draw over)
		expect(f.writes).not.toContain(photo);
		// (again: nothing made; a new photo: made again)
		f.writes.length = 0;
		await generatedGround(f.files, P, photo, "Background", 100);
		expect(f.writes).toEqual([]);
		// (a picture made before with the photo's shine: only its material's shine set)
		const shiny = JSON.parse(new TextDecoder().decode(f.store.get(`${P}/source/materials.json`)));
		shiny.materials.BackgroundGenerated.targets.ac.props = [
			["ksDiffuse", 0.2],
			["ksSpecular", 0.1],
			["ksSpecularEXP", 6],
		];
		f.store.set(`${P}/source/materials.json`, new TextEncoder().encode(JSON.stringify(shiny)));
		await generatedGround(f.files, P, photo, "Background", 100);
		expect(f.writes).toEqual([`${P}/source/materials.json`]);
		const matte = JSON.parse(new TextDecoder().decode(f.store.get(`${P}/source/materials.json`)));
		expect(matte.materials.BackgroundGenerated.targets.ac.props).toEqual([
			["ksDiffuse", 0.2],
			["ksSpecular", 0.02],
			["ksSpecularEXP", 10],
		]);
		f.writes.length = 0;
		f.store.set(photo, await photoOf(ASPHALT_RGB));
		await generatedGround(f.files, P, photo, "Background", 100);
		expect(f.writes).toContain(`${P}/source/textures/GroundGenerated.png`);
		// (a photo of paving: bare earth, dry or wet, in the mask; no paving (the track's roads and paved areas are its paving))
		const paved = await readPicture(f.store.get(`${P}/source/textures/GroundGeneratedMask.png`) as Uint8Array);
		for (let i = 0; i < paved.width * paved.height; i++) {
			expect(paved.data[i * 4 + 2]).toBe(0);
			expect((paved.data[i * 4 + 1] as number) + (paved.data[i * 4 + 3] as number)).toBeGreaterThan(250);
		}
		// (with the terrain's heights (its hollows the mud's): made again; again when they change, not while they do not)
		const madeWith = async (key: string) => {
			f.writes.length = 0;
			await generatedGround(f.files, P, photo, "Background", 100, () => {}, { height: () => 0, key });
			return f.writes.includes(`${P}/source/textures/GroundGenerated.png`);
		};
		expect(await madeWith("a")).toBe(true);
		expect(await madeWith("a")).toBe(false);
		expect(await madeWith("b")).toBe(true);
	}, 90_000);

	it("is asked for in the objects' ground, the photo when not said", () => {
		const base = { version: 3, layouts: {}, objects: [], marks: [] };
		expect(cleanObjects({ ...base, ground: { picture: "generated" } }).ground).toEqual({ picture: "generated" });
		// (a picture of the track's own its covers are read from: kept with a generated ground alone)
		const covers = "source/textures/ground_covers.png";
		expect(cleanObjects({ ...base, ground: { picture: "generated", covers } }).ground).toEqual({ picture: "generated", covers });
		expect(cleanObjects({ ...base, ground: { picture: "photo", covers } }).ground).toBeUndefined();
		expect(() => cleanObjects({ ...base, ground: { picture: "generated", covers: 3 } })).toThrow("ground.covers");
		expect(cleanObjects({ ...base, ground: { picture: "photo" } }).ground).toBeUndefined();
		expect(() => cleanObjects({ ...base, ground: { picture: "drawn" } })).toThrow(ObjectsError);
	});
});
