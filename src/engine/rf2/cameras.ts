// A layout's TV cameras as rFactor 2's trackside cameras: its <layout>.cam, a TrackingCam each (Studio 397's "Camera File (CAM)": trackside, following the car),
// in rFactor's axes as the layout's AIW is (aiw.ts's Axes). rFactor switches to the camera whose activation point is nearest the car, so each camera has
// points along its stretch of the lap, ACTIVATION_STEP metres apart, from its start: the cut falls where the stretches meet. Its zoom follows the car (Flags1
// 1, auto zoom) between its widest and narrowest field of view (accameras.ts's, the same as AC's). The blocks' keys and their order as Studio 397's example
// and rF2camtool write them; positions as the AIW's, not negated (rF2camtool says the CAM's are; nothing of Studio 397's does): to be checked in rFactor.

import type { CameraShot } from "../accameras";
import type { Axes } from "./aiw";

/** metres along the lap between a camera's activation points, and how far round each one it is taken */
export const ACTIVATION_STEP = 20;
const ACTIVATION_RADIUS = 15;

const f6 = (v: number) => v.toFixed(6);
const v6 = (v: readonly number[]) => v.map(f6).join(", ");

/** The shots' cameras as rFactor 2's CAM file (CRLF lines); points: the AI line's (AC's axes), along: how far along each is. */
export function rf2CamText(shots: readonly CameraShot[], points: Float32Array, along: Float32Array, axes: Axes): string {
	const L: string[] = ["//[[gMa1.002f (c)2016    ]] [[            ]]"];
	shots.forEach((s, k) => {
		const at = axes(...s.at);
		const f = axes(...s.forward);
		const pitch = Math.atan2(f[1], Math.hypot(f[0], f[2]));
		const yaw = (Math.atan2(-f[0], f[2]) + 2 * Math.PI) % (2 * Math.PI);
		// (its activation points: every ACTIVATION_STEP metres along its stretch, from its start)
		const acts: number[] = [];
		let last = -Infinity;
		for (const j of s.ks) {
			const a = along[j] as number;
			if (acts.length && Math.abs(a - last) < ACTIVATION_STEP) continue;
			acts.push(j);
			last = a;
		}
		const [narrow, wide] = s.fov;
		L.push(
			`TrackingCam=TV_${String(k + 1).padStart(3, "0")}`,
			"{",
			`  Fov=(${f6(wide)}, ${f6(narrow)})`,
			"  Clear=FALSE",
			"  Color=(0, 0, 0)",
			`  ClipPlanes=(${f6(0.5)}, ${f6(2000)})`,
			`  LODMultiplier=(${f6(6)})`,
			`  Size=(${f6(1)}, ${f6(1)})`,
			`  Center=(${f6(0.5)}, ${f6(0.5)})`,
			`  MipmapLODBias=(${f6(0)})`,
			"  Flags1=(1)",
			"  Flags2=(0)",
			"  ValidPaths=(0)",
			'  SoundName=""',
			"  SoundParams=(1.000,1,15)",
			"  MinShadowRange=(0.100)",
			"  MaxShadowRange=(600.000)",
			"  ShadowSplitRatio=(0.850)",
			"  mPostProcessPresetIndex=(3)",
			...Array.from({ length: 4 }, () => "  ShadowParams=(0.000050,1.000,100.000)"),
			"  ShadowParams=(0.000050,1.000,0.000)",
			...Array.from({ length: 3 }, () => "  ShadowParams=(0.000000,0.000,0.000)"),
			`  Position=(${v6(at)})`,
			`  Orientation=(${f6(pitch)}, ${f6(yaw)}, ${f6(0)})`,
			...acts.flatMap((j) => [
				`  ActivationLocation=(${v6(axes(points[j * 3] as number, points[j * 3 + 1] as number, points[j * 3 + 2] as number))})`,
				`  ActivationRadius=(${f6(ACTIVATION_RADIUS)})`,
			]),
			`  ListenerVol=(${f6(1.2)})`,
			`  RainVol=(${f6(1)})`,
			"  Groups=1",
			`  TrackingRate=(${f6(18)})`,
			`  PositionOffset=(${v6([0, 0, 0])})`,
			`  MovementRate=(${f6(0)})`,
			`  MinimumFOV=(${f6(narrow)})`,
			`  MaximumZoomFactor=(${f6(0.1)})`,
			"}",
		);
	});
	return `${L.join("\r\n")}\r\n`;
}
