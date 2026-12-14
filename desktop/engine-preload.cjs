// The engine window (never shown): what the engine needs of the computer, from Node (its processors and memory, the disk, the engine's own cache folder), and
// each port to an editor's window handed on to it.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ipcRenderer } = require("electron");
const { version } = require("../package.json");
const { aside, cacheDir } = require("./instances.cjs");
const { httpFetch, system } = require("./system.cjs");

const given = (name) => (process.argv.find((a) => a.startsWith(name)) || "").slice(name.length);
const slashes = (p) => p.split(path.sep).join("/");
// (where the wizard's keys and the tracks opened before are)
const home = given("--top-race-home=");

window.engineEnv = {
	version,
	processors: () => os.availableParallelism(),
	freeMemory: () => os.freemem(),
	totalMemory: () => os.totalmem(),
	recent: `${home}/recent.json`,
	// (each project's cache its own, in its build folder: no build reads or writes another's)
	cacheOf: (project) => slashes(cacheDir(project)),
	// (the editor's own models, the catalogue's it adds to a track's: beside the app when packaged, else the repo's)
	modelsDir: (fs.existsSync(path.join(process.resourcesPath || "", "models"))
		? path.join(process.resourcesPath, "models")
		: path.join(__dirname, "..", "models")
	)
		.split(path.sep)
		.join("/"),
	files: {
		read: async (p) => new Uint8Array(await fs.promises.readFile(p)),
		list: (dir) => fs.promises.readdir(dir),
		size: async (p) => (await fs.promises.stat(p)).size,
		exists: async (p) => fs.existsSync(p),
		write: async (p, bytes) => {
			await fs.promises.mkdir(path.dirname(p), { recursive: true });
			// (written aside, under a name no other process writes, then put in place: a cache read half written is none)
			const now = aside(p);
			try {
				await fs.promises.writeFile(now, bytes);
				await fs.promises.rename(now, p);
			} catch (e) {
				await fs.promises.rm(now, { force: true });
				throw e;
			}
		},
		remove: async (p) => fs.promises.rm(p, { force: true }),
	},
	// (the builds': 7-Zip run, the game's folder)
	system: system(),
	// (the new-track wizard's: the providers asked from Node, as the editor; its keys kept on this computer)
	fetch: httpFetch,
	// (and the folder it makes tracks in while none is open: the user's documents)
	newTracks: slashes(given("--top-race-documents=") || os.homedir()),
	keysFile: (process.env.TOP_RACE_KEYS || path.join(home, "keys.json")).split(path.sep).join("/"),
};
// (the track open: the one the app was started on, then each opened (the page's /api/open))
let project = given("--top-race-project=") || null;
window.engineEnv.project = {
	get: () => project,
	set: async (folder) => {
		// (one editor at a time has a track open)
		if (!(await ipcRenderer.invoke("take-track", folder))) throw new Error("it is open in another window of the editor");
		project = folder;
	},
	elsewhere: (folder) => ipcRenderer.invoke("open-elsewhere", folder),
};
ipcRenderer.on("engine-port", (e) => window.postMessage("engine-port", "*", e.ports));
