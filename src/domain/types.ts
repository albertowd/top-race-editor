// A track's roads as the editor has them (the engine's roads.json, see ROADS.md of the track). World: x grows west, z north, metres. Left and right are as seen
// going along a road from its first node.

import type { LightOptions } from "../engine/lightoptions";

export type Vec2 = [number, number];
export type Side = "left" | "right";
export type RoadEnd = "start" | "end";

/** A road's end bound to another road's end: one point, one going straight on into the other. */
export interface Joint {
	road: string;
	node: RoadEnd;
}

/** A node of a road's middle: a cubic Bezier piece runs from each node to the next, by their handles. */
export interface CurveNode {
	p: Vec2;
	in: Vec2;
	out: Vec2;
	left: number;
	right: number;
	/** its handles apart (else the one follows the other) */
	corner?: boolean;
	joint?: Joint;
}

/** a line's colour; red (a paint mark's only); concrete (a paint mark's only): a repair strip of it, worn flush with the road; black (a paint mark's only): a number on a white square */
export type LineColour = "white" | "yellow" | "red" | "green" | "concrete" | "grey" | "black";
export type LineStyle = "solid" | "dotted";

/** A painted line along a road's edge, from / to metres along the road (to: null for its end). */
export interface PaintLine {
	name?: string;
	side: Side;
	from?: number | null;
	to?: number | null;
	colour?: LineColour;
	style?: LineStyle;
	/** its middle in from the road's edge (m) */
	pad?: number;
	/** how wide (m) */
	w?: number;
	dash?: number;
	gap?: number;
}

export type KerbKind = "ramp" | "floor" | "concrete" | "round" | "ramp_concrete" | "ramp_pavers";
export type KerbEnd = "square" | "triangle";

/** A rumble going on along another road whose edge carries on from its road's. */
export interface KerbContinuation {
	road: string;
	side: Side;
	from: number;
	to: number;
	/** which end of that stretch is the rumble's own end */
	outer: "from" | "to";
}

/** A rumble (kerb) outside a road's edge, going outward. */
export interface Kerb {
	side: Side;
	from?: number | null;
	to?: number | null;
	kind: KerbKind;
	width?: number;
	inset?: number;
	start?: KerbEnd;
	end?: KerbEnd;
	taper?: number;
	/** a ramp + concrete rumble's concrete, behind its ramp (m) */
	back?: number;
	/** metres behind it, ramping down to its road's height (a kind ending raised; 0: none) */
	back_ramp?: number;
	/** a ramp + pavers rumble's ribbed concrete between its ramp and its pavers, of its back (m) */
	ribs?: number;
	before?: KerbContinuation;
	after?: KerbContinuation;
}

/** A run-off: asphalt along another road's edge. */
export interface Along {
	road: string;
	side: Side;
	from: number;
	to: number;
}

export type TextureMap = "along" | "flat";

export interface Road {
	name: string;
	material?: string;
	map?: TextureMap;
	curve?: CurveNode[];
	lines?: PaintLine[];
	kerbs?: Kerb[];
	along?: Along;
	width?: number;
	ease?: number;
	/** a run-off's width along its road: [s, width] */
	profile?: Vec2[];
	/** how it is banked along it: [s, degrees], + lower on its left, - on its right, eased from point to point (none: flat across) */
	banks?: Vec2[];
	/** laid as high as the backs of the other roads' rumbles beside it (a concrete path behind a kerb), its own with it (none: on its own height) */
	rumble_level?: boolean;
	/** the roads it leaves and joins (a branch) */
	joins?: (string | null)[];
	start_left?: Vec2;
	end_left?: Vec2;
	mesh?: string;
	// The page's own (the engine drops them when it saves):
	/** changed in shape since loaded */
	moved?: boolean;
	/** its curve fitted to its points by the engine */
	fitted?: boolean;
	/** its shape's key, as loaded */
	shape?: string;
	/** its name as loaded */
	was?: string;
	/** whatever else the track keeps on a road, kept as it is */
	[other: string]: unknown;
}

export interface Selection {
	r: number;
	n: number;
	line: number;
	kerb: number;
}

export const NO_SELECTION: Selection = Object.freeze({ r: -1, n: -1, line: -1, kerb: -1 });

export type Mode = "select" | "add" | "new" | "measure" | "place" | "bumps";

export type LayerName = "sat" | "ctx" | "draw" | "wire" | "lines" | "kerbs" | "names" | "surface" | "objects" | "night";
export type Layers = Record<LayerName, boolean>;

/** A box in the world: x and z, from and to. */
export interface Box {
	xmin: number;
	xmax: number;
	zmin: number;
	zmax: number;
}

// ---------------------------------------------------------------- the objects placed (the engine's objects.json)

/** A place something stands facing a way: heading in radians from +z towards +x (a kart's nose, a board's face). */
export interface Spot {
	x: number;
	z: number;
	heading: number;
	name?: string;
}

export interface Point {
	x: number;
	z: number;
}

/** A timing gate: the line between its left and right posts (AC_TIME_n_L, _R; named by its place, AC_TIME_n). */
export interface Gate {
	name?: string;
	left: Point;
	right: Point;
}

/** A layout's own spots and gates (the objects themselves list the layouts they are in). */
export interface LayoutObjects {
	/** the grid's slots, first to last (AC_START_n) */
	grid: Spot[];
	/** the pit boxes (AC_PIT_n) */
	pits: Spot[];
	/** the hotlap's start (AC_HOTLAP_START_0) */
	hotlap: Spot | null;
	/** where rFactor 2's safety car waits for its start (its AIW's AUX spots; none: on the pit lane before its exit, rf2/aiw.ts) */
	safety_car?: Spot | null;
	timing: Gate[];
	/** its racing lines (TRACK_FORMAT's "Racing lines"; editing/lines.ts) */
	lines?: RacingLines;
	/** its start line painted across the road at the front of its grid: chequered, or a single solid white line (none: none painted) */
	start_line?: StartLineStyle;
	/** its TV cameras, for the games' replays and trackside views (editing/cameras.ts), each filming its stretch of the fast line */
	cameras?: TvCamera[];
}

/** A TV camera: where it stands, how high over the ground, and the stretch of the layout's fast line it films, from `from` metres along it (from the fast
 * line's start) to where the next camera's starts. It looks at the car it follows; its zoom keeps the car about one size, or (fov) runs between two fields of
 * view, degrees: the narrower with the car far, the wider with it near. */
export interface TvCamera {
	name?: string;
	x: number;
	z: number;
	/** metres over the ground under it (a roof's camera: over the ground, not the roof) */
	height: number;
	/** metres along the fast line its stretch starts */
	from: number;
	fov?: [number, number];
	/** kept where it is, its stretch with it, when the cameras are placed again */
	locked?: boolean;
}

/** A layout's start line: chequered squares, or a single solid white line across the road. */
export type StartLineStyle = "checker" | "line";

/** A racing line: a curve as an object's (nodes with handles, no heights: the floor's), closed or not; the pit line's fork off the fast line and merge back
 * into it, metres along the fast line from its start. */
export interface RacingLine {
	curve: WallNode[];
	closed: boolean;
	leaves?: number;
	joins?: number;
}

/** A layout's fast line (closed: the way round its lap) and pit lane line. */
export interface RacingLines {
	fast?: RacingLine;
	pit?: RacingLine;
}

/** A node of an object's curve: as a road's, without widths. A tyre wall's may say what its stacks are from it on along the curve, till the next node that
 * says (an open wall's last node has nothing after it; a ring's last piece runs back to its first node): model, a tyre stack of another colour (none: as
 * before it, the wall's own from its first node), and tyres, how many high (none: as before it, the wall's own). So one wall of several colours and heights
 * is one curve: moving the node between two of them moves where one ends and the other starts. */
export type WallNode = Pick<CurveNode, "p" | "in" | "out" | "corner"> & { model?: string; tyres?: number };

/** How copies of a model go along a curve: upright, turned along it (place), or the model bent along it (bend). */
export type ObjectFit = "place" | "bend";

/** A tyre wall's protector: a sheet over one side of it or both, its top with it; tyres: so many of them high only, along the wall's foot. */
export interface Protector {
	side: "left" | "right" | "both";
	colour: "white" | "black" | "yellow" | "blue";
	tyres?: number;
}

/** What a car hits of an object: nothing; a box round it (static); it, knocked about (dynamic, as AC's cones); along a curve of them, a band (wall). */
export type ObjectCollision = "none" | "static" | "dynamic" | "wall" | "model";

/** Something placed (objects.json, version 3): a model of the catalogue (models/catalogue.json's id), one of it (a curve of one node, turned to heading) or
 * copies of it along a curve of Bezier pieces (as a road's middle): spacing metres apart at most, evenly (none: the model's depth), rows deep to its right;
 * closed: a last piece back to its first node. In the layouts listed (none: every layout, those made later too). */
export interface PlacedObject {
	name: string;
	model: string;
	curve: WallNode[];
	/** radians from +z towards +x: the way a single one's front looks */
	heading?: number;
	closed?: boolean;
	spacing?: number;
	rows?: number;
	fit?: ObjectFit;
	collision: ObjectCollision;
	layouts?: string[];
	/** the model scaled: across, up, deep (each 1 as it is) */
	scale?: [number, number, number];
	/** its model's lights not as their series are (off, or their strength, colour, range their own), by each light's place among its model's lights
	 * (engine/lightoptions.ts) */
	lights?: LightOptions;
	/** a tyre stack's: how many tyres high (none: as its model is) */
	tyres?: number;
	/** a tyre wall's rubber protector: the side of it it hangs over (as seen going along its curve), its colour */
	protector?: Protector;
	/** a board's: what its card says, drawn as large as fits it (none: what its name says, BOARD_PIT_2 says PIT) */
	text?: string;
}

/** Paint laid on the roads (every layout's): a line along a curve of Bezier pieces (as a tyre wall's: two nodes at least; closed: a last piece back to its
 * first node), width wide; dotted: dash metres painted, gap not; tapered: its end a triangle; filled: a ring's inside painted. Marks of one paint whose ends meet are painted as one line, their
 * corners mitred; where they overlap, painted once. */
export interface PaintMark {
	name: string;
	curve: WallNode[];
	closed?: boolean;
	width: number;
	colour: LineColour;
	style: LineStyle;
	dash?: number;
	gap?: number;
	/** a number painted in its line's place (a grid slot's, a pit box's): its digits size metres high round the line's middle, read along it from its first node
	 * to its last, its width their strokes' */
	number?: number;
	size?: number;
	/** metres its line narrows over to a point at its first node, at its last (a solid line's free end only; none or 0: square) */
	taper_start?: number;
	taper_end?: number;
	/** a ring's: the inside of it painted too (an area of paint, its line round its edge) */
	fill?: boolean;
}

/** A layout's models (the track file's `layouts`): their names in the order a game loads them, and the layout it was made from (its AC files and its own model
 * that one's until it has its own). */
export interface LayoutModels {
	models: string[];
	from?: string;
}

/** A paved area of its own shape (a car park, a lane): laid as a road's top is, its corners in order (x, z), no lines of its own (paint marks laid on it). */
export interface PavedArea {
	name: string;
	material: string;
	points: Vec2[];
}

/** How worn a track looks: new (its paint fresh, no rubber), almost new, used, very used. */
export type Wear = "new" | "almost_new" | "used" | "very_used";
export const WEARS: readonly Wear[] = ["new", "almost_new", "used", "very_used"];
/** How dark rubber laid on the roads is (none is no rubber mark at all). */
export type RubberWear = Exclude<Wear, "new">;
export const RUBBER_WEARS: readonly RubberWear[] = ["almost_new", "used", "very_used"];

/** How worn the track's paint is, and how dark new rubber marks are laid (each its own after). */
export interface TrackWear {
	paint?: Wear;
	rubber?: Wear;
}

/** Rubber the cars have laid on the roads (every layout's, as the paint is): a band along a curve of Bezier pieces (as a paint mark's: two nodes at least;
 * closed: on back to its first node), width wide on a straight (wider where it turns tight), as dark as its wear. */
export interface RubberMark {
	name: string;
	curve: WallNode[];
	closed?: boolean;
	width: number;
	wear: RubberWear;
}

/** What the AI lines are made for: its cars' width (m), which the lines keep clear of the road's edges and of the rumbles' raised parts by half of, and a
 * little. */
export interface AiSettings {
	width?: number;
}

/** Where on Earth the track is, for the sun, moon and stars in the games (degrees: north and east positive) and its clock's hours from UTC.
 * Each left out is the track's geotag's (elevation/location.json), its offset the longitude's nearest hour. */
export interface TrackPlace {
	latitude?: number;
	longitude?: number;
	utc_offset?: number;
}

/** The roads' surface made imperfect all over (millimetres, engine/roughness.ts): long waves (8 to 20 m), bumps (1.5 to 4 m), a ripple (a kart trembles on it),
 * and how far a tight bend's inside sits lower; its noise's seed. */
export interface SurfaceRoughness {
	waves?: number;
	bumps?: number;
	ripple?: number;
	camber?: number;
	seed?: number;
	/** how rough each place is, from onboard videos: [x, z, k] (k 1: as rough as the rest; 2: twice; 0.5: half), the bumps and ripple by k there (the waves by
	 * its square root), the rest as the levels say */
	map?: [number, number, number][];
}

/** The ground's picture in the games: the satellite photo as it is (the editor always draws it), or one generated from what covers the ground where in it
 * (engine/groundpicture.ts: none of its pixels in it). */
export type GroundPictureSource = "photo" | "generated";

export interface TrackObjects {
	version: number;
	/** the ground's picture in the games */
	ground?: {
		picture?: GroundPictureSource;
		/** a picture of the track's its covers are read from in place of the photo (its path from the track's root, over the photo's square) */
		covers?: string;
	};
	/** the roads' surface made imperfect all over */
	surface?: SurfaceRoughness;
	/** how worn the track looks (the paint, the rubber on the racing lines) */
	wear?: TrackWear;
	/** what the AI lines are made for */
	ai?: AiSettings;
	/** where on Earth the track is */
	place?: TrackPlace;
	/** the paved areas */
	areas?: PavedArea[];
	/** each layout's models (the page's, kept with the objects; saved apart, into the track file's layouts) */
	lists?: Record<string, LayoutModels>;
	/** the build's (the models it places), kept as they are */
	templates?: Record<string, unknown>;
	layouts: Record<string, LayoutObjects>;
	objects: PlacedObject[];
	marks: PaintMark[];
	/** the rubber laid on the roads */
	rubber?: RubberMark[];
}

/** The kinds of model (the catalogue's): what the sidebar sorts the objects by. */
export type ModelKind = "cones" | "boards" | "poles" | "tyres" | "trees" | "fences" | "sheds" | "statics" | "gantries" | "karts";
export type LayoutKind = "grid" | "pits" | "hotlap" | "safety_car" | "timing" | "cameras";
export type TrackKind = "marks" | "racepaint" | "rubber" | "areas";
/** the kinds laid along a curve on the roads: paint marks, the grid's, pit boxes' and start lines' paint (marks too, told by their names), rubber marks */
export type MarkKind = "marks" | "racepaint" | "rubber";
/** a layout's racing lines: its fast line, its pit lane line */
export type LineKind = "fast" | "pit";
export type ObjectKind = LayoutKind | TrackKind | ModelKind | LineKind;

/** Something picked: its kind, which (i: of an object kind, its place in the objects' list), and a part of it (j): a gate's post (0 left, 1 right), an object's
 * node (h: one of its handles), a mark's end (0 its start, 1 its far end); -1 the whole. */
export interface ObjectPick {
	kind: ObjectKind;
	i: number;
	j: number;
	h?: "in" | "out";
}
