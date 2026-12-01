// Each app's own: what a build of a track, or an editor open on one, keeps apart from every other running beside it. All of it is in its track's build folder
// (build/editor: cli for a build from the command line, window for an editor, window-2 for a second one; each with the page built for it and its Chromium data;
// cache, the engine's), or, with no track open, in the editor's own. Nothing in the user's folders (but the installed app's keys and tracks opened before: home).
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const TRACK_FILE = path.join("tools", "reference", "track.json");
const isTrack = (folder) => !!folder && fs.existsSync(path.join(folder, TRACK_FILE));

/** A project's folder of the editor's (its track's, or the editor's own source's): in its build folder. */
const ownDir = (project) => path.join(project, "build", "editor");

/** The engine's cache of a project. */
const cacheDir = (project) => path.join(ownDir(project), "cache");

/** Where the wizard's keys and the list of the tracks opened before are: beside the file TOP_RACE_KEYS names; else the editor's own build folder (run from its
 * source, root); else (installed: its own folder is emptied by an update) the user's settings folder. */
function home(root, installed, env = process.env) {
	if (env.TOP_RACE_KEYS) return path.dirname(path.resolve(env.TOP_RACE_KEYS));
	if (!installed) return ownDir(root);
	if (process.platform === "win32" && env.APPDATA) return path.join(env.APPDATA, "top-race-editor");
	return path.join(env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "top-race-editor");
}

/** The track named by the arguments (--project), if one is. */
function namedTrack(args) {
	const i = args.indexOf("--project");
	const named = i >= 0 ? args[i + 1] : args.find((a) => a.startsWith("--project="))?.slice("--project=".length);
	return named ? path.resolve(named) : null;
}

/** The tracks opened before (the engine window keeps them, the last first) that are still there. */
function openedBefore(homeDir) {
	try {
		const recent = JSON.parse(fs.readFileSync(path.join(homeDir, "recent.json"), "utf-8"));
		return recent.filter((f) => typeof f === "string" && isTrack(f));
	} catch {
		return [];
	}
}

/** The track to open: the one named (--project), else the one opened last that no other editor has open (isOpen), else the Velopark next to the editor. */
async function firstTrack(args, root, homeDir, isOpen) {
	const named = namedTrack(args);
	if (named) return named;
	const velopark = path.resolve(root, "..", "kart-velopark");
	for (const t of [...openedBefore(homeDir), ...(isTrack(velopark) ? [velopark] : [])]) if (!(await isOpen(t))) return t;
	return null;
}

/** Whether a process lives. */
function alive(pid) {
	if (!(pid > 0)) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (e) {
		return e.code === "EPERM";
	}
}

/** ms a lock that cannot be read may be one being written */
const FRESH = 5000;

/** A folder held by this process while it runs (its <folder>.lock: {pid, started}): the way to let it go; or who holds it ({held}). A lock left by a process
 * gone is taken over. */
function hold(folder, { pid = process.pid, living = alive } = {}) {
	const lock = `${folder}.lock`;
	fs.mkdirSync(path.dirname(folder), { recursive: true });
	for (let tries = 0; tries < 3; tries++) {
		try {
			fs.writeFileSync(lock, JSON.stringify({ pid, started: new Date().toISOString() }), { flag: "wx" });
			return { release: () => fs.rmSync(lock, { force: true }) };
		} catch (e) {
			if (e.code !== "EEXIST") throw e;
		}
		let who = null;
		try {
			who = JSON.parse(fs.readFileSync(lock, "utf-8"));
		} catch {
			// (being written, let go of this moment, or left half written)
			const s = fs.statSync(lock, { throwIfNoEntry: false });
			if (s && Date.now() - s.mtimeMs < FRESH) return { held: {} };
		}
		if (living(Number(who?.pid) || 0)) return { held: who };
		fs.rmSync(lock, { force: true });
	}
	return { held: {} };
}

/** The first folder no one holds of a name, held: <name>, <name>-2, <name>-3... */
function holdFree(dir, name, options) {
	for (let n = 1; ; n++) {
		const folder = path.join(dir, n === 1 ? name : `${name}-${n}`);
		const h = hold(folder, options);
		if (!h.held) return { ...h, folder };
	}
}

/** An app's own folder in dir, held: a build's (the one there is: who holds it, if it is held), or an editor's. */
function holdOwn(dir, build, options) {
	if (!build) return holdFree(dir, "window", options);
	const folder = path.join(dir, "cli");
	return { ...hold(folder, options), folder };
}

/** Why a build cannot begin: who holds its track's. */
const heldBy = (project, who) => `the build did not start: another build of ${project} is running (pid ${who.pid ?? "?"}, since ${who.started ?? "just now"})`;

let written = 0;
/** A name to write a file under first, beside it, no other's: of this process, this writing. */
const aside = (file) => `${file}.${process.pid}-${++written}.new`;

module.exports = { aside, cacheDir, firstTrack, heldBy, hold, holdFree, holdOwn, home, isTrack, namedTrack, ownDir, TRACK_FILE };
