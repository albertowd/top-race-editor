// The models' pictures (public/models), drawn from each catalogue model's .glb as the build reads it (its parts but its hull, those it draws near): its icon,
// <id>.png, seen from its front-left and above, the same big on light grey and on dark grey, <id>.light.png and <id>.dark.png, shown while the mouse rests on the
// icon, and its picture from straight above, <id>.top.png, its front at the picture's top, `top` metres across with the model's origin in its middle, as the map draws it; the icon on nothing (transparent), lit as in a
// studio, each material as it shines (FINISHES: its glass, its steel, its paint); the one from above flat shaded, on nothing. Each material is coloured with its own picture: the model's
// texture, else the material library's colour picture (the editor's, models/library, with a track's over it where one is given), sampled at its points' UVs;
// else a plain colour of its name. The catalogue's `top` is written as drawn.
//
//   npm run pictures [-- [--track <the track's folder>] [model id ...]]
//
// With --track, its material library's materials and pictures are drawn over the editor's (its own look of them).

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { createJiti } from "jiti";
import { readJpeg } from "./jpeg.mjs";

const EDITOR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MODELS = join(EDITOR, "models").split("\\").join("/");
const PICTURES = join(EDITOR, "public", "models");
const CATALOGUE = join(MODELS, "catalogue.json");

/** the icon's side, in pixels */
const ICON = 128;
/** the big ones', and the greys they are on: a light window's and a dark one's (a tyre seen on the dark, a white van on the light) */
const BIG = 512;
const GREYS = { light: 226, dark: 74 };
/** the picture from above: pixels a metre, its side at least and at most */
const TOP_PPM = 12;
const TOP_MIN = 48;
const TOP_MAX = 1024;
/** each pixel drawn of so many by so many, for smooth edges */
const FINE = 3;

const jiti = createJiti(import.meta.url);
const { catalogue, loadTemplate } = await jiti.import("../src/engine/templates.ts");
const { libraryOf } = await jiti.import("../src/engine/materials.ts");
const { withEditorLibrary } = await jiti.import("../src/engine/editorlibrary.ts");
const { readPng } = await jiti.import("../src/engine/dds.ts");

// ---- what to draw ----------------------------------------------------------------------------------------------

const args = process.argv.slice(2);
const trackAt = args.indexOf("--track");
// (no track given: one with nothing of its own, so the editor's library alone)
const track = (trackAt >= 0 ? resolve(args[trackAt + 1]) : join(MODELS, "library", "no-track")).split("\\").join("/");
const only = args.filter((_, i) => trackAt < 0 || (i !== trackAt && i !== trackAt + 1));

const files = withEditorLibrary(
	{
		read: async (p) => new Uint8Array(readFileSync(p)),
		exists: async (p) => existsSync(p),
		list: async (d) => readdirSync(d),
		size: async (p) => statSync(p).size,
		write: async () => {
			throw new Error("the pictures write nothing into a track");
		},
	},
	`${MODELS}/library`,
);
const textures = `${track}/source/textures`;
const src = { ...files, editorModels: MODELS, library: await libraryOf(files, track), textures };
const library = JSON.parse(new TextDecoder().decode(await files.read(`${track}/source/materials.json`))).materials ?? {};

// ---- pictures read and written ---------------------------------------------------------------------------------

/** A picture's pixels, RGBA (a PNG's or a JPEG's; null: neither, or not read). */
async function decode(bytes) {
	try {
		if (bytes[0] === 0x89 && bytes[1] === 0x50) {
			const im = await readPng(bytes);
			if (im.mode === "RGBA") return im;
			const data = new Uint8Array(im.width * im.height * 4);
			for (let i = 0; i < im.width * im.height; i++) {
				data.set(im.data.subarray(i * 3, i * 3 + 3), i * 4);
				data[i * 4 + 3] = 255;
			}
			return { width: im.width, height: im.height, data };
		}
		if (bytes[0] === 0xff && bytes[1] === 0xd8) return readJpeg(bytes);
	} catch (e) {
		console.warn(`  a picture not read: ${e.message}`);
	}
	return null;
}

const CRC = new Int32Array(256).map((_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c;
});
const crc32 = (b) => {
	let c = -1;
	for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
	return (c ^ -1) >>> 0;
};

/** RGBA pixels as a PNG, each row filtered the way it packs smallest. */
function png(width, height, rgba) {
	const stride = width * 4;
	const raw = new Uint8Array(height * (stride + 1));
	const row = new Uint8Array(stride);
	for (let y = 0; y < height; y++) {
		let best = null;
		let bestSum = Infinity;
		for (let f = 0; f < 5; f++) {
			let sum = 0;
			for (let x = 0; x < stride; x++) {
				const v = rgba[y * stride + x];
				const a = x >= 4 ? rgba[y * stride + x - 4] : 0;
				const u = y ? rgba[(y - 1) * stride + x] : 0;
				const c = y && x >= 4 ? rgba[(y - 1) * stride + x - 4] : 0;
				let p = v;
				if (f === 1) p = v - a;
				else if (f === 2) p = v - u;
				else if (f === 3) p = v - ((a + u) >> 1);
				else if (f === 4) {
					const q = a + u - c;
					const pa = Math.abs(q - a);
					const pb = Math.abs(q - u);
					const pc = Math.abs(q - c);
					p = v - (pa <= pb && pa <= pc ? a : pb <= pc ? u : c);
				}
				row[x] = p & 255;
				sum += row[x] < 128 ? row[x] : 256 - row[x];
			}
			if (sum < bestSum) {
				bestSum = sum;
				best = [f, Uint8Array.from(row)];
			}
		}
		raw[y * (stride + 1)] = best[0];
		raw.set(best[1], y * (stride + 1) + 1);
	}
	const chunk = (type, body) => {
		const out = new Uint8Array(12 + body.length);
		const dv = new DataView(out.buffer);
		dv.setUint32(0, body.length);
		out.set(new TextEncoder().encode(type), 4);
		out.set(body, 8);
		dv.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
		return out;
	};
	const head = new Uint8Array(13);
	const dv = new DataView(head.buffer);
	dv.setUint32(0, width);
	dv.setUint32(4, height);
	head.set([8, 6, 0, 0, 0], 8);
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk("IHDR", head),
		chunk("IDAT", deflateSync(raw, { level: 9 })),
		chunk("IEND", new Uint8Array(0)),
	]);
}

// ---- each material's colour ------------------------------------------------------------------------------------

const decoded = new Map();
const once = (key, make) => {
	if (!decoded.has(key)) decoded.set(key, make());
	return decoded.get(key);
};

/** A plain colour of a name: a quiet one, the same each time. */
function plain(name) {
	let h = 0;
	for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
	const hue = (h % 360) / 360;
	const k = (n) => (n + hue * 12) % 12;
	const f = (n) => 0.62 - 0.12 * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
	return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** How materials shine, by their names (the first that fits; none of them says, the editor's models' own say nothing): its highlight's strength and how tight
 * it is, how much of the studio it mirrors looked at straight on, and whether what it mirrors takes its colour (a metal). */
const FINISHES = [
	[/glass|tint|window|solar|timing|page/i, { spec: 0.9, exp: 140, mirror: 0.16 }],
	[/rubber|tyre|grip|seat|hose|protector/i, { spec: 0.3, exp: 7, mirror: 0.06 }],
	[/needle|leaf|leaves|bark|foliage|euca|broad|palm|pine|bamboo/i, { spec: 0.06, exp: 10, mirror: 0 }],
	[/concrete|plaster|brick|wood|block|slab|ground|rock|pole$|plank|tiles|fabric|backdrop|coping|pillar/i, { spec: 0.07, exp: 10, mirror: 0.01 }],
	[/steel|alu|rim|metal|disc|sprocket|chain|exhaust|flashing|frame|wire|post|tank|anodized|caliper/i, { spec: 0.55, exp: 36, mirror: 0.22, metal: true }],
	[
		/van|livery|lamp|globe|stripe|plastic|cabin|podium|red|blue|green|amber|orange|door|housing|cover|sign|board|engine|cone|drum/i,
		{ spec: 0.5, exp: 60, mirror: 0.06 },
	],
	[/roof|sheet|cladding|wall|white|paint|fascia|pylon/i, { spec: 0.22, exp: 24, mirror: 0.04 }],
];
const PLAIN_FINISH = { spec: 0.14, exp: 16, mirror: 0.02 };
const finishOf = (name) => FINISHES.find(([fits]) => fits.test(name))?.[1] ?? PLAIN_FINISH;

/** A part's look: its picture (null: none), its colour where it has none, and how its alpha counts. */
async function lookOf(part) {
	const name = part.material;
	const m = part.from?.materials.find((x) => x.name === name);
	if (m) {
		const t = m.textures.find((x) => x.sampler === "txDiffuse");
		const bytes = t && part.from.textures.find((x) => x.name === t.name)?.data;
		const pic = bytes?.length
			? await once(
					part.from.textures.find((x) => x.name === t.name),
					() => decode(bytes),
				)
			: null;
		const alpha = m.alpha_tested ? "mask" : m.blend ? "blend" : "opaque";
		if (pic) return { pic, colour: average(pic), alpha };
	}
	const lib = library[name];
	if (lib?.colour && (await files.exists(`${textures}/${lib.colour}`))) {
		const pic = await once(`lib:${lib.colour}`, async () => decode(await files.read(`${textures}/${lib.colour}`)));
		if (pic) return { pic, colour: average(pic), alpha: lib.alpha ?? "opaque" };
	}
	return { pic: null, colour: plain(name), alpha: "opaque" };
}

function average(pic) {
	let r = 0;
	let g = 0;
	let b = 0;
	let n = 0;
	const step = Math.max(1, Math.floor((pic.width * pic.height) / 4096));
	for (let i = 0; i < pic.width * pic.height; i += step) {
		if (pic.data[i * 4 + 3] < 128) continue;
		r += pic.data[i * 4];
		g += pic.data[i * 4 + 1];
		b += pic.data[i * 4 + 2];
		n++;
	}
	return n ? [r / n, g / n, b / n] : [160, 160, 160];
}

// ---- drawing ---------------------------------------------------------------------------------------------------

/** The model's triangles to draw: its parts but its hull, those it does not draw and those drawn only far; each corner's point and UV, the part's look. */
async function trianglesOf(meta, parts) {
	const out = [];
	for (const p of parts) {
		if (p.part === meta.hull || p.seen === false) continue;
		const lod = meta.lods?.[p.part];
		if (lod && lod[0] > 0) continue;
		const look = { ...(await lookOf(p)), finish: finishOf(p.material) };
		for (let f = 0; f < p.F.length; f += 3) {
			const c = [p.F[f], p.F[f + 1], p.F[f + 2]].map((i) => [
				p.V[i * 11],
				p.V[i * 11 + 1],
				p.V[i * 11 + 2],
				p.V[i * 11 + 6],
				p.V[i * 11 + 7],
				p.V[i * 11 + 3],
				p.V[i * 11 + 4],
				p.V[i * 11 + 5],
			]);
			out.push({ c, look });
		}
	}
	return out;
}

const norm = (v) => {
	const l = Math.hypot(...v) || 1;
	return v.map((x) => x / l);
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The studio a shiny thing mirrors, along a way out of it (r): its light floor, its bright horizon, its grey ceiling, and the big soft lamp at the light. */
function studio(x, y, z, light) {
	const sky = y > 0 ? 0.82 - 0.34 * y : 0.82 + 0.62 * Math.max(-1, y * 1.6);
	const lamp = Math.min(1, Math.max(0, (x * light[0] + y * light[1] + z * light[2] - 0.72) / 0.16));
	return Math.max(0.12, sky) * 200 + lamp * lamp * (3 - 2 * lamp) * 75;
}

/** A point of a shiny picture lit: its colour (rgb, 0 to 255) under the light, its highlight and what it mirrors of the studio, seen along -eye; returns how
 * much of it is mirror (a glass shows that much more). n: its normal, turned to the eye. */
function shine(rgb, n, eye, light, finish) {
	const nv = Math.max(0, dot(n, eye));
	const nl = dot(n, light);
	// (the light, the sky's share from above, a little back from the floor)
	const lit = 0.34 + 0.2 * (n[1] * 0.5 + 0.5) + 0.58 * Math.max(0, nl);
	const h = norm([light[0] + eye[0], light[1] + eye[1], light[2] + eye[2]]);
	const high = finish.spec * Math.max(0, dot(n, h)) ** finish.exp * 255;
	const mirror = finish.mirror + (Math.min(0.75, finish.mirror * 5) - finish.mirror) * (1 - nv) ** 4;
	const seen = studio(2 * nv * n[0] - eye[0], 2 * nv * n[1] - eye[1], 2 * nv * n[2] - eye[2], light);
	for (let j = 0; j < 3; j++) {
		const own = rgb[j];
		const back = finish.metal ? seen * (0.35 + (0.65 * own) / 255) : seen;
		rgb[j] = Math.min(255, own * lit * (1 - mirror) + back * mirror + high);
	}
	return Math.min(1, mirror + high / 255);
}

/** The triangles drawn on a picture side by side pixels: seen along -back (right and up the picture's), each point at (centre + its right * scale, centre - its
 * up * scale), lit from light, flat, or as its materials shine (shiny); RGBA, its alpha how much of each pixel is covered. */
function draw(tris, side, view, light, shiny = false) {
	const W = side * FINE;
	const depth = new Float32Array(W * W).fill(-Infinity);
	const colour = new Float32Array(W * W * 4);
	const { right, up, back, scale, cx, cy } = view;
	const opaque = tris.filter((t) => t.look.alpha !== "blend");
	const blended = tris.filter((t) => t.look.alpha === "blend");
	for (const [list, blend] of [
		[opaque, false],
		[blended, true],
	])
		for (const t of list) {
			const P = t.c.map((q) => [(cx + dot(q, right) * scale) * FINE, (cy - dot(q, up) * scale) * FINE, dot(q, back), q[3], q[4]]);
			// (flat: the face's own normal, turned to the eye; lit, never quite dark)
			let n = norm(cross(sub(t.c[1], t.c[0]), sub(t.c[2], t.c[0])));
			if (dot(n, back) < 0) n = n.map((x) => -x);
			const shade = Math.min(1.08, 0.5 + 0.58 * Math.max(0, dot(n, light)));
			// (each corner's own normal, on the side the face is seen from; none: the face's)
			const N = t.c.map((q) => {
				const own = norm([q[5], q[6], q[7]]);
				const k = dot(own, n);
				return Math.abs(k) < 0.05 ? n : k < 0 ? own.map((x) => -x) : own;
			});
			raster(P, W, (i, b0, b1, b2) => {
				const z = b0 * P[0][2] + b1 * P[1][2] + b2 * P[2][2];
				if (z <= depth[i]) return;
				let rgb = t.look.colour;
				let a = 1;
				const pic = t.look.pic;
				if (pic) {
					const u = b0 * P[0][3] + b1 * P[1][3] + b2 * P[2][3];
					const v = b0 * P[0][4] + b1 * P[1][4] + b2 * P[2][4];
					const x = Math.min(pic.width - 1, Math.floor((u - Math.floor(u)) * pic.width));
					const y = Math.min(pic.height - 1, Math.floor((v - Math.floor(v)) * pic.height));
					const o = (y * pic.width + x) * 4;
					rgb = [pic.data[o], pic.data[o + 1], pic.data[o + 2]];
					if (t.look.alpha !== "opaque") a = pic.data[o + 3] / 255;
				}
				if (t.look.alpha === "mask" && a < 0.5) return;
				let lit = shade;
				if (shiny) {
					// (seen from a camera not far, so a flat face mirrors a little different things along it)
					const dx = (((i % W) + 0.5) / W - 0.5) * 0.7;
					const dy = (0.5 - (Math.floor(i / W) + 0.5) / W) * 0.7;
					const eye = norm([0, 1, 2].map((j) => back[j] - right[j] * dx - up[j] * dy));
					const at = norm([0, 1, 2].map((j) => b0 * N[0][j] + b1 * N[1][j] + b2 * N[2][j]));
					rgb = [...rgb];
					const mirror = shine(rgb, at, eye, light, t.look.finish);
					if (blend) a = Math.max(a, mirror);
					lit = 1;
				}
				if (!blend) {
					depth[i] = z;
					a = 1;
				} else a = Math.max(a, 0.35);
				const k = i * 4;
				for (let j = 0; j < 3; j++) colour[k + j] = colour[k + j] * (1 - a) + Math.min(255, rgb[j] * lit) * a;
				colour[k + 3] = colour[k + 3] * (1 - a) + a;
			});
		}
	// (each pixel the mean of its fine ones, its colour weighed by how much each is covered)
	const out = new Uint8Array(side * side * 4);
	for (let y = 0; y < side; y++)
		for (let x = 0; x < side; x++) {
			const s = [0, 0, 0, 0];
			for (let j = 0; j < FINE; j++)
				for (let i = 0; i < FINE; i++) {
					const k = ((y * FINE + j) * W + x * FINE + i) * 4;
					for (let c = 0; c < 4; c++) s[c] += colour[k + c];
				}
			const o = (y * side + x) * 4;
			const covered = s[3] / (FINE * FINE);
			// (the colours were laid over nothing: each already weighed by how much it covers)
			for (let c = 0; c < 3; c++) out[o + c] = s[3] > 0 ? Math.round(Math.min(255, s[c] / s[3])) : 0;
			out[o + 3] = Math.round(covered * 255);
		}
	return out;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Each pixel a triangle covers (its middle inside), with its weights at the corners. */
function raster(P, W, put) {
	const [a, b, c] = P;
	const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
	if (Math.abs(area) < 1e-9) return;
	const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
	const x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
	const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
	const y1 = Math.min(W - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
	for (let y = y0; y <= y1; y++)
		for (let x = x0; x <= x1; x++) {
			const px = x + 0.5;
			const py = y + 0.5;
			const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
			const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
			const w2 = 1 - w0 - w1;
			if (w0 < 0 || w1 < 0 || w2 < 0) continue;
			put(y * W + x, w0, w1, w2);
		}
}

/** Its icon: seen from its front-left (its own left, +x, on the right) and above, the whole of it filling the square, side pixels across. */
function icon(tris, side) {
	const az = (35 * Math.PI) / 180;
	const el = (28 * Math.PI) / 180;
	const back = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
	const right = norm(cross([0, 1, 0], back));
	const up = cross(back, right);
	let lo = [Infinity, Infinity];
	let hi = [-Infinity, -Infinity];
	for (const t of tris)
		for (const q of t.c) {
			const p = [dot(q, right), -dot(q, up)];
			lo = [Math.min(lo[0], p[0]), Math.min(lo[1], p[1])];
			hi = [Math.max(hi[0], p[0]), Math.max(hi[1], p[1])];
		}
	const scale = (side * 0.9) / Math.max(hi[0] - lo[0], hi[1] - lo[1], 1e-6);
	const view = {
		right,
		up,
		back,
		scale,
		cx: side / 2 - ((lo[0] + hi[0]) / 2) * scale,
		cy: side / 2 - ((lo[1] + hi[1]) / 2) * scale,
	};
	// (lit from above the eye, a little from its left)
	const light = norm([0, 1, 2].map((j) => right[j] * -0.35 + up[j] * 0.75 + back[j] * 0.55));
	return draw(tris, side, view, light, true);
}

/** A picture laid on a plain grey, nothing of it see-through. */
function laidOn(rgba, grey) {
	const out = new Uint8Array(rgba.length).fill(255);
	for (let i = 0; i < rgba.length; i += 4) {
		const a = rgba[i + 3] / 255;
		for (let c = 0; c < 3; c++) out[i + c] = Math.round(rgba[i + c] * a + grey * (1 - a));
	}
	return out;
}

/** Its picture from above: its front at the top (its own left, +x, on the left), top metres across. */
function fromAbove(tris, top) {
	const side = Math.max(TOP_MIN, Math.min(TOP_MAX, Math.round(top * TOP_PPM)));
	const view = { right: [-1, 0, 0], up: [0, 0, 1], back: [0, 1, 0], scale: side / top, cx: side / 2, cy: side / 2 };
	return { side, rgba: draw(tris, side, view, norm([0.35, 1, 0.45])) };
}

/** Metres across its picture from above: twice its farthest point from its origin, across or along, and a little. */
function topOf(tris) {
	let r = 0;
	for (const t of tris) for (const q of t.c) r = Math.max(r, Math.abs(q[0]), Math.abs(q[2]));
	return Math.max(0.2, Math.ceil(r * 2 * 1.04 * 10) / 10);
}

// ---- every model -----------------------------------------------------------------------------------------------

const cat = await catalogue(src);
const ids = only.length ? only : Object.keys(cat);
const tops = {};
for (const id of ids) {
	const meta = cat[id];
	if (!meta) throw new Error(`the catalogue has no ${id}`);
	const tris = await trianglesOf(meta, await loadTemplate(src, meta));
	const top = topOf(tris);
	const above = fromAbove(tris, top);
	writeFileSync(join(PICTURES, `${id}.png`), png(ICON, ICON, icon(tris, ICON)));
	const big = icon(tris, BIG);
	for (const [theme, grey] of Object.entries(GREYS)) writeFileSync(join(PICTURES, `${id}.${theme}.png`), png(BIG, BIG, laidOn(big, grey)));
	writeFileSync(join(PICTURES, `${id}.top.png`), png(above.side, above.side, above.rgba));
	tops[id] = top;
	console.log(`${id}: ${tris.length} triangles, ${top} m across from above (${above.side} px)`);
}

// (each model's top, in its catalogue's text as it is)
const was = readFileSync(CATALOGUE, "utf-8");
let text = was;
for (const [id, top] of Object.entries(tops)) {
	const start = text.indexOf(`"id": "${id}"`);
	const next = text.indexOf('"id": "', start + 1);
	const end = next < 0 ? text.length : next;
	const block = text.slice(start, end);
	const made = /"top": [\d.]+/.test(block)
		? block.replace(/"top": [\d.]+/, `"top": ${top}`)
		: block.replace(/("size": \[[^\]]*\],\n)(\s*)/, `$1$2"top": ${top},\n$2`);
	text = text.slice(0, start) + made + text.slice(end);
}
if (text !== was) writeFileSync(CATALOGUE, text);
