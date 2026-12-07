// A track's pictures kept: those a build drew that the track's author accepted (the build dialog's Pictures), in the track's source/pictures/<game>/, each at
// its place in what the game's build makes (AC: the track's folder, build/ac/content/tracks/<track>; BeamNG: build/beamng, the level's and its missions';
// rFactor 2: the location's folder, build/rf2/Locations/<track>). Every build lays them over what it drew, so a picture kept is the game's from then on, until
// it is dropped (and the build draws it again). And the track's brand: its logo (source/track/ui/logo.png: AC's and Content Manager's, the rFactor 2 loading
// screens') and its icon (source/track/ui/icon.png: on the rFactor 2 venue's icon).
import { convert, type Picture } from "./dds";
import { readDds } from "./ddsread";
import { pngRgba } from "./pictures";
import type { HostFiles } from "./placehost";

export type PictureGame = "ac" | "beamng" | "rf2";
export const PICTURE_GAMES: PictureGame[] = ["ac", "beamng", "rf2"];

/** Which of a game's built files are its pictures (paths in its build's folder, with /), not its textures. */
const PICTURE: Record<PictureGame, RegExp[]> = {
	// (each layout's preview, outline and logo, and the track's)
	ac: [/^ui\/(?:[^/]+\/)?[^/]+\.(?:png|jpe?g)$/i],
	// (the level's preview and its spawns', its quick races', its missions' previews and thumbnails: not its art)
	beamng: [/^levels\/[^/]+\/[^/]+\.(?:png|jpe?g)$/i, /^levels\/[^/]+\/quickrace\/[^/]+\.(?:png|jpe?g)$/i, /^gameplay\/missions\/.+\.(?:png|jpe?g)$/i],
	// (the venue's icon; each layout's icon, thumbnail, tile, wheel map and loading screen: rf2/pictures.ts's names)
	rf2: [/^[^/]+Icon\.dds$/, /^([^/]+)\/(?:\1icon\.tga|\1Thmb\.tga|\1SMicon\.dds|swheel_trackmap\.dds|\1_loading\.jpg)$/],
};

/** Whether a file of a game's build (its path in it) is one of its pictures. */
export const isPicture = (game: PictureGame, rel: string): boolean => PICTURE[game].some((re) => re.test(rel));

/** Where a game's build is, of a track (project) named folder (acFolder of its name). */
export function builtRoot(project: string, game: PictureGame, folder: string): string {
	if (game === "ac") return `${project}/build/ac/content/tracks/${folder}`;
	if (game === "beamng") return `${project}/build/beamng`;
	return `${project}/build/rf2/Locations/${folder}`;
}

/** Where a game's pictures kept are. */
export const keptRoot = (project: string, game: PictureGame): string => `${project}/source/pictures/${game}`;

/** A folder's files, all the way down (paths relative to it, with /); none where there is no such folder. */
async function under(files: HostFiles, dir: string, rel = ""): Promise<string[]> {
	const at = rel ? `${dir}/${rel}` : dir;
	let names: string[];
	try {
		names = await files.list(at);
	} catch {
		return [];
	}
	const out: string[] = [];
	for (const name of names.sort()) {
		const r = rel ? `${rel}/${name}` : name;
		let folder = false;
		try {
			await files.list(`${dir}/${r}`);
			folder = true;
		} catch {
			folder = false;
		}
		if (folder) out.push(...(await under(files, dir, r)));
		else out.push(r);
	}
	return out;
}

/** A game's pictures kept (their paths in its build). */
export async function keptPictures(files: HostFiles, project: string, game: PictureGame): Promise<string[]> {
	return (await under(files, keptRoot(project, game))).filter((rel) => isPicture(game, rel));
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** A game's pictures kept laid over its build (root), each through put (the build's own writer: rFactor 2 copies what it wrote into ModDev): how many. */
export async function applyKept(
	files: HostFiles,
	project: string,
	game: PictureGame,
	root: string,
	put: (path: string, data: Uint8Array) => Promise<void> = (p, d) => files.write(p, d),
): Promise<number> {
	let laid = 0;
	for (const rel of await keptPictures(files, project, game)) {
		const data = await files.read(`${keptRoot(project, game)}/${rel}`);
		const at = `${root}/${rel}`;
		if ((await files.exists(at)) && same(data, await files.read(at))) continue;
		await put(at, data);
		laid++;
	}
	return laid;
}

/** One of a game's pictures: its path in the build, whether the build has it (bytes), whether it is kept, and whether the kept one is what the build has. */
export interface PictureEntry {
	game: PictureGame;
	path: string;
	built: number;
	kept: boolean;
	same: boolean;
}

/** Every picture the games' builds have or the track keeps, of a track (folder: its build's name). */
export async function picturesOf(files: HostFiles, project: string, folder: string): Promise<PictureEntry[]> {
	const out: PictureEntry[] = [];
	for (const game of PICTURE_GAMES) {
		const root = builtRoot(project, game, folder);
		const built = (await under(files, root)).filter((rel) => isPicture(game, rel));
		const kept = new Set(await keptPictures(files, project, game));
		for (const rel of [...new Set([...built, ...kept])].sort()) {
			const has = built.includes(rel);
			const b = has ? await files.read(`${root}/${rel}`) : null;
			const k = kept.has(rel) ? await files.read(`${keptRoot(project, game)}/${rel}`) : null;
			out.push({ game, path: rel, built: b?.length ?? 0, kept: !!k, same: !!b && !!k && same(b, k) });
		}
	}
	return out;
}

/** A path in a game's build as given by the page: relative, no way out of it. */
export function safeRel(game: unknown, rel: unknown): { game: PictureGame; rel: string } {
	if (typeof game !== "string" || !PICTURE_GAMES.includes(game as PictureGame)) throw new Error(`a picture's game: one of ${PICTURE_GAMES.join(", ")}`);
	const r = String(rel ?? "").replaceAll("\\", "/");
	if (!r || r.startsWith("/") || /^[a-z]:/i.test(r) || r.split("/").some((p) => p === ".." || p === "." || !p)) throw new Error(`not a picture's path: ${r}`);
	if (!isPicture(game as PictureGame, r)) throw new Error(`not one of ${game}'s pictures: ${r}`);
	return { game: game as PictureGame, rel: r };
}

/** The pictures built kept (copied into source/pictures/<game>/): how many. */
export async function keepPictures(files: HostFiles, project: string, folder: string, which: { game: unknown; path: unknown }[]): Promise<number> {
	let kept = 0;
	for (const w of which) {
		const { game, rel } = safeRel(w.game, w.path);
		const from = `${builtRoot(project, game, folder)}/${rel}`;
		if (!(await files.exists(from))) throw new Error(`${game}'s build has no ${rel}: build it first`);
		await files.write(`${keptRoot(project, game)}/${rel}`, await files.read(from));
		kept++;
	}
	return kept;
}

/** The pictures kept dropped (the builds draw them again): how many. */
export async function dropPictures(files: HostFiles, project: string, which: { game: unknown; path: unknown }[]): Promise<number> {
	if (!files.remove) throw new Error("the engine cannot take files out here");
	let dropped = 0;
	for (const w of which) {
		const { game, rel } = safeRel(w.game, w.path);
		const at = `${keptRoot(project, game)}/${rel}`;
		if (!(await files.exists(at))) continue;
		await files.remove(at);
		dropped++;
	}
	return dropped;
}

/** A 32-bit or 24-bit uncompressed TGA's pixels (rf2/pictures.ts's tga: rows from the bottom unless its header says from the top); not one: null. */
export function readTga(b: Uint8Array): Picture | null {
	if (b.length < 18 || b[2] !== 2 || (b[16] !== 32 && b[16] !== 24)) return null;
	const w = (b[12] as number) | ((b[13] as number) << 8);
	const h = (b[14] as number) | ((b[15] as number) << 8);
	const px = (b[16] as number) / 8;
	const top = ((b[17] as number) & 0x20) !== 0;
	const start = 18 + (b[0] as number);
	if (b.length < start + w * h * px) return null;
	const data = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const s = start + ((top ? y : h - 1 - y) * w + x) * px;
			const d = (y * w + x) * 4;
			data[d] = b[s + 2] as number;
			data[d + 1] = b[s + 1] as number;
			data[d + 2] = b[s] as number;
			data[d + 3] = px === 4 ? (b[s + 3] as number) : 255;
		}
	return { width: w, height: h, mode: "RGBA", data };
}

/** A picture's bytes as the page can show them: a PNG or JPEG as it is, a TGA or DDS made a PNG (null: not one this reads). */
export async function shownPicture(rel: string, b: Uint8Array): Promise<Uint8Array | null> {
	if (/\.(png|jpe?g)$/i.test(rel)) return b;
	const p = /\.tga$/i.test(rel) ? readTga(b) : /\.dds$/i.test(rel) ? readDds(b, 1024) : null;
	if (!p) return null;
	const im = convert(p, "RGBA");
	return pngRgba(im.data, im.width, im.height);
}

/** The AC track's logo (out/ui/logo.png, source/track/ui's) given to each of its layouts that has none of its own (ui/<layout>/logo.png: where Content
 * Manager and the loading screens look for a layout's): how many written. */
export async function layoutLogos(files: HostFiles, out: string): Promise<number> {
	const logo = `${out}/ui/logo.png`;
	if (!(await files.exists(logo))) return 0;
	const data = await files.read(logo);
	let wrote = 0;
	let layouts: string[];
	try {
		layouts = await files.list(`${out}/ui`);
	} catch {
		return 0;
	}
	for (const lay of layouts.sort()) {
		if (!(await files.exists(`${out}/ui/${lay}/ui_track.json`))) continue;
		const at = `${out}/ui/${lay}/logo.png`;
		if (await files.exists(at)) continue;
		await files.write(at, data);
		wrote++;
	}
	return wrote;
}

/** The track's brand pictures, where it has them: its logo (wide: source/track/ui/logo.png) and its icon (square: source/track/ui/icon.png). */
export async function trackBrand(files: HostFiles, project: string): Promise<{ logo?: Uint8Array; icon?: Uint8Array }> {
	const read = async (f: string) => {
		const p = `${project}/source/track/ui/${f}`;
		return (await files.exists(p)) ? await files.read(p) : undefined;
	};
	const [logo, icon] = [await read("logo.png"), await read("icon.png")];
	return { ...(logo ? { logo } : {}), ...(icon ? { icon } : {}) };
}
