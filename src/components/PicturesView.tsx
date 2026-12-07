import { useEffect, useState } from "react";
import type { EngineClient } from "../api/client";
import type { GameId, PictureEntry } from "../api/types";

const GAME_NAMES: Record<GameId, string> = { ac: "Assetto Corsa", beamng: "BeamNG.drive", rf2: "rFactor 2" };
const key = (p: { game: GameId; path: string }) => `${p.game}:${p.path}`;

/** What a picture is to the track: drawn by the last build only, kept as the build has it, or kept but drawn otherwise now (the kept one is what the game gets). */
export function pictureState(p: PictureEntry): string {
	if (!p.kept) return "drawn";
	if (!p.built) return "kept (not built yet)";
	return p.same ? "kept" : "kept (the build drew another: the kept one is used)";
}

/** A picture shown small, as built or as kept (its blob's URL let go when it is no longer shown). */
function Thumb({ api, p, kept }: Readonly<{ api: EngineClient; p: PictureEntry; kept: boolean }>) {
	const [url, setUrl] = useState<string | null>(null);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		let made: string | null = null;
		let live = true;
		api.picture(p.game, p.path, kept).then(
			(u) => {
				made = u;
				if (live) setUrl(u);
				else URL.revokeObjectURL(u);
			},
			() => live && setFailed(true),
		);
		return () => {
			live = false;
			if (made) URL.revokeObjectURL(made);
		};
	}, [api, p.game, p.path, kept]);
	if (failed) return <span className="picture-none">no preview</span>;
	return url ? <img src={url} alt={p.path} /> : <span className="picture-none">…</span>;
}

/** The pictures the games' builds drew (previews, outlines, logos, thumbnails, icons, loading screens), each to keep in the track (source/pictures/<game>/,
 * every build's from then on) or, kept, to drop (drawn again by the next build). */
export function PicturesView({ api }: Readonly<{ api: EngineClient }>) {
	const [pictures, setPictures] = useState<PictureEntry[] | null>(null);
	const [game, setGame] = useState<GameId>("ac");
	const [picked, setPicked] = useState<Set<string>>(new Set());
	const [busy, setBusy] = useState(false);
	const [said, setSaid] = useState("");
	const [error, setError] = useState("");
	useEffect(() => {
		api.pictures().then(
			(r) => setPictures(r.pictures),
			(e) => setError(e instanceof Error ? e.message : String(e)),
		);
	}, [api]);
	if (error && !pictures) return <p className="wizard-failed">{error}</p>;
	if (!pictures) return <p>Reading the pictures…</p>;
	const shown = pictures.filter((p) => p.game === game);
	const chosen = shown.filter((p) => picked.has(key(p)));
	const act = async (what: "keep" | "drop", which: PictureEntry[]) => {
		if (!which.length) return;
		setBusy(true);
		setError("");
		try {
			const asked = which.map(({ game: g, path }) => ({ game: g, path }));
			const r = what === "keep" ? await api.keepPictures(asked) : await api.dropPictures(asked);
			setPictures(r.pictures);
			setPicked(new Set());
			setSaid(what === "keep" ? `${which.length} kept in source/pictures/${game}` : `${which.length} dropped: the next build draws them again`);
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setBusy(false);
		}
	};
	const toggle = (p: PictureEntry, on: boolean) =>
		setPicked((was) => {
			const next = new Set(was);
			if (on) next.add(key(p));
			else next.delete(key(p));
			return next;
		});
	return (
		<section className="pictures" aria-label="The games' pictures">
			<p>
				The pictures the last build drew. Keep the ones you want: they go into the track's <code>source/pictures</code>, and every build uses them instead of
				drawing them again. The track's logo and icon are <code>source/track/ui/logo.png</code> and <code>icon.png</code>.
			</p>
			<div className="picture-games" role="tablist">
				{(Object.keys(GAME_NAMES) as GameId[]).map((g) => (
					<button
						key={g}
						type="button"
						role="tab"
						aria-selected={g === game}
						className={g === game ? "primary" : undefined}
						onClick={() => {
							setGame(g);
							setPicked(new Set());
						}}
					>
						{GAME_NAMES[g]} ({pictures.filter((p) => p.game === g).length})
					</button>
				))}
			</div>
			{shown.length ? (
				<ul className="picture-grid">
					{shown.map((p) => (
						<li key={key(p)} className={p.kept ? "picture-kept" : undefined}>
							<label>
								<input type="checkbox" checked={picked.has(key(p))} onChange={(e) => toggle(p, e.target.checked)} />
								<Thumb api={api} p={p} kept={!p.built} />
								<span className="picture-path">{p.path}</span>
								<span className="picture-state">{pictureState(p)}</span>
							</label>
						</li>
					))}
				</ul>
			) : (
				<p>No pictures for {GAME_NAMES[game]} yet: build the track for it first.</p>
			)}
			{error ? <p className="wizard-failed">{error}</p> : null}
			{said ? <p className="build-state">{said}</p> : null}
			<div className="sheet-actions">
				<button
					type="button"
					disabled={busy || !chosen.some((p) => p.kept)}
					onClick={() =>
						void act(
							"drop",
							chosen.filter((p) => p.kept),
						)
					}
				>
					Drop the Kept Ones Picked
				</button>
				<button
					type="button"
					disabled={busy || !shown.some((p) => p.built && !p.same)}
					onClick={() =>
						void act(
							"keep",
							shown.filter((p) => p.built && !p.same),
						)
					}
				>
					Keep All Drawn
				</button>
				<button
					type="button"
					className="primary"
					disabled={busy || !chosen.some((p) => p.built)}
					onClick={() =>
						void act(
							"keep",
							chosen.filter((p) => p.built),
						)
					}
				>
					Keep the Picked
				</button>
			</div>
		</section>
	);
}
