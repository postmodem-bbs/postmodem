// SPDX-License-Identifier: AGPL-3.0-or-later
// Checks the built server (`pnpm build`), which the unit tests never load:
// 1. each of our source files is in it once. A second copy has its own classes and module
//    state, so `instanceof` fails between the copies (apps/server/vite.config.ts, cliEntry);
// 2. `postmodem run` starts from it and answers /healthz and /readyz.
// Usage: node scripts/check-build.mjs [build directory]
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const build = resolve(process.argv[2] ?? join(root, "apps/server/build"));

/** Our source files, each with the built files that contain it, from the source maps. */
function modules() {
  const found = new Map();
  for (const name of readdirSync(build, { recursive: true })) {
    if (name.startsWith("client") || !name.endsWith(".js.map")) continue;
    const { sources } = JSON.parse(readFileSync(join(build, name), "utf8"));
    for (const source of new Set(sources)) {
      // The path from the repository root; the maps' own paths depend on where each file was built.
      const path = /(?:^|\/)((?:packages\/[a-z0-9-]+|apps\/server)\/src\/.*)$/.exec(
        resolve(dirname(join(root, "apps/server/build", name)), source),
      )?.[1];
      if (path) found.set(path, [...(found.get(path) ?? []), name]);
    }
  }
  return found;
}

async function freePort() {
  const server = createServer();
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address();
  await new Promise((ok) => server.close(ok));
  return port;
}

async function starts() {
  const dir = mkdtempSync(join(tmpdir(), "pm-check-build-"));
  const url = `http://127.0.0.1:${await freePort()}`;
  const board = spawn(process.execPath, [join(build, "postmodem.js"), "run"], {
    env: {
      ...process.env,
      POSTMODEM_DATA_DIR: dir,
      POSTMODEM_HOST: "127.0.0.1",
      POSTMODEM_PORT: new URL(url).port,
      POSTMODEM_PUBLIC_URL: url,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  board.stdout.on("data", (d) => (output += d));
  board.stderr.on("data", (d) => (output += d));
  const exited = new Promise((ok) => board.once("exit", ok));
  const ok = async (path) => (await fetch(url + path).catch(() => null))?.ok === true;
  try {
    const deadline = Date.now() + 30_000;
    while (!(await ok("/healthz"))) {
      if (board.exitCode !== null || Date.now() > deadline) return output || "no answer on /healthz";
      await new Promise((r) => setTimeout(r, 100));
    }
    return (await ok("/readyz")) ? null : `/readyz isn't ok\n${output}`;
  } finally {
    board.kill();
    await exited;
    rmSync(dir, { recursive: true, force: true });
  }
}

const found = modules();
// Files that must be there, so a build without source maps doesn't pass as one without copies.
const missing = ["packages/core/src/settings.ts", "apps/server/src/cli/postmodem.ts"].filter(
  (f) => !found.has(f),
);
const twice = [...found].filter(([, files]) => files.length > 1);
if (missing.length) console.error(`not found in the source maps of ${build}: ${missing.join(", ")}`);
if (twice.length) {
  console.error(`${twice.length} source file(s) are in the built server more than once, for example:`);
  for (const [path, files] of twice.slice(0, 10)) console.error(`  ${path}: ${files.join(", ")}`);
}
if (missing.length || twice.length) process.exit(1);
const problem = await starts();
if (problem) {
  console.error(`the built server did not start:\n${problem}`);
  process.exit(1);
}
console.log(`build: ${found.size} source files, each once; the server starts`);
