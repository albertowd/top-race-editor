// A floor rumble's dips as meshes of their own in AC's models, so that rain stands in them and not on the bars between: Custom Shaders Patch (RAIN_FX) puts
// puddles on whole meshes or materials, anywhere level enough, its map of the heights too coarse to tell a bar from a dip. A track's ext_config.ini lists them
// as PUDDLES_MESHES = ?_DIPS, its rumbles' materials left out of PUDDLES_MATERIALS.
import { type Kn5, type Kn5Mesh, type Kn5Node, VERT } from "./kn5tree";
import { sphere } from "./mesh";
import { FLOOR_DIPS, PROFILES } from "./paint";

/** what a mesh of dips is named after its rumble's */
export const DIPS = "_DIPS";

const FLOOR = PROFILES.floor as (typeof PROFILES)[string];
/** across a floor rumble (a share of it), the columns its dips start and end at: level outside them */
const FIRST = (FLOOR.pts[1] as [number, number])[0];
const LAST = (FLOOR.pts[4] as [number, number])[0];

/** Whether a floor rumble's picture has one of its dips at (u along it, v across it). */
function inDip(u: number, v: number): boolean {
	const along = u - Math.floor(u);
	const across = v - Math.floor(v);
	return across > FIRST && across < LAST && FLOOR_DIPS.at.some(([m, h]) => Math.abs(along - m) < h);
}

/** A mesh with only those of its faces, under a name, the points they do not use left out. */
function partOf(n: Kn5Mesh, name: string, faces: number[]): Kn5Mesh {
	const at = new Map<number, number>();
	for (const v of faces) if (!at.has(v)) at.set(v, at.size);
	const verts = new Float32Array(at.size * VERT);
	for (const [from, to] of at) verts.set(n.verts.subarray(from * VERT, (from + 1) * VERT), to * VERT);
	const part: Kn5Mesh = { ...n, name, children: [], verts, faces: Uint16Array.from(faces, (v) => at.get(v) as number), sphere: [0, 0, 0, 0] };
	sphere(part);
	return part;
}

/** A floor rumble's mesh as its bars and its dips; as it is where it has only the one. */
function cut(n: Kn5Mesh): Kn5Mesh[] {
	const bars: number[] = [];
	const dips: number[] = [];
	for (let f = 0; f + 2 < n.faces.length; f += 3) {
		const face = [n.faces[f] as number, n.faces[f + 1] as number, n.faces[f + 2] as number];
		// (where its middle is: a dip's own rows and columns are its edges, each face wholly in it or out)
		const mean = (i: number) => face.reduce((a, v) => a + (n.verts[v * VERT + i] as number), 0) / 3;
		(inDip(mean(6), mean(7)) ? dips : bars).push(...face);
	}
	if (!bars.length || !dips.length) return [n];
	return [partOf(n, n.name, bars), partOf(n, n.name + DIPS, dips)];
}

/** Each floor rumble of a model (a mesh in their material) cut into its bars and its dips: how many were. */
export function splitDips(k: Kn5): number {
	let n = 0;
	const under = (nodes: Kn5Node[]): Kn5Node[] =>
		nodes.flatMap((node): Kn5Node[] => {
			if (node.kind === 2 && k.materials[node.material]?.name === FLOOR.material) {
				const parts = cut(node);
				if (parts.length > 1) n++;
				return parts;
			}
			if (node.children?.length) node.children = under(node.children);
			return [node];
		});
	k.root.children = under(k.root.children);
	return n;
}
