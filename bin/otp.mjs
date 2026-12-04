#!/usr/bin/env node
// @ts-check
import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const CONFIG_PATH = join(
  process.env.XDG_CONFIG_HOME || join(homedir(), ".config"),
  "otp",
  "config.json",
);

const USAGE = `Usage:
  otp new [--json]
  otp wait <address> [--timeout <seconds>] [--since <time>] [--json]

Commands:
  new    Print a fresh address to sign up with.
  wait   Wait for an email to <address> and print its code.

Options:
  --timeout <seconds>  How long wait polls before failing (default 60).
  --since <time>       Ignore emails received before this time (epoch ms or ISO 8601).
  --json               Print the full result as JSON.

Configuration:
  ${CONFIG_PATH}
    {"url": "https://otp.example.workers.dev", "token": "<the Worker's OTP_TOKEN>"}
  OTP_URL and OTP_TOKEN override the file.`;

/** @param {string} message @param {number} code @returns {never} */
function fail(message, code = 1) {
  process.stderr.write(`otp: ${message}\n`);
  process.exit(code);
}

/** @type {{ url?: string, token?: string }} */
let config = {};
try {
  config = JSON.parse(await readFile(CONFIG_PATH, "utf8"));
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
    fail(`cannot read ${CONFIG_PATH}: ${error instanceof Error ? error.message : error}`, 2);
  }
}

/** @param {string} path @param {RequestInit} [init] */
async function request(path, init) {
  const base = process.env.OTP_URL || config.url;
  const token = process.env.OTP_TOKEN || config.token;
  if (!base || !token) {
    fail(`set url and token in ${CONFIG_PATH}, or OTP_URL and OTP_TOKEN`, 2);
  }
  const response = await fetch(new URL(path, base), {
    ...init,
    headers: { authorization: `Bearer ${token}` },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    fail(`${response.status} ${body.error ?? response.statusText}`);
  }
  return body;
}

let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      timeout: { type: "string", default: "60" },
      since: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
} catch (error) {
  fail(`${error instanceof Error ? error.message : error}\n\n${USAGE}`, 2);
}
const { values, positionals } = parsed;
const [command, address] = positionals;

if (values.help || !command) {
  process.stdout.write(`${USAGE}\n`);
  process.exit(values.help ? 0 : 2);
}

if (command === "new") {
  const result = await request("/api/addresses", { method: "POST" });
  process.stdout.write(values.json ? `${JSON.stringify(result)}\n` : `${result.address}\n`);
  process.exit(0);
}

if (command !== "wait") {
  fail(`unknown command "${command}"\n\n${USAGE}`, 2);
}
if (!address) {
  fail(`wait needs an address\n\n${USAGE}`, 2);
}
const timeout = Number(values.timeout);
if (!Number.isFinite(timeout) || timeout <= 0) {
  fail("--timeout must be a positive number of seconds", 2);
}
let since = 0;
if (values.since) {
  since = /^\d+$/.test(values.since) ? Number(values.since) : Date.parse(values.since);
  if (Number.isNaN(since)) {
    fail("--since must be epoch milliseconds or an ISO 8601 time", 2);
  }
}

const deadline = Date.now() + timeout * 1000;
const query = new URLSearchParams({ to: address, since: String(since) });
while (Date.now() < deadline) {
  const { message } = await request(`/api/messages/latest?${query}`);
  if (message && values.json) {
    process.stdout.write(`${JSON.stringify(message)}\n`);
    process.exit(message.code ? 0 : 1);
  }
  if (message && !message.code) {
    fail(`an email from ${message.from} arrived without a code: "${message.subject}"`);
  }
  if (message) {
    process.stdout.write(`${message.code}\n`);
    process.exit(0);
  }
  await sleep(2000);
}
fail(`no email to ${address} within ${timeout}s`);
