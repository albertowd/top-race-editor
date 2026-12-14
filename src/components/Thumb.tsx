import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { BigPictures } from "../domain/models";

/** how long the mouse rests on a thumb before its picture shows big (ms) */
const REST = 350;
/** the big picture's side; that of one with no big picture, its icon's own (px) */
const BIG = 320;
const SMALL = 128;
/** kept clear of the thumb, and of the window's edges (px) */
const AWAY = 12;
const EDGE = 8;

interface ThumbProps {
	/** its picture's address */
	src: string;
	/** the big ones' (none: the thumb's own shown, no bigger than it was drawn) */
	big?: BigPictures;
	/** its side (px) */
	size: number;
	/** what it is, and a word more, under the big picture */
	label: string;
	hint?: string;
	className?: string;
	lazy?: boolean;
}

/** Whether the window is dark (its look's, not the computer's). */
const dark = () => getComputedStyle(document.documentElement).colorScheme !== "light";

/** Where a box of so many by so many stands beside a thumb: on its left (the panels are on the window's right), else on its right, all of it in the window. */
export function beside(thumb: Pick<DOMRect, "left" | "right" | "top" | "bottom">, wide: number, high: number, window: { wide: number; high: number }) {
	const left = thumb.left - AWAY - wide;
	const x = left >= EDGE ? left : Math.min(thumb.right + AWAY, window.wide - EDGE - wide);
	const y = (thumb.top + thumb.bottom - high) / 2;
	return { x: Math.max(EDGE, x), y: Math.max(EDGE, Math.min(y, window.high - EDGE - high)) };
}

/** A model's or a kind's picture, small (decoration: the name beside it says what it is): the mouse resting on it shows it big, with its name, until it leaves,
 * presses or scrolls. */
export function Thumb({ src, big, size, label, hint, className, lazy }: Readonly<ThumbProps>) {
	const thumb = useRef<HTMLImageElement>(null);
	const timer = useRef(0);
	const [open, setOpen] = useState(false);
	const hide = useCallback(() => {
		window.clearTimeout(timer.current);
		setOpen(false);
	}, []);
	useEffect(() => () => window.clearTimeout(timer.current), []);
	return (
		<>
			{/* (its title empty: the button's it is in would show over the big picture) */}
			<img
				ref={thumb}
				className={className}
				src={src}
				alt=""
				title=""
				width={size}
				height={size}
				loading={lazy ? "lazy" : undefined}
				onMouseEnter={() => {
					window.clearTimeout(timer.current);
					timer.current = window.setTimeout(() => setOpen(true), REST);
				}}
				onMouseLeave={hide}
			/>
			{open && thumb.current ? <BigPicture thumb={thumb.current} src={src} big={big} label={label} hint={hint} hide={hide} /> : null}
		</>
	);
}

function BigPicture({
	thumb,
	src,
	big,
	label,
	hint,
	hide,
}: Readonly<Pick<ThumbProps, "src" | "big" | "label" | "hint"> & { thumb: HTMLElement; hide: () => void }>) {
	const box = useRef<HTMLDivElement>(null);
	// (a big picture that isn't there: the thumb's own)
	const [missing, setMissing] = useState(false);
	const shown = big && !missing ? big[dark() ? "dark" : "light"] : src;
	const side = shown === src ? SMALL : BIG;
	useEffect(() => {
		const place = () => {
			const b = box.current;
			if (!b) return;
			const { x, y } = beside(thumb.getBoundingClientRect(), b.offsetWidth, b.offsetHeight, { wide: window.innerWidth, high: window.innerHeight });
			b.style.left = `${x}px`;
			b.style.top = `${y}px`;
			b.style.visibility = "visible";
		};
		place();
		if (typeof ResizeObserver === "undefined") return;
		// (its size changes as the small picture stands in for a missing big one)
		const seen = new ResizeObserver(place);
		if (box.current) seen.observe(box.current);
		return () => seen.disconnect();
	}, [thumb]);
	useEffect(() => {
		// (the list scrolled under the mouse, or what is pressed or typed: out of the way)
		const events = ["mousedown", "wheel", "scroll", "keydown", "blur"] as const;
		for (const e of events) window.addEventListener(e, hide, { capture: true, passive: true });
		return () => {
			for (const e of events) window.removeEventListener(e, hide, { capture: true });
		};
	}, [hide]);
	return createPortal(
		<div ref={box} className="big-picture" aria-hidden="true">
			<img src={shown} alt="" width={side} height={side} onError={() => setMissing(true)} />
			<strong>{label}</strong>
			{hint ? <span className="dim">{hint}</span> : null}
		</div>,
		document.body,
	);
}
