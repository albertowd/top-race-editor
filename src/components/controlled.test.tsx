import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CONTROLLED, Controlled } from "./Controlled";

/** The desktop app's word, as its preload posts it in the page. */
function told(data: unknown, origin = window.location.origin) {
	act(() => {
		window.dispatchEvent(new MessageEvent("message", { data, origin, source: window }));
	});
}

describe("a window driven from elsewhere", () => {
	it("says who drives it and not to close it, until they let go", () => {
		render(<Controlled />);
		expect(screen.queryByRole("alertdialog")).toBeNull();
		told({ type: CONTROLLED, by: "the wizard's script" });
		const box = screen.getByRole("alertdialog");
		expect(box).toHaveTextContent("Driven from elsewhere");
		expect(box).toHaveTextContent("the wizard's script is using this window. Don't close it");
		told({ type: CONTROLLED, by: null });
		expect(screen.queryByRole("alertdialog")).toBeNull();
	});

	it("takes the word of the page's own window alone", () => {
		render(<Controlled />);
		told({ type: CONTROLLED, by: "someone" }, "https://elsewhere.example");
		told({ type: "something-else", by: "someone" });
		told("top-race-controlled");
		expect(screen.queryByRole("alertdialog")).toBeNull();
	});

	it("keeps the keys from the editor while driven, and gives them back after", () => {
		const key = vi.fn();
		window.addEventListener("keydown", key);
		try {
			render(<Controlled />);
			told({ type: CONTROLLED, by: "a script" });
			window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));
			expect(key).not.toHaveBeenCalled();
			told({ type: CONTROLLED, by: null });
			window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));
			expect(key).toHaveBeenCalledTimes(1);
		} finally {
			window.removeEventListener("keydown", key);
		}
	});
});
