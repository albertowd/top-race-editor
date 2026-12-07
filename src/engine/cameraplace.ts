// A layout's TV cameras placed (editing/cameras.ts), from its AC build: what stands round the track (its models_<layout>.ini's kn5s) to cast rays at, and its
// lap (its fast_lane.ai, made from its fast line). Cameras are tried round the lap off the roads, on either side, 3 or 6 m up, where there is room round them
// and sky over them; beside the grid's front; on the grandstands' top steps; and where the layout's cameras kept where they are stand. Each is tried against
// every point of the lap it sees whole (a car's body, its sides and a driver's head, nothing of the track in the way but glass, wire and cones): how far, from
// in front or behind, from how high. The lap is then cut between them so each corner and straight goes to the camera that sees it best, with few cuts (a
// Viterbi path, a cut costing SWITCH), none shorter than MIN_RUN; each named after the corners it shows.

import type { LayoutObjects, TvCamera } from "../domain/types";
import { along as alongLine } from "../editing/lines";
import { readAiFile } from "./acai";
import { Bvh } from "./bvh";
import type { Kn5 } from "./kn5tree";
import { concat, meshes, triangles } from "./mesh";
import type { HostFiles } from "./placehost";
import { Surface } from "./surface";
import { trackScene } from "./trackrender";

type V3 = [number, number, number];

/** metres between the lap's samples; farthest a camera follows a car */
const STEP = 2;
const MAX_DIST = 110;
/** heights over the road a car is seen at (its body, a driver's head), half its width */
const CAR = [0.45, 1] as const;
const CAR_SIDE = 0.7;
/** a cut's cost, in one lap sample's; fewest samples a camera keeps */
const SWITCH = 4;
const MIN_RUN = 12;
/** metres between the places cameras are tried along the lap; how far out from it; how high over the ground */
const STATIONS = 12;
const SIDES = [6, 10, 15, 22];
const HEIGHTS = [3, 6];
/** what is seen through (in a mesh's or its material's name), and the cones' material */
const SEE_THROUGH = /wire|glass|window|mesh_panel/i;
const CONES = "ConeOrange";
/** a camera kept where it is: preferred for the lap this near it; a camera beside the grid, for the grid; a grandstand's, near it */
const KEPT_REACH = 45;
const KEPT_BONUS = 1;
const GRID_BONUS = 0.9;
const STAND_BONUS = 0.5;
const STAND_REACH = 50;
/** a grandstand's top step: seated eyes over it */
const STAND_EYE = 1.2;
/** the cameras kept and the stands' watch from afar: their distance counts less */
const LONG_LENS = 60;

type Kind = "lap" | "grid" | "stand" | "kept";
interface Cam {
	name: string;
	pos: V3;
	kind: Kind;
	/** the camera kept (its place in the layout's list) */
	kept?: number;
	bonus?: [boolean[], number];
}

const sub = (a: readonly number[], b: readonly number[]): V3 => [
	(a[0] as number) - (b[0] as number),
	(a[1] as number) - (b[1] as number),
	(a[2] as number) - (b[2] as number),
];
const len = (v: readonly number[]) => Math.hypot(...v);
const unit = (v: V3): V3 => {
	const l = len(v) || 1e-9;
	return [v[0] / l, v[1] / l, v[2] / l];
};

/** What stands round a layout to cast rays at: everything seen (but glass, wire, cones and near copies of far things), the ground, the roads, the stands' tops. */
class Scene {
	readonly occ: Bvh;
	readonly ground: Surface;
	readonly roads: Surface;
	readonly standTops: V3[] = [];

	constructor(models: Kn5[]) {
		const occ: Float64Array[] = [];
		const ground: Float64Array[] = [];
		const roads: Float64Array[] = [];
		for (const k of models)
			for (const [n, m] of meshes(k)) {
				const T = triangles(n, m);
				if (!T.length) continue;
				const mat = k.materials[n.material];
				if (/^\d/.test(n.name) && !n.name.startsWith("1WALL")) {
					ground.push(T);
					if (/^(1ROAD|1KERB)/.test(n.name) && !/^1ROAD_(PADDOCK|PATH)/.test(n.name)) roads.push(T);
				}
				if (n.name.startsWith("GRANDSTAND_")) {
					let top = -Infinity;
					for (let i = 1; i < T.length; i += 3) top = Math.max(top, T[i] as number);
					for (let i = 0; i < T.length; i += 3)
						if ((T[i + 1] as number) > top - 0.05) this.standTops.push([T[i] as number, T[i + 1] as number, T[i + 2] as number]);
				}
				if (!n.visible || !n.renderable || mat?.blend || mat?.name === CONES || SEE_THROUGH.test(`${mat?.name ?? ""} ${n.name}`)) continue;
				// (a near copy of something with a far one)
				if (n.lod_out > 0 && n.lod_out <= 60) continue;
				occ.push(T);
			}
		this.occ = new Bvh(concat(occ));
		this.ground = new Surface(concat(ground));
		this.roads = new Surface(concat(roads));
	}

	groundY(x: number, z: number): number | null {
		const y = this.ground.y(x, z);
		return Number.isNaN(y) ? null : y;
	}

	overRoad(x: number, z: number, r = 2): boolean {
		return [
			[0, 0],
			[r, 0],
			[-r, 0],
			[0, r],
			[0, -r],
		].some(([dx, dz]) => !Number.isNaN(this.roads.y(x + (dx as number), z + (dz as number))));
	}

	/** Room round a camera, and open sky over it (not under a tree or a roof). */
	free(p: V3, clear = 1): boolean {
		return !this.occ.near(p, clear) && !this.occ.hits(p, [0, 1, 0], 40);
	}

	/** Which lap samples a camera at p sees whole (a car's body's middle and both its sides, a driver's head), and how far each is. */
	sees(p: V3, line: V3[]): { seen: boolean[]; dist: number[] } {
		const dist = line.map((t) => len(sub(t, p)));
		const seen = line.map((t, i) => {
			if ((dist[i] as number) >= MAX_DIST) return false;
			const to = sub(t, p);
			const across = unit([-to[2], 0, to[0]]).map((v) => v * CAR_SIDE);
			const body: V3 = [t[0], t[1] + CAR[0], t[2]];
			for (const q of [
				body,
				sub(
					body,
					across.map((v) => -v),
				),
				sub(body, across),
				[t[0], t[1] + CAR[1], t[2]] as V3,
			]) {
				const d = sub(q, p);
				const L = len(d);
				if (this.occ.hits(p, [d[0] / L, d[1] / L, d[2] / L], L - 0.3)) return false;
			}
			return true;
		});
		return { seen, dist };
	}
}

/** Runs of the line that keep turning the same way (at least minTurn degrees): their first and last samples, and the turn. */
export function corners(p: V3[], minTurn = 25): [number, number, number][] {
	const n = p.length;
	const h: number[] = [];
	for (let i = 0; i < n; i++) {
		const q = p[(i + 1) % n] as V3;
		h.push(Math.atan2(q[2] - (p[i] as V3)[2], q[0] - (p[i] as V3)[0]));
	}
	for (let i = 1; i < n; i++) {
		while ((h[i] as number) - (h[i - 1] as number) > Math.PI) h[i] = (h[i] as number) - 2 * Math.PI;
		while ((h[i] as number) - (h[i - 1] as number) < -Math.PI) h[i] = (h[i] as number) + 2 * Math.PI;
	}
	const win = 12;
	const rate = h.map(
		(_, i) =>
			(h[Math.min(n - 1, Math.max(win, Math.min(i, n - 1 - win)) + win)] as number) - (h[Math.max(0, Math.max(win, Math.min(i, n - 1 - win)) - win)] as number),
	);
	const turning = rate.map((r) => Math.abs(r) > (8 * Math.PI) / 180);
	const out: [number, number, number][] = [];
	let i = 0;
	while (i < n) {
		if (!turning[i]) {
			i++;
			continue;
		}
		let j = i;
		while (j + 1 < n && turning[j + 1] && Math.sign(rate[j + 1] as number) === Math.sign(rate[i] as number)) j++;
		const ang = (((h[j] as number) - (h[i] as number)) * 180) / Math.PI;
		if (Math.abs(ang) >= minTurn) out.push([i, j, ang]);
		i = j + 1;
	}
	return out;
}

/** The camera for each lap sample: the cheapest path, a cut costing SWITCH (Viterbi). */
export function choose(cost: Float64Array[], N: number): number[] {
	const C = cost.length;
	const big = 1e6;
	const c = (k: number, i: number) => {
		const v = (cost[k] as Float64Array)[i] as number;
		return Number.isFinite(v) ? v : big;
	};
	let dp = Float64Array.from({ length: C }, (_, k) => c(k, 0));
	const back: Int32Array[] = [new Int32Array(C)];
	for (let i = 1; i < N; i++) {
		let best = 0;
		for (let k = 1; k < C; k++) if ((dp[k] as number) < (dp[best] as number)) best = k;
		const move = (dp[best] as number) + SWITCH;
		const b = new Int32Array(C);
		const next = new Float64Array(C);
		for (let k = 0; k < C; k++) {
			const take = move < (dp[k] as number);
			b[k] = take ? best : k;
			next[k] = (take ? move : (dp[k] as number)) + c(k, i);
		}
		back.push(b);
		dp = next;
	}
	const path = new Array<number>(N);
	let last = 0;
	for (let k = 1; k < C; k++) if ((dp[k] as number) < (dp[last] as number)) last = k;
	path[N - 1] = last;
	for (let i = N - 1; i > 0; i--) path[i - 1] = (back[i] as Int32Array)[path[i] as number] as number;
	return path;
}

/** The runs of a path: [camera, first sample, past the last]; those shorter than MIN_RUN given to a neighbour that sees them. */
export function runsOf(path: number[], cost: Float64Array[]): [number, number, number][] {
	const rs: [number, number, number][] = [];
	path.forEach((c, i) => {
		const last = rs.at(-1);
		if (last && last[0] === c) last[2] = i + 1;
		else rs.push([c, i, i + 1]);
	});
	let changed = true;
	while (changed && rs.length > 1) {
		changed = false;
		for (let j = 0; j < rs.length; j++) {
			const [, a, b] = rs[j] as [number, number, number];
			if (b - a >= MIN_RUN) continue;
			const opts: [number, number][] = [];
			for (const nb of [j - 1, j + 1]) {
				const r = rs[nb];
				if (!r) continue;
				let tot = 0;
				for (let i = a; i < b; i++) tot += (cost[r[0]] as Float64Array)[i] as number;
				if (Number.isFinite(tot)) opts.push([tot, nb]);
			}
			if (!opts.length) continue;
			const nb = opts.sort((x, y) => x[0] - y[0])[0]?.[1] as number;
			if (nb < j) (rs[nb] as [number, number, number])[2] = b;
			else (rs[nb] as [number, number, number])[1] = a;
			rs.splice(j, 1);
			changed = true;
			break;
		}
	}
	return rs;
}

/** A layout's cameras placed, from its AC build (out: the built track's folder); log, what was done. */
export async function placeCameras(
	files: HostFiles,
	out: string,
	layout: string,
	lay: LayoutObjects,
	log: (line: string) => void = () => {},
): Promise<TvCamera[]> {
	const fast = lay.lines?.fast;
	if (!fast?.closed) throw new Error(`${layout} has no fast line to film`);
	const aiPath = `${out}/${layout}/ai/fast_lane.ai`;
	if (!(await files.exists(aiPath))) throw new Error(`${layout} is not built for Assetto Corsa yet: build it, then place its cameras`);
	const { scene, drawn } = await trackScene(files, out, [layout]);
	const sc = new Scene((drawn[layout] ?? []).map((f) => scene.models[f] as Kn5));
	log(`  ${layout}: ${sc.occ.triangles} triangles to cast rays at`);
	// (the lap, a sample every STEP metres along the AI line)
	const ai = readAiFile(await files.read(aiPath));
	const n = ai.along.length;
	const full: V3[] = Array.from({ length: n }, (_, k) => [ai.points[k * 3] as number, ai.points[k * 3 + 1] as number, ai.points[k * 3 + 2] as number]);
	const total = (ai.along[n - 1] as number) + len(sub(full[0] as V3, full[n - 1] as V3));
	const idx: number[] = [];
	for (let t = 0, k = 0; t < total; t += STEP) {
		while (k < n && (ai.along[k] as number) < t) k++;
		if (k < n && idx.at(-1) !== k) idx.push(k);
	}
	const line = idx.map((k) => full[k] as V3);
	const N = line.length;
	const fwd = line.map((_, i) => unit(sub(line[(i + 1) % N] as V3, line[(i - 1 + N) % N] as V3)));
	// (the corners, found on the whole AI line, numbered from its start)
	const sampleOf = (k: number) => {
		const i = idx.findIndex((j) => j >= k);
		return i < 0 ? N : i;
	};
	const turns = corners(full).map(([a, b, ang]) => [sampleOf(a), sampleOf(b), ang] as [number, number, number]);
	// (the grid: from its last slot to its start line)
	const nearest = (x: number, z: number) => {
		let best = 0;
		for (let i = 1; i < N; i++)
			if (Math.hypot((line[i] as V3)[0] - x, (line[i] as V3)[2] - z) < Math.hypot((line[best] as V3)[0] - x, (line[best] as V3)[2] - z)) best = i;
		return best;
	};
	const gridZone = new Array<boolean>(N).fill(false);
	const gate = lay.timing[0];
	const front = lay.grid[0];
	if (gate && lay.grid.length) {
		const g = nearest((gate.left.x + gate.right.x) / 2, (gate.left.z + gate.right.z) / 2);
		const last = Math.max(...lay.grid.map((s) => (g - nearest(s.x, s.z) + N) % N));
		for (let j = 0; j < last + 3; j++) gridZone[(g - last + j + N) % N] = true;
	}
	const cams: Cam[] = [];
	// (the cameras kept where they are)
	(lay.cameras ?? []).forEach((c, k) => {
		if (!c.locked) return;
		const g = sc.groundY(c.x, c.z) ?? (line[nearest(c.x, c.z)] as V3)[1];
		const pos: V3 = [c.x, g + c.height, c.z];
		cams.push({ name: c.name ?? `Camera ${k + 1}`, pos, kind: "kept", kept: k, bonus: [line.map((t) => len(sub(t, pos)) < KEPT_REACH), KEPT_BONUS] });
	});
	// (the grandstands' top steps, a dozen places along them)
	const tops = [...sc.standTops].sort((a, b) => a[2] - b[2] || a[0] - b[0]);
	for (let i = 0; i < tops.length; i += Math.max(1, Math.floor(tops.length / 12))) {
		const p = tops[i] as V3;
		const near = tops.filter((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 1.5);
		const mx = near.reduce((a, q) => a + q[0], 0) / near.length;
		const mz = near.reduce((a, q) => a + q[2], 0) / near.length;
		const pos: V3 = [mx, p[1] + STAND_EYE, mz];
		cams.push({ name: "Grandstand", pos, kind: "stand", bonus: [line.map((t) => len(sub(t, pos)) < STAND_REACH), STAND_BONUS] });
	}
	// (beside the grid's front)
	if (front) {
		const k = nearest(front.x, front.z);
		for (const ahead of [8, 15]) {
			const a = line[(k + Math.floor(ahead / STEP)) % N] as V3;
			const f = fwd[k] as V3;
			const side = unit([-f[2], 0, f[0]]);
			for (const sd of [-1, 1])
				for (const off of [7, 11])
					for (const h of [4, 6]) {
						const x = a[0] + sd * off * side[0];
						const z = a[2] + sd * off * side[2];
						const g = sc.groundY(x, z);
						if (g !== null && !sc.overRoad(x, z)) cams.push({ name: "Start grid", pos: [x, g + h, z], kind: "grid", bonus: [gridZone, GRID_BONUS] });
					}
		}
	}
	// (round the lap, off the road on either side)
	for (let i = 0, next = 0, s = 0; i < N; s += len(sub(line[(i + 1) % N] as V3, line[i] as V3)), i++) {
		if (s < next) continue;
		next = s + STATIONS;
		const f = fwd[i] as V3;
		const side = unit([-f[2], 0, f[0]]);
		for (const sd of [-1, 1])
			for (const off of SIDES) {
				const x = (line[i] as V3)[0] + sd * off * side[0];
				const z = (line[i] as V3)[2] + sd * off * side[2];
				const g = sc.groundY(x, z);
				if (g === null || sc.overRoad(x, z)) continue;
				for (const h of HEIGHTS) {
					const pos: V3 = [x, g + h, z];
					if (sc.free(pos)) cams.push({ name: "lap", pos, kind: "lap" });
				}
			}
	}
	log(`  ${layout}: ${cams.length} places tried`);
	const seen: boolean[][] = [];
	const dist: number[][] = [];
	for (const [k, c] of cams.entries()) {
		const s = sc.sees(c.pos, line);
		seen.push(s.seen);
		dist.push(s.dist);
		if (k % 100 === 99) log(`  ${layout}: ${k + 1} of ${cams.length} places looked from`);
	}
	// (one place on each stand: the one that sees most of what it is there for)
	const best = new Map<string, [number, number]>();
	cams.forEach((c, k) => {
		if (c.kind !== "stand") return;
		const key = `${c.name}/${Math.round(c.pos[2] / 20)}`;
		const score = (seen[k] as boolean[]).filter((v, i) => v && c.bonus?.[0][i]).length;
		if (!best.has(key) || score > (best.get(key) as [number, number])[0]) best.set(key, [score, k]);
	});
	const keep = new Set([...best.values()].map(([, k]) => k));
	cams.forEach((c, k) => {
		if (c.kind === "stand" && !keep.has(k)) seen[k] = (seen[k] as boolean[]).map(() => false);
	});
	// (the cost of each camera showing each lap sample: near and from in front is best)
	const cost = cams.map((c, k) => {
		const out = new Float64Array(N).fill(Infinity);
		for (let i = 0; i < N; i++) {
			if (!(seen[k] as boolean[])[i]) continue;
			const to = sub(c.pos, line[i] as V3);
			const horiz = Math.hypot(to[0], to[2]);
			const f = fwd[i] as V3;
			const facing = (to[0] * f[0] + to[2] * f[2]) / ((horiz || 1e-9) * (Math.hypot(f[0], f[2]) || 1e-9));
			const elev = (Math.atan2(to[1], horiz) * 180) / Math.PI;
			const d = (dist[k] as number[])[i] as number;
			let v = ((d - 22) / (c.kind === "lap" ? 30 : LONG_LENS)) ** 2 + 0.2;
			if (d < 5) v += 3;
			v += 0.5 * Math.max(0, -facing - 0.2);
			v += (elev < 2 ? 0.3 : 0) + (elev > 45 ? 0.5 : 0);
			if (c.bonus?.[0][i]) v -= c.bonus[1];
			out[i] = v;
		}
		return out;
	});
	const runs = runsOf(choose(cost, N), cost);
	// (the corners' names for the cameras that show them; beside the grid: Start grid, for the grid only)
	const placed: TvCamera[] = runs.map(([c, a, b]) => {
		const cam = cams[c] as Cam;
		let name = cam.name;
		if (cam.kind === "lap" || (cam.kind === "grid" && !gridZone[(a + b) >> 1])) {
			const mid = turns.flatMap(([ca, cb], j) => (a <= (ca + cb) >> 1 && (ca + cb) >> 1 < b ? [j + 1] : []));
			const ahead = turns.findIndex(([ca]) => ca >= a);
			name = mid.length ? `Turn ${mid.join(" and ")}` : ahead >= 0 ? `Before turn ${ahead + 1}` : "Last straight";
		}
		const start = line[a] as V3;
		const from = Math.round(alongLine(fast, start[0], start[2]).s * 10) / 10;
		// (one kept: itself, all it had, from where its stretch starts now)
		if (cam.kind === "kept") return { ...(lay.cameras?.[cam.kept as number] as TvCamera), from };
		const g = sc.groundY(cam.pos[0], cam.pos[2]) ?? (line[nearest(cam.pos[0], cam.pos[2])] as V3)[1];
		return {
			name,
			x: Math.round(cam.pos[0] * 1000) / 1000,
			z: Math.round(cam.pos[2] * 1000) / 1000,
			height: Math.round((cam.pos[1] - g) * 1000) / 1000,
			from,
		};
	});
	// (the first run, from the lap's start: the last's, going on over it, when they are the same camera)
	if (runs.length > 1 && runs[0]?.[0] === runs.at(-1)?.[0]) placed.shift();
	// (those kept but given no stretch: kept all the same, where theirs started)
	for (const c of cams) if (c.kind === "kept" && !runs.some(([k]) => cams[k] === c)) placed.push({ ...(lay.cameras?.[c.kept as number] as TvCamera) });
	const blind = cost[0] ? Array.from({ length: N }, (_, i) => cost.every((r) => !Number.isFinite(r[i] as number))).filter(Boolean).length : 0;
	log(`  ${layout}: ${placed.length} cameras, ${Math.round(blind * STEP)} m of the lap seen by none`);
	return placed;
}
