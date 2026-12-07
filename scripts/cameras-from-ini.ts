// A track's TV cameras read into its track file from the cameras.ini its source/track gives each layout (written before the editor kept the cameras; then
// taken out of source/track: the build writes them from the track file). Each layout's AI line read from its last AC build (made from the same fast line),
// the ground's height from its models (track/models). Those named after --keep stand where they are when the cameras are placed again.
//
//   npm run cameras:from-ini -- <track folder> [--keep "Race control,Grandstand"] [--dry]
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { TrackObjects } from "../src/domain/types";
import { readAiFile } from "../src/engine/acai";
import { acFolder, floorTriangles, surfaceOf } from "../src/engine/acbuild";
import { camerasFromIni } from "../src/engine/camerasimport";
import type { MaterialLibrary } from "../src/engine/gltf";
import { libraryOf } from "../src/engine/materials";
import type { HostFiles } from "../src/engine/placehost";
import { type PyJson, plain } from "../src/engine/pyjson";
import { saveTrackObjects, trackObjects } from "../src/engine/trackdoc";
import { settingsOf, settingsPaths } from "../src/engine/trackfiles";

const files: HostFiles = {
	read: async (p) => new Uint8Array(readFileSync(p)),
	list: async (d) => readdirSync(d),
	size: async (p) => statSync(p).size,
	exists: async (p) => existsSync(p),
	write: async (p, b) => {
		mkdirSync(dirname(p), { recursive: true });
		writeFileSync(p, b);
	},
};

const args = process.argv.slice(2);
const project = args.find((a) => !a.startsWith("--"))?.replaceAll("\\", "/");
if (!project) throw new Error("usage: npm run cameras:from-ini -- <track folder> [--keep names] [--dry]");
const k = args.indexOf("--keep");
const keep = new Set((k >= 0 ? (args[k + 1] ?? "") : "Race control,Grandstand").split(",").map((s) => s.trim()));
const s = await settingsOf(files, project);
const models = `${project}/${(s.track.models as string | undefined) ?? "source/models"}`;
const library = (await libraryOf(files, project)) as MaterialLibrary;
const F = surfaceOf((await floorTriangles(files, models, library)).floor);
const y = (x: number, z: number) => F.y(x, z);
const { objects } = await trackObjects(files, s, models);
const o = plain(objects as PyJson) as unknown as TrackObjects;
const built = `${project}/build/ac/content/tracks/${acFolder((s.track.name as string | undefined) ?? project.split("/").pop() ?? "track")}`;
for (const [l, lay] of Object.entries(o.layouts)) {
	const ini = `${project}/source/track/${l}/data/cameras.ini`;
	const ai = `${built}/${l}/ai/fast_lane.ai`;
	const fast = lay.lines?.fast;
	if (!existsSync(ini) || !existsSync(ai) || !fast) {
		console.log(`${l}: skipped (${!existsSync(ini) ? "no cameras.ini" : !fast ? "no fast line" : "not built for AC"})`);
		continue;
	}
	const line = readAiFile(new Uint8Array(readFileSync(ai)));
	lay.cameras = camerasFromIni(readFileSync(ini, "utf8"), { fast, points: line.points, along: line.along, y }, keep);
	console.log(`${l}: ${lay.cameras.length} cameras (${lay.cameras.filter((c) => c.locked).length} kept where they are)`);
}
if (!args.includes("--dry")) {
	await saveTrackObjects(files, s, settingsPaths(s).backups, o);
	console.log(`written: ${s.trackFile}`);
}
