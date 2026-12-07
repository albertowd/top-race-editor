import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { EngineClient } from "../api/client";
import type { PictureEntry } from "../api/types";
import { PicturesView, pictureState } from "./PicturesView";

const entry = (p: Partial<PictureEntry> & { path: string }): PictureEntry => ({ game: "ac", built: 10, kept: false, same: false, ...p });

/** An engine with the given pictures, keeping and dropping them as the engine does. */
function fakePictures(start: PictureEntry[]) {
	let pictures = start;
	const keep = vi.fn(async (asked: { game: string; path: string }[]) => {
		pictures = pictures.map((p) => (asked.some((a) => a.path === p.path) ? { ...p, kept: true, same: true } : p));
		return { pictures, kept: asked.length };
	});
	const drop = vi.fn(async (asked: { game: string; path: string }[]) => {
		pictures = pictures.map((p) => (asked.some((a) => a.path === p.path) ? { ...p, kept: false, same: false } : p));
		return { pictures, dropped: asked.length };
	});
	const api = {
		pictures: async () => ({ pictures }),
		picture: async (_g: string, path: string) => `blob:${path}`,
		keepPictures: keep,
		dropPictures: drop,
	} as unknown as EngineClient;
	return { api, keep, drop };
}

describe("the games' pictures", () => {
	it("say whether the track keeps them, and whether the build drew another", () => {
		expect(pictureState(entry({ path: "a" }))).toBe("drawn");
		expect(pictureState(entry({ path: "a", kept: true, same: true }))).toBe("kept");
		expect(pictureState(entry({ path: "a", kept: true }))).toMatch(/drew another/);
		expect(pictureState(entry({ path: "a", kept: true, built: 0 }))).toMatch(/not built/);
	});

	it("are shown by game, the ones picked kept in the track, then dropped again", async () => {
		URL.revokeObjectURL ??= () => {};
		const { api, keep, drop } = fakePictures([
			entry({ path: "ui/vp_1500/preview.png" }),
			entry({ path: "ui/vp_1500/outline.png" }),
			entry({ game: "rf2", path: "tvIcon.dds" }),
		]);
		render(<PicturesView api={api} />);
		expect(await screen.findByRole("tab", { name: "Assetto Corsa (2)" })).toHaveAttribute("aria-selected", "true");
		expect(screen.getByRole("tab", { name: "rFactor 2 (1)" })).toBeInTheDocument();
		await waitFor(() => expect(screen.getByAltText("ui/vp_1500/preview.png")).toHaveAttribute("src", "blob:ui/vp_1500/preview.png"));
		const keepPicked = screen.getByRole("button", { name: "Keep the Picked" });
		expect(keepPicked).toBeDisabled();
		await userEvent.click(screen.getAllByRole("checkbox")[0] as HTMLElement);
		await userEvent.click(keepPicked);
		expect(keep).toHaveBeenCalledWith([{ game: "ac", path: "ui/vp_1500/preview.png" }]);
		expect(await screen.findByText("1 kept in source/pictures/ac")).toBeInTheDocument();
		expect(screen.getAllByText("kept")).toHaveLength(1);
		await userEvent.click(screen.getAllByRole("checkbox")[0] as HTMLElement);
		await userEvent.click(screen.getByRole("button", { name: "Drop the Kept Ones Picked" }));
		expect(drop).toHaveBeenCalledWith([{ game: "ac", path: "ui/vp_1500/preview.png" }]);
		await userEvent.click(screen.getByRole("button", { name: "Keep All Drawn" }));
		expect(keep).toHaveBeenLastCalledWith([
			{ game: "ac", path: "ui/vp_1500/preview.png" },
			{ game: "ac", path: "ui/vp_1500/outline.png" },
		]);
	});
});
