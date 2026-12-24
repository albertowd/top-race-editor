// The models the editor places (models/catalogue.json, each model's .glb beside it): what each is, and its pictures (public/models, made by
// scripts/model-pictures.mjs: its icon, the same big on light and on dark grey, and the map's picture of it from above, at scale).

import catalogue from "../../models/catalogue.json";
import type { ObjectKind } from "./types";

export interface ModelInfo {
	id: string;
	/** the kind it is placed as */
	kind: string;
	label: string;
	description?: string;
	/** its file in models/ */
	file: string;
	/** metres: across (x), high (y), deep (z); its front looks along +z */
	size: number[];
	triangles: number;
	/** where it was made from */
	source: string;
	/** metres across its picture from above (the origin in its middle) */
	top?: number;
	/** a tree the track has placed that the catalogue has not (no pictures of it) */
	track?: boolean;
	/** a stack of things (tyres): how many its model is, metres from one to the next */
	stack?: { count: number; pitch: number };
	/** the collisions it may have */
	collision?: readonly string[];
	/** how it may be placed: one where clicked (place), panels along a curve (bend) */
	fits?: readonly string[];
}

/** tyres a stack is high at most (the objects' file's) */
export const TYRES_MAX = 10;

/** How high a model stands (m), a stack so many tyres high. */
export const heightOf = (m: Pick<ModelInfo, "size" | "stack">, tyres?: number): number =>
	(m.size[1] as number) + (m.stack ? ((tyres ?? m.stack.count) - m.stack.count) * m.stack.pitch : 0);

/** A painted tyre stack's colour on the map, by its model (a plain one: none, drawn dark as rubber). */
export const TYRE_TINTS: Readonly<Record<string, string>> = {
	tyre_stack_white: "#c9cdd6",
	tyre_stack_white_fresh: "#ffffff",
	tyre_stack_red: "#d8524c",
	tyre_stack_blue: "#3f7de0",
};

export const MODELS: readonly ModelInfo[] = catalogue.models;

/** the trees the track has placed of models the catalogue has not, learned as the track is read */
const TRACK_MODELS = new Map<string, ModelInfo>();

/** The trees the track has placed of models the catalogue has not, learned (their names, from what it has placed): placed as trees, after the catalogue's. */
export function learnTrackTrees(models: readonly string[]): void {
	for (const id of models) {
		if (TRACK_MODELS.has(id) || MODELS.some((e) => e.id === id)) continue;
		TRACK_MODELS.set(id, {
			id,
			kind: "trees",
			label: id,
			file: "",
			size: [2, 10, 2],
			triangles: 0,
			source: "the track’s trees",
			track: true,
		});
	}
}

const BASE = import.meta.env.BASE_URL;

/** The models of a kind, in the catalogue's order (then the track's trees it has not). */
export const modelsOf = (kind: ObjectKind): readonly ModelInfo[] => [
	...MODELS.filter((m) => m.kind === kind),
	...[...TRACK_MODELS.values()].filter((m) => m.kind === kind),
];

export const modelInfo = (id: string): ModelInfo | undefined => MODELS.find((m) => m.id === id) ?? TRACK_MODELS.get(id);

/** A model's icon: seen from its front-left and above (one the catalogue has not: its kind's). */
export const modelIcon = (id: string): string => {
	const t = TRACK_MODELS.get(id);
	return t ? kindIcon(t.kind as ObjectKind) : `${BASE}models/${id}.png`;
};

/** A model seen from straight above, as the map shows it (its top the way its front looks). */
export const modelTop = (id: string): string => `${BASE}models/${id}.top.png`;

/** The kinds whose icon is one of their models' (a static object: the chair's). */
const KIND_MODEL_ICONS: Partial<Record<ObjectKind, string>> = { statics: "chair" };

/** A kind's icon (a grid slot: a kart on its box...). */
export const kindIcon = (kind: ObjectKind): string => {
	const model = KIND_MODEL_ICONS[kind];
	return model ? `${BASE}models/${model}.png` : `${BASE}models/kind-${kind}.webp`;
};

/** The model that shows a kind big (a kind with no model of its own, a grid slot say: none). */
const KIND_SHOWN: Partial<Record<ObjectKind, string>> = {
	boards: "board",
	cones: "cone",
	fences: "fence_concrete",
	gantries: "gantry",
	karts: "kart",
	poles: "light_pole",
	sheds: "house_gable",
	statics: "chair",
	trees: "broad_0",
	tyres: "tyre_stack",
};

/** A picture's addresses, big: on light grey for a light window, on dark grey for a dark one. */
export interface BigPictures {
	light: string;
	dark: string;
}

const bigOf = (model: string): BigPictures => ({ light: `${BASE}models/${model}.light.png`, dark: `${BASE}models/${model}.dark.png` });

/** A kind's picture, big (none: its icon is all there is). */
export const kindBig = (kind: ObjectKind): BigPictures | undefined => {
	const model = KIND_SHOWN[kind];
	return model ? bigOf(model) : undefined;
};

/** A model's icon, big (one the catalogue has not: its kind's). */
export const modelBig = (id: string): BigPictures | undefined => {
	const t = TRACK_MODELS.get(id);
	return t ? kindBig(t.kind as ObjectKind) : bigOf(id);
};

/** A light of a model (the track's catalogue's): where its lamp is and the way it faces, in the model's own frame (right, up, forward: forward along its
 * heading, metres over the floor). */
export interface ModelLight {
	series: string;
	at: [number, number, number];
	/** none: all round (a building's lamp) */
	facing?: [number, number, number];
}

/** A model as the track's build makes it (the editor's catalogue, models/catalogue.json, as the engine gives it): what it is, the fits and collisions it
 * allows, its lights. */
export interface TrackModel {
	/** what it is (a tree: "tree") */
	kind?: string;
	label?: string;
	description?: string;
	size?: number[];
	fits?: string[];
	collision?: string[];
	lights?: ModelLight[];
	/** its outline from above, in its own frame (x across, z forward): rings x z x z ... (a building's) */
	outline?: number[][];
	/** a flat one's (paint on a road): the track's own picture of what it shows, a data URL, drawn on the map size[0] by size[2] in place of its picture */
	picture?: string;
}

/** The track's catalogue, by model id (empty where the track has none). */
export type TrackCatalogue = Record<string, TrackModel>;
