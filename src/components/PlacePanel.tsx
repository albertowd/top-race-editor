import type { TrackPlace } from "../domain/types";
import { useEditor, useEditorState } from "../store/EditorContext";
import { NumberField, Row } from "./fields";

const LIMITS: Record<keyof TrackPlace, [number, number]> = { latitude: [-90, 90], longitude: [-180, 180], utc_offset: [-12, 14] };

/** Where on Earth the track is, for the sun, moon and stars in the games (BeamNG's sky, Assetto Corsa's geotags), and its clock's hours from UTC; each left
 * empty is the track's geotag's (its offset the longitude's nearest hour). Saved with the objects. */
export function PlacePanel() {
	const ed = useEditor();
	const objects = useEditorState((s) => s.objects);
	if (!objects) return null;
	const place = objects.place ?? {};
	const set = (k: keyof TrackPlace, v: number | null) =>
		ed.changeObjects((d) => {
			const next: TrackPlace = { ...d.place };
			const [lo, hi] = LIMITS[k];
			if (v == null) delete next[k];
			else if (v >= lo && v <= hi) next[k] = v;
			else return;
			if (Object.keys(next).length) d.place = next;
			else delete d.place;
		});
	const fromLongitude = place.longitude == null ? "from the longitude" : String(Math.round(place.longitude / 15));
	return (
		<>
			<Row label="Place">
				<NumberField
					label="Latitude (°)"
					step={0.000001}
					value={place.latitude ?? null}
					placeholder="the track's geotag"
					onCommit={(v) => set("latitude", v)}
				/>
				<NumberField
					label="Longitude (°)"
					step={0.000001}
					value={place.longitude ?? null}
					placeholder="the track's geotag"
					onCommit={(v) => set("longitude", v)}
				/>
				<span>degrees, north and east positive: where the games put the sun, moon and stars</span>
			</Row>
			<Row label="Time zone">
				<NumberField label="Hours from UTC" step={0.25} value={place.utc_offset ?? null} placeholder={fromLongitude} onCommit={(v) => set("utc_offset", v)} />
				<span>hours from UTC, without summer time (-3 for Brazil)</span>
			</Row>
		</>
	);
}
