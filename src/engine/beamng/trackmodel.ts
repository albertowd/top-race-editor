// The track's models as every game's build reads them (the track's track_models.py, TRACK_FORMAT's "Models"): each mesh of a model (.glb) with what it is
// (extras.track: its role, its ground, whether it is seen, how far it is drawn, its shadows, whether grass grows on it), its material's name in the library
// (source/materials.json) and its corners and triangles where it stands, in the track's axes (y up). Nothing here is one game's: AC's names and flags are its
// own build's. A mesh over the 65536 corners a 16-bit index reaches is cut in pieces of its name.
import { accessor, BLENDER_COPY, type GltfDoc, type GltfNode, type GltfPrimitive, nodeMatrix, readGlb } from "../gltf";

/** numbers a corner has: position, normal, uv */
export const CORNER = 8;

export interface TrackMesh {
	name: string;
	/** what it is: 'surface' (driven on), 'wall' (hit), 'visual' (seen only) */
	role: string;
	/** its own ground (where its material has none) */
	surface: string | null;
	visible: boolean;
	/** metres it is drawn from and to (null: as far as it is seen) */
	draw: [number, number | null];
	shadows: boolean;
	grass: boolean;
	/** its material's name in the library */
	material: string | null;
	/** its material an editor's model's own (its picture inside the model): drawn so, not as the library's of its name */
	own?: OwnMaterial;
	/** CORNER numbers a corner */
	v: Float32Array;
	/** three corners a triangle */
	f: Uint32Array;
}

/** An editor's model's own material: its colour picture (its file name, its bytes) and how it shows through. */
export interface OwnMaterial {
	colour: { name: string; data: Uint8Array } | null;
	alpha: "opaque" | "mask" | "blend";
	/** its normal map, where it has one (the paint's: the asphalt's relief under it) */
	normal?: { name: string; data: Uint8Array };
}

type Track = {
	role?: string;
	surface?: string;
	visible?: boolean;
	draw?: [number | null, number | null];
	shadows?: boolean;
	grass?: boolean;
	material?: string;
	own?: boolean;
};

const trackOf = (x: { extras?: unknown } | undefined): Track => ((x?.extras as { track?: Track } | undefined)?.track ?? {}) as Track;

/** A 4x4 matrix of rows taking row points (16 numbers) times another. */
function times(a: number[], b: number[]): number[] {
	const out = new Array<number>(16).fill(0);
	for (let i = 0; i < 4; i++)
		for (let j = 0; j < 4; j++) {
			let s = 0;
			for (let k = 0; k < 4; k++) s += (a[i * 4 + k] as number) * (b[k * 4 + j] as number);
			out[i * 4 + j] = s;
		}
	return out;
}

/** A 3x3's inverse transposed (rows taking row normals), of a 4x4's top left. */
function normalMatrix(m: number[]): number[] {
	const a = (i: number, j: number) => m[i * 4 + j] as number;
	const det =
		a(0, 0) * (a(1, 1) * a(2, 2) - a(1, 2) * a(2, 1)) - a(0, 1) * (a(1, 0) * a(2, 2) - a(1, 2) * a(2, 0)) + a(0, 2) * (a(1, 0) * a(2, 1) - a(1, 1) * a(2, 0));
	const d = det || 1;
	// (the cofactor matrix over the determinant: the inverse transposed)
	return [
		(a(1, 1) * a(2, 2) - a(1, 2) * a(2, 1)) / d,
		-(a(1, 0) * a(2, 2) - a(1, 2) * a(2, 0)) / d,
		(a(1, 0) * a(2, 1) - a(1, 1) * a(2, 0)) / d,
		-(a(0, 1) * a(2, 2) - a(0, 2) * a(2, 1)) / d,
		(a(0, 0) * a(2, 2) - a(0, 2) * a(2, 0)) / d,
		-(a(0, 0) * a(2, 1) - a(0, 1) * a(2, 0)) / d,
		(a(0, 1) * a(1, 2) - a(0, 2) * a(1, 1)) / d,
		-(a(0, 0) * a(1, 2) - a(0, 2) * a(1, 0)) / d,
		(a(0, 0) * a(1, 1) - a(0, 1) * a(1, 0)) / d,
	];
}

/** A mesh's corners and faces cut in pieces each within 65536 corners, its faces' corners renumbered. */
function* pieces(v: Float32Array, f: Uint32Array): Generator<[Float32Array, Uint32Array]> {
	const nv = v.length / CORNER;
	if (nv < 65536) {
		yield [v, f];
		return;
	}
	const nf = f.length / 3;
	let start = 0;
	while (start < nf) {
		const [out, faces, end] = piece(v, f, start);
		yield [out, faces];
		start = end;
	}
}

/** The piece of a mesh's faces from start on that 65535 corners hold: its corners, its faces' corners renumbered, and the face after it. */
function piece(v: Float32Array, f: Uint32Array, start: number): [Float32Array, Uint32Array, number] {
	const nf = f.length / 3;
	const used = new Map<number, number>();
	let end = start;
	while (end < nf && used.size + 3 <= 65535) {
		for (let c = 0; c < 3; c++) {
			const k = f[end * 3 + c] as number;
			if (!used.has(k)) used.set(k, used.size);
		}
		end++;
	}
	const out = new Float32Array(used.size * CORNER);
	for (const [old, i] of used) out.set(v.subarray(old * CORNER, (old + 1) * CORNER), i * CORNER);
	const faces = new Uint32Array((end - start) * 3);
	for (let j = start * 3; j < end * 3; j++) faces[j - start * 3] = used.get(f[j] as number) as number;
	return [out, faces, end];
}

/** A model's meshes (its glb's bytes), in the order the model has them. */
export function trackModel(bytes: Uint8Array): TrackMesh[] {
	const { doc, bin } = readGlb(bytes);
	const names = (doc.materials ?? []).map((g) => trackOf(g).material ?? (g.name ?? "material").replace(BLENDER_COPY, ""));
	const owns = (doc.materials ?? []).map((g) => (trackOf(g).own ? ownMaterial(doc, bin, g) : undefined));
	const out: TrackMesh[] = [];
	const node = (i: number, parent: number[]) => {
		const g = doc.nodes?.[i] as GltfNode | undefined;
		if (!g) return;
		const m = times(nodeMatrix(g), parent);
		if (g.mesh !== undefined) mesh(doc, bin, g, m, names, owns, out);
		for (const c of g.children ?? []) node(c, m);
	};
	const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
	for (const i of doc.scenes[doc.scene ?? 0]?.nodes ?? []) node(i, identity);
	return out;
}

/** How a glTF material's alpha mode shows through. */
function alphaOf(mode: string | undefined): OwnMaterial["alpha"] {
	if (mode === "MASK") return "mask";
	return mode === "BLEND" ? "blend" : "opaque";
}

/** A material's own picture and alpha, as its model holds them (its colour the image its base colour is of: named so, with its kind's ending where its name has
 * none). */
function ownMaterial(doc: GltfDoc, bin: Uint8Array, g: NonNullable<GltfDoc["materials"]>[number]): OwnMaterial {
	const alpha = alphaOf(g.alphaMode);
	const t = g.pbrMetallicRoughness?.baseColorTexture;
	const colour = t ? imageOf(doc, bin, t.index, g.name) : null;
	if (!colour) return { colour: null, alpha };
	const normal = g.normalTexture ? imageOf(doc, bin, g.normalTexture.index, `${g.name ?? "material"}_nm`) : null;
	return { colour, alpha, ...(normal ? { normal } : {}) };
}

/** A texture's image as the model holds it: named so, with its kind's ending where its name has none (else after the material's name). */
function imageOf(doc: GltfDoc, bin: Uint8Array, texture: number, fallback?: string): { name: string; data: Uint8Array } | null {
	const img = doc.images?.[doc.textures?.[texture]?.source ?? -1];
	const view = img ? doc.bufferViews?.[img.bufferView ?? -1] : undefined;
	if (!img || !view) return null;
	const at = view.byteOffset ?? 0;
	const data = bin.slice(at, at + view.byteLength);
	const ext = data[0] === 0x89 && data[1] === 0x50 ? ".png" : ".jpg";
	const base = (img.name || fallback || "material").replace(/[\\/]/g, "_");
	return { name: /\.(png|jpe?g)$/i.test(base) ? base : base + ext, data };
}

/** A mesh's normals (n0: nv of them, x y z each) turned by a normal matrix (nm: rows taking row normals). */
function turnedNormals(n0: ArrayLike<number>, nm: number[], nv: number): Float64Array {
	const nor = new Float64Array(nv * 3);
	for (let k = 0; k < nv; k++)
		for (let j = 0; j < 3; j++) {
			let s = 0;
			for (let i = 0; i < 3; i++) s += (n0[k * 3 + i] as number) * (nm[i * 3 + j] as number);
			nor[k * 3 + j] = s;
		}
	return nor;
}

/** A mesh's normals made of its faces (pos: its nv points, x y z each): each corner the sum of its faces'. */
function faceNormals(pos: ArrayLike<number>, faces: Uint32Array, nv: number): Float64Array {
	const nor = new Float64Array(nv * 3);
	for (let t = 0; t < faces.length; t += 3) {
		const [a, b, c] = [faces[t] as number, faces[t + 1] as number, faces[t + 2] as number];
		const u = [0, 1, 2].map((i) => (pos[b * 3 + i] as number) - (pos[a * 3 + i] as number));
		const w = [0, 1, 2].map((i) => (pos[c * 3 + i] as number) - (pos[a * 3 + i] as number));
		const n = [
			(u[1] as number) * (w[2] as number) - (u[2] as number) * (w[1] as number),
			(u[2] as number) * (w[0] as number) - (u[0] as number) * (w[2] as number),
			(u[0] as number) * (w[1] as number) - (u[1] as number) * (w[0] as number),
		];
		for (const k of [a, b, c]) for (let i = 0; i < 3; i++) nor[k * 3 + i] = (nor[k * 3 + i] as number) + (n[i] as number);
	}
	return nor;
}

/** A mesh's corners, CORNER numbers each: its points where it stands (m: its matrix of rows), its normals made unit, its uvs. */
function corners(pos: ArrayLike<number>, nor: Float64Array, uv: ArrayLike<number>, m: number[]): Float32Array {
	const nv = pos.length / 3;
	const v = new Float32Array(nv * CORNER);
	for (let k = 0; k < nv; k++) {
		for (let j = 0; j < 3; j++) {
			let s = m[12 + j] as number;
			for (let i = 0; i < 3; i++) s += (pos[k * 3 + i] as number) * (m[i * 4 + j] as number);
			v[k * CORNER + j] = s;
		}
		const L = Math.hypot(nor[k * 3] as number, nor[k * 3 + 1] as number, nor[k * 3 + 2] as number) || 1;
		for (let j = 0; j < 3; j++) v[k * CORNER + 3 + j] = (nor[k * 3 + j] as number) / Math.max(L, 1e-12);
		v[k * CORNER + 6] = uv[k * 2] as number;
		v[k * CORNER + 7] = uv[k * 2 + 1] as number;
	}
	return v;
}

function mesh(doc: GltfDoc, bin: Uint8Array, g: GltfNode, m: number[], names: string[], owns: (OwnMaterial | undefined)[], out: TrackMesh[]) {
	const track = trackOf(g);
	const name = (g.name ?? "mesh").replace(BLENDER_COPY, "");
	const draw = track.draw ?? [0, null];
	const nm = normalMatrix(m);
	for (const prim of doc.meshes?.[g.mesh as number]?.primitives ?? []) {
		if ((prim.mode ?? 4) !== 4) continue;
		const { v, faces } = primitiveCorners(doc, bin, prim, m, nm);
		const own = prim.material !== undefined && owns[prim.material] ? { own: owns[prim.material] } : {};
		const material = prim.material !== undefined && names.length ? (names[prim.material] ?? null) : null;
		for (const [pv, pf] of pieces(v, faces))
			out.push({
				name,
				role: track.role ?? "visual",
				surface: track.surface ?? null,
				visible: track.visible !== false,
				draw: drawOf(draw),
				shadows: track.shadows !== false,
				grass: !!track.grass,
				material,
				...own,
				v: pv,
				f: pf,
			});
	}
}

/** How far a mesh is drawn, as its extras give it: from (none: 0) and to (none: null, as far as it is seen). */
function drawOf(draw: readonly (number | null | undefined)[]): [number, number | null] {
	return [Number(draw[0] ?? 0), draw[1] == null ? null : Number(draw[1])];
}

/** A primitive's corners (CORNER numbers each, where it stands: m its matrix, nm its normals') and its faces (none given: each three corners in turn). */
function primitiveCorners(doc: GltfDoc, bin: Uint8Array, prim: GltfPrimitive, m: number[], nm: number[]): { v: Float32Array; faces: Uint32Array } {
	const at = prim.attributes;
	const pos = accessor(doc, bin, at.POSITION as number).data;
	const nv = pos.length / 3;
	const faces = prim.indices !== undefined ? Uint32Array.from(accessor(doc, bin, prim.indices).data) : Uint32Array.from({ length: nv }, (_, i) => i);
	const uv = at.TEXCOORD_0 !== undefined ? accessor(doc, bin, at.TEXCOORD_0).data : new Float32Array(nv * 2);
	// (no normals: each corner the sum of its faces')
	const nor = at.NORMAL !== undefined ? turnedNormals(accessor(doc, bin, at.NORMAL).data, nm, nv) : faceNormals(pos, faces, nv);
	return { v: corners(pos, nor, uv, m), faces };
}

/** The kind of ground a mesh is driven as (a key of surfaces.json), or null if nothing drives on it: a wall's 'wall'; a surface's its material's surface (lib:
 * the library's materials), or its own where its material has none. */
export function groundOf(mesh: TrackMesh, lib: Record<string, { surface?: string }>): string | null {
	if (mesh.role === "wall") return "wall";
	if (mesh.role !== "surface") return null;
	return (mesh.material ? lib[mesh.material]?.surface : undefined) ?? mesh.surface;
}
