// Where on Earth a track is, for the sky the games draw over it: BeamNG's sun, moon and stars (its TimeOfDay's latitude, longitude and UTC offset) and
// Assetto Corsa's (its layouts' geotags, which Content Manager hands Custom Shaders Patch with the track's time zone). The track file's place says it;
// what it leaves out is its location.json's (its origin's latitude and longitude), and the clock's hours from UTC the longitude's nearest hour.

import type { TrackPlace } from "../domain/types";
import type { HostFiles } from "./placehost";
import { type PyJson, plain } from "./pyjson";
import { readPart } from "./trackdoc";
import { settingsOf } from "./trackfiles";

export interface EarthPlace {
	/** degrees, north positive */
	latitude: number;
	/** degrees, east positive */
	longitude: number;
	/** the track's clock's hours from UTC (no summer time) */
	utcOffset: number;
}

/** The place as the track file's place has it, and its location.json where it is silent (no location either: 0° N 0° E). */
export function earthPlaceOf(place: TrackPlace | undefined, location: { geotag?: number[]; origin_latlon?: number[] } | null): EarthPlace {
	const [lat0, lon0] = location?.origin_latlon ?? location?.geotag ?? [0, 0];
	const latitude = place?.latitude ?? lat0;
	const longitude = place?.longitude ?? lon0;
	return { latitude, longitude, utcOffset: place?.utc_offset ?? Math.round(longitude / 15) };
}

/** A track's place on Earth (its project's track file and location.json). */
export async function earthPlace(files: HostFiles, project: string): Promise<EarthPlace> {
	const settings = await settingsOf(files, project);
	const doc = plain(((await readPart(files, settings, "objects").catch(() => null)) ?? {}) as PyJson) as { place?: TrackPlace };
	const p = `${settings.project}/tools/reference/elevation/location.json`;
	const location = (await files.exists(p)) ? (JSON.parse(new TextDecoder().decode(await files.read(p)).replace(/^﻿/, "")) as { geotag?: number[] }) : null;
	return earthPlaceOf(doc.place, location);
}

/** A layout's ui_track.json with its geotags the place's (signed degrees, as Content Manager reads them): the text, or the same if it had them already. */
export function withGeotags(text: string, place: EarthPlace): string {
	const tags = `"geotags": ["${place.latitude.toFixed(6)}", "${place.longitude.toFixed(6)}"]`;
	if (/"geotags"\s*:\s*\[[^\]]*\]/.test(text)) return text.replace(/"geotags"\s*:\s*\[[^\]]*\]/, tags);
	return text.replace(/\{(\s*)/, (_, gap: string) => `{${gap}${tags},${gap}`);
}

/** Assetto Corsa's data/lighting.ini of a layout the track's source gives none of. Custom Shaders Patch takes a track's north as its -z where
 * SUN_HEADING_ANGLE is 0, and the editor's tracks have theirs +z (x west): turned half round, the sun is where it is on the Earth (and in BeamNG). A
 * location.json's theta (a degree at most, so far) is left out. The pitch is Kunos' usual, for AC without the patch. */
export const AC_LIGHTING = "[LIGHTING]\r\nSUN_PITCH_ANGLE=40\r\nSUN_HEADING_ANGLE=180\r\n";
