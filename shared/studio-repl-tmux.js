import { stripReplSubmissionDisplay } from "./repl-submission-display.js";

const STUDIO_REPL_PROMPT_COMMAND_ENVIRONMENT = "PROMPT_COMMAND=";

/**
 * Studio's own sessions: pi-studio-repl-<runtime>, then an optional custom-command
 * hash and an optional new-session suffix. Verified Stop accepts only these.
 */
export const STUDIO_REPL_SESSION_NAME = /^pi-studio-repl-(?:shell|python|ipython|julia|r|ghci|clojure|ruby|java|octave|matlab|gnuplot|cpp)(?:-[a-f0-9]{8})?(?:-[a-z0-9]+-[a-f0-9]{6})?$/;

/** Studio's gnuplot sessions. Their Stop also ends gnuplot and Qt helpers that carry the session's owner marker. */
export const isStudioGnuplotSession = (name) => /^pi-studio-repl-gnuplot(?:-|$)/.test(name);

/** Fields read for each pane, in the order firstStudioReplPanes expects. */
export const STUDIO_REPL_PANE_FORMAT = "#{window_index}\t#{pane_index}\t#{pane_id}\t#{session_name}\t#{session_id}\t#{session_created}\t#{@pi_repl_runtime}\t#{@pi_repl_record_id}\t#{@pi_repl_record_version}\t#{@pi_repl_record_root_key}";

/**
 * pi-repl's marker for a session that takes code only through pi-repl, such as
 * LFortran's, where its helper sends code and the first pane is the person's
 * prompt. As agreed with pi-repl, Studio pastes and interrupts only when the
 * session's own option is unset or "pane"; a value Studio doesn't know refuses.
 */
export const STUDIO_REPL_SEND_PATH_OPTION = "@pi_repl_send_path";

/**
 * Whether a session takes pasted code, from `tmux show-options -t <session>`:
 * the session's own options, one per line, with values quoted where needed.
 *
 * @param {string} stdout
 * @returns {boolean}
 */
export function acceptsStudioReplPaste(stdout) {
	const line = String(stdout || "").split(/\r?\n/).find((entry) => entry.split(" ")[0] === STUDIO_REPL_SEND_PATH_OPTION);
	return line === undefined || line === `${STUDIO_REPL_SEND_PATH_OPTION} pane`;
}

/**
 * pi-repl's setting for the command that starts a runtime (pi-repl 0.14.0):
 * PI_REPL_PYTHON for Python and IPython, PI_REPL_JULIA for Julia.
 *
 * @param {string} runtime
 * @returns {"PI_REPL_PYTHON" | "PI_REPL_JULIA" | ""}
 */
export function getStudioReplCommandSetting(runtime) {
	if (runtime === "python" || runtime === "ipython") return "PI_REPL_PYTHON";
	if (runtime === "julia") return "PI_REPL_JULIA";
	return "";
}

/**
 * The command a setting gives a runtime, so that a session Studio starts uses the
 * interpreter pi-repl would: such as `.venv/bin/python`, `uv run python` or
 * `julia --project=@.`. As in pi-repl, IPython starts as PI_REPL_PYTHON's command
 * with `-m IPython`, so both use its environment. Studio runs it as it runs any
 * start command, not through a login shell as pi-repl does.
 *
 * The command can carry a credential, as an environment assignment or in a URL.
 * Name the setting in messages; don't show the command.
 *
 * @param {string} runtime
 * @param {Record<string, string | undefined>} environment
 * @returns {string} "" when the runtime has no setting or it is unset or blank
 */
export function getStudioReplConfiguredCommand(runtime, environment) {
	const setting = getStudioReplCommandSetting(runtime);
	const configured = setting ? String(environment?.[setting] ?? "").trim() : "";
	if (!configured) return "";
	return runtime === "ipython" ? `${configured} -m IPython` : configured;
}

/**
 * Build the tmux arguments for a Studio-owned REPL session. tmux prints the new
 * session's ID and its first pane's ID, so Studio can address both even if
 * another session takes the name or another window appears.
 *
 * PROMPT_COMMAND contains shell-local function names on some terminals (notably
 * cmux/Ghostty with macOS Bash 3.2). The variable may be exported to Pi while
 * the corresponding functions cannot be inherited by a child shell, so start
 * each detached REPL with a clean prompt-command environment.
 *
 * @param {string} sessionName
 * @param {string} cwd
 * @param {string} command
 * @param {string[]} [environment] more NAME=value settings for the runtime
 * @returns {string[]}
 */
export function buildStudioReplTmuxStartArgs(sessionName, cwd, command, environment = []) {
	return [
		"new-session",
		"-d",
		"-P",
		"-F",
		"#{session_id}\t#{pane_id}",
		"-s",
		sessionName,
		"-c",
		cwd,
		"-e",
		STUDIO_REPL_PROMPT_COMMAND_ENVIRONMENT,
		...environment.flatMap((setting) => ["-e", setting]),
		command,
	];
}

/**
 * tmux arguments that close a REPL pane whose runtime exited while starting, in
 * one step, and only if it is still dead, still the process Studio saw and still
 * in the session Studio started. A pane respawned or moved since is left alone.
 *
 * @param {string} sessionId
 * @param {string} paneId
 * @param {string} panePid the exited runtime's process ID, as Studio saw it
 * @returns {string[] | null} null if any of them isn't a tmux ID or process ID
 */
export function buildStudioReplDeadPaneCloseArgs(sessionId, paneId, panePid) {
	if (!/^\$\d+$/.test(sessionId) || !/^%\d+$/.test(paneId) || !/^\d+$/.test(panePid)) return null;
	return [
		"if-shell", "-F", "-t", paneId,
		`#{&&:#{pane_dead},#{&&:#{==:#{pane_pid},${panePid}},#{==:#{session_id},${sessionId}}}}`,
		`kill-pane -t '${paneId}'`,
	];
}

/**
 * A whole session by its exact name or tmux ID. A bare name would also match a
 * longer name that starts with it: pi-repl-r would find pi-repl-ruby.
 *
 * @param {string} session
 * @returns {string}
 */
export function studioReplSessionTarget(session) {
	return /^\$\d+$/.test(session) ? session : `=${session}`;
}

/**
 * `rootKey` is the session's record-directory key (pi-repl's P0), empty when it has none.
 * @typedef {{ windowIndex: number, paneIndex: number, paneId: string, sessionName: string, sessionId: string,
 *   createdAt: string, runtime: string, recordId: string, version: string, rootKey: string }} StudioReplPane
 */

/**
 * Each session's first pane, by its actual window and pane numbers (tmux's
 * base-index can be 1), from list-panes output in STUDIO_REPL_PANE_FORMAT.
 * Sessions keep the order they were listed in.
 *
 * @param {string} stdout
 * @returns {StudioReplPane[]}
 */
export function firstStudioReplPanes(stdout) {
	/** @type {Map<string, StudioReplPane>} */
	const first = new Map();
	for (const line of String(stdout || "").split(/\r?\n/)) {
		const [windowIndex = "", paneIndex = "", paneId = "", sessionName = "", sessionId = "", createdAt = "", runtime = "", recordId = "", version = "", rootKey = ""] = line.split("\t");
		if (!/^\d+$/.test(windowIndex) || !/^\d+$/.test(paneIndex) || !/^%\d+$/.test(paneId) || !/^\$\d+$/.test(sessionId) || !sessionName) continue;
		const pane = { windowIndex: Number(windowIndex), paneIndex: Number(paneIndex), paneId, sessionName, sessionId, createdAt, runtime, recordId, version, rootKey };
		const known = first.get(sessionId);
		if (!known || pane.windowIndex < known.windowIndex || (pane.windowIndex === known.windowIndex && pane.paneIndex < known.paneIndex)) {
			first.set(sessionId, pane);
		}
	}
	return [...first.values()];
}

/**
 * A pane's current directory, read on its own by pane ID with display-message, for the relative
 * paths of files a record entry names. It isn't in STUDIO_REPL_PANE_FORMAT: a directory's name
 * can hold a newline, which there could forge another pane's row (Sol, candidate 116).
 */
export const STUDIO_REPL_PANE_CWD_FORMAT = "#{pane_current_path}";

/**
 * The directory from display-message's output, or "" unless it's one absolute path of at most
 * 4,096 characters with no line break or NUL.
 *
 * @param {string} stdout
 * @returns {string}
 */
export function parseStudioReplPaneCwd(stdout) {
	const path = String(stdout ?? "").replace(/\n$/, "");
	return path.startsWith("/") && path.length <= 4096 && !/[\r\n\0]/.test(path) ? path : "";
}

const STUDIO_REPL_READY_PROMPTS = {
	python: /^>>>[ \t]*$/,
	ipython: /^In \[\d+\]:[ \t]*$/,
	julia: /^julia>[ \t]*$/,
	r: /^>[ \t]*$/,
	ghci: /^\*?[A-Za-z0-9_.:]+(?: \*?[A-Za-z0-9_.:]+)*>[ \t]*$/,
	clojure: /^[^\s>]+=>[ \t]*$/,
	ruby: /^irb\([^\n]*\):\d+(?::0)?>[ \t]*$/,
	java: /^jshell>[ \t]*$/,
	octave: /^octave:\d+>[ \t]*$/,
	matlab: /^>>[ \t]*$/,
	gnuplot: /^gnuplot>[ \t]*$/,
	cpp: /^\[cling\]\$[ \t]*$/,
};

/**
 * Whether the cursor row shows the runtime's normal prompt, as pi-repl checks
 * it. Python and IPython accept each other's prompt. Shell prompts are the
 * user's own, so none is recognised.
 *
 * @param {string} runtime
 * @param {string} line the cursor row
 * @returns {boolean}
 */
export function isStudioReplReadyLine(runtime, line) {
	const value = String(line ?? "").replace(/\r/g, "");
	if (value.includes("\n")) return false;
	if (runtime === "python" || runtime === "ipython") {
		return STUDIO_REPL_READY_PROMPTS.python.test(value) || STUDIO_REPL_READY_PROMPTS.ipython.test(value);
	}
	const prompt = STUDIO_REPL_READY_PROMPTS[/** @type {keyof typeof STUDIO_REPL_READY_PROMPTS} */ (runtime)];
	return Boolean(prompt && prompt.test(value));
}

/**
 * As in pi-repl, Octave and MATLAB's prompts count only for their own submissions, and
 * so does Cling's: >> or [cling]$ could be another runtime's output.
 *
 * @param {string} submissionLine
 * @returns {RegExp | null}
 */
function scopedPromptFor(submissionLine) {
	if (submissionLine.startsWith("eval(fileread(")) return /^(?:octave:\d+>|>>)\s*$/;
	if (submissionLine.startsWith("#include ")) return /^\[cling\]\$\s*$/;
	return null;
}

/**
 * @param {string} line
 * @param {RegExp | null} [scoped] the submission's own runtime prompt, from scopedPromptFor
 */
function isStudioReplPrompt(line, scoped = null) {
	return /^(?:>>>|In \[\d+\]:|\.\.\.:|>|\+)\s*$/.test(line)
		|| /^(?:ghci|Prelude|\*?[A-Za-z0-9_.:]+)>\s*$/.test(line)
		|| /^[^\s>]+=>\s*$/.test(line)
		|| /^irb\(.*\)[:\d]+[>*]\s*$/.test(line)
		|| Boolean(scoped && scoped.test(line));
}

/** @param {string} text */
const compact = (text) => text.replace(/\s+/g, "");

/**
 * Remove this submission's loader echo from the start of the lines, once. The
 * loader names a private file with a random token, so only this submission's
 * echo matches. A runtime's line editor can wrap a long echo itself, so tmux's
 * -J can't rejoin the rows: IPython 8 starts each further row with "...:",
 * IPython 9 with "⋮", and Python 3.13's REPL ends each full row with "\".
 *
 * @param {string[]} lines
 * @param {string} submissionLine
 * @param {boolean} anyPrefix Shell prompts are the user's own
 * @param {RegExp | null} [scoped] the submission's own runtime prompt
 * @returns {boolean} whether the echo was found and removed
 */
function removeLoaderEcho(lines, submissionLine, anyPrefix, scoped = null) {
	const first = lines[0] ?? "";
	const prefixOk = (/** @type {number} */ index) => {
		const prefix = first.slice(0, index).trim();
		return anyPrefix || !prefix || isStudioReplPrompt(prefix, scoped);
	};
	const index = first.indexOf(submissionLine);
	if (index >= 0 && prefixOk(index)) {
		// Some input editors join output to the echo; keep the rest of that row.
		const remainder = first.slice(index + submissionLine.length);
		if (remainder.trim()) lines[0] = remainder;
		else lines.shift();
		return true;
	}
	// A wrapped echo starts on a row no wider than a terminal; skip long output rows.
	if (first.length > 2048) return false;
	const want = compact(submissionLine);
	const head = compact(submissionLine.slice(0, 12));
	// Add a row's text, without a "\" wrap mark where the loader has none.
	const extend = (/** @type {string} */ joined, /** @type {string} */ row) => {
		const piece = compact(row);
		if (want.startsWith(joined + piece)) return joined + piece;
		if (piece.endsWith("\\") && want.startsWith(joined + piece.slice(0, -1))) return joined + piece.slice(0, -1);
		return undefined;
	};
	for (let start = 0; start < first.length; start += 1) {
		if (!compact(first.slice(start)).startsWith(head) || !prefixOk(start)) continue;
		let joined = extend("", first.slice(start));
		if (joined === undefined) continue;
		if (joined === want) {
			lines.shift();
			return true;
		}
		for (let row = 1; row < Math.min(lines.length, 8); row += 1) {
			joined = extend(joined, (lines[row] ?? "").replace(/^\s*(?:\.\.\.:?|⋮)/, ""));
			if (joined === undefined) return false;
			if (joined === want) {
				lines.splice(0, row + 1);
				return true;
			}
		}
		return false;
	}
	return false;
}

/**
 * Clean one submission's pane output for Studio's record and tool result, as
 * pi-repl does. Remove only this submission's scaffolding: its loader echo
 * once, one trailing prompt once it has finished, and Clojure's silent result.
 * Output that looks like a prompt or a loader is kept.
 *
 * @param {string} delta pane text added since the submission
 * @param {{ submissionLine: string, runtime?: string, display?: any, promptLine?: string, completed?: boolean }} details
 *   promptLine is the pane's prompt row before the submission.
 * @returns {string}
 */
export function cleanStudioReplOutput(delta, details) {
	const lines = String(delta || "").replace(/\r\n?/g, "\n").split("\n");
	const dropBlankEdges = () => {
		while (lines.length && !lines[0].trim()) lines.shift();
		while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
	};
	dropBlankEdges();
	const scoped = scopedPromptFor(details.submissionLine || "");
	// Prompt rows before this submission's echo are scaffolding. Without an echo
	// (terminal echo off, say) they may be output, so they stay.
	let lead = 0;
	while (lead < lines.length && (!lines[lead].trim() || isStudioReplPrompt(lines[lead].trim(), scoped))) lead += 1;
	if (lead < lines.length && details.submissionLine) {
		const rest = lines.slice(lead);
		if (removeLoaderEcho(rest, details.submissionLine, details.runtime === "shell", scoped)) lines.splice(0, lines.length, ...rest);
	}
	const silent = /:pi-studio\/silent\)$/.test(details.submissionLine || "") ? ":pi-studio/silent" : "";
	const promptLine = String(details.promptLine || "").trim();
	// Until the code has finished, its prompt and Clojure's silent result can't have
	// appeared yet; anything that looks like them is output.
	let removedPrompt = details.completed === false;
	let removedSilent = !silent || details.completed === false;
	while (lines.length) {
		const last = lines[lines.length - 1].trim();
		if (!last) { lines.pop(); continue; }
		if (!removedPrompt && (isStudioReplPrompt(last, scoped) || (promptLine && last === promptLine))) {
			lines.pop();
			removedPrompt = true;
			continue;
		}
		if (!removedSilent && last === silent) {
			lines.pop();
			removedSilent = true;
			continue;
		}
		break;
	}
	const cleaned = lines.join("\n");
	const shown = details.display ? stripReplSubmissionDisplay(cleaned, details.display) : cleaned;
	lines.splice(0, lines.length, ...shown.split("\n"));
	dropBlankEdges();
	return lines.join("\n").replace(/[\t ]+$/gm, "");
}
