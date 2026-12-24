// A window driven from outside (a script on Chromium's debugging port, TOP_RACE_DEBUG_PORT): who drives it, and for how long. The driver says so in the page,
//
//     window.postMessage({ type: "top-race-control", by: "the wizard's script", seconds: 120 }, "*")
//
// and says so again before its time runs out; by null lets go. While it holds, the page says the window is driven from elsewhere and takes no input, and the
// window won't close: closing it would stop what the driver is doing half way. A driver that ends without letting go holds it no longer than its time.

/** the driver's message's type (the page's window.postMessage) */
const CONTROL = "top-race-control";
/** the type of what the page is told: who drives it, or null */
const CONTROLLED = "top-race-controlled";
/** seconds a hold lasts when the driver names none */
const SECONDS = 60;
/** seconds a hold may last at most, before it must be asked for again */
const LONGEST = 3600;
/** characters of the driver's name kept */
const NAME = 80;

/** The driver's message as the app takes it: {by, seconds}, by null to let go; null where it is no driver's message. */
function asked(data) {
	if (!data || typeof data !== "object" || data.type !== CONTROL) return null;
	if (data.by === null || data.by === undefined || data.by === false) return { by: null, seconds: 0 };
	const by = String(data.by).replaceAll(/\s+/g, " ").trim().slice(0, NAME) || "a script";
	const s = Number(data.seconds);
	const seconds = Number.isFinite(s) && s > 0 ? Math.min(s, LONGEST) : SECONDS;
	return { by, seconds };
}

/** A window's hold: who drives it (by, null when no one), held for a time and let go of when it runs out; changed(by) each time that changes. */
function hold(changed, timers = { setTimeout, clearTimeout }) {
	let by = null;
	let timer = null;
	const set = (next) => {
		if (next === by) return;
		by = next;
		changed(by);
	};
	const stop = () => {
		if (timer !== null) timers.clearTimeout(timer);
		timer = null;
	};
	return {
		get by() {
			return by;
		},
		/** the driver's message taken: held (again, its time from now) or let go of */
		ask(message) {
			stop();
			if (message.by === null) return set(null);
			timer = timers.setTimeout(() => {
				timer = null;
				set(null);
			}, message.seconds * 1000);
			set(message.by);
		},
		/** let go of at once (the window gone) */
		end() {
			stop();
			by = null;
		},
	};
}

module.exports = { asked, CONTROL, CONTROLLED, hold, LONGEST, SECONDS };
