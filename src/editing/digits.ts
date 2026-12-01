// The digits of a number painted on the road (a grid slot's, a pit box's): block digits of straight strokes, their corners cut, as stencilled.

import type { Vec2 } from "../domain/types";

/** a digit's width, and the gap between two, as shares of their height */
const DIGIT_W = 0.55;
const DIGIT_GAP = 0.2;
/** how much of a corner is cut, as a share of a digit's width between its strokes' middles */
const CUT = 0.3;

/** A stroke of a digit: its points (x 0-1 from its left, y 0-1 from its foot), its corners cut (round), or a ring of them (closed). */
interface Stroke {
	points: Vec2[];
	round?: boolean;
	closed?: boolean;
}

const line = (...points: Vec2[]): Stroke => ({ points });
const round = (...points: Vec2[]): Stroke => ({ points, round: true });
const ring = (...points: Vec2[]): Stroke => ({ points, round: true, closed: true });

const DIGITS: readonly (readonly Stroke[])[] = [
	[ring([0, 0], [0, 1], [1, 1], [1, 0])],
	[line([0.1, 1], [0.55, 1], [0.55, 0]), line([0.1, 0], [1, 0])],
	[round([0, 1], [1, 1], [1, 0.5], [0, 0.5], [0, 0], [1, 0])],
	[round([0, 1], [1, 1], [1, 0], [0, 0]), line([0.25, 0.5], [1, 0.5])],
	[line([0, 1], [0, 0.4], [1, 0.4]), line([0.75, 1], [0.75, 0])],
	[round([1, 1], [0, 1], [0, 0.5], [1, 0.5], [1, 0], [0, 0])],
	[round([1, 1], [0, 1], [0, 0], [1, 0], [1, 0.5], [0, 0.5])],
	[line([0, 1], [1, 1], [0.35, 0])],
	[ring([0, 0], [0, 1], [1, 1], [1, 0]), line([0, 0.5], [1, 0.5])],
	[round([0, 0], [1, 0], [1, 1], [0, 1], [0, 0.5], [1, 0.5])],
];

/** metres a number is across, its digits size high */
export const numberWidth = (n: number, size: number): number => {
	const k = String(n).length;
	return k * DIGIT_W * size + (k - 1) * DIGIT_GAP * size;
};

/** Points with each corner between (a ring's every one) cut by c metres, no more than 0.45 of the way to the next. */
function cornersCut(P: readonly Vec2[], c: number, closed: boolean): Vec2[] {
	const n = P.length;
	const out: Vec2[] = [];
	P.forEach((p, i) => {
		if (!closed && (i === 0 || i === n - 1)) {
			out.push(p);
			return;
		}
		for (const q of [P[(i + n - 1) % n] as Vec2, P[(i + 1) % n] as Vec2]) {
			const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
			const t = Math.min(c / d, 0.45);
			out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
		}
	});
	return out;
}

/** Points with both ends carried on by e metres (the paint's ends are flat: out to their strokes' outside). */
function endsOn(P: readonly Vec2[], e: number): Vec2[] {
	const on = (p: Vec2, q: Vec2): Vec2 => {
		const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
		return [p[0] + ((p[0] - q[0]) / d) * e, p[1] + ((p[1] - q[1]) / d) * e];
	};
	const n = P.length;
	return P.map((p, i) => {
		if (i === 0) return on(p, P[1] as Vec2);
		return i === n - 1 ? on(p, P[n - 2] as Vec2) : p;
	});
}

/** The strokes a number is painted as, in metres: its digits size high (to their paint's outside, its lines width wide), its middle at `at`, read looking
 * along up, from its left to its right along right. */
export function numberStrokes(n: number, size: number, width: number, at: Vec2, right: Vec2, up: Vec2): { points: Vec2[]; closed: boolean }[] {
	const w = Math.min(width, size / 4);
	const cw = DIGIT_W * size - w;
	const ch = size - w;
	const left = -numberWidth(n, size) / 2 + w / 2;
	const place = ([x, y]: Vec2): Vec2 => [at[0] + right[0] * x + up[0] * y, at[1] + right[1] * x + up[1] * y];
	return [...String(n)].flatMap((digit, k) => {
		const x0 = left + k * (DIGIT_W + DIGIT_GAP) * size;
		return (DIGITS[Number(digit)] ?? []).map((s) => {
			const P = s.points.map(([x, y]): Vec2 => [x0 + x * cw, y * ch - ch / 2]);
			const cut = s.round ? cornersCut(P, CUT * cw, !!s.closed) : P;
			return { points: (s.closed ? cut : endsOn(cut, w / 2)).map(place), closed: !!s.closed };
		});
	});
}
