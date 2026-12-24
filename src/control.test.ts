// @vitest-environment node
// A window driven from outside (desktop/control.cjs): the driver's word taken, the window held for a time, let go of when it says so or its time runs out.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error (the desktop app's plain JavaScript: no types of its own)
import control from "../desktop/control.cjs";

const { asked, CONTROL, hold, LONGEST, SECONDS } = control;

describe("the driver's word", () => {
	it("is its message alone: who drives, and for how long", () => {
		expect(asked({ type: CONTROL, by: "  the wizard's\n script ", seconds: 120 })).toEqual({ by: "the wizard's script", seconds: 120 });
		expect(asked({ type: CONTROL, by: "x" })).toEqual({ by: "x", seconds: SECONDS });
		expect(asked({ type: CONTROL, by: "x", seconds: -5 })).toEqual({ by: "x", seconds: SECONDS });
		expect(asked({ type: CONTROL, by: "x", seconds: 1e9 })).toEqual({ by: "x", seconds: LONGEST });
		expect(asked({ type: CONTROL, by: " " })).toEqual({ by: "a script", seconds: SECONDS });
		expect(asked({ type: CONTROL, by: "y".repeat(500) })?.by).toHaveLength(80);
		expect(asked({ type: CONTROL, by: null })).toEqual({ by: null, seconds: 0 });
		expect(asked({ type: CONTROL })).toEqual({ by: null, seconds: 0 });
		expect(asked({ type: "other", by: "x" })).toBeNull();
		expect(asked("top-race-control")).toBeNull();
		expect(asked(null)).toBeNull();
	});
});

describe("a window's hold", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it("lasts while the driver says so again in time, and ends when it lets go", () => {
		const changed = vi.fn();
		const h = hold(changed);
		h.ask({ by: "a script", seconds: 60 });
		expect(h.by).toBe("a script");
		vi.advanceTimersByTime(50_000);
		h.ask({ by: "a script", seconds: 60 });
		vi.advanceTimersByTime(50_000);
		expect(h.by).toBe("a script");
		// (said again by the same driver: the page not told again)
		expect(changed.mock.calls).toEqual([["a script"]]);
		h.ask({ by: null, seconds: 0 });
		expect(h.by).toBeNull();
		expect(changed.mock.calls).toEqual([["a script"], [null]]);
	});

	it("ends on its own when the driver goes quiet", () => {
		const changed = vi.fn();
		const h = hold(changed);
		h.ask({ by: "a script", seconds: 30 });
		vi.advanceTimersByTime(29_999);
		expect(h.by).toBe("a script");
		vi.advanceTimersByTime(1);
		expect(h.by).toBeNull();
		expect(changed.mock.calls).toEqual([["a script"], [null]]);
	});

	it("ends with its window, the page not told", () => {
		const changed = vi.fn();
		const h = hold(changed);
		h.ask({ by: "a script", seconds: 30 });
		h.end();
		vi.advanceTimersByTime(60_000);
		expect(h.by).toBeNull();
		expect(changed.mock.calls).toEqual([["a script"]]);
	});
});
