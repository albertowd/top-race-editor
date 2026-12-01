// @vitest-environment node
// What a build, or an editor open on a track, keeps apart from the others running beside it (desktop/instances.cjs): all its own in its track's build folder, held
// while it runs; where the keys and the tracks opened before are; the names it writes files under first.
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error (the desktop app's plain JavaScript: no types of its own)
import instances from "../desktop/instances.cjs";

const { aside, cacheDir, firstTrack, hold, holdFree, holdOwn, home, isTrack, ownDir } = instances;

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "instances-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A track's folder (its track file there). */
function track(name: string): string {
	const t = join(dir, name);
	mkdirSync(join(t, "tools", "reference"), { recursive: true });
	writeFileSync(join(t, "tools", "reference", "track.json"), "{}");
	return t;
}

describe("where an app's own is", () => {
	it("is its track's build folder", () => {
		expect(ownDir("/t/velopark")).toBe(join("/t/velopark", "build", "editor"));
		expect(cacheDir("/t/velopark")).toBe(join("/t/velopark", "build", "editor", "cache"));
	});
	it("is never the user's, but the installed app's keys and tracks opened before", () => {
		expect(home("/editor", false, { APPDATA: "/user" })).toBe(ownDir("/editor"));
		expect(home("/editor", true, { APPDATA: "/user", XDG_CONFIG_HOME: "/user" })).toBe(join("/user", "top-race-editor"));
		expect(home("/editor", true, { APPDATA: "/user", TOP_RACE_KEYS: join(dir, "keys.json") })).toBe(dir);
	});
	it("is of the track named, else the one opened last that is still there and that no other editor has open", async () => {
		const [a, b] = [track("a"), track("b")];
		const nowhere = join(dir, "nothing", "editor");
		const none = async () => false;
		expect(isTrack(a)).toBe(true);
		expect(isTrack(dir)).toBe(false);
		expect(await firstTrack(["--project", b], nowhere, dir, none)).toBe(resolve(b));
		expect(await firstTrack([`--project=${b}`], nowhere, dir, none)).toBe(resolve(b));
		expect(await firstTrack([], nowhere, dir, none)).toBeNull();
		writeFileSync(join(dir, "recent.json"), JSON.stringify([join(dir, "gone"), a, b]));
		expect(await firstTrack([], nowhere, dir, none)).toBe(a);
		expect(await firstTrack([], nowhere, dir, async (t: string) => t === a)).toBe(b);
		expect(await firstTrack([], nowhere, dir, async () => true)).toBeNull();
	});
});

describe("a folder held", () => {
	const living = (pid: number) => pid === 1 || pid === 2;
	it("is one process's until it lets it go", () => {
		const f = join(dir, "builds", "velopark");
		const first = hold(f, { pid: 1, living });
		expect(hold(f, { pid: 2, living }).held).toMatchObject({ pid: 1 });
		// (another project's is no one's yet)
		expect(hold(join(dir, "builds", "taruma"), { pid: 2, living }).held).toBeUndefined();
		first.release();
		expect(hold(f, { pid: 2, living }).held).toBeUndefined();
	});
	it("is taken over from a process gone, or a lock left half written", () => {
		const f = join(dir, "velopark");
		hold(f, { pid: 99, living });
		expect(hold(f, { pid: 1, living }).held).toBeUndefined();
		writeFileSync(`${f}.lock`, "{");
		expect(hold(f, { pid: 2, living }).held).toEqual({});
		utimesSync(`${f}.lock`, new Date(0), new Date(0));
		expect(hold(f, { pid: 2, living }).held).toBeUndefined();
	});
	it("is the next one free, for an app that may run beside another", () => {
		const [a, b] = [holdFree(dir, "editor", { pid: 1, living }), holdFree(dir, "editor", { pid: 2, living })];
		expect([a.folder, b.folder]).toEqual([join(dir, "editor"), join(dir, "editor-2")]);
		a.release();
		expect(holdFree(dir, "editor", { pid: 2, living }).folder).toBe(join(dir, "editor"));
		b.release();
		expect(existsSync(join(dir, "editor-2.lock"))).toBe(false);
	});
});

it("a track has one build from the command line, and as many editors as are opened", () => {
	const living = () => true;
	const own = ownDir(track("velopark"));
	const build = holdOwn(own, true, { pid: 1, living });
	expect(build).toMatchObject({ folder: join(own, "cli") });
	expect(holdOwn(own, true, { pid: 2, living }).held).toMatchObject({ pid: 1 });
	expect(holdOwn(ownDir(track("taruma")), true, { pid: 2, living }).held).toBeUndefined();
	expect([1, 2].map((pid) => holdOwn(own, false, { pid, living }).folder)).toEqual([join(own, "window"), join(own, "window-2")]);
});

it("a file is written first under a name no other writing has", () => {
	const names = [aside("a.bin"), aside("a.bin")];
	expect(new Set(names).size).toBe(2);
	for (const n of names) expect(n).toMatch(new RegExp(String.raw`^a\.bin\.${process.pid}-\d+\.new$`));
});
