// @vitest-environment node
// A track open in one editor at a time (desktop/opened.cjs): taken by one app, asked for by another, let go of however the app ends.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error (the desktop app's plain JavaScript: no types of its own)
import opened from "../desktop/opened.cjs";

const { isOpen, take } = opened;

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "opened-"));
	for (const t of ["velopark", "taruma"]) mkdirSync(join(dir, t));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("a track open", () => {
	it("is one app's until it lets it go, however its folder is written", async () => {
		const velopark = join(dir, "velopark");
		expect(await isOpen(velopark)).toBe(false);
		const mine = await take(velopark);
		expect(await isOpen(velopark)).toBe(true);
		expect(await take(velopark)).toBeNull();
		expect(await take(`${velopark}/`)).toBeNull();
		expect(await take(join(dir, "taruma", "..", "velopark"))).toBeNull();
		if (process.platform === "win32") expect(await take(velopark.toUpperCase())).toBeNull();
		// (another track is no one's)
		const other = await take(join(dir, "taruma"));
		expect(other).not.toBeNull();
		await mine.release();
		expect(await isOpen(velopark)).toBe(false);
		const again = await take(velopark);
		expect(again).not.toBeNull();
		await Promise.all([again.release(), other.release()]);
	});

	it("has its window asked to the front, only when asked to", async () => {
		let asked = 0;
		const velopark = join(dir, "velopark");
		const mine = await take(velopark, () => asked++);
		expect(await isOpen(velopark)).toBe(true);
		expect(await take(velopark)).toBeNull();
		expect(asked).toBe(0);
		expect(await isOpen(velopark, { front: true })).toBe(true);
		for (let i = 0; i < 50 && !asked; i++) await new Promise((r) => setTimeout(r, 20));
		expect(asked).toBe(1);
		await mine.release();
	});

	it("is let go of by an app killed", async () => {
		const velopark = join(dir, "velopark");
		const script = `require(${JSON.stringify(resolve("desktop/opened.cjs"))}).take(${JSON.stringify(velopark)}).then(() => console.log("taken"))`;
		const app = spawn(process.execPath, ["-e", script], { stdio: ["ignore", "pipe", "inherit"] });
		await new Promise((r) => app.stdout.once("data", r));
		expect(await take(velopark)).toBeNull();
		const gone = new Promise((r) => app.once("exit", r));
		app.kill("SIGKILL");
		await gone;
		const mine = await take(velopark);
		expect(mine).not.toBeNull();
		await mine.release();
	});
});
