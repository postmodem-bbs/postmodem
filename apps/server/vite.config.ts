// SPDX-License-Identifier: AGPL-3.0-or-later
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import nodeAdapter from "@sveltejs/adapter-node";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig, type Plugin } from "vite";
import { buildVersion } from "../../scripts/build-version.mjs";

const OUT = "build";

/**
 * The CLI is one more entry of SvelteKit's server build, as adapter-node's own entries are, so
 * `postmodem run` and the pages it serves share one copy of every module. Bundled on its own it
 * had a second copy of core, and an error thrown by one copy failed `instanceof` in the other:
 * refusals became HTTP 500. scripts/check-build.mjs checks the result.
 */
const cliEntry: Plugin = {
  name: "postmodem-cli",
  apply: "build",
  config: () => ({
    environments: {
      ssr: {
        build: {
          rolldownOptions: { input: { postmodem: join(import.meta.dirname, "src/cli/postmodem.ts") } },
        },
      },
    },
  }),
};

/** adapter-node, plus build/postmodem.js: the path the image, the docs and package.json start. */
function adapter(): ReturnType<typeof nodeAdapter> {
  const node = nodeAdapter({ out: OUT, precompress: true });
  return {
    ...node,
    async adapt(builder) {
      await node.adapt(builder);
      const stub =
        '#!/usr/bin/env node\n// SPDX-License-Identifier: AGPL-3.0-or-later\nimport "./server/postmodem.js";\n';
      writeFileSync(join(OUT, "postmodem.js"), stub, { mode: 0o755 });
    },
  };
}

export default defineConfig(({ command }) => {
  const dev = command === "serve";
  return {
    // The version and revision from git, unless the environment sets them (#175).
    define: { __POSTMODEM_BUILD__: JSON.stringify(buildVersion()) },
    plugins: [
      cliEntry,
      sveltekit({
        // Keep generated files next to the app even when Vitest runs from the repo root.
        outDir: join(import.meta.dirname, ".svelte-kit"),
        adapter: adapter(),
        // Strict CSP; SvelteKit hashes its own inline bootstrap script.
        csp: {
          mode: "auto",
          directives: {
            "default-src": ["self"],
            "script-src": ["self"],
            // Vite injects styles at runtime in dev only. In production the only inline style is
            // SvelteKit's route announcer (screen-reader live region), allowed by its exact hash.
            // e2e fails on any CSP violation, so a SvelteKit change to that string is caught.
            "style-src": dev
              ? ["self", "unsafe-inline"]
              : ["self", "unsafe-hashes", "sha256-S8qMpvofolR8Mpjy4kQvEm7m1q8clzU4dfDH0AmvZjo="],
            // [img] in posts points at external hosts (loaded with no-referrer). An image proxy
            // for reader privacy is a later option.
            "img-src": ["self", "data:", "https:"],
            "font-src": ["self"],
            "connect-src": dev ? ["self", "ws:"] : ["self"],
            "object-src": ["none"],
            "base-uri": ["self"],
            "form-action": ["self"],
            "frame-ancestors": ["none"],
          },
        },
      }),
    ],
    // The image ships build/ only, without node_modules: workspace packages (TypeScript
    // sources) and the app's own runtime dependencies must be bundled into the server build.
    // In dev, Vite loads dependencies from node_modules itself; bundling CommonJS ones
    // (iovalkey) through its SSR transform fails there ("exports is not defined").
    ssr: {
      noExternal: dev
        ? [/^@postmodem\//, "nodemailer"]
        : [/^@postmodem\//, "nodemailer", "zod", "iovalkey", "fflate", "semver", "css-tree"],
    },
    test: { include: ["src/**/*.test.ts"] },
  };
});
