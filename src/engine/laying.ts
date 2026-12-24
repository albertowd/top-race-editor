// The objects laid (step 5; the track's place_objects.py, its game-neutral part): where each object's copies stand, each copy of its model as it lies there
// (shaped, placed or bent along its curve, on the floor under it), and its collision (a band along a wall, a box round each copy). What a game's build writes
// them as is its own (step 6).

import type { LightOptions } from "./lightoptions";
import { roundEven } from "./place";
import { distance } from "./polygon";
import { bezier, interp, linspace } from "./roads";
import { type CatalogueModel, type TemplatePart, world } from "./templates";

/** metres a model stands into the floor (the others: none): those standing on tyres, whose lowest edge curls in, so that no gap under it shows the stack's
 * inside; the tyre stack's painted ones as it (the same model) */
export const SINKS: Record<string, number> = {
	tyre_stack: 0.03,
	tyre_stack_white: 0.03,
	tyre_stack_red: 0.03,
	tyre_stack_blue: 0.03,
	tyre_stack_white_fresh: 0.03,
	gantry: 0.03,
};
/** metres a wall's or a box's collision stands over its model */
export const COLLISION_OVER = 0.08;
/** metres: a collision wall's foot under the floor */
export const WALL_DOWN = 0.05;
/** metres: a tyre wall's spacing, unless it says */
export const SPACING = 0.62;

export type Floor = (x: number, z: number) => number;

/** An object of objects.json (version 3). */
export interface PlacedObject {
	name: string;
	model: string;
	/** a node's model and tyres: what a wall's stacks are from it on along the curve, till the next node that says (wallRuns) */
	curve: { p: [number, number]; in?: [number, number]; out?: [number, number]; model?: string; tyres?: number }[];
	heading?: number;
	closed?: boolean;
	spacing?: number;
	rows?: number;
	fit?: string;
	collision?: string;
	layouts?: string[];
	scale?: [number, number, number];
	/** its lights not as their series are (lightoptions.ts) */
	lights?: LightOptions;
	/** how many a stack's model is high (tyres; none: as its model is) */
	tyres?: number;
	/** the sheet over a tyre wall: over which side of it (as seen going along its curve), its colour */
	protector?: Protector;
}

/** A tyre wall's protector: the side it hangs over (its top with it), its colour; tyres: so many of them high only, along the wall's foot. */
export interface Protector {
	side: "left" | "right" | "both";
	colour: "white" | "black" | "yellow" | "blue";
	tyres?: number;
}

/** A place a copy stands: x, z, heading. */
export type Place = [number, number, number];

/** np.gradient(P, axis=0) of points (x, z) evenly apart: halfway differences inside, one-sided at the ends. */
function gradient2(P: number[][]): number[][] {
	const n = P.length;
	const x = (i: number) => (P[i] as number[])[0] as number;
	const z = (i: number) => (P[i] as number[])[1] as number;
	return P.map((_, i) => {
		if (n < 2) return [0, 0];
		if (i === 0) return [x(1) - x(0), z(1) - z(0)];
		if (i === n - 1) return [x(n - 1) - x(n - 2), z(n - 1) - z(n - 2)];
		return [(x(i + 1) - x(i - 1)) / 2, (z(i + 1) - z(i - 1)) / 2];
	});
}

/** A curve's points (Bezier, every 0.02 m: roads.py's), closed back to its first; its length to each; and how far along each of its nodes is (a closed
 * one's first node again at its end). */
function curveOf(o: { curve: PlacedObject["curve"]; closed?: boolean }) {
	let nodes = o.curve.map((n) => ({ p: n.p, in: n.in ?? [0, 0], out: n.out ?? [0, 0], left: 0, right: 0 }));
	if (o.closed) nodes = [...nodes, { ...(nodes[0] as (typeof nodes)[number]) }];
	const { C, at } = bezier(nodes as never, 0.02);
	const P = C.map((c) => [c[0] as number, c[1] as number]);
	const s = [0];
	for (let i = 1; i < P.length; i++) {
		const [ax, az] = P[i - 1] as [number, number];
		const [bx, bz] = P[i] as [number, number];
		s.push((s[i - 1] as number) + Math.hypot(bx - ax, bz - az));
	}
	return { P, s, nodes: at.map((i) => s[i] as number) };
}

/** How far along a wall's curve each stack of a row stands: evenly, as many as make them no farther apart than spacing. */
function stacksAlong(w: PlacedObject & { spacing?: number }, L: number): number[] {
	const sp = Math.max(w.spacing ?? SPACING, 0.05);
	const n = Math.max(Math.ceil(L / sp - 1e-9), 1);
	return w.closed ? Array.from({ length: n }, (_, i) => i * (L / n)) : linspace(0, L, n + 1);
}

/** A wall's stacks (place_objects.wall_stacks): along its curve evenly, as many as make them no farther apart than spacing; an open one from its first node to
 * its last, a closed one round to its first again; rows to its right each a spacing further out. A single node: at it, turned to its heading. */
export function wallStacks(w: PlacedObject & { spacing?: number }): Place[] {
	if (!w.curve.length) return [];
	if (w.curve.length === 1) {
		const p = (w.curve[0] as PlacedObject["curve"][number]).p;
		return [[p[0], p[1], w.heading ?? 0]];
	}
	const { P, s } = curveOf(w);
	const sp = Math.max(w.spacing ?? SPACING, 0.05);
	const S = stacksAlong(w, s.at(-1) as number);
	const T = gradient2(P);
	const px = P.map((q) => q[0] as number);
	const pz = P.map((q) => q[1] as number);
	const tX = T.map((q) => q[0] as number);
	const tZ = T.map((q) => q[1] as number);
	const out: Place[] = [];
	const rows = Math.max(Math.trunc(w.rows ?? 1), 1);
	for (let r = 0; r < rows; r++) {
		const off = r * sp;
		for (const at of S) {
			const x = interp(at, s, px);
			const z = interp(at, s, pz);
			let a = interp(at, s, tX);
			let b = interp(at, s, tZ);
			const nrm = Math.hypot(a, b) + 1e-12;
			a /= nrm;
			b /= nrm;
			out.push([x + b * off, z - a * off, Math.atan2(a, b)]);
		}
	}
	return out;
}

/** metres before a node a stack is taken to stand at it (its curve's points are 0.02 m apart) */
const AT_NODE = 0.005;

/** The node each stack of a wall's row belongs to (wallStacks' first row, in its order): the last one it stands at or past, so the piece of the curve it is
 * on; an open wall's last stack, at its last node, its last piece's (the node before). A single node: its own. */
export function stackNodes(w: PlacedObject & { spacing?: number }): number[] {
	if (w.curve.length < 2) return w.curve.map(() => 0);
	const { s, nodes } = curveOf(w);
	const pieces = nodes.length - 1;
	let k = 0;
	return stacksAlong(w, s.at(-1) as number).map((at) => {
		while (k + 1 < pieces && (nodes[k + 1] as number) <= at + AT_NODE) k++;
		return k;
	});
}

/** Stacks of a wall that are alike: their model, how many high (none: as their model is), and which of its places they are. */
export interface WallRun {
	model: string;
	tyres?: number;
	stacks: number[];
}

/** A wall's stacks by what they are: each node's model and tyres hold from it on along the curve, till the next node that says its own (the wall's own from
 * its first node); a model the catalogue has not (known says): as before it. Every row alike. In the order they first come along the wall; count: its
 * places (wallStacks': row after row). */
export function wallRuns(w: PlacedObject & { spacing?: number }, count: number, known: (model: string) => boolean = () => true): WallRun[] {
	let model = w.model;
	let tyres = w.tyres;
	const says = w.curve.map((n) => {
		if (n.model && known(n.model)) model = n.model;
		if (n.tyres !== undefined) tyres = n.tyres;
		return { model, tyres };
	});
	const of = stackNodes(w);
	const runs = new Map<string, WallRun>();
	for (let i = 0; i < count; i++) {
		const say = says[of[i % of.length] as number] ?? { model: w.model, tyres: w.tyres };
		const key = `${say.model}|${say.tyres ?? ""}`;
		let run = runs.get(key);
		if (!run) {
			run = { model: say.model, ...(say.tyres === undefined ? {} : { tyres: say.tyres }), stacks: [] };
			runs.set(key, run);
		}
		run.stacks.push(i);
	}
	return [...runs.values()];
}

/** Whether a wall's nodes say what its stacks are (a model, how many high): one of several colours or heights. */
export const isMixed = (o: PlacedObject) => o.curve.length > 1 && o.fit !== "bend" && o.curve.some((n) => !!n.model || n.tyres !== undefined);

/** Where an object's copies stand ('place'): as a tyre wall's stacks, no farther apart than its spacing (its model's depth unless it says). */
export const objectPlaces = (o: PlacedObject, size: number[]): Place[] => wallStacks({ ...o, spacing: o.spacing || (size[2] as number) });

/** The pieces of a part (its faces that share a point, one piece): each face's piece, and each piece's lowest point. */
function piecesOf(p: TemplatePart): { of: (face: number) => number; low: Map<number, number> } {
	const parent = Int32Array.from({ length: p.V.length / 11 }, (_, i) => i);
	const root = (a: number): number => {
		let r = a;
		while (parent[r] !== r) {
			parent[r] = parent[parent[r] as number] as number;
			r = parent[r] as number;
		}
		return r;
	};
	for (let f = 0; f < p.F.length; f += 3) for (const k of [1, 2]) parent[root(p.F[f + k] as number)] = root(p.F[f] as number);
	const low = new Map<number, number>();
	for (let v = 0; v < parent.length; v++) {
		const r = root(v);
		low.set(r, Math.min(low.get(r) ?? Infinity, p.V[v * 11 + 1] as number));
	}
	return { of: (face) => root(p.F[face] as number), low };
}

/** metres a tyre's lowest point may be under where its place in the stack starts */
const STACK_SLACK = 0.004;

/** A stack's model so many high: its top one on top, the others under it those of the model in turn, each a pitch up from the one before. As it is where it is
 * no stack, or as high as its model is. */
export function stacked(meta: CatalogueModel, template: TemplatePart[], tyres: number | undefined): { parts: TemplatePart[]; size: number[] } {
	const st = meta.stack;
	const n = Math.max(Math.trunc(tyres ?? st?.count ?? 1), 1);
	if (!st || n === st.count) return { parts: template, size: meta.size };
	const parts = template.map((p) => {
		const pieces = piecesOf(p);
		const placeOf = (face: number) => {
			const at = Math.floor(((pieces.low.get(pieces.of(face)) ?? 0) + STACK_SLACK) / st.pitch);
			return Math.min(Math.max(at, 0), st.count - 1);
		};
		const V: number[] = [];
		const F: number[] = [];
		for (let i = 0; i < n; i++) {
			const from = i === n - 1 ? st.count - 1 : i % Math.max(st.count - 1, 1);
			const up = (i - from) * st.pitch;
			const at = new Map<number, number>();
			for (let f = 0; f < p.F.length; f += 3) {
				if (placeOf(f) !== from) continue;
				for (const k of [0, 1, 2]) {
					const v = p.F[f + k] as number;
					let j = at.get(v);
					if (j === undefined) {
						j = V.length / 11;
						at.set(v, j);
						for (let q = 0; q < 11; q++) V.push((p.V[v * 11 + q] as number) + (q === 1 ? up : 0));
					}
					F.push(j);
				}
			}
		}
		return { ...p, V: Float64Array.from(V), F: Int32Array.from(F) };
	});
	const [x, y, z] = meta.size as [number, number, number];
	return { parts, size: [x, y + (n - st.count) * st.pitch, z] };
}

/** An object's model as it lays it (place_objects.shaped): scaled (its normals and tangents kept square to it) and, bent along a curve, turned so its length
 * lies along it (a model wider than deep, as a fence panel). */
export function shaped(o: PlacedObject, parts: TemplatePart[], size: number[]): { parts: TemplatePart[]; size: number[] } {
	const sc = o.scale ?? [1, 1, 1];
	const turn = o.fit === "bend" && o.curve.length > 1 && (size[0] as number) > (size[2] as number);
	const out = parts.map((p) => {
		const V = Float64Array.from(p.V);
		for (let i = 0; i < V.length; i += 11) {
			for (let c = 0; c < 3; c++) {
				V[i + c] = (V[i + c] as number) * (sc[c] as number);
				V[i + 3 + c] = (V[i + 3 + c] as number) / (sc[c] as number);
				V[i + 8 + c] = (V[i + 8 + c] as number) * (sc[c] as number);
			}
			if (turn)
				for (const [a, b] of [
					[0, 2],
					[3, 5],
					[8, 10],
				] as const) {
					const va = V[i + a] as number;
					V[i + a] = -(V[i + b] as number);
					V[i + b] = va;
				}
			for (const a of [3, 8]) {
				const x = V[i + a] as number;
				const y = V[i + a + 1] as number;
				const z = V[i + a + 2] as number;
				const m = Math.max(Math.hypot(x, y, z), 1e-12);
				V[i + a] = x / m;
				V[i + a + 1] = y / m;
				V[i + a + 2] = z / m;
			}
		}
		return { ...p, V };
	});
	let sz = size.map((v, i) => v * (sc[i] as number));
	if (turn) sz = [sz[2] as number, sz[1] as number, sz[0] as number];
	return { parts: out, size: sz };
}

/** metres up from a model's lowest point its base reaches (what it stands on: wheels, legs, a mast's foot) */
export const BASE = 0.1;
/** of the way out from its base's middle to its corners, where it is taken to touch */
export const EDGE_IN = 0.9;

/** A model's parts to stand it by: those not its hull (all of them where it is all hull). */
const standing = (parts: TemplatePart[]) => {
	const own = parts.filter((p) => p.part !== "hull");
	return own.length ? own : parts;
};

/** How many pieces a model's base is in (place_objects.feet): its faces with every corner within BASE of its lowest point, those sharing a corner (where it is,
 * to the millimetre) one piece. */
export function feet(parts: TemplatePart[]): number {
	return baseCorners(parts).length;
}

/** A model's base, by its pieces (as feet counts them): each piece's points (x, z). */
function baseCorners(parts: TemplatePart[]): [number, number][][] {
	const own = standing(parts);
	let low = Infinity;
	for (const p of own) for (let i = 1; i < p.V.length; i += 11) low = Math.min(low, p.V[i] as number);
	low += BASE;
	return feetJoined(basePieces(own, low));
}

/** The pieces of parts' faces with every corner under low, those sharing a corner (to the millimetre) one piece: each piece's corners (x, z), by its root. */
function basePieces(own: TemplatePart[], low: number): Map<string, [number, number][]> {
	const parent = new Map<string, string>();
	const root = (a: string): string => {
		if (!parent.has(a)) parent.set(a, a);
		let r = a;
		while (parent.get(r) !== r) {
			const up = parent.get(parent.get(r) as string) as string;
			parent.set(r, up);
			r = up;
		}
		return r;
	};
	for (const p of own) {
		const key = (v: number) =>
			`${Math.round((p.V[v * 11] as number) * 1000)},${Math.round((p.V[v * 11 + 1] as number) * 1000)},${Math.round((p.V[v * 11 + 2] as number) * 1000)}`;
		for (let f = 0; f < p.F.length; f += 3) {
			const c = [p.F[f] as number, p.F[f + 1] as number, p.F[f + 2] as number];
			if (!c.every((v) => (p.V[v * 11 + 1] as number) < low)) continue;
			const a = root(key(c[0] as number));
			for (const v of c.slice(1)) {
				const b = root(key(v));
				if (a !== b) parent.set(b, a);
			}
		}
	}
	const pieces = new Map<string, [number, number][]>();
	for (const k of parent.keys()) {
		const [x, , z] = k.split(",").map((v) => Number(v) / 1000) as [number, number, number];
		const r = root(k);
		const l = pieces.get(r) ?? [];
		l.push([x, z]);
		pieces.set(r, l);
	}
	return pieces;
}

/** A base's pieces as feet: those nearer each other than a tenth of the base's width (FOOT_GAP at least) one foot, a leg's posts and the tyres round them. */
function feetJoined(pieces: Map<string, [number, number][]>): [number, number][][] {
	const all = [...pieces.values()].flat();
	const span = Math.max(
		Math.max(...all.map((v) => v[0])) - Math.min(...all.map((v) => v[0])),
		Math.max(...all.map((v) => v[1])) - Math.min(...all.map((v) => v[1])),
	);
	const gap = Math.max(FOOT_GAP, span / 10);
	const feetOf: [number, number][][] = [];
	const box = (q: [number, number][]) =>
		[Math.min(...q.map((v) => v[0])), Math.min(...q.map((v) => v[1])), Math.max(...q.map((v) => v[0])), Math.max(...q.map((v) => v[1]))] as const;
	const near = (a: readonly number[], b: readonly number[]) =>
		(a[0] as number) <= (b[2] as number) + gap &&
		(b[0] as number) <= (a[2] as number) + gap &&
		(a[1] as number) <= (b[3] as number) + gap &&
		(b[1] as number) <= (a[3] as number) + gap;
	for (const q of pieces.values()) {
		let into = q;
		for (let k = feetOf.length - 1; k >= 0; k--)
			if (near(box(feetOf[k] as [number, number][]), box(into))) {
				into = [...(feetOf[k] as [number, number][]), ...into];
				feetOf.splice(k, 1);
			}
		feetOf.push(into);
	}
	return feetOf;
}

/** metres between a model's base pieces that are one foot, at least (a tenth of its base's width where more) */
const FOOT_GAP = 0.3;

/** Where each copy of a model rests on the floor (place_objects.rest_heights): a model on feet (its base in two pieces or more) by the floor under each foot,
 * its middle and corners (EDGE_IN of the way out, turned to its heading): one on three or more (wheels, legs) on the highest any foot touches, as such a thing
 * rests; one on two (a gantry's legs, a sign's posts) on the lowest floor under either, the rest of both sunk in where the ground is higher, so no part of
 * either stands in the air (never on the open span between them, which a gantry over a road would be lifted by); one on a base of a piece (a tyre stack's, a
 * cone's, a mast's foot) on the floor under its middle. */
export function restHeights(parts: TemplatePart[], places: Place[], floor: Floor): number[] {
	const pieces = baseCorners(parts);
	if (pieces.length < 2) return places.map(([x, z]) => floor(x, z));
	// (each foot's middle and corners, EDGE_IN of the way out)
	const feetAt = pieces.map((q) => {
		const lo = [Math.min(...q.map((v) => v[0])), Math.min(...q.map((v) => v[1]))] as [number, number];
		const hi = [Math.max(...q.map((v) => v[0])), Math.max(...q.map((v) => v[1]))] as [number, number];
		const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2] as [number, number];
		const at = (c: 0 | 1, e: number) => mid[c] + (e - mid[c]) * EDGE_IN;
		const xs = [mid[0], at(0, lo[0]), at(0, lo[0]), at(0, hi[0]), at(0, hi[0])];
		const zs = [mid[1], at(1, lo[1]), at(1, hi[1]), at(1, lo[1]), at(1, hi[1])];
		const Q = new Float64Array(5 * 11);
		for (let k = 0; k < 5; k++) {
			Q[k * 11] = xs[k] as number;
			Q[k * 11 + 2] = zs[k] as number;
		}
		return Q;
	});
	return places.map(([x, z, h]) => {
		const ys = feetAt.flatMap((Q) => {
			const W = world(Q, x, z, 0, h);
			return [0, 1, 2, 3, 4].map((k) => floor(W[k * 11] as number, W[k * 11 + 2] as number));
		});
		return pieces.length === 2 ? Math.min(...ys) : Math.max(...ys);
	});
}

/** An object's model at each of its places (place_objects.object_placed): each copy resting on the floor (restHeights), less its sink (its hull out: a dynamic
 * one's alone). */
export function objectPlaced(o: PlacedObject, parts: TemplatePart[], places: Place[], floor: Floor): TemplatePart[] {
	const sink = SINKS[o.model] ?? 0;
	const ys = restHeights(parts, places, floor);
	return parts
		.filter((p) => p.part !== "hull")
		.map((p) => {
			const nv = p.V.length / 11;
			const V = new Float64Array(p.V.length * places.length);
			const F = new Int32Array(p.F.length * places.length);
			places.forEach(([x, z, h], k) => {
				V.set(world(p.V, x, z, (ys[k] as number) - sink, h), k * p.V.length);
				for (let i = 0; i < p.F.length; i++) F[k * p.F.length + i] = (p.F[i] as number) + k * nv;
			});
			return { ...p, V, F };
		});
}

/** A flat model's copies (paint on a road: its catalogue's shows) laid on the floor point by point, each its own height over the floor under it, so it follows
 * the road's rise and fall and neither floats over it nor sinks into it. */
export function objectDraped(parts: TemplatePart[], places: Place[], floor: Floor): TemplatePart[] {
	return parts
		.filter((p) => p.part !== "hull")
		.map((p) => {
			const nv = p.V.length / 11;
			const V = new Float64Array(p.V.length * places.length);
			const F = new Int32Array(p.F.length * places.length);
			places.forEach(([x, z, h], k) => {
				const W = world(p.V, x, z, 0, h);
				for (let i = 0; i < nv; i++) W[i * 11 + 1] = (W[i * 11 + 1] as number) + floor(W[i * 11] as number, W[i * 11 + 2] as number);
				V.set(W, k * p.V.length);
				for (let i = 0; i < p.F.length; i++) F[k * p.F.length + i] = (p.F[i] as number) + k * nv;
			});
			return { ...p, V, F };
		});
}

/** An object's model bent along its curve ('bend'; place_objects.object_bent): as many copies end to end as fit it whole, each stretched to fill its share, its
 * points across it out to its right, on the floor there. */
export function objectBent(o: PlacedObject, parts: TemplatePart[], size: number[], floor: Floor, footing?: "front"): TemplatePart[] {
	const { P, s } = curveOf(o);
	const T = gradient2(P).map(([a, b]) => {
		const m = Math.max(Math.hypot(a as number, b as number), 1e-12);
		return [(a as number) / m, (b as number) / m];
	});
	const px = P.map((q) => q[0] as number);
	const pz = P.map((q) => q[1] as number);
	const tX = T.map((q) => q[0] as number);
	const tZ = T.map((q) => q[1] as number);
	const vis = parts.filter((p) => p.part !== "hull");
	let z0 = Infinity;
	let z1 = -Infinity;
	for (const p of vis)
		for (let i = 2; i < p.V.length; i += 11) {
			z0 = Math.min(z0, p.V[i] as number);
			z1 = Math.max(z1, p.V[i] as number);
		}
	// (its front, turned along the curve: the least across)
	let front = Infinity;
	for (const p of vis) for (let i = 0; i < p.V.length; i += 11) front = Math.min(front, p.V[i] as number);
	const Lm = Math.max(z1 - z0, 1e-6);
	const L = s.at(-1) as number;
	const n = Math.max(roundEven(L / Lm), 1);
	const bend: Bend = {
		s,
		px,
		pz,
		tX,
		tZ,
		L,
		n,
		z0,
		k: L / (n * Lm),
		sink: SINKS[o.model] ?? 0,
		rows: Math.max(Math.trunc(o.rows ?? 1), 1),
		across: o.spacing || (size[0] as number),
		floor,
		...(footing === "front" ? { front } : {}),
	};
	return vis.map((p) => bentPart(bend, p));
}

/** A model bent along a curve: the curve's length to each point (s), its points and ways along (px, pz, tX, tZ), its length, the copies along it and the
 * model's front (z0), how much each is stretched (k), the model's sink, its rows, metres between them and the floor. */
interface Bend {
	s: number[];
	px: number[];
	pz: number[];
	tX: number[];
	tZ: number[];
	L: number;
	n: number;
	z0: number;
	k: number;
	sink: number;
	rows: number;
	across: number;
	floor: Floor;
	/** how far across its front is: all of it stands on the ground there (none: each point on the ground under it) */
	front?: number;
}

/** A part's copies bent along the curve, row after row, end to end along each. */
function bentPart(b: Bend, p: TemplatePart): TemplatePart {
	const nv = p.V.length / 11;
	const V = new Float64Array(p.V.length * b.rows * b.n);
	const F = new Int32Array(p.F.length * b.rows * b.n);
	let c = 0;
	for (let r = 0; r < b.rows; r++)
		for (let i = 0; i < b.n; i++) {
			bentCopy(b, p, V, c * nv, r, i);
			for (let f = 0; f < p.F.length; f++) F[c * p.F.length + f] = (p.F[f] as number) + c * nv;
			c++;
		}
	return { ...p, V, F };
}

/** A part's ith copy along the curve in row r, its points into V from point first: each along at its share, out to its right, on the floor there. */
function bentCopy(b: Bend, p: TemplatePart, V: Float64Array, first: number, r: number, i: number): void {
	const { s, L, n, z0, k } = b;
	const nv = p.V.length / 11;
	for (let v = 0; v < nv; v++) {
		const o0 = v * 11;
		const at = (i * L) / n + ((p.V[o0 + 2] as number) - z0) * k;
		const fx = interp(at, s, b.tX);
		const fz = interp(at, s, b.tZ);
		const rx = fz;
		const rz = -fx;
		const off = (p.V[o0] as number) + r * b.across;
		const d = (first + v) * 11;
		for (let j = 0; j < 11; j++) V[d + j] = p.V[o0 + j] as number;
		V[d] = interp(at, s, b.px) + rx * off;
		V[d + 2] = interp(at, s, b.pz) + rz * off;
		const under = b.front === undefined ? off : b.front + r * b.across;
		V[d + 1] = b.floor(interp(at, s, b.px) + rx * under, interp(at, s, b.pz) + rz * under) + (p.V[o0 + 1] as number) - b.sink;
		for (const [ia, ib] of [
			[3, 5],
			[8, 10],
		] as const) {
			const va = p.V[o0 + ia] as number;
			const vb = p.V[o0 + ib] as number;
			V[d + ia] = rx * va + fx * vb;
			V[d + ib] = rz * va + fz * vb;
		}
	}
}

/** The way along a line at each of its points (a ring's round from the point before its first to the one after its last, each point once, its last joined to
 * its first). */
function waysAlong(line: number[][], ring: boolean): number[][] {
	const n = line.length;
	const ways = ring
		? line.map((_, j) => {
				const a = line[(j + n - 1) % n] as number[];
				const b = line[(j + 1) % n] as number[];
				return [(b[0] as number) - (a[0] as number), (b[1] as number) - (a[1] as number)];
			})
		: gradient2(line);
	return ways.map(([a, b]) => {
		const m = Math.max(Math.hypot(a as number, b as number), 1e-12);
		return [(a as number) / m, (b as number) / m];
	});
}

/** metres a protector hangs off the tyres */
const SHEET_OFF = 0.02;
/** metres its top stands over the tyres besides, so its edge clears their shoulders */
const SHEET_CROWN = 0.01;
/** metres over the ground its foot hangs */
const SHEET_FOOT = 0.02;
/** metres it is drawn in between two stacks, half way from one to the next */
const SHEET_SLACK = 0.024;
/** points of it from one stack to the next */
const SHEET_STEPS = 4;
/** how far round its end stacks it wraps (degrees), and the points it does it by */
const SHEET_WRAP = 150;
const SHEET_TURN = 15;
/** metres of it, along a wall and up it, its picture covers */
const SHEET_TILE = 2;

/** A protector's section from its foot up (out from the middle of the stacks, up): over the top to their middle; or (cover: how high it is) so high only, its
 * edge turned in to the tyres. half: from their middle to their edge; high: their top. */
function sheetSection(half: number, high: number, cover: number | null): [number, number][] {
	const out = half + SHEET_OFF;
	if (cover !== null)
		return [
			[out, SHEET_FOOT],
			[out, cover],
			[half - 0.03, cover + 0.004],
		];
	return [
		[out, SHEET_FOOT],
		[out, high],
		[half - 0.04, high + SHEET_OFF + SHEET_CROWN],
		[0, high + SHEET_OFF + SHEET_CROWN],
	];
}

/** Where a protector's section stands along a wall: the middle of its stacks there, the way along, metres along it, and how far it is drawn in (and by how much
 * that grows along the way). */
interface SheetStation {
	x: number;
	z: number;
	t: [number, number];
	along: number;
	slack: number;
	grows: number;
}

/** A protector's stations from stack to stack of a row, drawn in between them (a ring's last joined to its first, so not given twice). */
function sheetAlong(line: number[][], ways: number[][], ring: boolean): SheetStation[] {
	const stations: SheetStation[] = [];
	let along = 0;
	const n = line.length;
	const spans = ring ? n : n - 1;
	for (let i = 0; i < spans; i++) {
		const [a, b] = [line[i], line[(i + 1) % n]] as [[number, number], [number, number]];
		const [ta, tb] = [ways[i], ways[(i + 1) % n]] as [[number, number], [number, number]];
		const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
		const steps = SHEET_STEPS + (!ring && i === spans - 1 ? 1 : 0);
		for (let k = 0; k < steps; k++) {
			const f = k / SHEET_STEPS;
			const way = [ta[0] + (tb[0] - ta[0]) * f, ta[1] + (tb[1] - ta[1]) * f] as [number, number];
			const m = Math.max(Math.hypot(...way), 1e-12);
			stations.push({
				x: a[0] + (b[0] - a[0]) * f,
				z: a[1] + (b[1] - a[1]) * f,
				t: [way[0] / m, way[1] / m],
				along: along + long * f,
				slack: (SHEET_SLACK * (1 - Math.cos(2 * Math.PI * f))) / 2,
				grows: ((SHEET_SLACK * Math.PI) / Math.max(long, 1e-6)) * Math.sin(2 * Math.PI * f),
			});
		}
		along += long;
	}
	return stations;
}

/** A protector's stations round an end stack's far side, from the row on: turned about the stack's middle, so many degrees; spin: 1 or -1, the way it turns. */
function sheetRound(s: SheetStation, spin: number, round: number, metres: number): SheetStation[] {
	const all: SheetStation[] = [];
	for (let d = SHEET_TURN; d <= round; d += SHEET_TURN) {
		const r = (d * Math.PI) / 180;
		const [c, w] = [Math.cos(r), spin * Math.sin(r)];
		all.push({ ...s, t: [c * s.t[0] - w * s.t[1], c * s.t[1] + w * s.t[0]], along: s.along + metres * r, slack: 0, grows: 0 });
	}
	return all;
}

/** The sheet over a tyre wall, or so many of its tyres high along its foot: along its outermost rows, wrapped round their end stacks; its points and faces, of
 * its colour's material (sheet: the protector's parts); none over one stack alone. pitch: metres from a tyre to the next up. */
export function protectorSheet(
	o: PlacedObject,
	stacks: Place[],
	size: number[],
	floor: Floor,
	sheet: TemplatePart[] | undefined,
	pitch: number,
): TemplatePart | null {
	const asked = o.protector;
	const made = asked && sheet?.find((p) => p.part === asked.colour);
	const rows = Math.max(Math.trunc(o.rows ?? 1), 1);
	const line = stacks.slice(0, Math.trunc(stacks.length / rows)).map(([x, z]) => [x, z]) as [number, number][];
	if (!asked || !made || line.length < 2) return null;
	const ring = !!o.closed && line.length > 2;
	const t = waysAlong(line, ring) as [number, number][];
	const half = (size[0] as number) / 2;
	const high = (size[1] as number) - (SINKS[o.model] ?? 0);
	const cover = asked.tyres !== undefined && asked.tyres * pitch < high - pitch / 2 ? asked.tyres * pitch : null;
	const wide = (rows - 1) * (o.spacing ?? SPACING);
	const section = sheetSection(half, high, cover);
	const V: number[] = [];
	const F: number[] = [];
	const rowAt = (off: number) =>
		line.map(([x, z], i): [number, number] => {
			const [a, b] = t[i] as [number, number];
			return [x + b * off, z - a * off];
		});
	for (const sign of [-1, 1] as const) {
		if (asked.side === (sign < 0 ? "right" : "left")) continue;
		let stations = sheetAlong(rowAt(sign < 0 ? 0 : wide), t, ring);
		if (!ring) {
			const round = asked.side === "both" || rows > 1 ? 90 : SHEET_WRAP;
			const metres = half + SHEET_OFF;
			const [from, to] = [stations[0] as SheetStation, stations[stations.length - 1] as SheetStation];
			stations = [...sheetRound(from, -sign, round, -metres).reverse(), ...stations, ...sheetRound(to, sign, round, metres)];
		}
		sweep(V, F, section, stations, sign, half, ring, floor);
	}
	// (over the rows between the outermost ones)
	if (asked.side === "both" && cover === null && wide > 0) {
		const first = V.length / 11;
		const y = high + SHEET_OFF + SHEET_CROWN;
		const [near, far] = [rowAt(0), rowAt(wide)];
		let along = 0;
		line.forEach((p, i) => {
			const [a, b] = t[i] as [number, number];
			const was = line[i - 1];
			if (was) along += Math.hypot(p[0] - was[0], p[1] - was[1]);
			for (const [[x, z], v] of [
				[near[i], 0],
				[far[i], wide],
			] as [[number, number], number][])
				V.push(x, floor(x, z) + y, z, 0, 1, 0, along / SHEET_TILE, -(y + v) / SHEET_TILE, a, 0, b);
		});
		strips(V, F, first, line.length, ring);
	}
	return { ...made, part: "protector", V: Float64Array.from(V), F: Int32Array.from(F) };
}

/** A protector's section swept along its stations onto V and F; sign: -1 out to their left, 1 to their right. */
function sweep(V: number[], F: number[], section: [number, number][], stations: SheetStation[], sign: -1 | 1, half: number, ring: boolean, floor: Floor) {
	let up = SHEET_FOOT;
	for (let k = 1; k < section.length; k++) {
		const [ra, ya] = section[k - 1] as [number, number];
		const [rb, yb] = section[k] as [number, number];
		const len = Math.hypot(rb - ra, yb - ya);
		const [no, ny] = [(yb - ya) / len, (ra - rb) / len];
		const first = V.length / 11;
		for (const s of stations) {
			const [a, b] = s.t;
			const ground = floor(s.x, s.z);
			// (its slack turns its face a little along the way)
			const lean = s.grows * no;
			const m = Math.hypot(1, lean);
			const n = [(sign * b * no + a * lean) / m, ny / m, (-sign * a * no + b * lean) / m] as const;
			for (const [r, y, v] of [
				[ra, ya, up],
				[rb, yb, up + len],
			] as const) {
				const off = sign * (r > half - 0.035 ? r - s.slack : r);
				V.push(s.x + b * off, ground + y, s.z - a * off, ...n, s.along / SHEET_TILE, -v / SHEET_TILE, a, 0, b);
			}
		}
		strips(V, F, first, stations.length, ring);
		up += len;
	}
}

/** The faces of a strip of n pairs of points from first on (a ring's: its last to its first). */
function strips(V: number[], F: number[], first: number, n: number, ring: boolean) {
	for (let j = 0; j < (ring ? n : n - 1); j++) {
		const q = first + j * 2;
		const r = first + ((j + 1) % n) * 2;
		for (const [a, b, c] of [
			[q, r, r + 1],
			[q, r + 1, q + 1],
		] as const) {
			// (round an end's middle: no face where its points meet)
			const meet = (i: number, j: number) => [0, 1, 2].every((k) => Math.abs((V[i * 11 + k] as number) - (V[j * 11 + k] as number)) < 1e-9);
			if (!meet(a, b) && !meet(b, c) && !meet(a, c)) F.push(...facing(V, a, b, c));
		}
	}
}

/** A triangle of points (eleven numbers each) turned to face as its first one's normal does. */
function facing(V: number[], a: number, b: number, c: number): [number, number, number] {
	const at = (i: number, k: number) => V[i * 11 + k] as number;
	const u = [0, 1, 2].map((k) => at(b, k) - at(a, k)) as [number, number, number];
	const v = [0, 1, 2].map((k) => at(c, k) - at(a, k)) as [number, number, number];
	const out = (u[1] * v[2] - u[2] * v[1]) * at(a, 3) + (u[2] * v[0] - u[0] * v[2]) * at(a, 4) + (u[0] * v[1] - u[1] * v[0]) * at(a, 5);
	return out < 0 ? [a, c, b] : [a, b, c];
}

/** A wall's collision: one closed solid round its stacks (from half out of the outermost rows on one side to half out of them on the other), from WALL_DOWN
 * under the floor to high over it: its two sides, its top, its bottom and its ends (none for a ring), every face one way only, facing out (as box's). Not two
 * open sheets hit from either side: a kart driven hard into one of those could be pushed through to its far side, into the hollow between them or out under the
 * track. Points (x, y, z), faces. */
export function wallBand(w: PlacedObject, stacks: Place[], half: number, high: number, floor: Floor) {
	const rows = Math.max(Math.trunc(w.rows ?? 1), 1);
	const first = rows > 1 ? stacks.slice(0, Math.trunc(stacks.length / rows)) : stacks;
	let line: number[][];
	if (first.length < 2) {
		const [x, z, h] = first[0] ?? [0, 0, 0];
		line = [
			[x - Math.sin(h) * half, z - Math.cos(h) * half],
			[x + Math.sin(h) * half, z + Math.cos(h) * half],
		];
	} else line = first.map(([x, z]) => [x, z]);
	const ring = !!w.closed && line.length > 2;
	const n = line.length;
	const t = waysAlong(line, ring);
	const sp = w.spacing ?? SPACING;
	const P: number[] = [];
	const F: number[] = [];
	// (each point along: its bottom and top on the near side, then on the far side: four points, 4j to 4j + 3)
	const offs = [-half, (rows - 1) * sp + half];
	line.forEach((q, j) => {
		const tt = t[j] as number[];
		for (const off of offs) {
			const x = (q[0] as number) + (tt[1] as number) * off;
			const z = (q[1] as number) + -(tt[0] as number) * off;
			const y = floor(x, z);
			P.push(x, y - WALL_DOWN, z, x, y + high, z);
		}
	});
	const at = (k: number, c: number) => P[k * 3 + c] as number;
	// (a triangle wound to face out: its normal ((b - a) x (c - a), as box's) the way out says)
	const tri = (a: number, b: number, c: number, out: readonly number[]) => {
		const [ux, uy, uz] = [at(b, 0) - at(a, 0), at(b, 1) - at(a, 1), at(b, 2) - at(a, 2)];
		const [vx, vy, vz] = [at(c, 0) - at(a, 0), at(c, 1) - at(a, 1), at(c, 2) - at(a, 2)];
		const facing = (uy * vz - uz * vy) * (out[0] as number) + (uz * vx - ux * vz) * (out[1] as number) + (ux * vy - uy * vx) * (out[2] as number);
		if (facing < 0) F.push(a, c, b);
		else F.push(a, b, c);
	};
	const quad = (a: number, b: number, c: number, d: number, out: readonly number[]) => {
		tri(a, b, c, out);
		tri(a, c, d, out);
	};
	for (let j = 0; j < (ring ? n : n - 1); j++) {
		const [a, b] = [4 * j, 4 * ((j + 1) % n)];
		// (out of each side: across the line, away from the other; up; down)
		const tt = t[j] as number[];
		const across = [tt[1] as number, 0, -(tt[0] as number)];
		const away = [-(tt[1] as number), 0, tt[0] as number];
		quad(a, b, b + 1, a + 1, away);
		quad(a + 2, b + 2, b + 3, a + 3, across);
		quad(a + 1, b + 1, b + 3, a + 3, [0, 1, 0]);
		quad(a, b, b + 2, a + 2, [0, -1, 0]);
	}
	if (!ring) {
		// (its ends: back the way it came at its start, on at its end)
		const t0 = t[0] as number[];
		const t1 = t[n - 1] as number[];
		quad(0, 1, 3, 2, [-(t0[0] as number), 0, -(t0[1] as number)]);
		const e = 4 * (n - 1);
		quad(e, e + 1, e + 3, e + 2, [t1[0] as number, 0, t1[1] as number]);
	}
	return { P: Float64Array.from(P), F: Int32Array.from(F) };
}

/** A box's points (eight, x y z) and faces (twelve, facing out): place_objects.box. */
export function box(lo: number[], hi: number[]) {
	const P: number[] = [];
	for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) P.push(x as number, y as number, z as number);
	const F = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
	return { P, F };
}

/** An object laid: its copies' parts in the world, its collision (a wall's band; a static one's boxes), its places. */
export interface LaidObject {
	name: string;
	model: string;
	layouts?: string[];
	collision: string;
	places: Place[];
	size: number[];
	/** its parts in the world (none for a dynamic one: a game's build places its model as it takes it) */
	parts: (TemplatePart & { lod?: [number, number] })[];
	wall?: { P: Float64Array; F: Int32Array };
	/** a static one's boxes, each eight points (x, y, z) in the world */
	boxes?: number[][];
	/** as it is scaled (its lights where its scaled model has them) */
	scale?: [number, number, number];
	/** its lights not as their series are (lightoptions.ts) */
	lights?: LightOptions;
}

/** The other models a wall's nodes name, by their ids: each one's catalogue entry and parts. */
export type OtherModels = Record<string, { meta: CatalogueModel; template: TemplatePart[] }>;

/** The other models a wall's nodes name, read (partsOf: a model's parts): those the catalogue has, of its own model's kind. */
export async function otherModels(
	o: PlacedObject,
	cat: Record<string, CatalogueModel>,
	partsOf: (model: string) => Promise<TemplatePart[]>,
): Promise<OtherModels> {
	const out: OtherModels = {};
	if (!isMixed(o)) return out;
	for (const n of o.curve) {
		const meta = n.model ? cat[n.model] : undefined;
		if (!n.model || !meta || n.model === o.model || n.model in out || meta.kind !== cat[o.model]?.kind) continue;
		out[n.model] = { meta, template: await partsOf(n.model) };
	}
	return out;
}

/** A part's name in a wall of several models: its own for the wall's model, its model's after it for another's (two models' parts of one name, their
 * materials apart, are meshes apart). */
const partOf = (part: string, model: string, own: string) => (model === own ? part : `${part}_${model}`);

/** A wall of several colours or heights laid (wallRuns): each run's model, as high as it says, at its places; the parts alike (a model's part, in one
 * material) one part. Its size: the highest of them, and the lowest's height and tyres (the protector's: as high as the lowest only). */
function mixedPlaced(o: PlacedObject, meta: CatalogueModel, template: TemplatePart[], places: Place[], floor: Floor, others: OtherModels) {
	const merged = new Map<string, { part: TemplatePart & { lod?: [number, number] }; V: Float64Array[]; F: Int32Array[] }>();
	const size = [0, 0, 0];
	let low = { high: Infinity, tyres: 1 };
	for (const run of wallRuns(o, places.length, (m) => m === o.model || m in others)) {
		const m = run.model === o.model ? { meta, template } : (others[run.model] as OtherModels[string]);
		const st = stacked(m.meta, m.template, run.tyres);
		const sh = shaped(o, st.parts, st.size);
		sh.size.forEach((v, k) => {
			size[k] = Math.max(size[k] as number, v);
		});
		const high = sh.size[1] as number;
		if (high < low.high) low = { high, tyres: Math.max(Math.trunc(run.tyres ?? m.meta.stack?.count ?? 1), 1) };
		const at = run.stacks.map((k) => places[k] as Place);
		for (const p of objectPlaced({ ...o, model: run.model }, sh.parts, at, floor)) {
			const part = partOf(p.part, run.model, o.model);
			const key = `${part}|${p.material}`;
			const g = merged.get(key) ?? { part: { ...p, part, lod: m.meta.lods?.[p.part] ?? m.meta.draw }, V: [], F: [] };
			g.V.push(p.V);
			g.F.push(p.F);
			merged.set(key, g);
		}
	}
	const parts = [...merged.values()].map(({ part, V, F }) => {
		const all = new Float64Array(V.reduce((a, v) => a + v.length, 0));
		const faces = new Int32Array(F.reduce((a, f) => a + f.length, 0));
		let [at, fa] = [0, 0];
		V.forEach((v, i) => {
			all.set(v, at);
			const f = F[i] as Int32Array;
			for (let j = 0; j < f.length; j++) faces[fa + j] = (f[j] as number) + at / 11;
			at += v.length;
			fa += f.length;
		});
		return { ...part, V: all, F: faces };
	});
	return { parts, size, low, even: low.high === size[1] };
}

/** An object laid on the floor (place_objects.objects' game-neutral part); sheet: the protector's parts, for a tyre wall's that has one; others: the models
 * its nodes name besides its own (a wall of several colours: one it names that is not there is laid as the stacks before it). */
export function layObject(
	o: PlacedObject,
	meta: CatalogueModel,
	template: TemplatePart[],
	floor: Floor,
	sheet?: TemplatePart[],
	others: OtherModels = {},
): LaidObject {
	const stack = stacked(meta, template, o.tyres);
	const { parts, size } = shaped(o, stack.parts, stack.size);
	const single = o.curve.length === 1;
	const coll = o.collision || "none";
	const places: Place[] = single
		? [[(o.curve[0] as PlacedObject["curve"][number]).p[0], (o.curve[0] as PlacedObject["curve"][number]).p[1], o.heading ?? 0]]
		: objectPlaces(o, size);
	const out: LaidObject = {
		name: o.name,
		model: o.model,
		layouts: o.layouts,
		collision: coll,
		places,
		size,
		parts: [],
		...(o.lights ? { lights: o.lights } : {}),
		...(o.scale ? { scale: o.scale } : {}),
	};
	if (coll === "dynamic" && single) return out;
	const spaced = { ...o, spacing: o.spacing || (size[2] as number) };
	// (a protector over a wall of several heights: as high as its lowest stacks only, along its foot, so it neither hangs in the air nor is stood through)
	let covered = spaced;
	if (isMixed(o)) {
		const mixed = mixedPlaced(spaced, meta, template, places, floor, others);
		out.parts = mixed.parts;
		out.size = mixed.size;
		if (!mixed.even && o.protector)
			covered = { ...spaced, protector: { ...o.protector, tyres: Math.min(o.protector.tyres ?? mixed.low.tyres, mixed.low.tyres) } };
	} else {
		const laid =
			o.fit === "bend" && !single
				? objectBent(o, parts, size, floor, meta.footing)
				: meta.shows
					? objectDraped(parts, places, floor)
					: objectPlaced(o, parts, places, floor);
		out.parts = laid.map((p) => ({ ...p, lod: meta.lods?.[p.part] ?? meta.draw }));
	}
	const over = meta.stack ? protectorSheet(covered, places, out.size, floor, sheet, meta.stack.pitch) : null;
	if (over) out.parts.push({ ...over, lod: meta.draw });
	if (coll === "wall" && !single) out.wall = wallBand(o, places, (out.size[0] as number) / 2, (out.size[1] as number) + COLLISION_OVER, floor);
	else if (coll === "static" || coll === "wall") out.boxes = staticBoxes(parts, places, floor, meta.solids, o.scale);
	return out;
}

/** A static object's boxes: round its hull (its parts where it has none), COLLISION_OVER higher, or its model's solid parts where it says them (scaled as it is),
 * at each place as high as its copy rests; eight points (x, y, z) each in the world. */
function staticBoxes(parts: TemplatePart[], places: Place[], floor: Floor, solids?: [number[], number[]][], scale?: number[]): number[][] {
	// (as high as the copies rest)
	const ys = restHeights(parts, places, floor);
	const standing = ([lo, hi]: [number[], number[]]) => {
		const { P } = box(lo, hi);
		const W = new Float64Array(8 * 11);
		for (let i = 0; i < 8; i++) {
			W.set(P.slice(i * 3, i * 3 + 3), i * 11);
			W[i * 11 + 4] = 1;
		}
		return places.map(([x, z, h], k) => {
			const B = world(W, x, z, ys[k] as number, h);
			const pts: number[] = [];
			for (let i = 0; i < 8; i++) pts.push(B[i * 11] as number, B[i * 11 + 1] as number, B[i * 11 + 2] as number);
			return pts;
		});
	};
	if (solids) return solids.flatMap((s) => standing(s.map((c) => c.map((v, k) => v * (scale?.[k] ?? 1))) as [number[], number[]]));
	const hull = parts.find((p) => p.part === "hull");
	const lo = [Infinity, Infinity, Infinity];
	const hi = [-Infinity, -Infinity, -Infinity];
	for (const p of hull ? [hull] : parts)
		for (let i = 0; i < p.V.length; i += 11)
			for (let c = 0; c < 3; c++) {
				lo[c] = Math.min(lo[c] as number, p.V[i + c] as number);
				hi[c] = Math.max(hi[c] as number, p.V[i + c] as number);
			}
	hi[1] = (hi[1] as number) + COLLISION_OVER;
	return standing([lo, hi]);
}

/** metres round a solid object (a static box, a wall) no tree stands */
export const TREE_CLEAR = 0.5;

/** A tree of a track's forest (velopark_trees.json's trees): its variant, x, y, z, and the rest. */
export type Tree = [string, number, number, number, ...number[]];

/** The trees whose trunks stand on a solid object's ground, TREE_CLEAR round it (place_objects.clear_trees' gone): a static object's boxes' footprints, a
 * wall's band (half its model's width each side of its places' line). Their places in the list. (shapely's buffer draws its rounded corners in short straight
 * pieces: a trunk within a hair of one may fall the other side.) */
export function treesGone(trees: Tree[], laid: LaidObject[]): number[] {
	const rings: number[][][] = [];
	const lines: { P: [number, number][]; r: number }[] = [];
	for (const o of laid) {
		for (const b of o.boxes ?? []) rings.push([0, 1, 5, 4].map((i) => [b[i * 3] as number, b[i * 3 + 2] as number]));
		if (o.wall && o.places.length > 1) lines.push({ P: o.places.map(([x, z]) => [x, z]), r: (o.size[0] as number) / 2 });
	}
	const toSegment = (x: number, z: number, a: [number, number], b: [number, number]) => {
		const dx = b[0] - a[0];
		const dz = b[1] - a[1];
		const L2 = dx * dx + dz * dz;
		const t = L2 > 0 ? Math.min(Math.max(((x - a[0]) * dx + (z - a[1]) * dz) / L2, 0), 1) : 0;
		return Math.hypot(x - (a[0] + t * dx), z - (a[1] + t * dz));
	};
	const out: number[] = [];
	trees.forEach((t, i) => {
		const x = t[1];
		const z = t[3];
		const onBox = rings.some((r) => distance(r, x, z) <= TREE_CLEAR);
		const onWall =
			!onBox &&
			lines.some(({ P, r }) => {
				for (let k = 0; k + 1 < P.length; k++) if (toSegment(x, z, P[k] as [number, number], P[k + 1] as [number, number]) <= r + TREE_CLEAR) return true;
				return false;
			});
		if (onBox || onWall) out.push(i);
	});
	return out;
}
