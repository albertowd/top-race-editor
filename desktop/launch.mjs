// Starts the desktop app (desktop/main.mjs) in Electron from its source, the arguments given passed on, on a page built for it alone, in the build folder of
// the track it is started on (build/editor: instances.cjs; with no track, the editor's own). The page dist/ has (npm run build, for npm run package) is no running
// app's: building it, or another project's, empties nothing a build or an editor still loads its workers from. Its folder is held while the app runs: another
// build of the same track is refused before it touches anything, another editor on it has a folder of its own. It is taken out as the app ends.
//
// ELECTRON_RUN_AS_NODE is taken out of its environment: set (as in VS Code's terminals), Electron would run main.mjs as plain Node.
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import instances from "./instances.cjs";
import opened from "./opened.cjs";

const { firstTrack, heldBy, hold, holdOwn, home, isTrack, namedTrack, ownDir, TRACK_FILE } = instances;
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const require = createRequire(import.meta.url);
const args = process.argv.slice(2);

const building = args.includes("--build");
const track = building ? namedTrack(args) : await firstTrack(args, root, home(root, false), opened.isOpen);
// (a build of what is no track, before anything is made there; no track named: the app says how it is used)
if (building && track && !isTrack(track)) {
	console.error(`${track} is not a track: it has no ${TRACK_FILE}`);
	process.exit(2);
}
// (a track an editor has open: that one brought to the front, before a page is built for another)
if (!building && isTrack(track) && (await opened.isOpen(track, { front: true }))) {
	console.error(`${track} is open in the editor already: its window is brought to the front`);
	process.exit(1);
}
const mine = holdOwn(ownDir(isTrack(track) ? track : root), building);
if (mine.held) {
	console.error(heldBy(track ?? "the track", mine.held));
	process.exit(1);
}
// (its folder is for this run alone: taken out as it ends, as far as Chromium has let go of it)
process.on("exit", () => {
	try {
		rmSync(mine.folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
	} catch {
		// (what is left is used again, or taken out, by the next run)
	}
	mine.release();
});

const page = join(mine.folder, "page");
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** The page built: its exit code and what it said. */
function buildPage() {
	const vite = join(dirname(require.resolve("vite/package.json")), "bin", "vite.js");
	const p = spawn(process.execPath, [vite, "build", "--outDir", page, "--emptyOutDir", "--logLevel", "warn"], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
	let said = "";
	for (const out of [p.stdout, p.stderr]) {
		out.setEncoding("utf8");
		out.on("data", (d) => {
			said += d;
		});
	}
	return new Promise((r) => {
		p.on("error", (e) => r({ code: 1, said: e.message }));
		p.on("close", (code) => r({ code: code ?? 1, said }));
	});
}

// (one page at a time: Vite builds this folder's only once at once, and takes seconds; those waiting take turns, and wait for a build of dist/ too)
const turns = join(ownDir(root), "page");
let turn = hold(turns);
while (turn.held) {
	await pause(200);
	turn = hold(turns);
}
const done = () => turn.release();
process.on("exit", done);
let built = await buildPage();
for (let n = 0; built.code !== 0 && built.said.includes("Found another Vite build process") && n < 240; n++) {
	await pause(500);
	built = await buildPage();
}
done();
process.off("exit", done);
if (built.said.trim()) console.error(built.said.trim());
if (built.code !== 0) process.exit(built.code);

const electron = require("electron"); // (in Node: the path of Electron's program)
const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
const child = spawn(electron, [join(here, "main.mjs"), ...args], { stdio: "inherit", env: { ...env, TOP_RACE_OWN: mine.folder } });
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
