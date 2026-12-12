import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// The production build, on any operating system.
//
// The npm script used to be:
//
//   NODE_OPTIONS='--max-old-space-size=4096' vite build && node scripts/prerender.mjs
//
// `VAR=value command` is POSIX shell syntax. npm runs scripts through cmd.exe on
// Windows, which reads it as a command called `NODE_OPTIONS` and fails with
// "'NODE_OPTIONS' is not recognized as an internal or external command" — so the
// build was impossible on Windows while working everywhere else, including on
// Vercel. Setting the variable from inside Node avoids the shell entirely
// rather than adding a dependency to paper over it.
//
// The heap bump is not decorative: this bundle includes three.js, mapbox-gl and
// echarts, and the default heap is not enough to build it.

const HEAP = '--max-old-space-size=4096';

const env = {
  ...process.env,
  // Appended, so an existing NODE_OPTIONS from CI is not discarded.
  NODE_OPTIONS: [process.env.NODE_OPTIONS, HEAP].filter(Boolean).join(' '),
};

/** npm ships `vite` and friends as .cmd shims on Windows, which need a shell to
 *  execute; on everything else a shell is unnecessary and best avoided.
 *
 *  A real executable must NOT go through the shell, though. `process.execPath`
 *  is `C:\Program Files\nodejs\node.exe` on a default Windows install, and with
 *  shell:true cmd.exe splits it at the space and tries to run `C:\Program` —
 *  which broke the prerender step for exactly this reason. So the shell is opt-in
 *  per call: on for the .cmd shims, off for a real binary. */
const run = (command, args, useShell = process.platform === 'win32') => {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    env,
    shell: useShell,
  });
  if (result.error) {
    console.error(`Failed to start ${command}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
};

// Cloudflare Pages drops a _headers line over 2,000 characters without any error.
const tooLong = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
  .split(/\r?\n/).find((line) => line.length > 2000);
if (tooLong) {
  console.error(`public/_headers: a line is ${tooLong.length} characters (limit 2000): ${tooLong.trim().slice(0, 60)}...`);
  process.exit(1);
}

run('npx', ['vite', 'build']);           // .cmd shim on Windows → needs a shell
run(process.execPath, ['scripts/prerender.mjs'], false); // real exe → no shell
