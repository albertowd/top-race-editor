// Grass's blades as a picture (a clump of thin tapered blades), for the grass drawn in the layouts' rendered pictures (rendergrass.ts), and the seeded random
// stream it and the clumps are made with (the same each time).
import { writePng } from "./beamng/images";

const SEED = 7;

/** A seeded random stream (mulberry32): uniform in [0, 1). */
export function seeded(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const uniform = (r: () => number, lo: number, hi: number) => lo + (hi - lo) * r();
const normal = (r: () => number, mu: number, sd: number) => mu + sd * Math.sqrt(-2 * Math.log(Math.max(r(), 1e-12))) * Math.cos(2 * Math.PI * r());

/** A convex polygon filled into an RGBA picture (w by h), its pixels' centres inside it. */
function fill(px: Uint8Array, w: number, h: number, poly: [number, number][], col: [number, number, number, number]) {
	const ys = poly.map((p) => p[1]);
	for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(h - 1, Math.ceil(Math.max(...ys))); y++) {
		const cy = y + 0.5;
		const xs: number[] = [];
		poly.forEach((a, i) => {
			const b = poly[(i + 1) % poly.length] as [number, number];
			if ((a[1] <= cy && b[1] > cy) || (b[1] <= cy && a[1] > cy)) xs.push(a[0] + ((cy - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
		});
		if (xs.length < 2) continue;
		const x0 = Math.max(0, Math.ceil(Math.min(...xs) - 0.5));
		const x1 = Math.min(w - 1, Math.floor(Math.max(...xs) - 0.5));
		for (let x = x0; x <= x1; x++) px.set(col, (y * w + x) * 4);
	}
}

/** The blades: a clump of thin tapered blades in the photo's grass greens, clear round them (what shows through the blades' own colour at its edges, not
 * black); and what shows of it, a grey map. */
export async function bladesTexture(): Promise<{ png: Uint8Array; opacity: Uint8Array }> {
	const r = seeded(SEED);
	const w = 256;
	const h = 256;
	const px = new Uint8Array(w * h * 4);
	for (let i = 0; i < w * h; i++) px.set([70, 90, 45, 0], i * 4);
	for (let k = 0; k < 70; k++) {
		const x = uniform(r, 0.1, 0.9) * w;
		const top = uniform(r, 0, 0.45) * h;
		const lean = normal(r, 0, 0.12) * w;
		const half = uniform(r, 1.5, 3.5);
		const g = uniform(r, 0.75, 1.15);
		const col = [72, 98, 44].map((c) => Math.min(255, Math.floor(c * g))) as [number, number, number];
		fill(
			px,
			w,
			h,
			[
				[x - half, h],
				[x + half, h],
				[x + lean + 0.4, top],
				[x + lean - 0.4, top],
			],
			[...col, 255],
		);
	}
	const alpha = new Uint8Array(w * h);
	for (let i = 0; i < w * h; i++) alpha[i] = px[i * 4 + 3] as number;
	return { png: await writePng(px, w, h, 4), opacity: await writePng(alpha, w, h, 1) };
}
