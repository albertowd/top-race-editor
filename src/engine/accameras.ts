// A layout's TV cameras (editing/cameras.ts) as Assetto Corsa's replays read them: <layout>/data/cameras.ini, one section a camera, each filming from its
// IN_POINT to its OUT_POINT, fractions of the AI line's lap (its fast_lane.ai, made from the same fast line). A stretch that runs on over the AI line's start is
// written as two sections of the same camera, its end and its start, as AC's set runs from 0 to 1. Each looks at the nearest point of its stretch (AC turns it
// to follow the car from there), its zoom between MIN_FOV and MAX_FOV: its own, or the car kept about one size (FRAME metres across) from the farthest point of
// its stretch to the nearest.

import type { RacingLine, TvCamera } from "../domain/types";
import { lengthOf, stretches } from "../editing/cameras";
import { pointAlong } from "../editing/lines";

/** the file, in each layout's folder of the track built */
export const camerasFileOf = (layout: string): string => `${layout}/data/cameras.ini`;

/** metres across the picture round the car a camera's automatic zoom keeps */
export const FRAME = 9;
/** metres over the road the car is looked at (its body) */
export const CAR_HEIGHT = 0.45;

type V3 = [number, number, number];

/** A field of view (degrees) that shows FRAME metres across at d metres. */
export const fovAt = (d: number): number => (2 * Math.atan(FRAME / 2 / Math.max(d, 1)) * 180) / Math.PI;

/** A camera's zoom over its stretch: its own, or kept about one size, from the farthest (the narrowest, at least 3) to the nearest (the widest, at most 70). */
export function zoomOf(cam: TvCamera, dmin: number, dmax: number): [number, number] {
	if (cam.fov) return [Math.min(...cam.fov), Math.max(...cam.fov)];
	const lo = Math.max(3, Math.min(60, fovAt(dmax)));
	return [lo, Math.max(lo + 1, Math.min(70, fovAt(dmin)))];
}

const unit = (v: V3): V3 => {
	const l = Math.hypot(...v) || 1;
	return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const fl = (v: readonly number[]) => v.map((x) => x.toFixed(3)).join(", ");

/** What a layout's cameras are written on: its fast line, the AI line made from it (its points x, y, z and how far along each is), and the ground's height. */
export interface AcCameraGround {
	fast: RacingLine;
	points: Float32Array;
	along: Float32Array;
	/** the ground's height at (x, z) (NaN off it) */
	y: (x: number, z: number) => number;
}

/** The AI line's point nearest (x, z). */
function nearestPoint(points: Float32Array, x: number, z: number): number {
	let best = 0;
	let bd = Infinity;
	for (let k = 0; k < points.length / 3; k++) {
		const d = ((points[k * 3] as number) - x) ** 2 + ((points[k * 3 + 2] as number) - z) ** 2;
		if (d < bd) {
			bd = d;
			best = k;
		}
	}
	return best;
}

/** A camera's shot of its stretch: the camera, where it stands (AC's axes), the AI line's points it films (k), its stretch's fractions of the lap, the way it
 * looks (at the nearest of them) and its zoom (degrees, narrowest and widest). */
export interface CameraShot {
	cam: TvCamera;
	at: V3;
	ks: number[];
	inPoint: number;
	outPoint: number;
	forward: V3;
	up: V3;
	fov: [number, number];
}

/** A camera's shot of the AI points ks, from at. */
function shotOf(cam: TvCamera, at: V3, ks: number[], g: AcCameraGround, inPoint: number, outPoint: number): CameraShot {
	const pt = (k: number): V3 => [g.points[k * 3] as number, (g.points[k * 3 + 1] as number) + CAR_HEIGHT, g.points[k * 3 + 2] as number];
	// (how far: to the line itself, as the zoom was always reckoned)
	const ds = ks.map((k) => Math.hypot((g.points[k * 3] as number) - at[0], (g.points[k * 3 + 1] as number) - at[1], (g.points[k * 3 + 2] as number) - at[2]));
	const near = ks[ds.indexOf(Math.min(...ds))] ?? 0;
	const forward = unit(pt(near).map((v, i) => v - (at[i] as number)) as V3);
	const right = unit(cross(forward, [0, 1, 0]));
	return { cam, at, ks, inPoint, outPoint, forward, up: cross(right, forward), fov: zoomOf(cam, Math.min(...ds), Math.max(...ds)) };
}

/** One camera's section of AC's cameras.ini. */
function section(n: number, s: CameraShot): string {
	const [lo, hi] = s.fov;
	return [
		`[CAMERA_${n}]`,
		`NAME=${s.cam.name ?? `Camera ${n + 1}`}`,
		`POSITION=${fl(s.at)}`,
		`FORWARD=${fl(s.forward)}`,
		`UP=${fl(s.up)}`,
		`MIN_FOV=${lo.toFixed(1)}`,
		`MAX_FOV=${hi.toFixed(1)}`,
		`IN_POINT=${s.inPoint.toFixed(4)}`,
		`OUT_POINT=${s.outPoint.toFixed(4)}`,
		"SHADOW_SPLIT0=50",
		"SHADOW_SPLIT1=200",
		"SHADOW_SPLIT2=600",
		"NEAR_PLANE=0.3",
		"FAR_PLANE=3000",
		"MIN_EXPOSURE=0",
		"MAX_EXPOSURE=10000",
		"DOF_FACTOR=10",
		"DOF_RANGE=10000",
		"DOF_FOCUS=0",
		"DOF_MANUAL=0",
		"SPLINE=",
		"SPLINE_ROTATION=0",
		"FOV_GAMMA=0",
		"SPLINE_ANIMATION_LENGTH=0",
		"IS_FIXED=0",
		"",
	].join("\n");
}

/** A layout's cameras' shots in the order of the lap, from its AI line's start (0) to its end (1): a stretch over its start, two shots of the same camera. */
export function cameraShots(cams: readonly TvCamera[], g: AcCameraGround): CameraShot[] {
	const n = g.along.length;
	if (!cams.length || n < 2) return [];
	const lastGap = Math.hypot((g.points[0] as number) - (g.points[(n - 1) * 3] as number), (g.points[2] as number) - (g.points[(n - 1) * 3 + 2] as number));
	const total = (g.along[n - 1] as number) + lastGap;
	const fracOf = (k: number) => (g.along[k] as number) / total;
	const L = lengthOf(g.fast);
	// (each stretch's start as the AI line's point nearest the fast line's there, a fraction of its lap)
	const runs = stretches(cams, L).map((r) => {
		const [x, z] = pointAlong(g.fast, r.from).p;
		const [x2, z2] = pointAlong(g.fast, r.to).p;
		return { i: r.i, a: nearestPoint(g.points, x, z), b: nearestPoint(g.points, x2, z2), whole: r.to - r.from >= L - 1e-6 };
	});
	const parts: { i: number; a: number; b: number; inPoint: number; outPoint: number }[] = [];
	for (const r of runs) {
		if (!r.whole && r.a === r.b) continue;
		const inPoint = fracOf(r.a);
		const outPoint = r.whole ? inPoint : fracOf(r.b);
		if (r.whole && runs.length === 1) parts.push({ i: r.i, a: 0, b: n, inPoint: 0, outPoint: 1 });
		else if (outPoint > inPoint) parts.push({ i: r.i, a: r.a, b: r.b, inPoint, outPoint });
		else {
			// (over the AI line's start: its end of the lap, then its start)
			parts.push({ i: r.i, a: r.a, b: n, inPoint, outPoint: 1 });
			if (r.b > 0) parts.push({ i: r.i, a: 0, b: r.b, inPoint: 0, outPoint });
		}
	}
	parts.sort((p, q) => p.inPoint - q.inPoint);
	if (!parts.length) return [];
	// (the set runs from 0 to 1 whole: the first from 0, each to the next one's start)
	(parts[0] as (typeof parts)[number]).inPoint = 0;
	parts.forEach((p, k) => {
		const next = parts[k + 1];
		p.outPoint = next ? next.inPoint : 1;
	});
	return parts.map((p) => {
		const cam = cams[p.i] as TvCamera;
		const ground = g.y(cam.x, cam.z);
		const near = nearestPoint(g.points, cam.x, cam.z);
		const base = Number.isNaN(ground) ? (g.points[near * 3 + 1] as number) : ground;
		const ks: number[] = [];
		for (let j = p.a; j < Math.max(p.b, p.a + 1); j++) ks.push(j % n);
		return shotOf(cam, [cam.x, base + cam.height, cam.z], ks, g, p.inPoint, p.outPoint);
	});
}

/** A layout's cameras as AC's cameras.ini (none: null). */
export function acCamerasText(cams: readonly TvCamera[], g: AcCameraGround): string | null {
	const shots = cameraShots(cams, g);
	if (!shots.length) return null;
	return `[HEADER]\nVERSION=3\nCAMERA_COUNT=${shots.length}\nSET_NAME=TV\n\n${shots.map((s, k) => section(k, s)).join("\n")}`;
}
