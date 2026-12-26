#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Builds the iOS app from a computer that is not a Mac: starts the "Build the iOS app"
 * workflow for the current branch on GitHub's Mac, waits for it and downloads the app.
 * Needs the GitHub CLI, signed in with access to the repository. GitHub builds what is
 * pushed, so local changes that are not stop the command.
 *
 *   npm run ios:build                   build the current branch
 *   npm run ios:build -- --run <id>     wait for a run already started, and download it
 */

const mobileDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workflow = 'ios.yml';

function stop(message) {
  console.error(message);
  process.exit(1);
}

function read(command, args) {
  try {
    return execFileSync(command, args, {
      cwd: mobileDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    }).trim();
  } catch (error) {
    return stop(error.code === 'ENOENT' ? `${command} is not installed.` : `${command} failed.`);
  }
}

function startRun() {
  const branch = read('git', ['branch', '--show-current']);
  if (!branch) stop('Switch to a branch first: GitHub builds a branch, not a detached commit.');
  if (read('git', ['status', '--porcelain'])) stop('Commit and push your changes first.');
  const pushed = read('git', ['ls-remote', 'origin', `refs/heads/${branch}`]).split('\t')[0];
  if (pushed !== read('git', ['rev-parse', 'HEAD'])) {
    stop(`Push ${branch} first: GitHub does not have this commit at its head.`);
  }
  const run = read('gh', [
    'api',
    '--method',
    'POST',
    `repos/{owner}/{repo}/actions/workflows/${workflow}/dispatches`,
    '-f',
    `ref=${branch}`,
    '-F',
    'return_run_details=true',
    '--jq',
    '.workflow_run_id',
  ]);
  if (!/^\d+$/.test(run)) stop('GitHub started the build without naming its run; see `gh run list`.');
  return run;
}

const args = process.argv.slice(2);
if (args.length && !(args.length === 2 && args[0] === '--run' && /^\d+$/.test(args[1]))) {
  stop('Usage: npm run ios:build [-- --run <id>]');
}
const run = args[1] ?? startRun();
console.log(read('gh', ['run', 'view', run, '--json', 'url', '--jq', '.url']));

const watched = spawnSync('gh', ['run', 'watch', run, '--compact', '--exit-status', '--interval', '20'], {
  cwd: mobileDir,
  stdio: ['ignore', 'ignore', 'inherit'],
});
if (watched.status !== 0) {
  stop(
    `The build did not succeed. See why:  gh run view ${run} --log-failed\n` +
      'GitHub also cancels a job that finds no free Mac within 15 minutes. Repeat only what is missing:\n' +
      `  gh run rerun ${run} --failed && npm run ios:build -- --run ${run}`,
  );
}

const out = path.join(mobileDir, '.local', 'ios', run);
fs.rmSync(out, { recursive: true, force: true });
read('gh', ['run', 'download', run, '--pattern', 'irori-ios-*', '--dir', out]);
for (const file of fs.readdirSync(out, { recursive: true })) {
  if (fs.statSync(path.join(out, file)).isFile()) console.log(path.join(out, file));
}
