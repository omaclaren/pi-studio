import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, get as httpGet } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";

// Candidate 127: pi-repl 0.14.0's PI_REPL_PYTHON and PI_REPL_JULIA choose the interpreter of a
// session Studio starts. Studio's own start code, through the page's websocket, on a private
// tmux server (the harness follows test/studio-repl-execution-integration.test.js).
const repositoryRoot = dirname(fileURLToPath(new URL("../package.json", import.meta.url)));
const piCliPath = fileURLToPath(new URL("../node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js", import.meta.url));
const extensionPath = fileURLToPath(new URL("../index.ts", import.meta.url));
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

// A short root keeps tmux's socket path within the Unix limit.
const root = mkdtempSync("/tmp/ps127-");
const env = { ...process.env, PI_CODING_AGENT_DIR: join(root, "agent"), TMUX_TMPDIR: root, TMPDIR: root, XDG_CONFIG_HOME: join(root, "config") };
for (const name of ["TMUX", "TMUX_PANE", "LANG", "LC_ALL", "LC_CTYPE", "PI_REPL_USER_NAME"]) delete env[name];
// A command with an environment assignment, as one carrying a credential would have.
const PYTHON_SETTING = "env STUDIO_C127_TOKEN=hunter2-python python3 -q";
// A command that can't start, to see what Studio says of it.
const JULIA_SETTING = "nosuchcmd-c127 --token=hunter2-julia";
env.PI_REPL_PYTHON = `  ${PYTHON_SETTING}  `;
env.PI_REPL_JULIA = JULIA_SETTING;

const tmux = (...args) => spawnSync("tmux", args, { env, encoding: "utf8", timeout: 5_000 });
const has = (command) => spawnSync("/bin/sh", ["-c", `command -v ${command}`], { env, encoding: "utf8" }).status === 0;
const hasIPython = () => spawnSync("python3", ["-c", "import IPython"], { env, encoding: "utf8", timeout: 20_000 }).status === 0;
// The command tmux started the session's pane with; tmux prints it in double quotes.
const startCommand = (sessionName) => tmux("display-message", "-p", "-t", `=${sessionName}:`, "#{pane_start_command}").stdout.trim().replace(/^"(.*)"$/, "$1");
const hasSession = (name) => tmux("has-session", "-t", `=${name}`).status === 0;
// The session name Studio gives a custom command.
const studioName = (runtime, command) => `pi-studio-repl-${runtime}-${createHash("sha1").update(`${runtime}\n${command}`).digest("hex").slice(0, 8)}`;

function reserveFreePort() {
	return new Promise((resolvePort, rejectPort) => {
		const server = createServer();
		server.once("error", rejectPort);
		server.listen(0, "127.0.0.1", () => {
			const { port } = server.address();
			server.close((error) => error ? rejectPort(error) : resolvePort(port));
		});
	});
}

function fetchText(url) {
	return new Promise((resolveText, rejectText) => {
		httpGet(url, (response) => {
			let body = "";
			response.setEncoding("utf8");
			response.on("data", (chunk) => { body += chunk; });
			response.on("end", () => resolveText(body));
		}).once("error", rejectText);
	});
}

function startPi() {
	const child = spawn(process.execPath, [piCliPath, "--no-session", "--no-extensions", "-e", extensionPath, "--mode", "rpc"], {
		cwd: repositoryRoot, env, stdio: ["pipe", "pipe", "pipe"],
	});
	let buffer = "", stderr = "", next = 0;
	const events = [], waiters = new Map();
	child.stdout.on("data", (chunk) => {
		buffer += chunk.toString("utf8");
		for (let index; (index = buffer.indexOf("\n")) >= 0;) {
			const line = buffer.slice(0, index);
			buffer = buffer.slice(index + 1);
			if (!line) continue;
			const event = JSON.parse(line);
			events.push(event);
			const waiter = waiters.get(event.id);
			if (waiter && event.type === "response") { waiters.delete(event.id); waiter(events.slice()); }
		}
	});
	child.stderr.on("data", (chunk) => { stderr += chunk.toString("utf8"); });
	return {
		command(message, timeoutMs = 30_000) {
			const id = `repl-c127-${++next}`;
			return new Promise((resolveCommand, rejectCommand) => {
				const timer = setTimeout(() => rejectCommand(new Error(`Pi RPC timed out: ${message}\n${stderr}`)), timeoutMs);
				waiters.set(id, (all) => { clearTimeout(timer); resolveCommand(all); });
				child.stdin.write(`${JSON.stringify({ id, type: "prompt", message })}\n`);
			});
		},
		async close() {
			if (child.exitCode !== null || child.signalCode !== null) return;
			child.kill("SIGTERM");
			await new Promise((resolveClose) => {
				const timer = setTimeout(() => { child.kill("SIGKILL"); resolveClose(); }, 5_000);
				child.once("exit", () => { clearTimeout(timer); resolveClose(); });
			});
		},
	};
}

test("a session Studio starts uses PI_REPL_PYTHON's or PI_REPL_JULIA's command, and names only the setting", {
	timeout: 180_000,
	skip: !has("tmux") ? "tmux is not installed" : !has("python3") ? "python3 is not installed" : false,
}, async (t) => {
	let rpc;
	let ws;
	t.after(async () => {
		ws?.close();
		if (rpc) {
			try { await rpc.command("/studio --stop", 10_000); } catch {}
			await rpc.close();
		}
		tmux("kill-server");
		rmSync(root, { recursive: true, force: true });
	});
	assert.equal(tmux("-f", "/dev/null", "new-session", "-d", "-s", "keepalive", "sleep 600").status, 0);
	rpc = startPi();
	const port = await reserveFreePort();
	const urls = (await rpc.command(`/studio --no-browser --port ${port}`))
		.filter((event) => event?.type === "extension_ui_request" && event.method === "notify")
		.flatMap((event) => String(event.message ?? "").match(/http:\/\/127\.0\.0\.1:\d+\/\?[^\s]+/g) ?? []);
	const url = new URL(urls.at(-1));
	const capability = (await fetchText(url)).match(/data-buffer-capability="([^"]*)"/)?.[1] ?? "";
	ws = new WebSocket(`ws://127.0.0.1:${port}/ws?${new URLSearchParams({ token: url.searchParams.get("token"), ...(capability ? { bufferCapability: capability } : {}) })}`);
	await new Promise((resolveOpen, rejectOpen) => { ws.once("open", resolveOpen); ws.once("error", rejectOpen); });
	// Everything Studio sends the page, to look for a setting's command in.
	const received = [];
	ws.on("message", (data) => { received.push(String(data)); });
	let next = 0;
	async function start(runtime, command) {
		const requestId = `c127-start-${++next}`;
		ws.send(JSON.stringify({ type: "repl_start_request", requestId, runtime, ...(command ? { command } : {}) }));
		const deadline = Date.now() + 60_000;
		while (Date.now() < deadline) {
			const reply = received.map((raw) => JSON.parse(raw)).find((m) => m.type === "repl_state" && m.requestId === requestId);
			if (reply) return { message: reply.replMessage, error: reply.replError, active: reply.activeSessionName };
			await sleep(100);
		}
		throw new Error(`No reply to starting ${runtime}`);
	}

	await t.test("Python starts with the setting's command, under the usual session name", async () => {
		const started = await start("python");
		assert.equal(started.message, "Started Python REPL with PI_REPL_PYTHON's command.", started.error);
		assert.equal(started.active, "pi-studio-repl-python");
		assert.equal(startCommand("pi-studio-repl-python"), PYTHON_SETTING);
		// Read when a session starts: one already running is reused as it is.
		assert.equal((await start("python")).message, "Python REPL is already running.");
	});

	await t.test("a command typed in the page still wins", async () => {
		const typed = "python3 -q -I";
		const started = await start("python", typed);
		assert.equal(started.message, `Started Python REPL with custom command: ${typed}.`, started.error);
		assert.equal(started.active, studioName("python", typed));
		assert.equal(startCommand(studioName("python", typed)), typed);
	});

	await t.test("the setting's own command, typed in the page, is the default", async () => {
		assert.equal((await start("python", PYTHON_SETTING)).message, "Python REPL is already running.");
	});

	await t.test("IPython is the setting's Python with -m IPython", { skip: hasIPython() ? false : "IPython is not installed" }, async () => {
		const started = await start("ipython");
		assert.equal(started.message, "Started IPython REPL with PI_REPL_PYTHON's command.", started.error);
		assert.equal(startCommand("pi-studio-repl-ipython"), `${PYTHON_SETTING} -m IPython`);
	});

	await t.test("a setting whose command can't start is named, not shown", async () => {
		const failed = await start("julia");
		assert.equal(failed.error, "Julia exited while starting. Check PI_REPL_JULIA's command.");
		assert.equal(hasSession("pi-studio-repl-julia"), false);
	});

	await t.test("a runtime with no setting starts as before", { skip: has("irb") ? false : "irb is not installed" }, async () => {
		const started = await start("ruby");
		assert.equal(started.message, "Started Ruby REPL.", started.error);
		assert.equal(startCommand("pi-studio-repl-ruby"), "irb");
	});

	// Give late messages a moment, then look through all of them.
	await sleep(500);
	const leaked = received.filter((raw) => raw.includes("hunter2") || raw.includes("STUDIO_C127_TOKEN") || raw.includes("nosuchcmd-c127"));
	assert.deepEqual(leaked.map((raw) => raw.slice(0, 300)), [], "no message to the page shows a setting's command");
});
