// The editor's own library under every track's: the materials, pictures, light series and grounds the editor's models use (models/library: materials.json,
// textures/, lights.json, surfaces.json), so any track can place any of the editor's models without copying them. A track's files are read through it:
//
//   <track>/source/materials.json   the editor's materials and textures, then the track's over them (a track's own of the same name wins: its look of it)
//   <track>/source/lights.json      the editor's light series, then the track's (its lights, screens and night are its own only)
//   <track>/source/surfaces.json    the editor's grounds (what each is called in each game), then the track's
//   <track>/source/textures/<path>  the track's picture, else the editor's of the same path
//
// What is written back keeps only what is the track's own: an entry the same as the editor's is left out (the editor gives it), so a track never holds a
// copy of the editor's to fall behind it.
import type { HostFiles } from "./placehost";
import { dumpPyJson, type PyJson, plain, readPyJson } from "./pyjson";

type Doc = Record<string, unknown>;
type Section = Record<string, unknown>;

/** a track's file with the editor's under it */
type LibraryFile = "materials.json" | "lights.json" | "surfaces.json";

/** what each file's merged sections are */
const SECTIONS: Record<LibraryFile, string[]> = { "materials.json": ["materials", "textures"], "lights.json": ["series"], "surfaces.json": ["surfaces"] };

/** A track's file the editor's library is under: which (materials.json, lights.json or surfaces.json), or a picture's path in its textures; null for any other. */
export function libraryPart(path: string): { track: string; file: LibraryFile } | { track: string; texture: string } | null {
	const m = /^(.*)\/source\/(materials\.json|lights\.json|surfaces\.json)$/.exec(path);
	if (m) return { track: m[1] as string, file: m[2] as LibraryFile };
	const t = /^(.*)\/source\/textures\/(.+)$/.exec(path);
	return t ? { track: t[1] as string, texture: t[2] as string } : null;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(plain(a as PyJson)) === JSON.stringify(plain(b as PyJson));

/** The editor's sections under the track's: each section's entries, the track's over the editor's; the rest of the track's document as it is. */
export function mergeDoc(editor: Doc, track: Doc | null, sections: string[]): Doc {
	const out: Doc = { ...(track ?? { version: editor.version }) };
	for (const s of sections) {
		const mine = (editor[s] ?? {}) as Section;
		const theirs = (track?.[s] ?? {}) as Section;
		if (Object.keys(mine).length || Object.keys(theirs).length) out[s] = { ...mine, ...theirs };
	}
	return out;
}

/** A track's document as it is kept: each section's entries the same as the editor's left out. */
export function ownDoc(editor: Doc, doc: Doc, sections: string[]): Doc {
	const out: Doc = { ...doc };
	for (const s of sections) {
		const mine = (editor[s] ?? {}) as Section;
		const theirs = doc[s] as Section | undefined;
		if (!theirs) continue;
		const kept = Object.entries(theirs).filter(([k, v]) => !(k in mine && same(mine[k], v)));
		// (a section all the editor's left out)
		if (kept.length) out[s] = Object.fromEntries(kept);
		else delete out[s];
	}
	return out;
}

const text = new TextDecoder();
/** A document read keeping each number as written (1.0 stays 1.0: readPyJson). */
const parse = (t: string): Doc => readPyJson(t) as Doc;

/** A document written as like (a JSON text) is: its indent (spaces, as the editor writes a track's files: dumpPyJson; a tab, as JSON.stringify), its numbers as
 * read, its letters past ASCII escaped where like escapes them, its last line's end. */
function bytes(d: Doc, like = ""): Uint8Array {
	const indent = /\n([ \t]+)\S/.exec(like)?.[1] ?? " ";
	const body = indent.includes("\t")
		? JSON.stringify(plain(d as PyJson), null, indent)
		: dumpPyJson(d, indent.length, { ascii: ![...like].some((c) => c.charCodeAt(0) > 127) });
	return new TextEncoder().encode(`${body}${like.endsWith("\n") || !like ? "\n" : ""}`);
}

/** each track's files with the editor's library under them: the files under it */
const bases = new WeakMap<HostFiles, HostFiles>();

/** A track's own picture of a name in dir (<name>.png, else .jpg: the track's, never the editor's; its source/textures/models), drawn in place of an editor's
 * model's own picture of that name (the track's look of it: its brand on a banner); null where it has none. */
export async function trackPictureOf(files: HostFiles, textures: string, name: string): Promise<Uint8Array | null> {
	const base = bases.get(files) ?? files;
	for (const ext of ["png", "jpg"]) {
		const p = `${textures}/${name}.${ext}`;
		if (await base.exists(p)) return base.read(p);
	}
	return null;
}

/** A track's files with the editor's library (library: models/library) under them. */
export function withEditorLibrary(files: HostFiles, library: string): HostFiles {
	const over = overlay(files, library);
	bases.set(over, files);
	return over;
}

function overlay(files: HostFiles, library: string): HostFiles {
	const docs = new Map<string, Promise<Doc>>();
	const editorDoc = (file: string): Promise<Doc> => {
		let d = docs.get(file);
		if (!d) {
			const p = `${library}/${file}`;
			d = files.exists(p).then(async (there) => (there ? parse(text.decode(await files.read(p))) : {}));
			docs.set(file, d);
		}
		return d;
	};
	const trackText = async (path: string): Promise<string | null> => ((await files.exists(path)) ? text.decode(await files.read(path)) : null);
	/** where a picture is: the track's, else the editor's (null: neither) */
	const pictureAt = async (path: string, texture: string): Promise<string | null> => {
		if (await files.exists(path)) return path;
		const mine = `${library}/textures/${texture}`;
		return (await files.exists(mine)) ? mine : null;
	};
	return {
		...files,
		read: async (path) => {
			const part = libraryPart(path);
			if (part && "file" in part) return merged(path, part.file);
			if (part) return files.read((await pictureAt(path, part.texture)) ?? path);
			return files.read(path);
		},
		exists: async (path) => {
			if (await files.exists(path)) return true;
			const part = libraryPart(path);
			if (!part) return false;
			if ("file" in part) return Object.keys(await editorDoc(part.file)).length > 0;
			return (await pictureAt(path, part.texture)) !== null;
		},
		size: async (path) => {
			const part = libraryPart(path);
			if (part && "file" in part) return (await merged(path, part.file)).length;
			if (part) return files.size((await pictureAt(path, part.texture)) ?? path);
			return files.size(path);
		},
		list: async (dir) => {
			const t = /^(.*)\/source\/textures(\/.*)?$/.exec(dir.replace(/\/+$/, ""));
			const own = (await files.exists(dir)) ? await files.list(dir) : [];
			if (!t) return own;
			const mine = `${library}/textures${t[2] ?? ""}`;
			const theirs = (await files.exists(mine)) ? await files.list(mine) : [];
			return [...new Set([...own, ...theirs])];
		},
		write: async (path, data) => {
			const part = libraryPart(path);
			if (part && "file" in part) {
				const editor = await editorDoc(part.file);
				if (Object.keys(editor).length) {
					const given = text.decode(data);
					const doc = parse(given);
					const own = ownDoc(editor, doc, SECTIONS[part.file]);
					// (as written where none of it is the editor's)
					const left = (d: Doc) => SECTIONS[part.file].reduce((n, sec) => n + Object.keys((d[sec] ?? {}) as Section).length, 0);
					return files.write(path, left(own) === left(doc) ? data : bytes(own, given));
				}
			}
			return files.write(path, data);
		},
	};
	/** a track's library file with the editor's under it (the track's as it is where the editor has none) */
	async function merged(path: string, file: LibraryFile): Promise<Uint8Array> {
		const editor = await editorDoc(file);
		if (!Object.keys(editor).length) return files.read(path);
		const given = await trackText(path);
		return bytes(mergeDoc(editor, given === null ? null : parse(given), SECTIONS[file]), given ?? "");
	}
}
