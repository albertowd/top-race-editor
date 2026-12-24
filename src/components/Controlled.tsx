import { useEffect, useState } from "react";

/** the type of the desktop app's word that the window is driven from elsewhere (desktop/control.cjs) */
export const CONTROLLED = "top-race-controlled";

/** Who drives the window from elsewhere, as the desktop app tells the page (its preload posts it); null while no one does. */
export function useControlled(target: Window = window): string | null {
	const [by, setBy] = useState<string | null>(null);
	useEffect(() => {
		const told = (e: MessageEvent) => {
			// (only the window's own preload's, posted from the page itself: none from another origin or frame)
			if (e.origin !== target.location.origin || e.source !== target) return;
			const d = e.data as { type?: unknown; by?: unknown } | null;
			if (d && typeof d === "object" && d.type === CONTROLLED) setBy(typeof d.by === "string" && d.by ? d.by : null);
		};
		target.addEventListener("message", told);
		return () => target.removeEventListener("message", told);
	}, [target]);
	return by;
}

/** Over the whole window while it is driven from elsewhere: what drives it, and that it is not to be closed; no click or key gets past it. */
export function Controlled({ target = window }: Readonly<{ target?: Window }>) {
	const by = useControlled(target);
	useEffect(() => {
		if (by === null) return;
		// (the editor's keys are the window's: taken first, and kept from it)
		const stop = (e: KeyboardEvent) => {
			e.preventDefault();
			e.stopImmediatePropagation();
		};
		target.addEventListener("keydown", stop, true);
		target.addEventListener("keyup", stop, true);
		return () => {
			target.removeEventListener("keydown", stop, true);
			target.removeEventListener("keyup", stop, true);
		};
	}, [by, target]);
	if (by === null) return null;
	return (
		<div className="controlled" role="alertdialog" aria-modal="true" aria-labelledby="controlled-title" aria-describedby="controlled-about">
			<div className="loading-card">
				<div className="spinner" aria-hidden="true" />
				<h2 id="controlled-title" className="loading-title">
					Driven from elsewhere
				</h2>
				<p id="controlled-about" className="controlled-about">
					<strong>{by}</strong> is using this window. Don't close it: that would stop it half way. It is yours again once it is done.
				</p>
			</div>
		</div>
	);
}
