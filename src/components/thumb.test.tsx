import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { kindBig, modelBig } from "../domain/models";
import { beside, Thumb } from "./Thumb";

const shown = () => document.querySelector(".big-picture");
const rest = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("a thumb", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		vi.useRealTimers();
		document.documentElement.style.colorScheme = "";
	});

	const thumb = () => {
		const { container } = render(
			<Thumb src="kart.png" big={{ light: "kart.light.png", dark: "kart.dark.png" }} size={24} label="Rental kart" hint="1 m high" />,
		);
		return container.querySelector("img") as HTMLImageElement;
	};

	it("shows its picture big once the mouse rests on it, until it leaves or presses", () => {
		document.documentElement.style.colorScheme = "dark";
		const img = thumb();
		fireEvent.mouseEnter(img);
		rest(100);
		expect(shown()).toBeNull();
		rest(400);
		expect(shown()).toHaveTextContent("Rental kart");
		expect(shown()).toHaveTextContent("1 m high");
		expect(shown()?.querySelector("img")).toHaveAttribute("src", "kart.dark.png");
		fireEvent.mouseLeave(img);
		expect(shown()).toBeNull();
		// (passed over, not rested on: nothing)
		fireEvent.mouseEnter(img);
		rest(100);
		fireEvent.mouseLeave(img);
		rest(1000);
		expect(shown()).toBeNull();
		fireEvent.mouseEnter(img);
		rest(500);
		fireEvent.mouseDown(img);
		expect(shown()).toBeNull();
	});

	it("shows the one on light grey in a light window, and its own where there is no big one", () => {
		document.documentElement.style.colorScheme = "light";
		fireEvent.mouseEnter(thumb());
		rest(500);
		const big = shown()?.querySelector("img") as HTMLImageElement;
		expect(big).toHaveAttribute("src", "kart.light.png");
		fireEvent.error(big);
		expect(big).toHaveAttribute("src", "kart.png");
	});

	it("has its big pictures: a model's own, a kind's of a model of it, none for a kind with no model", () => {
		expect(modelBig("ambulance")?.dark).toMatch(/models\/ambulance\.dark\.png$/);
		expect(kindBig("tyres")?.light).toMatch(/models\/tyre_stack\.light\.png$/);
		expect(kindBig("grid")).toBeUndefined();
	});
});

describe("where the big picture stands", () => {
	const window = { wide: 1000, high: 800 };
	it("is on the thumb's left, on its right where there is no room, always in the window", () => {
		expect(beside({ left: 700, right: 724, top: 400, bottom: 424 }, 340, 380, window)).toEqual({ x: 348, y: 222 });
		expect(beside({ left: 100, right: 124, top: 0, bottom: 24 }, 340, 380, window)).toEqual({ x: 136, y: 8 });
		expect(beside({ left: 700, right: 724, top: 780, bottom: 800 }, 340, 380, window)).toEqual({ x: 348, y: 412 });
	});
});
