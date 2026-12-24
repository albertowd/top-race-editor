// A model's file closed for the games, in place: what can be seen from behind in it gets a cap or a back (src/engine/closed.ts says how and why). For a model
// with no script, one cut out of a track's own model; the model scripts close theirs as they write them.
//
//   npm run model:close -- [--dry] <model id> ...     (--dry: told, not written)
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Closed, closeMeshes, type Mesh } from "../src/engine/closed";

interface Gltf {
	accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; min?: number[]; max?: number[] }[];
	bufferViews: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number }[];
	buffers: { byteLength: number }[];
	images?: { bufferView?: number }[];
	materials?: { name?: string; alphaMode?: string }[];
	meshes: { name?: string; primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number }[] }[];
	nodes?: { matrix?: number[]; rotation?: number[]; scale?: number[]; translation?: number[] }[];
}
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** A .glb's solid parts closed (closeMeshes), written back: its other bytes (pictures, names, extras) as they were. */
export function closeGlb(file: Uint8Array): { glb: Buffer; closed: Closed; triangles: number } {
	const b = Buffer.from(file);
	const jsonLength = b.readUInt32LE(12);
	const doc = JSON.parse(b.subarray(20, 20 + jsonLength).toString("utf8")) as Gltf;
	const bin = b.subarray(20 + jsonLength + 8, 20 + jsonLength + 8 + b.readUInt32LE(20 + jsonLength));
	if (doc.nodes?.some((nd) => nd.matrix || nd.rotation || nd.scale || nd.translation)) throw new Error("its parts are moved or turned: not read here");
	const read = (i: number): number[] => {
		const a = doc.accessors[i] as Gltf["accessors"][number];
		const v = doc.bufferViews[a.bufferView] as Gltf["bufferViews"][number];
		const w = WIDTH[a.type] as number;
		const size = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1;
		const stride = v.byteStride ?? size * w;
		const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
		const got: number[] = [];
		for (let k = 0; k < a.count; k++)
			for (let c = 0; c < w; c++) {
				const o = start + k * stride + c * size;
				got.push(
					a.componentType === 5126
						? bin.readFloatLE(o)
						: a.componentType === 5125
							? bin.readUInt32LE(o)
							: a.componentType === 5123
								? bin.readUInt16LE(o)
								: bin.readUInt8(o),
				);
			}
		return got;
	};
	const prims = doc.meshes.flatMap((me) => me.primitives).filter((p) => (p.mode ?? 4) === 4 && p.indices !== undefined);
	const solid = prims.filter((p) => !doc.materials?.[p.material ?? -1]?.alphaMode || doc.materials?.[p.material ?? -1]?.alphaMode === "OPAQUE");
	const meshes = solid.map((p): Mesh => {
		const a = p.attributes;
		if (Object.keys(a).some((k) => !["POSITION", "NORMAL", "TEXCOORD_0", "TANGENT"].includes(k)))
			throw new Error(`a part with ${Object.keys(a).join(", ")}: not read here`);
		return {
			P: read(a.POSITION as number),
			N: read(a.NORMAL as number),
			U: read(a.TEXCOORD_0 as number),
			T: a.TANGENT === undefined ? [] : read(a.TANGENT),
			I: read(p.indices as number),
		};
	});
	const before = meshes.map((m) => [m.P.length, m.I.join(",")] as const);
	const closed = closeMeshes(meshes);
	// ---- the changed parts' numbers written anew after the rest, then what nothing reads any more left out
	const chunks: Buffer[] = [bin];
	let length = bin.length;
	const add = (data: Buffer, componentType: number, type: string, count: number, bounds?: { min: number[]; max: number[] }, target?: number): number => {
		const pad = (4 - (length % 4)) % 4;
		if (pad) chunks.push(Buffer.alloc(pad));
		length += pad;
		doc.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: data.length, ...(target ? { target } : {}) });
		chunks.push(data);
		length += data.length;
		doc.accessors.push({ bufferView: doc.bufferViews.length - 1, componentType, count, type, ...bounds });
		return doc.accessors.length - 1;
	};
	const floats = (v: number[]) => Buffer.from(new Float32Array(v).buffer);
	solid.forEach((p, k) => {
		const m = meshes[k] as Mesh;
		const was = before[k] as readonly [number, string];
		if (m.P.length === was[0] && m.I.join(",") === was[1]) return;
		const count = m.P.length / 3;
		const bounds = {
			min: [0, 1, 2].map((c) => Math.min(...m.P.filter((_, i) => i % 3 === c))),
			max: [0, 1, 2].map((c) => Math.max(...m.P.filter((_, i) => i % 3 === c))),
		};
		p.attributes.POSITION = add(floats(m.P), 5126, "VEC3", count, bounds, 34962);
		p.attributes.NORMAL = add(floats(m.N), 5126, "VEC3", count, undefined, 34962);
		p.attributes.TEXCOORD_0 = add(floats(m.U), 5126, "VEC2", count, undefined, 34962);
		if (m.T.length) p.attributes.TANGENT = add(floats(m.T), 5126, "VEC4", count, undefined, 34962);
		const wide = count > 65535;
		p.indices = add(Buffer.from(wide ? new Uint32Array(m.I).buffer : new Uint16Array(m.I).buffer), wide ? 5125 : 5123, "SCALAR", m.I.length, undefined, 34963);
	});
	const all = Buffer.concat(chunks);
	// (the accessors and the views still read, in their order, numbered anew)
	const usedA = new Set<number>();
	for (const me of doc.meshes)
		for (const p of me.primitives) {
			for (const i of Object.values(p.attributes)) usedA.add(i);
			if (p.indices !== undefined) usedA.add(p.indices);
		}
	const newA = new Map<number, number>();
	doc.accessors = doc.accessors.filter((_, i) => {
		if (usedA.has(i)) newA.set(i, newA.size);
		return usedA.has(i);
	});
	for (const me of doc.meshes)
		for (const p of me.primitives) {
			for (const k of Object.keys(p.attributes)) p.attributes[k] = newA.get(p.attributes[k] as number) as number;
			if (p.indices !== undefined) p.indices = newA.get(p.indices) as number;
		}
	const usedV = new Set<number>([
		...doc.accessors.map((a) => a.bufferView),
		...(doc.images ?? []).flatMap((im) => (im.bufferView === undefined ? [] : [im.bufferView])),
	]);
	const newV = new Map<number, number>();
	const packed: Buffer[] = [];
	let at = 0;
	doc.bufferViews = doc.bufferViews.filter((v, i) => {
		if (!usedV.has(i)) return false;
		newV.set(i, newV.size);
		const pad = (4 - (at % 4)) % 4;
		if (pad) packed.push(Buffer.alloc(pad));
		at += pad;
		packed.push(all.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
		v.byteOffset = at;
		at += v.byteLength;
		return true;
	});
	for (const a of doc.accessors) a.bufferView = newV.get(a.bufferView) as number;
	for (const im of doc.images ?? []) if (im.bufferView !== undefined) im.bufferView = newV.get(im.bufferView) as number;
	if ((4 - (at % 4)) % 4) packed.push(Buffer.alloc((4 - (at % 4)) % 4));
	const newBin = Buffer.concat(packed);
	doc.buffers = [{ byteLength: newBin.length }];
	let js = Buffer.from(JSON.stringify(doc));
	js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
	const head = Buffer.alloc(12);
	head.writeUInt32LE(0x46546c67, 0);
	head.writeUInt32LE(2, 4);
	head.writeUInt32LE(28 + js.length + newBin.length, 8);
	const chunk = (size: number, type: number) => {
		const c = Buffer.alloc(8);
		c.writeUInt32LE(size, 0);
		c.writeUInt32LE(type, 4);
		return c;
	};
	const triangles = doc.meshes
		.flatMap((me) => me.primitives)
		.reduce((sum, p) => sum + (p.indices === undefined ? 0 : (doc.accessors[p.indices] as Gltf["accessors"][number]).count / 3), 0);
	return { glb: Buffer.concat([head, chunk(js.length, 0x4e4f534a), js, chunk(newBin.length, 0x004e4942), newBin]), closed, triangles };
}

// (run as a script, not read by another)
if (process.argv[1]?.split("\\").join("/").endsWith("scripts/closed.ts")) {
	const MODELS = join(dirname(fileURLToPath(import.meta.url)), "..", "models");
	const args = process.argv.slice(2);
	for (const id of args.filter((a) => !a.startsWith("--"))) {
		const path = join(MODELS, `${id}.glb`);
		const { glb, closed, triangles } = closeGlb(readFileSync(path));
		if (!args.includes("--dry") && (closed.caps || closed.backs || closed.turned)) writeFileSync(path, glb);
		console.log(JSON.stringify({ id, triangles, bytes: glb.length, ...closed }));
	}
}
