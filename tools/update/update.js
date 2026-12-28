#!/usr/bin/env node
'use strict';
/**
 * Brings an app that runs in Docker up to a commit of main, and puts the version before back when the new one fails.
 *
 *   node tools/update/update.js --folder <the running app's checkout> --commit <the full id of a commit on main>
 *
 * In this order, and each step only when the one before worked:
 *   1. The folder is on its branch main with nothing half-merged, and the commit is on main at GitHub.
 *   2. Docker is started if it is not running, and so is the app as it is now.
 *   3. The app writes today's copy of the records into its own backups folder. Without a copy nothing is changed.
 *   4. The commit is merged into the folder. Its own commits and unsaved edits stay; when they clash, nothing changes.
 *   5. The app is built and started. It must answer, and every record of the copy must still be there.
 * When step 5 fails, the folder and the image go back to what they were, and that version is started again.
 *
 * It never reads the folder's .env (Docker does), never prints a record, and never puts a copy back over records.
 * Exit code: 0 the app runs that commit; 1 it was not updated and is as it was; 2 someone has to look at it.
 */
const http = require('node:http');
const {spawnSync} = require('node:child_process');

const MINUTE = 60_000;

/** Runs inside the app's container, where the database is. They print counts, never a key or a value. */
const inApp = body => `const {openStorage}=require('/app/tools/store/open-storage');` +
  `const {writeCopy,newestCopy}=require('/app/tools/store/backup');const dir=process.env.BACKUP_DIR;` +
  `(async()=>{const s=await openStorage();${body};await s.close()})()` +
  `.catch(e=>{console.error(String(e.code||e.name));process.exit(1)})`;
const WRITE_COPY = inApp(`const c=await writeCopy(s,dir);console.log(c?c.keys:0)`);
const COUNT_MISSING = inApp(`const c=newestCopy(dir),k=await s.keys();console.log(c?Object.keys(c.keys).filter(x=>!k.includes(x)).length:0)`);

/** Settings kept as Windows variables of the user, which a program started before they were set does not have. */
function withUserSettings(env, readUserVariables) {
  const found = {};
  for (const line of readUserVariables().split(/\r?\n/)) {
    const [, name, value] = /^\s+(SCREENER_\w+)\s+REG_SZ\s+(.*?)\s*$/.exec(line) ?? [];
    if (name) {
      found[name] = value;
    }
  }
  return {...found, ...env};
}

function runner(folder) {
  const env = {
    ...withUserSettings(process.env, () => process.platform === 'win32'
      ? spawnSync('reg', ['query', 'HKCU\\Environment'], {encoding: 'utf8'}).stdout ?? '' : ''),
    GIT_TERMINAL_PROMPT: '0',
  };
  return (program, args, timeout = 2 * MINUTE) => {
    const {status, stdout, stderr, error} = spawnSync(program, args,
      {cwd: folder, env, encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true});
    return {ok: status === 0, out: (stdout ?? '').trim(), why: error?.message ?? (stderr || stdout || '').trim().split(/\r?\n/).slice(-4).join(' | ')};
  };
}

const answers = address => new Promise(resolve => {
  const req = http.get(`http://${address}/`, {timeout: 5000}, res => { res.resume(); resolve(res.statusCode === 200); });
  req.on('timeout', () => req.destroy());
  req.on('error', () => resolve(false));
});

/** @returns the exit code */
async function update({commit, run, answers: ask = answers, pause = ms => new Promise(r => setTimeout(r, ms)), log = console.log}) {
  const must = (what, result) => {
    if (!result.ok) {
      throw new Error(`${what}: ${result.why}`);
    }
    return result.out;
  };
  const git = (...args) => run('git', args);
  const compose = (args, timeout) => run('docker', ['compose', ...args], timeout);
  const inside = script => compose(['exec', '-T', '-u', 'node', 'app', 'node', '-e', script]);

  async function waitForPage() {
    for (let attempt = 0; attempt < 60; attempt++) {
      const address = compose(['port', 'app', '4200']);
      if (address.ok && address.out && await ask(address.out)) {
        return;
      }
      await pause(2000);
    }
    throw new Error('the page did not answer within two minutes');
  }

  let before, hadImage, image, previous;
  try {
    if (must('The folder is not a git checkout', git('rev-parse', '--abbrev-ref', 'HEAD')) !== 'main') {
      throw new Error('The folder is not on its branch main.');
    }
    if (git('rev-parse', '-q', '--verify', 'MERGE_HEAD').ok || must('git status failed', git('ls-files', '--unmerged'))) {
      throw new Error('The folder has a merge that is not finished.');
    }
    must('GitHub could not be asked', git('fetch', 'origin', 'main'));
    must('That commit is not on main at GitHub', git('merge-base', '--is-ancestor', commit, 'origin/main'));

    if (!run('docker', ['info']).ok) {
      log('Starting Docker.');
      must('Docker did not start', run('docker', ['desktop', 'start'], 5 * MINUTE));
      for (let attempt = 0; !run('docker', ['info']).ok; attempt++) {
        if (attempt === 60) {
          throw new Error('Docker did not start within two minutes.');
        }
        await pause(2000);
      }
    }
    // The image's name comes from the folder's own settings, so a second copy of the app never touches the first one's.
    image = must('The compose files could not be read', compose(['config', '--images']))
      .split(/\r?\n/).find(name => name.startsWith('stock-screener:'));
    if (!image) {
      throw new Error('The compose files name no image of the app.');
    }
    previous = `${image}-previous`;
    hadImage = run('docker', ['image', 'inspect', image]).ok;
    if (hadImage) {
      must('The app as it is now did not start', compose(['up', '-d', '--no-build', '--wait'], 5 * MINUTE));
      await waitForPage();
      log(`Copied ${must('The records could not be copied', inside(WRITE_COPY))} records.`);
    }
    before = must('git failed', git('rev-parse', 'HEAD'));
    const merged = git('merge', '--no-edit', commit);
    if (!merged.ok) {
      git('merge', '--abort');
      throw new Error(`The new version clashes with changes in the folder: ${merged.why}`);
    }
  } catch (error) {
    log(`Not updated, the app is as it was. ${error.message}`);
    return 1;
  }

  const older = run('docker', ['image', 'inspect', '-f', '{{.Id}}', previous]).out;
  try {
    if (hadImage) {
      must('The image could not be kept', run('docker', ['tag', image, previous]));
    }
    must('The build failed', compose(['build'], 25 * MINUTE));
    must('The new version did not start', compose(['up', '-d', '--wait'], 5 * MINUTE));
    await waitForPage();
    const missing = must('The records could not be checked', inside(COUNT_MISSING));
    if (missing !== '0') {
      throw new Error(`${missing} records of the copy are missing`);
    }
  } catch (error) {
    log(`The new version failed: ${error.message}`);
    try {
      must('The folder could not be put back', git('reset', '--keep', before));
      if (!hadImage) {
        throw new Error('there is no version before it');
      }
      must('The image could not be put back', run('docker', ['tag', previous, image]));
      must('The version before did not start', compose(['up', '-d', '--no-build', '--wait'], 5 * MINUTE));
      await waitForPage();
    } catch (second) {
      log(`Someone has to look at the app: ${second.message}. The copy of the records is in its backups folder.`);
      return 2;
    }
    log('The version before is running again.');
    return 1;
  }
  // Only the image this script kept two versions ago goes; Docker refuses when something still uses it.
  const kept = run('docker', ['image', 'inspect', '-f', '{{.Id}}', previous, image]).out;
  if (older && !kept.includes(older)) {
    run('docker', ['image', 'rm', older]);
  }
  log(`The app runs ${commit.slice(0, 7)}, and every record is there.`);
  return 0;
}

function readArgs(args) {
  const value = name => args[args.indexOf(name) + 1];
  const folder = args.includes('--folder') ? value('--folder') : undefined;
  const commit = args.includes('--commit') ? value('--commit') : undefined;
  return args.length === 4 && folder && /^[0-9a-f]{40}$/.test(commit ?? '') ? {folder, commit} : undefined;
}

if (require.main === module) {
  const args = readArgs(process.argv.slice(2));
  if (!args) {
    console.error('Usage: node tools/update/update.js --folder <checkout> --commit <full commit id>');
    process.exit(1);
  }
  update({commit: args.commit, run: runner(args.folder)}).then(code => process.exit(code), error => {
    console.error(`Someone has to look at the app: ${error.message}`);
    process.exit(2);
  });
}

module.exports = {update, readArgs, withUserSettings};
