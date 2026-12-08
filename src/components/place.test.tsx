import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { EditorProvider } from "../store/EditorContext";
import { loadedEditor } from "../test/fixtures";
import { PlacePanel } from "./PlacePanel";

describe("where on Earth the track is, in the panel", () => {
	it("sets the latitude, longitude and hours from UTC, out of range ignored, emptied left to the geotag, undone as any edit", async () => {
		const { ed } = await loadedEditor();
		render(
			<EditorProvider editor={ed}>
				<PlacePanel />
			</EditorProvider>,
		);
		expect(screen.getByLabelText("Hours from UTC")).toHaveAttribute("placeholder", "from the longitude");
		await userEvent.type(screen.getByLabelText("Latitude (°)"), "-30.050694{Enter}");
		await userEvent.type(screen.getByLabelText("Longitude (°)"), "-51.0205{Enter}");
		expect(ed.get().objects?.place).toEqual({ latitude: -30.050694, longitude: -51.0205 });
		expect(screen.getByLabelText("Hours from UTC")).toHaveAttribute("placeholder", "-3");
		await userEvent.type(screen.getByLabelText("Hours from UTC"), "-3{Enter}");
		await userEvent.type(screen.getByLabelText("Latitude (°)"), "{Control>}a{/Control}100{Enter}");
		expect(ed.get().objects?.place).toEqual({ latitude: -30.050694, longitude: -51.0205, utc_offset: -3 });
		ed.undo();
		expect(ed.get().objects?.place?.utc_offset).toBeUndefined();
		await userEvent.clear(screen.getByLabelText("Latitude (°)"));
		await userEvent.type(screen.getByLabelText("Latitude (°)"), "{Enter}");
		expect(ed.get().objects?.place).toEqual({ longitude: -51.0205 });
	});
});
