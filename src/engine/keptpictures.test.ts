import { describe, expect, it } from "vitest";
import {
	applyKept,
	builtRoot,
	dropPictures,
	isPicture,
	keepPictures,
	keptRoot,
	layoutLogos,
	picturesOf,
	readTga,
	safeRel,
	shownPicture,
	trackBrand,
} from "./keptpictures";
import type { HostFiles } from "./placehost";
import { tga } from "./rf2/pictures";

/** Files in memory, with folders as the host's are: a folder lists its names, a file or nothing does not list. */
function memory(): HostFiles & { kept: Map<string, Uint8Array> } {
	const kept = new Map<string, Uint8Array>();
	return {
		kept,
		read: async (p) => {
			const b = kept.get(p);
			if (!b) throw new Error(`no ${p}`);
			return b;
		},
		write: async (p, b) => {
			kept.set(p, b);
		},
		remove: async (p) => {
			kept.delete(p);
		},
		exists: async (p) => kept.has(p) || [...kept.keys()].some((k) => k.startsWith(`${p}/`)),
		list: async (dir) => {
			const names = new Set<string>();
			for (const k of kept.keys()) if (k.startsWith(`${dir}/`)) names.add(k.slice(dir.length + 1).split("/")[0] as string);
			if (!names.size) throw new Error(`not a folder: ${dir}`);
			return [...names];
		},
		size: async (p) => kept.get(p)?.length ?? 0,
	};
}

const P = "D:/t";
const bytes = (...b: number[]) => new Uint8Array(b);

describe("a game's pictures", () => {
	it("are its previews, outlines, logos, thumbnails, icons and loading screens, not its textures", () => {
		expect(isPicture("ac", "ui/vp_1500/preview.png")).toBe(true);
		expect(isPicture("ac", "ui/logo.png")).toBe(true);
		expect(isPicture("ac", "extension/textures/glow.png")).toBe(false);
		expect(isPicture("beamng", "levels/tv/tv_preview.png")).toBe(true);
		expect(isPicture("beamng", "levels/tv/quickrace/vp_1500.jpg")).toBe(true);
		expect(isPicture("beamng", "gameplay/missions/tv/timeTrial/001-vp_1500/thumbnail.jpg")).toBe(true);
		expect(isPicture("beamng", "levels/tv/art/shapes/kerb.png")).toBe(false);
		expect(isPicture("rf2", "tvIcon.dds")).toBe(true);
		expect(isPicture("rf2", "vp_1500/vp_1500Thmb.tga")).toBe(true);
		expect(isPicture("rf2", "vp_1500/swheel_trackmap.dds")).toBe(true);
		expect(isPicture("rf2", "vp_1500/vp_1500_loading.jpg")).toBe(true);
		expect(isPicture("rf2", "vp_1500/vp_1000icon.tga")).toBe(false);
		expect(isPicture("rf2", "Textures/asphalt.dds")).toBe(false);
	});

	it("are named only inside a game's build, never out of it", () => {
		expect(safeRel("ac", "ui\\vp_1500\\preview.png")).toEqual({ game: "ac", rel: "ui/vp_1500/preview.png" });
		expect(() => safeRel("ac", "ui/../../secret.png")).toThrow();
		expect(() => safeRel("ac", "C:/ui/preview.png")).toThrow();
		expect(() => safeRel("doom", "ui/preview.png")).toThrow();
		expect(() => safeRel("ac", "vp_1500.kn5")).toThrow();
	});
});

describe("pictures kept", () => {
	it("are copied from a build into source/pictures, laid over the next build's, and dropped again", async () => {
		const files = memory();
		const ac = builtRoot(P, "ac", "tv");
		await files.write(`${ac}/ui/vp_1500/preview.png`, bytes(1, 2, 3));
		await files.write(`${ac}/ui/vp_1500/outline.png`, bytes(4));
		expect(await keepPictures(files, P, "tv", [{ game: "ac", path: "ui/vp_1500/preview.png" }])).toBe(1);
		expect(files.kept.get(`${keptRoot(P, "ac")}/ui/vp_1500/preview.png`)).toEqual(bytes(1, 2, 3));
		let all = await picturesOf(files, P, "tv");
		expect(all).toEqual([
			{ game: "ac", path: "ui/vp_1500/outline.png", built: 1, kept: false, same: false },
			{ game: "ac", path: "ui/vp_1500/preview.png", built: 3, kept: true, same: true },
		]);
		// (the next build draws another: the kept one laid over it)
		await files.write(`${ac}/ui/vp_1500/preview.png`, bytes(9));
		all = await picturesOf(files, P, "tv");
		expect(all.find((p) => p.path.endsWith("preview.png"))?.same).toBe(false);
		expect(await applyKept(files, P, "ac", ac)).toBe(1);
		expect(files.kept.get(`${ac}/ui/vp_1500/preview.png`)).toEqual(bytes(1, 2, 3));
		expect(await applyKept(files, P, "ac", ac)).toBe(0);
		expect(await dropPictures(files, P, [{ game: "ac", path: "ui/vp_1500/preview.png" }])).toBe(1);
		expect(await picturesOf(files, P, "tv")).toHaveLength(2);
		expect((await picturesOf(files, P, "tv")).every((p) => !p.kept)).toBe(true);
	});

	it("are not kept where the build has none", async () => {
		await expect(keepPictures(memory(), P, "tv", [{ game: "rf2", path: "tvIcon.dds" }])).rejects.toThrow("build it first");
	});

	it("go through the build's own writer (rFactor 2 copies what it wrote into ModDev)", async () => {
		const files = memory();
		await files.write(`${keptRoot(P, "rf2")}/vp_1500/vp_1500_loading.jpg`, bytes(7));
		const put: string[] = [];
		const out = builtRoot(P, "rf2", "tv");
		await applyKept(files, P, "rf2", out, async (p, d) => {
			put.push(p);
			await files.write(p, d);
		});
		expect(put).toEqual([`${out}/vp_1500/vp_1500_loading.jpg`]);
	});
});

describe("the track's brand", () => {
	it("is its logo and icon, where it has them; the logo given to each AC layout without its own", async () => {
		const files = memory();
		expect(await trackBrand(files, P)).toEqual({});
		await files.write(`${P}/source/track/ui/logo.png`, bytes(5));
		expect(await trackBrand(files, P)).toEqual({ logo: bytes(5) });
		const out = builtRoot(P, "ac", "tv");
		await files.write(`${out}/ui/logo.png`, bytes(5));
		await files.write(`${out}/ui/vp_1500/ui_track.json`, bytes(123));
		await files.write(`${out}/ui/vp_1000/ui_track.json`, bytes(123));
		await files.write(`${out}/ui/vp_1000/logo.png`, bytes(6));
		expect(await layoutLogos(files, out)).toBe(1);
		expect(files.kept.get(`${out}/ui/vp_1500/logo.png`)).toEqual(bytes(5));
		expect(files.kept.get(`${out}/ui/vp_1000/logo.png`)).toEqual(bytes(6));
	});
});

describe("a picture shown", () => {
	it("reads back the TGAs the rFactor 2 build writes, and leaves PNGs as they are", async () => {
		const px = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 255, 9, 9, 9, 0]);
		const back = readTga(tga({ width: 2, height: 2, mode: "RGBA", data: px }));
		expect(back).toEqual({ width: 2, height: 2, mode: "RGBA", data: px });
		const png = bytes(0x89, 0x50, 0x4e, 0x47);
		expect(await shownPicture("ui/logo.png", png)).toBe(png);
		expect(await shownPicture("x.tga", bytes(1, 2))).toBeNull();
	});
});
