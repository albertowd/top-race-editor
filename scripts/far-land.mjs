// The land round a track out to where it is seen from it, for its terrain's `far` (src/engine/farland.ts): its heights from AWS Terrain Tiles and its pictures
// from Esri World Imagery, neither needing a key, over a square round the track's origin, placed through its location.json (x west, z north, turned by its
// theta). Run with Electron, for its picture decoder and JPEG:
//
//   npx electron scripts/far-land.mjs heights <track> HALF STEP OUT.json [--skip S] [--level FILE]
//       a height every STEP metres over -HALF..HALF (x and z); --skip: none inside -S..S (a finer file has them); --level: moved up or down so that over
//       FILE's points (a heights file of the track's) they are its heights, as the two surveys' zeros differ
//   npx electron scripts/far-land.mjs picture <track> HALF MPP OUT.jpg [--release R]
//       a picture MPP metres a pixel over -HALF..HALF, north up and west on the left (its first pixel at x HALF, z HALF), with OUT.json beside it; --release:
//       Esri's imagery as it was (World Imagery Wayback's release R, its waybackconfig.json's id), where today's shows the land as it seldom is (a flood)
//
// OUT is relative to the track's folder. Heights files are as the terrain's own: rows of x, z, lat, lon, elevation.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { app, nativeImage } from "electron";
import { createJiti } from "jiti";

const EDITOR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url);
/** the engine's PNG reader (src/engine/dds.ts), loaded once the app is ready */
let readPng;

/** the Earth's radius the tracks' locations use, metres */
const EARTH = 6378137;
const TILE = 256;
const HEIGHTS = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const WAYBACK = "https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/{release}/{z}/{y}/{x}";
/** tiles fetched at once */
const AT_ONCE = 6;

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const today = () => new Date().toISOString().slice(0, 10);

/** The track's location: (x, z) to latitude and longitude (location.json: east, north = R(theta) (-x, z) + (east, north), metres from its geotag). */
function locationOf(track) {
	const terrainFile = join(track, "tools", "reference", "terrain", "terrain.json");
	let terrain;
	try {
		terrain = JSON.parse(readFileSync(terrainFile, "utf8"));
	} catch {
		terrain = JSON.parse(readFileSync(join(track, "tools", "reference", "track.json"), "utf8")).terrain;
	}
	const file = join(track, terrain?.place?.location ?? "tools/reference/elevation/location.json");
	const L = JSON.parse(readFileSync(file, "utf8"));
	const [lat0, lon0] = L.geotag;
	const c = Math.cos(L.theta ?? 0);
	const s = Math.sin(L.theta ?? 0);
	return (x, z) => {
		const e = -x * c - z * s + (L.east ?? 0);
		const n = -x * s + z * c + (L.north ?? 0);
		return [lat0 + deg(n / EARTH), lon0 + deg(e / (EARTH * Math.cos(rad(lat0))))];
	};
}

/** Web Mercator pixels (the world's at zoom) of a latitude and longitude. */
function worldPx(lat, lon, zoom) {
	const n = TILE * 2 ** zoom;
	const s = Math.sin(rad(lat));
	return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}

const metresAPixel = (lat, zoom) => (2 * Math.PI * EARTH * Math.cos(rad(lat))) / (TILE * 2 ** zoom);

/** The least zoom (at most top) whose pixels are about as fine as mpp metres (a tenth coarser at most). */
function zoomFor(lat, mpp, top) {
	for (let z = 0; z <= top; z++) if (metresAPixel(lat, z) <= mpp * 1.1) return z;
	return top;
}

async function fetchBytes(url) {
	for (let attempt = 0; ; attempt++) {
		try {
			const r = await fetch(url, { headers: { "User-Agent": "top-race-editor" } });
			if (r.status === 404) return null;
			if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
			return new Uint8Array(await r.arrayBuffer());
		} catch (e) {
			if (attempt >= 3) throw new Error(`${url}: ${e.message}`);
			await new Promise((ok) => setTimeout(ok, 1000 * (attempt + 1)));
		}
	}
}

/** The tiles at zoom over the corners' (lat, lon) box, decoded by decode (bytes to [r, g, b] at a pixel), fetched AT_ONCE at a time. */
async function tilesOver(corners, zoom, url, decode) {
	const px = corners.map(([lat, lon]) => worldPx(lat, lon, zoom));
	const tx0 = Math.floor(Math.min(...px.map((p) => p[0])) / TILE) - 1;
	const tx1 = Math.floor(Math.max(...px.map((p) => p[0])) / TILE) + 1;
	const ty0 = Math.floor(Math.min(...px.map((p) => p[1])) / TILE) - 1;
	const ty1 = Math.floor(Math.max(...px.map((p) => p[1])) / TILE) + 1;
	const want = [];
	for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) want.push([x, y]);
	const tiles = new Map();
	let done = 0;
	const next = async () => {
		for (;;) {
			const t = want.pop();
			if (!t) return;
			const b = await fetchBytes(url.replace("{z}", zoom).replace("{x}", t[0]).replace("{y}", t[1]));
			tiles.set(`${t[0]}_${t[1]}`, b ? await decode(b) : null);
			done++;
			if (done % 25 === 0) process.stdout.write(`  ${done} of ${(tx1 - tx0 + 1) * (ty1 - ty0 + 1)} tiles\r`);
		}
	};
	await Promise.all(Array.from({ length: AT_ONCE }, next));
	console.log(`  ${done} tiles at zoom ${zoom}`);
	/** a pixel's [r, g, b] (world pixels at zoom), bilinear; null where a tile is missing */
	return (wx, wy) => {
		const fx = wx - 0.5;
		const fy = wy - 0.5;
		const x0 = Math.floor(fx);
		const y0 = Math.floor(fy);
		const a = fx - x0;
		const b = fy - y0;
		const out = [0, 0, 0];
		for (const [dx, dy, w] of [
			[0, 0, (1 - a) * (1 - b)],
			[1, 0, a * (1 - b)],
			[0, 1, (1 - a) * b],
			[1, 1, a * b],
		]) {
			const X = x0 + dx;
			const Y = y0 + dy;
			const t = tiles.get(`${Math.floor(X / TILE)}_${Math.floor(Y / TILE)}`);
			if (!t) return null;
			const i = ((Y - Math.floor(Y / TILE) * TILE) * TILE + (X - Math.floor(X / TILE) * TILE)) * t.channels;
			for (let c = 0; c < 3; c++) out[c] += w * t.data[i + t.order[c]];
		}
		return out;
	};
}

/** A PNG height tile (terrarium: R G B) as it is, no colour management. */
async function heightTile(b) {
	const p = await readPng(b);
	return { data: p.data, channels: p.data.length / (p.width * p.height), order: [0, 1, 2] };
}

/** A JPEG picture tile, by Chromium's decoder: BGRA. */
async function pictureTile(b) {
	const im = nativeImage.createFromBuffer(Buffer.from(b));
	const { width, height } = im.getSize();
	if (width !== TILE || height !== TILE) return null;
	return { data: im.toBitmap(), channels: 4, order: [2, 1, 0] };
}

const terrarium = (rgb) => rgb[0] * 256 + rgb[1] + rgb[2] / 256 - 32768;

async function heights(track, half, step, out, skip, levelFile) {
	const latlon = locationOf(track);
	const corners = [latlon(-half, -half), latlon(half, -half), latlon(-half, half), latlon(half, half)];
	const zoom = Math.min(15, zoomFor(corners[0][0], step / 1.5, 15));
	console.log(
		`heights: every ${step} m over ${2 * half} m square, AWS Terrain Tiles at zoom ${zoom} (${metresAPixel(corners[0][0], zoom).toFixed(1)} m a pixel)`,
	);
	const at = await tilesOver(corners, zoom, HEIGHTS, heightTile);
	const heightAt = (lat, lon) => {
		const rgb = at(...worldPx(lat, lon, zoom));
		return rgb ? terrarium(rgb) : null;
	};
	let shift = 0;
	if (levelFile) {
		const given = JSON.parse(readFileSync(join(track, levelFile), "utf8"));
		const d = given.rows.map((r) => r[4] - heightAt(r[2], r[3])).filter(Number.isFinite);
		d.sort((a, b) => a - b);
		shift = d[Math.floor(d.length / 2)] ?? 0;
		console.log(`  ${shift >= 0 ? "up" : "down"} ${Math.abs(shift).toFixed(2)} m, to ${levelFile}'s heights (the median of ${d.length} points)`);
	}
	const rows = [];
	const n = Math.round((2 * half) / step);
	for (let j = 0; j <= n; j++)
		for (let i = 0; i <= n; i++) {
			const x = -half + i * step;
			const z = -half + j * step;
			if (skip && Math.abs(x) < skip && Math.abs(z) < skip) continue;
			const [lat, lon] = latlon(x, z);
			const h = heightAt(lat, lon);
			if (h === null) continue;
			rows.push([x, z, Math.round(lat * 1e7) / 1e7, Math.round(lon * 1e7) / 1e7, Math.round((h + shift) * 1000) / 1000]);
		}
	const doc = {
		source: `AWS Terrain Tiles (terrarium, zoom ${zoom}; Mapzen, AWS Open Data), fetched ${today()}`,
		fetched: today(),
		grid_m: step,
		area_x_z: [
			[-half, half],
			[-half, half],
		],
		...(skip ? { left_out: `inside -${skip}..${skip}: finer heights there` } : {}),
		...(levelFile ? { levelled_m: Math.round(shift * 1000) / 1000, levelled_to: levelFile } : {}),
		columns: ["x", "z", "lat", "lon", "elevation"],
		rows,
	};
	const file = join(track, out);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, JSON.stringify(doc));
	console.log(`wrote ${out}: ${rows.length} points`);
}

async function picture(track, half, mpp, out, release) {
	const latlon = locationOf(track);
	const corners = [latlon(-half, -half), latlon(half, -half), latlon(-half, half), latlon(half, half)];
	const zoom = zoomFor(corners[0][0], mpp, 19);
	const side = Math.round((2 * half) / mpp);
	console.log(`picture: ${side} px a side, ${mpp} m a pixel, Esri World Imagery at zoom ${zoom} (${metresAPixel(corners[0][0], zoom).toFixed(2)} m a pixel)`);
	const at = await tilesOver(corners, zoom, release ? WAYBACK.replace("{release}", release) : IMAGERY, pictureTile);
	const bgra = Buffer.alloc(side * side * 4);
	let missing = 0;
	for (let row = 0; row < side; row++)
		for (let col = 0; col < side; col++) {
			const x = half - (col + 0.5) * mpp;
			const z = half - (row + 0.5) * mpp;
			let rgb = at(...worldPx(...latlon(x, z), zoom));
			if (!rgb) {
				missing++;
				rgb = [128, 128, 128];
			}
			const i = (row * side + col) * 4;
			bgra[i] = rgb[2];
			bgra[i + 1] = rgb[1];
			bgra[i + 2] = rgb[0];
			bgra[i + 3] = 255;
		}
	const file = join(track, out);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, nativeImage.createFromBitmap(bgra, { width: side, height: side }).toJPEG(90));
	writeFileSync(
		file.replace(/\.[^.]+$/, ".json"),
		`${JSON.stringify(
			{
				source: `Esri World Imagery${release ? ` (Wayback release ${release})` : ""}, zoom ${zoom}, fetched ${today()} (Esri, Maxar, Earthstar Geographics)`,
				area_x_z: [
					[-half, half],
					[-half, half],
				],
				metres_a_pixel: mpp,
				size: [side, side],
			},
			null,
			1,
		)}\n`,
	);
	console.log(`wrote ${out}${missing ? ` (${missing} pixels with no tile, grey)` : ""}`);
}

async function main() {
	({ readPng } = await jiti.import("../src/engine/dds.ts"));
	const args = process.argv.slice(process.argv.findIndex((a) => a.endsWith("far-land.mjs")) + 1);
	const flag = (name) => {
		const i = args.indexOf(name);
		if (i < 0) return undefined;
		const v = args[i + 1];
		args.splice(i, 2);
		return v;
	};
	const skip = Number(flag("--skip") ?? 0);
	const level = flag("--level");
	const release = flag("--release");
	const [what, track, half, each, out] = args;
	if (!out || !["heights", "picture"].includes(what))
		throw new Error("usage: far-land.mjs heights|picture <track> HALF STEP|MPP OUT [--skip S] [--level FILE]");
	const project = resolve(EDITOR, track);
	if (what === "heights") await heights(project, Number(half), Number(each), out, skip, level);
	else await picture(project, Number(half), Number(each), out, release);
}

// (no await at the top: Electron's ready never comes to a module waiting at its top)
app.disableHardwareAcceleration();
app
	.whenReady()
	.then(main)
	.then(
		() => app.exit(0),
		(e) => {
			console.error(e?.message ?? e);
			app.exit(1);
		},
	);
