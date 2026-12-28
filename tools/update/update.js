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
 *   3. The app writes a copy of the records into before-update in its backups folder. Without it nothing is changed.
 *      When the app's image is missing nothing can write the copy, so it goes on only if the database holds no record.
 *   4. The commit is merged into the folder. Its own commits and unsaved edits stay; when they clash, nothing changes.
 *   5. The app is built and started. It must answer, and every record of the copy must still be there.
 * When step 5 fails, the folder and the image go back to what they were, that version is started again, and the records
 * are counted again. What to go back to is noted in the checkout's .git folder first, so an update that was cut short
 * (the computer went off) is undone by the next one before anything else.
 *
 * It never reads the folder's .env (Docker does), never prints a record, and never puts a copy back over records.
 * Exit code: 0 the app runs that commit; 1 it was not updated and is as it was; 2 someone has to look at it.
 */
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const MINUTE = 60_000;

/** Where the copy made before an update goes: a folder of its own, which the app's daily copy never writes to. */
const COPIES = 'before-update', COPIES_KEPT = 10;

/** Runs inside the app's container, where the database is. They print counts, never a key or a value. */
const inApp = (stamp, body) => `const fs=require('node:fs'),path=require('node:path');` +
  `const {openStorage}=require('/app/tools/store/open-storage');` +
  `const {writeCopy,newestCopy}=require('/app/tools/store/backup');` +
  `const all=path.join(process.env.BACKUP_DIR,'${COPIES}'),dir=path.join(all,'${stamp}');` +
  `(async()=>{const s=await openStorage();${body};await s.close()})()` +
  `.catch(e=>{console.error(String(e.code||e.name));process.exit(1)})`;
const writeCopyScript = stamp => inApp(stamp, `const c=await writeCopy(s,dir);console.log(c?c.keys:0);` +
  `for(const old of fs.readdirSync(all).filter(n=>/^\\d+$/.test(n)).sort().slice(0,-${COPIES_KEPT}))fs.rmSync(path.join(all,old),{recursive:true})`);
/** How many records of the copy are gone, or are empty now and were not. */
const countLostScript = stamp => inApp(stamp, `const c=newestCopy(dir);let lost=0;` +
  `const empty=v=>v==null||v===''||(typeof v==='object'&&Object.keys(v).length===0);` +
  `if(!c&&fs.existsSync(dir))throw new Error('unreadable copy');` +
  `for(const k of c?Object.keys(c.keys):[])if(empty((await s.read(k)).value)&&!empty(c.keys[k]))lost++;console.log(lost)`);

/** Asked of the database itself, for when there is no app to ask: how many records it holds. */
const COUNT_RECORDS = `print(db.getCollection('store').countDocuments({}))`;

/** Settings kept as Windows variables of the user, which a program started before they were set does not have. */
function withUserSettings(env, readUserVariables) {
  let own = {};
  try {
    own = JSON.parse(readUserVariables()) ?? {};
  } catch {
    // None could be read: what this program was started with is used.
  }
  return {...Object.fromEntries(Object.entries(own).filter(([name]) => /^(SCREENER|COMPOSE|ALPACA)_/.test(name))), ...env};
}

const USER_VARIABLES = '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' +
  `$own=@{};[Environment]::GetEnvironmentVariables('User').GetEnumerator()|%{$own[[string]$_.Key]=[string]$_.Value};$own|ConvertTo-Json -Compress`;

function runner(folder) {
  const env = {
    ...withUserSettings(process.env, () => process.platform === 'win32'
      ? spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', USER_VARIABLES], {encoding: 'utf8'}).stdout ?? '' : ''),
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

/** The note of an update under way: {before, commit, image, stamp}. */
function noteIn(folder) {
  const {stdout} = spawnSync('git', ['rev-parse', '--absolute-git-dir'], {cwd: folder, encoding: 'utf8'});
  const file = path.join((stdout ?? '').trim(), 'screener-update.json');
  return {
    file,
    read: () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : undefined,
    write: note => fs.writeFileSync(file, JSON.stringify(note)),
    clear: () => fs.rmSync(file, {force: true}),
  };
}

/** @returns the exit code */
async function update({commit, run, note, answers: ask = answers, stamp = String(Date.now()), pause = ms => new Promise(r => setTimeout(r, ms)), log = console.log}) {
  const must = (what, result) => {
    if (!result.ok) {
      throw new Error(`${what}: ${result.why}`);
    }
    return result.out;
  };
  const git = (...args) => run('git', args);
  const docker = (args, timeout) => run('docker', args, timeout);
  const compose = (args, timeout) => docker(['compose', ...args], timeout);
  const inside = script => compose(['exec', '-T', '-u', 'node', 'app', 'node', '-e', script]);
  const imageId = name => must('Docker could not list its images', docker(['images', '-q', '--no-trunc', name]));

  async function until(what, look) {
    for (let attempt = 0; attempt < 60; attempt++) {
      if (await look()) {
        return;
      }
      await pause(2000);
    }
    throw new Error(`${what} within two minutes`);
  }
  const waitForPage = () => until('the page did not answer', async () => {
    const address = compose(['port', 'app', '4200']);
    return address.ok && address.out && ask(address.out);
  });
  async function checkRecords(of) {
    const lost = must('the records could not be checked', inside(countLostScript(of)));
    if (lost !== '0') {
      throw new Error(`${lost} records of the copy ${COPIES}/${of} are gone or empty`);
    }
  }

  /** Whether the folder moved on by itself: only the merge this script made is its own to undo, never a later commit or a branch. */
  function movedOn({before, commit: tried}) {
    const head = must('git failed', git('rev-parse', 'HEAD'));
    if (must('git failed', git('rev-parse', '--abbrev-ref', 'HEAD')) !== 'main') {
      return true;
    }
    const parents = must('git failed', git('rev-list', '--parents', '-n', '1', 'HEAD')).split(' ').slice(1);
    return ![before, tried].includes(head) && !(parents.length === 2 && parents[0] === before && parents[1] === tried);
  }

  /** Back to the version of the note. Throws when it does not run as before; the note then stays. */
  async function goBack(kept, image) {
    const {before, image: id, stamp: of} = kept, moved = movedOn(kept);
    if (!moved) {
      must('the folder could not be put back', git('reset', '--keep', before));
    }
    if (!id) {
      throw new Error('there is no version before it');
    }
    must('the image could not be put back', docker(['tag', id, image]));
    must('the version before did not start', compose(['up', '-d', '--no-build', '--wait'], 5 * MINUTE));
    await waitForPage();
    await checkRecords(of);
    if (moved) {
      throw new Error('the version before runs, but the folder has newer commits or another branch and was left as it is');
    }
    note.clear();
  }
  const needsSomeone = error => {
    log(`Someone has to look at the app: ${error.message}. The note ${note.file} says what it was before; delete it once the app is right.`);
    return 2;
  };

  let image, previous, older;
  try {
    if (git('rev-parse', '-q', '--verify', 'MERGE_HEAD').ok || must('git status failed', git('ls-files', '--unmerged'))) {
      throw new Error('The folder has a merge that is not finished.');
    }
    must('GitHub could not be asked', git('fetch', 'origin', 'main'));
    must('That commit is not on main at GitHub', git('merge-base', '--is-ancestor', commit, 'origin/main'));

    if (!docker(['info']).ok) {
      log('Starting Docker.');
      must('Docker did not start', docker(['desktop', 'start'], 5 * MINUTE));
      await until('Docker did not start', () => docker(['info']).ok);
    }
    // The image's name comes from the folder's own settings, so a second copy of the app never touches the first one's.
    // Why it failed is not said: Docker may quote the .env file, which holds keys.
    const names = compose(['config', '--images']);
    image = names.ok ? names.out.split(/\r?\n/).find(name => name.startsWith('stock-screener:')) : undefined;
    if (!image) {
      throw new Error('The compose files or .env could not be read (try "docker compose config --quiet" there).');
    }
    previous = `${image}-previous`;
  } catch (error) {
    log(`Not updated, nothing was changed. ${error.message}`);
    return 1;
  }

  let unfinished;
  try {
    unfinished = note.read();
    if (unfinished) {
      if (movedOn(unfinished)) {
        // Someone took the folder on since. Their version is never replaced by the older one: it only has to be well.
        await waitForPage();
        await checkRecords(unfinished.stamp);
        note.clear();
      } else {
        log('The last update was cut short: going back first.');
        await goBack(unfinished, image);
      }
    }
  } catch (error) {
    return needsSomeone(error);
  }

  try {
    if (must('The folder is not a git checkout', git('rev-parse', '--abbrev-ref', 'HEAD')) !== 'main') {
      throw new Error('The folder is not on its branch main.');
    }
    const running = imageId(image);
    older = imageId(previous);
    if (running) {
      must('The app as it is now did not start', compose(['up', '-d', '--no-build', '--wait'], 5 * MINUTE));
      await waitForPage();
      log(`Copied ${must('The records could not be copied', inside(writeCopyScript(stamp)))} records.`);
      must('The image could not be kept', docker(['tag', image, previous]));
    } else {
      must('The app has no image, and its database did not start', compose(['up', '-d', '--wait', 'mongo'], 5 * MINUTE));
      const records = must('The app has no image, and its records could not be counted',
        compose(['exec', '-T', 'mongo', 'mongosh', '--quiet', 'screener', '--eval', COUNT_RECORDS]));
      if (records !== '0') {
        throw new Error('There are records, but the app has no image to copy them with. Build the version the folder has now ' +
          '("docker compose up -d --build" there), then update again.');
      }
    }
    note.write({before: must('git failed', git('rev-parse', 'HEAD')), commit, image: running, stamp});
    const merged = git('merge', '--no-edit', commit);
    if (!merged.ok) {
      git('merge', '--abort');
      note.clear();
      throw new Error(`The new version clashes with changes in the folder: ${merged.why}`);
    }
  } catch (error) {
    log(`Not updated, the app is as it was. ${error.message}`);
    return 1;
  }

  try {
    must('it did not build', compose(['build'], 25 * MINUTE));
    must('it did not start', compose(['up', '-d', '--wait'], 5 * MINUTE));
    await waitForPage();
    await checkRecords(stamp);
  } catch (error) {
    log(`The new version failed: ${error.message}.`);
    try {
      await goBack(note.read(), image);
    } catch (second) {
      return needsSomeone(second);
    }
    log('Not updated: the version before is running again, with every record.');
    return 1;
  }
  note.clear();
  // Only the image this script kept two versions ago goes; Docker refuses when something still uses it.
  if (older && ![image, previous].some(name => docker(['images', '-q', '--no-trunc', name]).out === older)) {
    docker(['image', 'rm', older]);
  }
  log(`The app runs ${commit.slice(0, 7)}, and no record is gone or emptied.`);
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
  update({commit: args.commit, run: runner(args.folder), note: noteIn(args.folder)}).then(code => process.exit(code), error => {
    console.error(`Someone has to look at the app: ${error.message}`);
    process.exit(2);
  });
}

module.exports = {update, readArgs, withUserSettings, writeCopyScript, countLostScript};
