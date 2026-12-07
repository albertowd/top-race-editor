// A layout's TV cameras read from an AC cameras.ini (the set a track gave in source/track before the editor kept its cameras): each section a camera, standing
// where it does, its height over the ground under it, its stretch starting at the fast line's point where its IN_POINT is on the AI line (made from that fast
// line); the AI line's start is no cut of its own: a camera that films over it (its last section and its first, the same place) is one camera.

import type { RacingLine, TvCamera } from "../domain/types";
import { along } from "../editing/lines";

/** The sections of a cameras.ini: each one's keys and values. */
export function iniSections(text: string): Record<string, string>[] {
	const out: Record<string, string>[] = [];
	let cur: Record<string, string> | null = null;
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.replace(/;.*$/, "").trim();
		const head = /^\[(.+)\]$/.exec(line);
		if (head) {
			cur = /^CAMERA_\d+$/.test(head[1] as string) ? {} : null;
			if (cur) out.push(cur);
		} else if (cur && line.includes("=")) {
			const k = line.indexOf("=");
			cur[line.slice(0, k).trim()] = line.slice(k + 1).trim();
		}
	}
	return out;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r1 = (v: number) => Math.round(v * 10) / 10;

/** What the cameras are read on: the fast line, the AI line made from it (points x, y, z; how far along each), the ground's height (NaN off it). */
export interface ImportGround {
	fast: RacingLine;
	points: Float32Array;
	along: Float32Array;
	y: (x: number, z: number) => number;
}

/** A cameras.ini's cameras; keep: names of those to keep where they are when the cameras are placed again (those on roofs and stands, say). */
export function camerasFromIni(text: string, g: ImportGround, keep: ReadonlySet<string> = new Set()): TvCamera[] {
	const n = g.along.length;
	if (n < 2) return [];
	const last = (n - 1) * 3;
	const total =
		(g.along[n - 1] as number) + Math.hypot((g.points[0] as number) - (g.points[last] as number), (g.points[2] as number) - (g.points[last + 2] as number));
	const pointAt = (frac: number): [number, number] => {
		const s = frac * total;
		let k = 0;
		while (k < n - 1 && (g.along[k + 1] as number) <= s) k++;
		return [g.points[k * 3] as number, g.points[k * 3 + 2] as number];
	};
	const cams = iniSections(text).flatMap((c): TvCamera[] => {
		const pos = (c.POSITION ?? "").split(",").map(Number);
		if (pos.length !== 3 || pos.some((v) => !Number.isFinite(v))) return [];
		const [x, y, z] = pos as [number, number, number];
		const ground = g.y(x, z);
		const [ax, az] = pointAt(Number(c.IN_POINT ?? 0));
		const cam: TvCamera = { x: r3(x), z: r3(z), height: r3(y - (Number.isNaN(ground) ? 0 : ground)), from: r1(along(g.fast, ax, az).s) };
		if (c.NAME) cam.name = c.NAME;
		if (cam.name && keep.has(cam.name)) cam.locked = true;
		return [{ ...(cam.name ? { name: cam.name } : {}), ...cam }];
	});
	// (the last section and the first the same camera: one, from the last one's start round)
	const a = cams[0];
	const b = cams.at(-1);
	if (cams.length > 1 && a && b && a.x === b.x && a.z === b.z && a.height === b.height && a.name === b.name) cams.shift();
	return cams;
}
