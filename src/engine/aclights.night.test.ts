// @vitest-environment node
// When a track's lights come on in AC's config (aclights.ts): by the sun's height the track gives (lights.json's night), else CSP's own night.
import { describe, expect, it } from "vitest";
import { acLightsText, type LightsData, lightsData } from "./aclights";
import type { HostFiles } from "./placehost";

function host(text: Record<string, string>): HostFiles {
	return {
		read: async (p) => new TextEncoder().encode(text[p] ?? ""),
		list: async () => [],
		size: async () => 0,
		exists: async (p) => p in text,
		write: async () => {},
	};
}

const CONFIG = { "P/source/track/extension/ext_config.ini": "[BASIC]\nIGNORE_OTHER_CONFIGS = 1\n" };
const MATERIALS = {
	"P/source/materials.json": JSON.stringify({
		materials: {
			Lens: { glow: [1, 1, 1], glow_strength: 0.5, night_only: true },
			Tarmac: { targets: { ac: { night: { ksDiffuse: [0.45, 0.2] } } } },
		},
	}),
};
const lights = (night?: unknown) =>
	JSON.stringify({
		version: 1,
		...(night ? { night } : {}),
		series: { Pole: { colour: [1, 1, 1], night_only: true } },
		lights: [{ series: "Pole", at: [0, 9, 0] }],
	});

async function ini(night?: unknown) {
	const files = host({ ...CONFIG, ...MATERIALS, "P/source/lights.json": lights(night) });
	const dt: LightsData = await lightsData(files, "P", "M", {});
	return acLightsText(files, "P", "M", { nodeIn: () => [""] } as never, dt, "S");
}

describe("when a track's lights come on in AC", () => {
	it("is CSP's own night where the track says nothing", async () => {
		const text = await ini();
		expect(text.match(/CONDITION = NIGHT_SMOOTH/g)).toHaveLength(3);
		expect(text).not.toContain("[CONDITION_");
	});

	it("is by the sun's height it gives: the lamps and their glasses, and the materials' response by its own", async () => {
		const text = await ini({ lights: [18, 12], materials: [12, 2] });
		expect(text).toContain("[CONDITION_70]\nNAME = TRACK_NIGHT_LIGHTS\nINPUT = SUN\nLUT = (|0=0|72=0|78=1|180=1)\nLAG = 0.97");
		expect(text).toContain("[CONDITION_71]\nNAME = TRACK_NIGHT_MATERIALS\nINPUT = SUN\nLUT = (|0=0|78=0|88=1|180=1)\nLAG = 0.97");
		expect(text.match(/CONDITION = TRACK_NIGHT_LIGHTS/g)).toHaveLength(2);
		expect(text.match(/CONDITION = TRACK_NIGHT_MATERIALS/g)).toHaveLength(1);
		expect(text).not.toContain("NIGHT_SMOOTH");
	});

	it("may be given for the one only, and is refused the wrong way round", async () => {
		const text = await ini({ lights: [10, 10] });
		expect(text).toContain("LUT = (|0=0|80=0|80=1|180=1)");
		expect(text.match(/CONDITION = NIGHT_SMOOTH/g)).toHaveLength(1);
		await expect(ini({ lights: [2, 12] })).rejects.toThrow(/night\.lights/);
	});
});
