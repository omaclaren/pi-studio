import test from "node:test";
import assert from "node:assert/strict";

import { acceptsStudioReplPaste, buildStudioReplTmuxStartArgs, getStudioReplCommandSetting, getStudioReplConfiguredCommand } from "../shared/studio-repl-tmux.js";

test("Studio REPL sessions do not inherit terminal-local PROMPT_COMMAND hooks", () => {
	assert.deepEqual(
		buildStudioReplTmuxStartArgs("pi-studio-repl-shell", "/tmp/project with spaces", "/bin/bash"),
		[
			"new-session",
			"-d",
			"-P",
			"-F",
			"#{session_id}\t#{pane_id}",
			"-s",
			"pi-studio-repl-shell",
			"-c",
			"/tmp/project with spaces",
			"-e",
			"PROMPT_COMMAND=",
			"/bin/bash",
		],
	);
});

// Candidate90: gnuplot gets pi-repl's owner marker, so Stop can find its Qt helpers.
test("more environment settings for the runtime go before its command", () => {
	assert.deepEqual(
		buildStudioReplTmuxStartArgs("pi-studio-repl-gnuplot", "/tmp/p", "gnuplot", ["PI_REPL_GNUPLOT_OWNER=0123456789abcdef0123456789abcdef"]).slice(-5),
		["-e", "PROMPT_COMMAND=", "-e", "PI_REPL_GNUPLOT_OWNER=0123456789abcdef0123456789abcdef", "gnuplot"],
	);
});

// Candidate 111: pi-repl's send-path marker, from `tmux show-options -t <session>`.
test("a session takes pasted code only with no send-path marker, or \"pane\"", () => {
	const options = (line) => ["@pi_repl_runtime lfortran", ...(line === undefined ? [] : [line]), "default-size 80x24"].join("\n");
	assert.equal(acceptsStudioReplPaste(options(undefined)), true);
	assert.equal(acceptsStudioReplPaste(""), true);
	assert.equal(acceptsStudioReplPaste(options("@pi_repl_send_path pane")), true);
	for (const line of ["@pi_repl_send_path jupyter-helper", "@pi_repl_send_path ''", '@pi_repl_send_path "pane "', "@pi_repl_send_path pane-x", "@pi_repl_send_path"]) {
		assert.equal(acceptsStudioReplPaste(options(line)), false, line);
	}
	// Other options that share the prefix aren't the marker.
	assert.equal(acceptsStudioReplPaste(options("@pi_repl_send_path_note jupyter-helper")), true);
	assert.equal(acceptsStudioReplPaste("@pi_repl_send_path jupyter-helper\r\ndefault-size 80x24\r\n"), false);
});

// Candidate 127: pi-repl 0.14.0's settings choose the interpreter of a session Studio starts.
test("PI_REPL_PYTHON and PI_REPL_JULIA give Python, IPython and Julia their start command", () => {
	const environment = { PI_REPL_PYTHON: "  .venv/bin/python  ", PI_REPL_JULIA: "julia --project=@.", PI_REPL_LFORTRAN: "/opt/lfortran/bin/lfortran" };
	assert.equal(getStudioReplConfiguredCommand("python", environment), ".venv/bin/python");
	// As in pi-repl, IPython is the same Python with -m IPython, so both use its environment.
	assert.equal(getStudioReplConfiguredCommand("ipython", environment), ".venv/bin/python -m IPython");
	assert.equal(getStudioReplConfiguredCommand("ipython", { PI_REPL_PYTHON: "uv run python" }), "uv run python -m IPython");
	assert.equal(getStudioReplConfiguredCommand("julia", environment), "julia --project=@.");
	// The command is kept as written: its spacing and quoting are the person's.
	assert.equal(getStudioReplConfiguredCommand("python", { PI_REPL_PYTHON: "env  A='b  c' python3" }), "env  A='b  c' python3");
	assert.equal(getStudioReplCommandSetting("python"), "PI_REPL_PYTHON");
	assert.equal(getStudioReplCommandSetting("ipython"), "PI_REPL_PYTHON");
	assert.equal(getStudioReplCommandSetting("julia"), "PI_REPL_JULIA");
});

test("other runtimes, and unset or blank settings, keep Studio's own start command", () => {
	const environment = { PI_REPL_PYTHON: ".venv/bin/python", PI_REPL_JULIA: "julia --project=@.", PI_REPL_LFORTRAN: "/opt/lfortran/bin/lfortran" };
	for (const runtime of ["shell", "r", "ghci", "clojure", "ruby", "java", "octave", "matlab", "gnuplot", "cpp", "lfortran", "", undefined]) {
		assert.equal(getStudioReplConfiguredCommand(runtime, environment), "", String(runtime));
		assert.equal(getStudioReplCommandSetting(runtime), "", String(runtime));
	}
	for (const blank of [{}, { PI_REPL_PYTHON: "" }, { PI_REPL_PYTHON: "   " }, { PI_REPL_PYTHON: undefined }, undefined]) {
		assert.equal(getStudioReplConfiguredCommand("python", blank), "");
		assert.equal(getStudioReplConfiguredCommand("ipython", blank), "");
		assert.equal(getStudioReplConfiguredCommand("julia", blank), "");
	}
});
