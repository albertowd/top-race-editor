// A layout's TV cameras in BeamNG, as its own levels' cinematic cameras are made: each camera an observer CameraBookmark (BeamNG's observer camera: from
// where it stands, looking at the car, its zoom by how far the car is), and along its stretch of the lap trigger boxes that switch to it when a car comes in
// (BeamNGTrigger's cameraOnEnter). Read from the AC build's cameras.ini of the layout (accameras.ts), on the AI line its IN_POINT and OUT_POINT are fractions
// of: the same cameras, the same stretches. Put in the layout's races' prefab: there only, not in free roam.

import { readAiFile } from "../acai";
import { iniSections } from "../camerasimport";
import { uuid5, type V3 } from "./races";

/** metres along the lap each trigger box covers (they overlap a little), across it, and high */
export const TRIGGER_STEP = 12;
const TRIGGER_WIDE = 18;
const TRIGGER_HIGH = 10;

const up = (p: V3, by: number): V3 => [p[0], p[1], p[2] + by];

/** A layout's cameras as BeamNG objects, its bookmarks and its trigger boxes, children of parent: ini, the AC build's cameras.ini; ai, its fast_lane.ai;
 * toLevel, a point of AC's axes in BeamNG's; ground, such a point put on the ground under it; lift, metres the level's objects are lifted. */
export function cameraObjects(
	layout: string,
	ini: string,
	ai: Uint8Array,
	toLevel: (x: number, y: number, z: number) => V3,
	ground: (p: V3) => V3,
	parent: string,
	lift: number,
): Record<string, unknown>[] {
	const line = readAiFile(ai);
	const n = line.along.length;
	if (n < 2) return [];
	const last = (n - 1) * 3;
	const P = line.points;
	const total = (line.along[n - 1] as number) + Math.hypot((P[0] as number) - (P[last] as number), (P[2] as number) - (P[last + 2] as number));
	const at = (k: number) => toLevel(P[k * 3] as number, P[k * 3 + 1] as number, P[k * 3 + 2] as number);
	const out: Record<string, unknown>[] = [];
	const obj = (cls: string, name: string, kw: Record<string, unknown>) => ({
		class: cls,
		name,
		persistentId: uuid5(`${layout}/camera/${name}`),
		__parent: parent,
		...kw,
	});
	iniSections(ini).forEach((c, k) => {
		const pos = (c.POSITION ?? "").split(",").map(Number);
		if (pos.length !== 3 || pos.some((v) => !Number.isFinite(v))) return;
		const cam = `tv_${layout}_${k}`;
		out.push(
			obj("CameraBookmark", cam, {
				dataBlock: "CameraBookmarkMarker",
				observer: "1",
				position: up(toLevel(...(pos as V3)), lift),
				internalName: c.NAME ?? cam,
			}),
		);
		// (its stretch: the AI line's points from its IN_POINT to its OUT_POINT, a box every TRIGGER_STEP metres)
		const a = Number(c.IN_POINT ?? 0) * total;
		const b = Number(c.OUT_POINT ?? 1) * total;
		const ks: number[] = [];
		for (let j = 0; j < n; j++) if ((line.along[j] as number) >= a && (line.along[j] as number) < b) ks.push(j);
		let from = 0;
		for (let t = 0; from < ks.length - 1; t++) {
			let to = from;
			while (to < ks.length - 1 && (line.along[ks[to] as number] as number) - (line.along[ks[from] as number] as number) < TRIGGER_STEP) to++;
			const p = at(ks[from] as number);
			const q = at(ks[to] as number);
			const dx = q[0] - p[0];
			const dy = q[1] - p[1];
			const len = Math.hypot(dx, dy);
			const [ux, uy] = len > 1e-6 ? [dx / len, dy / len] : [1, 0];
			const mid = ground([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.max(p[2], q[2])]);
			out.push(
				obj("BeamNGTrigger", `${cam}_trigger_${t}`, {
					TriggerType: "Box",
					cameraOnEnter: cam,
					defaultOnLeave: "0",
					debugInEditor: "0",
					ticking: "0",
					triggerColor: "255 192 0 45",
					position: up(mid, lift + TRIGGER_HIGH / 2 - 2),
					scale: [TRIGGER_WIDE, len + 2, TRIGGER_HIGH],
					// (its axes in turn: across, along the lap, up)
					rotationMatrix: [uy, -ux, 0, ux, uy, 0, 0, 0, 1],
				}),
			);
			from = to;
		}
	});
	return out;
}
