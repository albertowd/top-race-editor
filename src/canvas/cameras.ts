// A layout's TV cameras on the map (editing/cameras.ts): each camera a ring, a thin line from it to the middle of its stretch, its stretch a band along the fast
// line in its own colour, a tick across the line where it starts; the camera picked, a diamond there to drag along the line.

import type { Box, LayoutObjects, ObjectPick, RacingLine, Vec2 } from "../domain/types";
import { filmedLine, STRETCH, type Stretch, stretches } from "../editing/cameras";
import { wallPath } from "../editing/walls";
import { inBox } from "../geometry/samples";

/** the stretches' colours, one after the other round the lap */
export const CAMERA_COLOURS = ["#ff6b6b", "#4fc3f7", "#81c784", "#ffb74d", "#ba68c8", "#4dd0e1", "#f06292", "#dce775"] as const;
const PICKED = "#4fa3ff";

const paths = new WeakMap<RacingLine, { P: Vec2[]; s: number[]; length: number }>();

/** A line's points every half metre, how far along each is, and its length (kept while the line is the same). */
function pathOf(line: RacingLine): { P: Vec2[]; s: number[]; length: number } {
	let p = paths.get(line);
	if (!p) {
		const w = wallPath(line, 0.5);
		p = { P: w.P as Vec2[], s: w.s as number[], length: w.length };
		paths.set(line, p);
	}
	return p;
}

/** The points of a line from a to b metres along it (b past its length: round past its start). */
function between(path: { P: Vec2[]; s: number[]; length: number }, a: number, b: number): Vec2[] {
	const out: Vec2[] = [];
	const L = path.length;
	for (const lap of [0, L])
		path.s.forEach((s, k) => {
			if (s + lap >= a && s + lap <= b) out.push(path.P[k] as Vec2);
		});
	return out;
}

/** The cameras' stretches round the layout's fast line, and its points (none: no fast line, or no cameras). */
export function layoutStretches(lay: LayoutObjects | undefined): { line: RacingLine; path: ReturnType<typeof pathOf>; runs: Stretch[] } | null {
	const line = filmedLine(lay);
	const cams = lay?.cameras ?? [];
	if (!line || !cams.length) return null;
	const path = pathOf(line);
	return { line, path, runs: stretches(cams, path.length) };
}

/** The point at s metres along the path. */
function at(path: ReturnType<typeof pathOf>, s: number): Vec2 {
	const L = path.length || 1;
	const v = ((s % L) + L) % L;
	let k = path.s.findIndex((x) => x >= v);
	if (k < 0) k = path.P.length - 1;
	return path.P[k] as Vec2;
}

/** The cameras drawn in metres. */
export function drawCameras(g: CanvasRenderingContext2D, lay: LayoutObjects | undefined, picked: ObjectPick | null, b: Box, ppm: number) {
	const cams = lay?.cameras ?? [];
	if (!cams.length) return;
	const px = 1 / ppm;
	const st = layoutStretches(lay);
	const mine = (i: number) => picked?.kind === "cameras" && picked.i === i;
	st?.runs.forEach((r, k) => {
		const colour = CAMERA_COLOURS[k % CAMERA_COLOURS.length] as string;
		const pts = between(st.path, r.from, r.to);
		if (pts.length > 1) {
			g.strokeStyle = colour;
			g.globalAlpha = mine(r.i) ? 0.9 : 0.55;
			g.lineWidth = (mine(r.i) ? 9 : 6) * px;
			g.beginPath();
			g.moveTo(...(pts[0] as Vec2));
			for (const q of pts.slice(1)) g.lineTo(...q);
			g.stroke();
			g.globalAlpha = 1;
		}
		const c = cams[r.i];
		if (!c) return;
		// (a thin line from it to its stretch's middle)
		const mid = at(st.path, (r.from + r.to) / 2);
		g.strokeStyle = colour;
		g.lineWidth = px;
		g.setLineDash([4 * px, 3 * px]);
		g.beginPath();
		g.moveTo(c.x, c.z);
		g.lineTo(...mid);
		g.stroke();
		g.setLineDash([]);
		// (a tick across the line where it starts)
		const s0 = at(st.path, r.from);
		const s1 = at(st.path, r.from + 1);
		const d = Math.hypot(s1[0] - s0[0], s1[1] - s0[1]) || 1;
		const [nx, nz] = [-(s1[1] - s0[1]) / d, (s1[0] - s0[0]) / d];
		const half = 7 * px;
		g.strokeStyle = colour;
		g.lineWidth = 3 * px;
		g.beginPath();
		g.moveTo(s0[0] - nx * half, s0[1] - nz * half);
		g.lineTo(s0[0] + nx * half, s0[1] + nz * half);
		g.stroke();
		if (mine(r.i)) {
			const r2 = 6 * px;
			g.beginPath();
			g.moveTo(s0[0], s0[1] - r2);
			g.lineTo(s0[0] + r2, s0[1]);
			g.lineTo(s0[0], s0[1] + r2);
			g.lineTo(s0[0] - r2, s0[1]);
			g.closePath();
			g.fillStyle = picked?.j === STRETCH ? PICKED : "#ffffff";
			g.fill();
		}
	});
	const colourOf = new Map(st?.runs.map((r, k) => [r.i, CAMERA_COLOURS[k % CAMERA_COLOURS.length] as string]));
	cams.forEach((c, i) => {
		if (!inBox(b, c.x, c.z, 5)) return;
		g.beginPath();
		g.arc(c.x, c.z, Math.max(1, 5 * px), 0, Math.PI * 2);
		g.fillStyle = "rgba(0,0,0,0.6)";
		g.fill();
		g.strokeStyle = mine(i) && picked?.j !== STRETCH ? PICKED : (colourOf.get(i) ?? "#ffffff");
		g.lineWidth = (mine(i) ? 3 : 2) * px;
		g.stroke();
	});
}

/** The cameras' names over them, drawn in pixels; label: how a text is put on the map. */
export function drawCameraLabels(lay: LayoutObjects | undefined, b: Box, scr: (x: number, z: number) => Vec2, label: (text: string, at: Vec2) => void) {
	(lay?.cameras ?? []).forEach((c, i) => {
		if (!inBox(b, c.x, c.z)) return;
		const [x, y] = scr(c.x, c.z);
		label(`${i + 1} ${c.name ?? ""}`.trim(), [x, y - 16]);
	});
}
