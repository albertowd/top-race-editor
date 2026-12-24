// The editor as a desktop app (Electron): its page served by the app itself, the engine in a window of its own that is never shown (the engine window: the
// engine's TypeScript, with the computer open to it), the track opened last opened again. Opening another track (the track menu) is the engine window's: it
// keeps the track open, and the page loads again on it.
//
//   npm run desktop [-- --project <folder>]   the page built, then the app (desktop/launch.mjs); that track, else the
//                                             one opened last, else the new-track wizard
//
//   npm run package                           the app packaged (release/: an installer and a zip)
//
//   npm run build-track -- --project <folder> [...]
//                                             a saved track built for the games with no window shown, its log
//                                             printed (desktop/buildcli.mjs: its options); for a CI tool
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, Menu, MessageChannelMain, net, protocol, shell } from "electron";
import { buildArgs, engineCaller, runBuild, USAGE, UsageError } from "./buildcli.mjs";
import control from "./control.cjs";
import instances from "./instances.cjs";
import opened from "./opened.cjs";

const { firstTrack, heldBy, holdOwn, home, isTrack, namedTrack, ownDir, TRACK_FILE } = instances;

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
/** this app's own folder, held for it by what started it (launch.mjs), with the page built for it */
const OWN = process.env.TOP_RACE_OWN ? resolve(process.env.TOP_RACE_OWN) : null;
/** the built page: beside the app when packaged, else its own, else this folder's */
const DIST = app.isPackaged ? join(process.resourcesPath, "dist") : OWN ? join(OWN, "page") : join(ROOT, "dist");
const BACKGROUND = "#1c1c1e";
/** the app's own pages (the built page), served by the app itself */
const APP = "app://top-race";
/** where the wizard's keys and the tracks opened before are kept */
const HOME = home(ROOT, app.isPackaged);

let quitting = false;

const slashes = (p) => p.split(sep).join("/");

/** The arguments given the app (after main.mjs, or the packaged app's own). */
function givenArgs() {
	return app.isPackaged ? process.argv.slice(1) : process.argv.slice(process.argv.findIndex((a) => a.endsWith("main.mjs")) + 1);
}

/** Built from the command line (--build): no window but the engine's. */
const BUILD = givenArgs().includes("--build");

function menu() {
	const mac = process.platform === "darwin";
	// (no Edit menu but on the Mac, where text fields need it: its Ctrl+Z would take the editor's undo)
	return Menu.buildFromTemplate([
		...(mac ? [{ role: "appMenu" }, { role: "editMenu" }] : []),
		{
			label: "View",
			submenu: [
				{ role: "reload" },
				{ role: "toggleDevTools" },
				{ type: "separator" },
				{ role: "resetZoom" },
				{ role: "zoomIn" },
				{ role: "zoomOut" },
				{ type: "separator" },
				{ role: "togglefullscreen" },
			],
		},
		{ role: "windowMenu" },
	]);
}

// (the app's own pages served by it, isolated so the engine window's workers may share memory)
protocol.registerSchemesAsPrivileged([
	{
		scheme: "app",
		privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
	},
]);

// (what the app's pages may load: their own files, their WebAssembly compiled (the triangulator, the merge's), their workers, pictures from data and blobs (the
// map's tiles), inline style attributes (React's); nothing from elsewhere: the providers a new track is made from are asked from Node)
const CSP = [
	"default-src 'self'",
	"script-src 'self' 'wasm-unsafe-eval'",
	"worker-src 'self' blob:",
	"img-src 'self' data: blob:",
	"style-src 'self' 'unsafe-inline'",
	"font-src 'self' data:",
	"connect-src 'self' data: blob:",
	"object-src 'none'",
	"base-uri 'none'",
	"frame-ancestors 'none'",
].join("; ");

function serveApp() {
	protocol.handle("app", async (req) => {
		const path = decodeURIComponent(new URL(req.url).pathname);
		const file = normalize(join(DIST, path === "/" ? "index.html" : path));
		if (!file.startsWith(DIST + sep) || !existsSync(file)) return new Response("not found", { status: 404 });
		const res = await net.fetch(pathToFileURL(file).toString());
		const headers = new Headers(res.headers);
		headers.set("Cross-Origin-Opener-Policy", "same-origin");
		headers.set("Cross-Origin-Embedder-Policy", "require-corp");
		headers.set("Content-Security-Policy", CSP);
		return new Response(res.body, { status: res.status, headers });
	});
}

/** the editor's window */
let editorWindow = null;
/** The track open, taken by this app: its folder, the way to let it go. */
let openTrack = null;

/** The editor's window brought to the front (another app was asked for the track it has open). */
function toFront() {
	if (!editorWindow || editorWindow.isDestroyed()) return;
	if (editorWindow.isMinimized()) editorWindow.restore();
	// (Windows lets a program in the back only flash, unless its window is on top a moment)
	editorWindow.setAlwaysOnTop(true);
	editorWindow.show();
	editorWindow.focus();
	editorWindow.setAlwaysOnTop(false);
}

/** A track taken by this app, the one it had let go of: whether it was (not where another editor has it open; front: that one's window brought to the front). */
async function takeTrack(folder, front = true) {
	if (openTrack && opened.trackId(folder) === openTrack.id) return true;
	const taken = await opened.take(folder, toFront);
	if (!taken) {
		if (front) await opened.isOpen(folder, { front: true });
		return false;
	}
	void openTrack?.release();
	openTrack = { ...taken, folder };
	return true;
}
// (asked by the engine window alone: the track menu's and the wizard's tracks are opened there)
const engineAsks = (e) => e.sender === engineWindow?.webContents;
ipcMain.handle("take-track", (e, folder) => engineAsks(e) && takeTrack(String(folder)));
ipcMain.handle("open-elsewhere", async (e, folder) => engineAsks(e) && opened.trackId(String(folder)) !== openTrack?.id && opened.isOpen(String(folder)));

let engineWindow = null;
let engineLoaded = null;

/** The engine window: never shown; the engine's TypeScript, Node's files and the computer open to it; the track open handed to it. Made again if it goes, on
 * the track open. */
function startEngineWindow(project) {
	engineWindow = new BrowserWindow({
		show: false,
		webPreferences: {
			preload: join(HERE, "engine-preload.cjs"),
			nodeIntegration: true,
			nodeIntegrationInWorker: true,
			contextIsolation: false,
			sandbox: false,
			backgroundThrottling: false,
			additionalArguments: [
				`--top-race-home=${slashes(HOME)}`,
				`--top-race-documents=${slashes(app.getPath("documents"))}`,
				...(project ? [`--top-race-project=${slashes(project)}`] : []),
			],
		},
	});
	engineWindow.webContents.on("render-process-gone", (_e, d) => {
		// (a build from the command line: failed, not begun again)
		if (BUILD) {
			console.error(`the engine window is gone (${d.reason}): the build failed`);
			app.exit(1);
			return;
		}
		console.log(`[engine window] gone (${d.reason}): opened again`);
		if (!quitting) {
			engineWindow.destroy();
			startEngineWindow(openTrack?.folder ?? project);
			for (const w of BrowserWindow.getAllWindows()) if (w !== engineWindow) void connectEngine(w);
		}
	});
	engineWindow.webContents.on("console-message", (e) => {
		if (e.level === "warning" || e.level === "error") console.log(`[engine window] ${e.message}`);
	});
	engineLoaded = engineWindow.loadURL(`${APP}/engine.html`).catch((e) => console.log(`[engine window] ${e.message}`));
}

/** A port between a window and the engine window. */
async function connectEngine(win) {
	await engineLoaded;
	if (win.isDestroyed() || !engineWindow || engineWindow.isDestroyed()) return;
	const { port1, port2 } = new MessageChannelMain();
	engineWindow.webContents.postMessage("engine-port", null, [port1]);
	win.webContents.postMessage("engine-port", null, [port2]);
}

/** A saved track built from the command line: the engine window alone, on the track given; the build begun on it as the Build dialog begins it, its log
 * printed; the app's exit code the build's. */
async function buildFromCli() {
	let asked;
	try {
		asked = buildArgs(givenArgs());
	} catch (e) {
		if (!(e instanceof UsageError)) throw e;
		console.error(`${e.message}\n${USAGE}`);
		app.exit(2);
		return;
	}
	const project = resolve(asked.project);
	if (!isTrack(project)) {
		console.error(`${project} is not a track: it has no ${TRACK_FILE}`);
		app.exit(2);
		return;
	}
	serveApp();
	if (!existsSync(join(DIST, "engine.html"))) {
		console.error(`there is no ${join(DIST, "engine.html")}: run npm run build-track (it builds it)`);
		app.exit(2);
		return;
	}
	startEngineWindow(project);
	await engineLoaded;
	const { port1, port2 } = new MessageChannelMain();
	engineWindow.webContents.postMessage("engine-port", null, [port1]);
	let stop = false;
	for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => (stop = true));
	console.log(`building ${project} for ${asked.body.games.join(", ")}`);
	const code = await runBuild(engineCaller(port2), slashes(project), asked.body, (l) => console.log(l), {
		stop: () => stop,
	}).catch((e) => {
		console.error(`the build failed: ${e instanceof Error ? e.message : String(e)}`);
		return 1;
	});
	app.exit(code);
}

async function start() {
	if (BUILD) return buildFromCli();
	serveApp();
	Menu.setApplicationMenu(menu());
	if (!existsSync(join(DIST, "index.html"))) {
		dialog.showErrorBox("The page is not built", `There is no ${join(DIST, "index.html")}: run npm run desktop (it builds it).`);
		app.quit();
		return;
	}
	const project = await firstTrack(givenArgs(), HOME, opened.isOpen);
	if (project && !(await takeTrack(project))) {
		console.error(`${project} is open in the editor already: its window is brought to the front`);
		app.exit(1);
		return;
	}
	startEngineWindow(project);
	const win = new BrowserWindow({
		width: 1440,
		height: 900,
		minWidth: 900,
		minHeight: 600,
		title: "Top Race editor",
		backgroundColor: BACKGROUND,
		// (run from the source, Electron's own program has Electron's icon: the app's given the window, for the taskbar; packaged, the program has it)
		...(app.isPackaged ? {} : { icon: join(HERE, "resources", "icon.ico") }),
		show: false,
		webPreferences: {
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true,
			preload: join(HERE, "preload.cjs"),
		},
	});
	editorWindow = win;
	win.once("ready-to-show", () => win.show());
	// (driven from outside (desktop/control.cjs): the page told who drives it, and the window kept open until the driver lets go or its time runs out)
	const driven = control.hold((by) => {
		if (!win.isDestroyed()) win.webContents.send("controlled", by);
	});
	ipcMain.on("control", (e, data) => {
		const message = e.sender === win.webContents && control.asked(data);
		if (message) driven.ask(message);
	});
	// (one note at a time, however often closing is tried)
	let noting = false;
	win.on("close", (e) => {
		if (driven.by === null || quitting) return;
		e.preventDefault();
		if (noting) return;
		noting = true;
		void dialog
			.showMessageBox(win, {
				type: "info",
				buttons: ["Keep it open"],
				title: "Driven from elsewhere",
				message: "This window is being driven from elsewhere.",
				detail: `${driven.by} is using it. Closing it now would stop that half way: it can be closed once it is done.`,
			})
			.finally(() => {
				noting = false;
			});
	});
	// (closing the editor's window ends the app, its engine window too)
	win.on("closed", () => {
		driven.end();
		app.quit();
	});
	// (the page holds the window while it has changes not saved (beforeunload): Electron asks no one, so asked here: saved first (the page saves, then closes
	// itself), lost, or kept open)
	win.webContents.on("will-prevent-unload", (e) => {
		const choice = dialog.showMessageBoxSync(win, {
			type: "question",
			buttons: ["Save and close", "Close without saving", "Cancel"],
			defaultId: 0,
			cancelId: 2,
			title: "Changes not saved",
			message: "There are changes not saved.",
			detail: "Save them and close, close and lose them, or cancel closing?",
		});
		if (choice === 0) win.webContents.send("save-and-close");
		else if (choice === 1) e.preventDefault();
	});
	// (each time one of its pages loads, a port of its own to the engine window)
	win.webContents.on("did-finish-load", () => {
		if (win.webContents.getURL().startsWith(APP)) void connectEngine(win);
		// (a page loaded again while driven: told so again)
		if (driven.by !== null) win.webContents.send("controlled", driven.by);
	});
	// (the app's pages in the window; any other address in the browser)
	win.webContents.setWindowOpenHandler(({ url }) => {
		if (url.startsWith(`${APP}/`)) return { action: "allow" };
		void shell.openExternal(url);
		return { action: "deny" };
	});
	win.webContents.on("will-navigate", (e, url) => {
		if (url.startsWith(`${APP}/`)) return;
		e.preventDefault();
		void shell.openExternal(url);
	});
	// (no track yet: the new-track wizard)
	await win.loadURL(`${APP}/${project ? "index.html" : "wizard.html"}`);
}

// (to drive it from outside, as its tests do: Chromium's debugging port)
if (process.env.TOP_RACE_DEBUG_PORT) app.commandLine.appendSwitch("remote-debugging-port", process.env.TOP_RACE_DEBUG_PORT);

/** This app's own folder: the one it was started with; else one held in its track's build folder; else (no track, or its folder not to be written) a passing
 * one, taken out when it quits as far as Chromium lets go of it. Its Chromium data is there: nothing is kept in the user's. */
async function ownFolder() {
	if (OWN) return OWN;
	const track = BUILD ? namedTrack(givenArgs()) : await firstTrack(givenArgs(), HOME, opened.isOpen);
	if (isTrack(track)) {
		try {
			const mine = holdOwn(ownDir(track), BUILD);
			if (mine.held) {
				console.error(heldBy(track, mine.held));
				return null;
			}
			process.on("exit", () => mine.release());
			return mine.folder;
		} catch (e) {
			console.log(`${ownDir(track)} cannot be written (${e.message}): a passing folder instead`);
		}
	}
	const passing = mkdtempSync(join(tmpdir(), "top-race-editor-"));
	process.on("exit", () => {
		try {
			rmSync(passing, { recursive: true, force: true, maxRetries: 3 });
		} catch {
			// (what Chromium still holds stays in the temp folder)
		}
	});
	return passing;
}

// (as many apps at a time as are opened, each with its own Chromium data)
const own = await ownFolder();
if (own === null) app.exit(1);
else app.setPath("userData", join(own, "chromium"));
if (own !== null) app.whenReady().then(start);
app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => {
	quitting = true;
});
