import { describe, expect, it } from "vitest";
import { AC_LIGHTING, earthPlaceOf, withGeotags } from "./earthplace";
import { cleanObjects, ObjectsError } from "./objectsfile";
import { type PyJson, plain } from "./pyjson";

describe("where on Earth a track is", () => {
	const location = { geotag: [-29.821383, -51.324252], origin_latlon: [-29.8224384, -51.3243365] };

	it("is the track file's place, its location's origin where it is silent, its clock the longitude's nearest hour", () => {
		expect(earthPlaceOf(undefined, location)).toEqual({ latitude: -29.8224384, longitude: -51.3243365, utcOffset: -3 });
		expect(earthPlaceOf({ latitude: -30.05, utc_offset: -2 }, location)).toEqual({ latitude: -30.05, longitude: -51.3243365, utcOffset: -2 });
		expect(earthPlaceOf({ longitude: 139.7 }, null)).toEqual({ latitude: 0, longitude: 139.7, utcOffset: 9 });
		expect(earthPlaceOf(undefined, { geotag: [47, 8] })).toEqual({ latitude: 47, longitude: 8, utcOffset: 1 });
	});

	it("is a layout's geotags, as signed degrees, put in or replaced", () => {
		const place = { latitude: -30.050694, longitude: -51.0205, utcOffset: -3 };
		const had = '{\n\t"name": "Taruma",\n\t"geotags": ["30.0507 S", "51.0205 W"],\n\t"pitboxes": "12"\n}';
		expect(withGeotags(had, place)).toBe('{\n\t"name": "Taruma",\n\t"geotags": ["-30.050694", "-51.020500"],\n\t"pitboxes": "12"\n}');
		expect(JSON.parse(withGeotags('{\n  "name": "T"\n}', place))).toEqual({ geotags: ["-30.050694", "-51.020500"], name: "T" });
		expect(withGeotags(withGeotags(had, place), place)).toBe(withGeotags(had, place));
	});

	it("is kept with the objects, checked", () => {
		const base = { version: 3, layouts: {}, objects: [], marks: [] };
		const kept = (place: unknown) => {
			const out = cleanObjects({ ...base, place }).place as PyJson | undefined;
			return out === undefined ? undefined : plain(out);
		};
		expect(kept({ latitude: -30.0506944, longitude: -51.0205, utc_offset: -3 })).toEqual({ latitude: -30.050694, longitude: -51.0205, utc_offset: -3 });
		expect(kept({ utc_offset: 5.6 })).toEqual({ utc_offset: 5.5 });
		expect(kept({})).toBeUndefined();
		expect(kept(undefined)).toBeUndefined();
		expect(() => cleanObjects({ ...base, place: { latitude: 91 } })).toThrow(ObjectsError);
		expect(() => cleanObjects({ ...base, place: { longitude: "west" } })).toThrow(ObjectsError);
		expect(() => cleanObjects({ ...base, place: [1, 2] })).toThrow(ObjectsError);
	});

	it("turns AC's sun half round, the track's north its +z", () => {
		expect(AC_LIGHTING.split("\r\n")).toEqual(["[LIGHTING]", "SUN_PITCH_ANGLE=40", "SUN_HEADING_ANGLE=180", ""]);
	});
});
