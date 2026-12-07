import type { TrackObjects, TvCamera } from "../domain/types";
import { filmedLine, lengthOf, stretches } from "../editing/cameras";
import { NumberField, Row, TextField } from "./fields";

type Change = (fn: (o: TrackObjects) => void) => void;

const metres = (v: number) => `${Math.round(v * 10) / 10} m`;

/** A TV camera picked: its name, where it stands and how high, where its stretch of the fast line starts and how long it is, its zoom (automatic: the car kept
 * about one size; or two fields of view), and whether placing the cameras again keeps it. */
export function CameraRows({ objects, layout, i, change }: Readonly<{ objects: TrackObjects; layout: string; i: number; change: Change }>) {
	const lay = objects.layouts[layout];
	const cam = lay?.cameras?.[i];
	if (!cam) return null;
	const line = filmedLine(lay);
	const lap = line ? lengthOf(line) : 0;
	const run = lap ? stretches(lay?.cameras ?? [], lap).find((r) => r.i === i) : undefined;
	const edit = (fn: (c: TvCamera) => void) =>
		change((o) => {
			const c = o.layouts[layout]?.cameras?.[i];
			if (c) fn(c);
		});
	/** a value of it set (undefined: taken away) */
	const set = <K extends keyof TvCamera>(k: K, v: TvCamera[K] | undefined) =>
		edit((c) => {
			if (v === undefined) delete c[k];
			else c[k] = v;
		});
	const fov = cam.fov;
	return (
		<>
			<Row label="Name">
				<TextField
					label="Name"
					value={cam.name ?? ""}
					onCommit={(v) =>
						edit((c) => {
							if (v.trim()) c.name = v.trim();
							else delete c.name;
						})
					}
				/>
			</Row>
			<Row label="x, z">
				<NumberField label="x" value={cam.x} onCommit={(v) => v != null && set("x", v)} />
				<NumberField label="z" value={cam.z} onCommit={(v) => v != null && set("z", v)} />
			</Row>
			<Row label="Height">
				<NumberField label="Height over the ground (m)" value={cam.height} onCommit={(v) => v != null && v >= 0 && set("height", v)} />
				<span>m over the ground</span>
			</Row>
			<Row label="Films from">
				<NumberField
					label="Its stretch starts (m along the fast line)"
					value={cam.from}
					onCommit={(v) => v != null && set("from", lap ? Math.round((((v % lap) + lap) % lap) * 10) / 10 : Math.max(0, v))}
				/>
				<span>m along the fast line{run ? `, for ${metres(run.to - run.from)}` : ""}</span>
			</Row>
			<Row label="Zoom">
				<label>
					<input
						type="checkbox"
						checked={!fov}
						onChange={(e) =>
							edit((c) => {
								if (e.target.checked) delete c.fov;
								else c.fov = [12, 40];
							})
						}
					/>{" "}
					automatic
				</label>
			</Row>
			{fov ? (
				<Row label="Field of view">
					<NumberField label="Narrowest (degrees, the car far)" value={fov[0]} onCommit={(v) => v != null && v > 0 && set("fov", [v, fov[1]])} />
					<NumberField label="Widest (degrees, the car near)" value={fov[1]} onCommit={(v) => v != null && v > 0 && set("fov", [fov[0], v])} />
					<span>°</span>
				</Row>
			) : null}
			<Row label="Placing again">
				<label title="Place (the TV cameras row) keeps this camera where it is, with its name and zoom; where its stretch starts is worked out again with the others">
					<input type="checkbox" checked={!!cam.locked} onChange={(e) => set("locked", e.target.checked || undefined)} /> keep it where it is
				</label>
			</Row>
			<p className="note">
				{line
					? "Drag it to move it, Shift+drag to move all of them; drag the diamond on the fast line to move where its stretch starts. Its stretch runs to the next camera’s."
					: "The layout has no fast line yet: a camera films a stretch of it."}
			</p>
		</>
	);
}
