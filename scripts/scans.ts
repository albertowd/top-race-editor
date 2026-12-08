// The scans of real things the editor's models and grounds are made from: Poly Haven's and ambientCG's (both CC0), each fetched once into the editor's
// build folder (build/polyhaven, build/ambientcg: never committed; what is made of them is, into its library), and read as RGBA.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync, inflateSync } from "node:zlib";

const EDITOR = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCANS = join(EDITOR, "build", "polyhaven");
const AMBIENTCG = join(EDITOR, "build", "ambientcg");

/** A picture, 0..1 a channel (RGBA). */
export type RGBA = { w: number; h: number; px: Float32Array };

/** A file fetched once to at. */
async function fetchedOnce(at: string, url: string): Promise<Buffer> {
	if (!existsSync(at)) {
		mkdirSync(dirname(at), { recursive: true });
		const r = await fetch(url, { headers: { "User-Agent": "top-race-editor" } });
		if (!r.ok) throw new Error(`${url}: ${r.status}`);
		writeFileSync(at, Buffer.from(await r.arrayBuffer()));
		console.log(`fetched ${url}`);
	}
	return readFileSync(at);
}

/** A Poly Haven scan's PNG (its 1k), fetched once. */
export async function scan(kind: "Textures" | "Models", asset: string, file: string, size: "1k" | "2k" = "1k"): Promise<Buffer> {
	return fetchedOnce(join(SCANS, file), `https://dl.polyhaven.org/file/ph-assets/${kind}/png/${size}/${asset}/${file}`);
}

/** A PNG of 8 or 16 bits a channel (grey, RGB, grey and alpha, RGBA; not interlaced) as RGBA, 0..1. */
export function decodePng(b: Buffer): RGBA {
	let at = 8;
	let [w, h, depth, type] = [0, 0, 0, 0];
	const data: Buffer[] = [];
	while (at < b.length) {
		const len = b.readUInt32BE(at);
		const kind = b.toString("ascii", at + 4, at + 8);
		const body = b.subarray(at + 8, at + 8 + len);
		if (kind === "IHDR") [w, h, depth, type] = [body.readUInt32BE(0), body.readUInt32BE(4), body[8] as number, body[9] as number];
		if (kind === "IDAT") data.push(body);
		at += 12 + len;
	}
	const ch = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[type];
	if (!ch || (depth !== 8 && depth !== 16)) throw new Error(`a PNG of depth ${depth}, type ${type}`);
	const raw = inflateSync(Buffer.concat(data));
	const bpp = (ch * depth) / 8;
	const stride = w * bpp;
	const rows = Buffer.alloc(h * stride);
	for (let y = 0; y < h; y++) {
		const f = raw[y * (stride + 1)] as number;
		const src = y * (stride + 1) + 1;
		for (let x = 0; x < stride; x++) {
			const a = x >= bpp ? (rows[y * stride + x - bpp] as number) : 0;
			const up = y > 0 ? (rows[(y - 1) * stride + x] as number) : 0;
			const c = x >= bpp && y > 0 ? (rows[(y - 1) * stride + x - bpp] as number) : 0;
			const v = raw[src + x] as number;
			let p = v;
			if (f === 1) p = v + a;
			else if (f === 2) p = v + up;
			else if (f === 3) p = v + ((a + up) >> 1);
			else if (f === 4) {
				const q = a + up - c;
				const [pa, pb, pc] = [Math.abs(q - a), Math.abs(q - up), Math.abs(q - c)];
				p = v + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c);
			}
			rows[y * stride + x] = p & 255;
		}
	}
	const px = new Float32Array(w * h * 4);
	const at8 = (i: number) => (depth === 16 ? (rows.readUInt16BE(i * 2) as number) / 65535 : (rows[i] as number) / 255);
	for (let k = 0; k < w * h; k++) {
		const c = (i: number) => at8(k * ch + i);
		const [r, g, bl, a] = ch === 1 ? [c(0), c(0), c(0), 1] : ch === 2 ? [c(0), c(0), c(0), c(1)] : ch === 3 ? [c(0), c(1), c(2), 1] : [c(0), c(1), c(2), c(3)];
		px.set([r, g, bl, a], k * 4);
	}
	return { w, h, px };
}

/** A file of an ambientCG material's 1k PNGs (its zip, fetched once): the one whose name ends with the given (Color.png, NormalGL.png, Roughness.png,
 * AmbientOcclusion.png, Displacement.png). */
export async function ambientCg(asset: string, ending: string): Promise<Buffer> {
	const zip = await fetchedOnce(join(AMBIENTCG, `${asset}_1K-PNG.zip`), `https://ambientcg.com/get?file=${asset}_1K-PNG.zip`);
	// (the zip's central directory, from its end record: each entry's name, method, sizes and where its local header is)
	let end = zip.length - 22;
	while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
	if (end < 0) throw new Error(`${asset}: not a zip`);
	const count = zip.readUInt16LE(end + 10);
	let at = zip.readUInt32LE(end + 16);
	for (let n = 0; n < count; n++) {
		const method = zip.readUInt16LE(at + 10);
		const packed = zip.readUInt32LE(at + 20);
		const [nameLen, extraLen, noteLen] = [zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32)];
		const local = zip.readUInt32LE(at + 42);
		const name = zip.toString("utf8", at + 46, at + 46 + nameLen);
		at += 46 + nameLen + extraLen + noteLen;
		if (!name.endsWith(`_${ending}`)) continue;
		const data = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
		const body = zip.subarray(data, data + packed);
		if (method === 0) return Buffer.from(body);
		if (method === 8) return inflateRawSync(body);
		throw new Error(`${asset}: ${name} packed by method ${method}`);
	}
	throw new Error(`${asset}: no file ending ${ending}`);
}
