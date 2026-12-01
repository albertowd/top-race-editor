// A track open in one editor at a time: the app that has it open listens on a name of the track's own (a named pipe; a socket elsewhere), which the system gives to
// one process and takes back when it ends, however it ends: nothing is left behind to say a track is open when it is not. Another app that asks for the track
// learns it is taken, and may ask the one that has it to come to the front.
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const WINDOWS = process.platform === "win32";
/** what is said to the app that has a track, to bring its window to the front */
const FRONT = "front";
/** ms an app that has a track may take to answer */
const ANSWER = 1500;

/** A track's folder as one compared with another: whole, its links followed, its case as Windows takes it. */
function trackId(folder) {
	let full = path.resolve(folder);
	try {
		full = fs.realpathSync.native(full);
	} catch {
		// (no such folder: as it is written)
	}
	full = full.split(path.sep).join("/").replace(/\/+$/, "");
	return WINDOWS ? full.toLowerCase() : full;
}

/** The name a track is taken by. */
function address(folder) {
	const name = `top-race-editor-${crypto.createHash("sha256").update(trackId(folder)).digest("hex").slice(0, 24)}`;
	if (WINDOWS) return `\\\\.\\pipe\\${name}`;
	if (process.platform === "linux") return `\0${name}`;
	return path.join(os.tmpdir(), `${name}.sock`);
}

/** Whether an app has a track open; front: its window asked to the front. */
function isOpen(folder, { front = false } = {}) {
	return new Promise((resolve) => {
		const s = net.connect(address(folder));
		const end = (open) => {
			clearTimeout(late);
			s.destroy();
			resolve(open);
		};
		// (connected, and no answer to what was said: it has it all the same)
		const late = setTimeout(() => end(true), ANSWER);
		s.on("error", (e) => end(e.code === "EBUSY" || e.code === "EACCES" || e.code === "EPERM"));
		s.on("connect", () => (front ? s.end(FRONT, () => end(true)) : end(true)));
	});
}

/** A track taken by this app (front: called when another asks for its window); null where another app, or this one, has it. */
async function take(folder, front = () => {}) {
	const name = address(folder);
	for (let tries = 0; tries < 3; tries++) {
		const server = net.createServer((s) => {
			s.on("error", () => {});
			s.on("data", (d) => {
				if (d.toString().startsWith(FRONT)) front();
			});
		});
		const error = await new Promise((r) => {
			server.once("error", r);
			server.listen(name, () => r(null));
		});
		if (!error) {
			server.on("error", () => {});
			return { id: trackId(folder), release: () => new Promise((r) => server.close(() => r())) };
		}
		if (error.code !== "EADDRINUSE" && error.code !== "EACCES") throw error;
		if (await isOpen(folder)) return null;
		// (a socket's file left by a process gone; or let go of this moment)
		if (!WINDOWS && process.platform !== "linux") fs.rmSync(name, { force: true });
	}
	return null;
}

module.exports = { isOpen, take, trackId };
