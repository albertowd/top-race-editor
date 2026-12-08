import { describe, expect, it } from "vitest";
import { libraryPart, mergeDoc, ownDoc, trackPictureOf, withEditorLibrary } from "./editorlibrary";
import type { HostFiles } from "./placehost";

const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

/** Files in memory, by path. */
function memory(given: Record<string, string>): HostFiles & { data: Map<string, Uint8Array> } {
	const data = new Map<string, Uint8Array>(Object.entries(given).map(([k, v]) => [k, enc(v)]));
	return {
		data,
		read: async (p) => {
			const b = data.get(p);
			if (!b) throw new Error(`no ${p}`);
			return b;
		},
		list: async (dir) => [...new Set([...data.keys()].filter((k) => k.startsWith(`${dir}/`)).map((k) => k.slice(dir.length + 1).split("/")[0] as string))],
		size: async (p) => data.get(p)?.length ?? 0,
		exists: async (p) => data.has(p) || [...data.keys()].some((k) => k.startsWith(`${p}/`)),
		write: async (p, b) => {
			data.set(p, b);
		},
	};
}

const EDITOR = {
	"E/library/materials.json": JSON.stringify({
		version: 1,
		materials: { Cone: { colour: "cone.png" }, Wall: { colour: "wall.png" } },
		textures: { "cone.png": { ac: "DXT1" } },
	}),
	"E/library/lights.json": JSON.stringify({ version: 1, series: { Lamps: { strength: 1 } } }),
	"E/library/textures/cone.png": "editor cone",
	"E/library/textures/wall.png": "editor wall",
};

describe("the editor's library under a track's", () => {
	it("tells a track's library files and pictures from the rest", () => {
		expect(libraryPart("T/source/materials.json")).toEqual({ track: "T", file: "materials.json" });
		expect(libraryPart("T/source/lights.json")).toEqual({ track: "T", file: "lights.json" });
		expect(libraryPart("T/source/textures/a/b.png")).toEqual({ track: "T", texture: "a/b.png" });
		expect(libraryPart("T/source/surfaces.json")).toEqual({ track: "T", file: "surfaces.json" });
		expect(libraryPart("T/source/bumps.json")).toBeNull();
		expect(libraryPart("T/build/textures/b.png")).toBeNull();
	});

	it("merges the sections, the track's entries winning, and keeps only the track's own", () => {
		const editor = { version: 1, materials: { A: { x: 1 }, B: { x: 2 } } };
		const track = { version: 2, materials: { B: { x: 3 }, C: { x: 4 } }, other: true };
		const m = mergeDoc(editor, track, ["materials"]);
		expect(m).toEqual({ version: 2, other: true, materials: { A: { x: 1 }, B: { x: 3 }, C: { x: 4 } } });
		expect(ownDoc(editor, { ...m, materials: { ...(m.materials as object), A: { x: 1 } } }, ["materials"])).toEqual(track);
	});

	it("gives a track with no library the editor's, and its pictures where the track has none", async () => {
		const f = withEditorLibrary(memory({ ...EDITOR, "T/source/textures/wall.png": "track wall" }), "E/library");
		expect(await f.exists("T/source/materials.json")).toBe(true);
		const lib = JSON.parse(dec(await f.read("T/source/materials.json")));
		expect(Object.keys(lib.materials)).toEqual(["Cone", "Wall"]);
		expect(dec(await f.read("T/source/textures/cone.png"))).toBe("editor cone");
		expect(dec(await f.read("T/source/textures/wall.png"))).toBe("track wall");
		expect(await f.exists("T/source/textures/none.png")).toBe(false);
		expect((await f.list("T/source/textures")).sort()).toEqual(["cone.png", "wall.png"]);
		expect(await f.size("T/source/textures/cone.png")).toBe("editor cone".length);
	});

	it("lays the track's over the editor's, its lights and screens its own", async () => {
		const f = withEditorLibrary(
			memory({
				...EDITOR,
				"T/source/materials.json": JSON.stringify({ version: 1, materials: { Wall: { colour: "brick.png" }, Own: { colour: "own.png" } } }),
				"T/source/lights.json": JSON.stringify({ version: 1, series: { Lamps: { strength: 5 } }, lights: [{ series: "Lamps" }] }),
			}),
			"E/library",
		);
		const lib = JSON.parse(dec(await f.read("T/source/materials.json")));
		expect(lib.materials).toEqual({ Cone: { colour: "cone.png" }, Wall: { colour: "brick.png" }, Own: { colour: "own.png" } });
		expect(lib.textures).toEqual({ "cone.png": { ac: "DXT1" } });
		const lights = JSON.parse(dec(await f.read("T/source/lights.json")));
		expect(lights).toEqual({ version: 1, series: { Lamps: { strength: 5 } }, lights: [{ series: "Lamps" }] });
	});

	it("finds a track's own picture for a model's, never the editor's", async () => {
		const f = withEditorLibrary(memory({ ...EDITOR, "T/source/textures/models/banner.png": "track banner" }), "E/library");
		expect(dec((await trackPictureOf(f, "T/source/textures/models", "banner")) as Uint8Array)).toBe("track banner");
		expect(await trackPictureOf(f, "T/source/textures/models", "flag")).toBeNull();
		expect(await trackPictureOf(f, "T/source/textures", "cone")).toBeNull();
	});

	it("writes back only what is the track's own, in the track's indent", async () => {
		const disk = memory({ ...EDITOR, "T/source/materials.json": JSON.stringify({ version: 1, materials: { Own: { colour: "own.png" } } }, null, 2) });
		const f = withEditorLibrary(disk, "E/library");
		const lib = JSON.parse(dec(await f.read("T/source/materials.json")));
		lib.materials.Ground = { colour: "ground.png" };
		await f.write("T/source/materials.json", enc(JSON.stringify(lib, null, 2)));
		const kept = dec(disk.data.get("T/source/materials.json") as Uint8Array);
		expect(JSON.parse(kept)).toEqual({ version: 1, materials: { Own: { colour: "own.png" }, Ground: { colour: "ground.png" } } });
		expect(kept).toContain('\n  "version"');
	});

	it("keeps the numbers as written (1.0 stays 1.0), and a file with none of the editor's as it is", async () => {
		const disk = memory({ ...EDITOR });
		const f = withEditorLibrary(disk, "E/library");
		const own = '{\n "version": 1,\n "materials": {\n  "Own": {\n   "gloss": 1.0\n  }\n }\n}';
		await f.write("T/source/materials.json", enc(own));
		expect(dec(disk.data.get("T/source/materials.json") as Uint8Array)).toBe(own);
		const lib = dec(await f.read("T/source/materials.json"));
		expect(lib).toContain('"gloss": 1.0');
		await f.write("T/source/materials.json", enc(lib));
		expect(dec(disk.data.get("T/source/materials.json") as Uint8Array)).toBe(own);
	});
});
