// The editor's window: the port to the engine window handed on to the page, which has no Node of its own.
const { contextBridge, ipcRenderer } = require("electron");

// (the page in the desktop app: its engine window's port is on its way, its calls wait for it)
contextBridge.exposeInMainWorld("topRaceDesktop", true);
ipcRenderer.on("engine-port", (e) => window.postMessage("engine-port", "*", e.ports));
// (closing with changes not saved, "Save and close" chosen: the page saves them, then closes)
ipcRenderer.on("save-and-close", () => window.postMessage("save-and-close", "*"));
// (driven from outside (desktop/control.cjs): the driver's word, posted in the page, passed to the app; whether the window is driven, back to the page)
window.addEventListener("message", (e) => {
	if (e.origin === window.location.origin && e.data && typeof e.data === "object" && e.data.type === "top-race-control")
		ipcRenderer.send("control", { type: e.data.type, by: e.data.by ?? null, seconds: e.data.seconds });
});
ipcRenderer.on("controlled", (_e, by) => window.postMessage({ type: "top-race-controlled", by }, "*"));
