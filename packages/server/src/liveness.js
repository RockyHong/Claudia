// Liveness marker (~/.claudia/running): the file every Claudia hook command
// tests before it spends a curl on the server. Present = a server is up (or
// crashed without cleanup — the hook's own curl failure then removes it).
// Sync fs throughout: the removal runs inside `process.on("exit")`, and a
// marker fault must never take the server down.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HEARTBEAT_MS = 10_000;

export function createLivenessMarker({
	dir = path.join(os.homedir(), ".claudia"),
	intervalMs = HEARTBEAT_MS,
} = {}) {
	const markerPath = path.join(dir, "running");
	let timer = null;
	let onExit = null;

	function write() {
		try {
			fs.mkdirSync(dir, { recursive: true });
			fs.writeFileSync(markerPath, String(process.pid));
		} catch {
			// Best-effort: without a marker, hooks skip the server until the next beat.
		}
	}

	function remove() {
		try {
			fs.rmSync(markerPath, { force: true });
		} catch {
			// Nothing to clean up.
		}
	}

	// A hook that saw curl fail deletes the marker; a live server puts it back.
	// A wedged event loop never reaches this, so hooks keep skipping meanwhile.
	function beat() {
		if (!fs.existsSync(markerPath)) write();
	}

	function start() {
		write();
		if (timer) return;
		timer = setInterval(beat, intervalMs);
		timer.unref();
		onExit = remove;
		process.on("exit", onExit);
	}

	function stop() {
		if (timer) clearInterval(timer);
		timer = null;
		if (onExit) process.off("exit", onExit);
		onExit = null;
		remove();
	}

	return { start, stop, path: markerPath };
}
