'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {update, readArgs, withUserSettings, writeCopyScript, countLostScript} = require('./update');

const COMMIT = 'c'.repeat(40);

/** A stand-in for git and Docker. `fails` maps the start of a command to how often it fails; `says` to what it prints. */
function stage({fails = {}, says = {}, page = () => true, kept, parents = `merged before ${COMMIT}`} = {}) {
  const calls = [], lines = [];
  const note = {file: 'note', now: kept, read: () => note.now, write: value => { note.now = value; calls.push('NOTE'); }, clear: () => { note.now = undefined; }};
  const left = {'git rev-parse -q --verify MERGE_HEAD': Infinity, ...fails};
  const answers = {'git rev-parse --abbrev-ref': 'main', 'docker images -q': 'sha256:old', 'git rev-list': parents, 'docker compose port': '127.0.0.1:4200',
    'docker compose config --images': 'mongo:8.0\nstock-screener:local', ...says};
  const starting = (table, line) => Object.keys(table).find(start => line.startsWith(start));
  const run = (program, args) => {
    const script = args.includes('-e') ? (args.at(-1).includes('await writeCopy') ? 'COPY' : 'MISSING') : undefined;
    const line = script ? `app ${script}` : [program, ...args].join(' ');
    calls.push(line);
    if (line === 'git rev-parse HEAD') {
      const merged = kept && !calls.some(call => call.startsWith('git reset')) || calls.some(call => call.startsWith('git merge --no-edit')) && !calls.slice(calls.findIndex(call => call.startsWith('git merge --no-edit'))).some(call => call.startsWith('git reset'));
      return {ok: true, out: merged ? 'merged' : 'before', why: ''};
    }
    const failing = starting(left, line);
    if (failing && left[failing]-- > 0) {
      return {ok: false, out: '', why: 'no'};
    }
    return {ok: true, out: answers[starting(answers, line)] ?? (script === 'COPY' ? '12' : script ? '0' : ''), why: ''};
  };
  return {calls, lines, note, go: () => update({commit: COMMIT, run, note, stamp: '1', answers: async () => page(calls), pause: async () => {}, log: line => lines.push(line)})};
}
const at = (calls, start) => calls.findIndex(line => line.startsWith(start));

test('the records are copied before anything changes, and checked after', async () => {
  const s = stage();
  assert.equal(await s.go(), 0);
  const order = ['app COPY', 'docker tag stock-screener:local', 'NOTE', 'git merge --no-edit', 'docker compose build', 'app MISSING'].map(start => at(s.calls, start));
  assert.ok(order.every((place, i) => place >= 0 && (i === 0 || place > order[i - 1])), order.join());
  assert.equal(at(s.calls, 'git reset'), -1);
  assert.equal(at(s.calls, 'docker desktop start'), -1);
  assert.equal(s.note.now, undefined);
});

for (const [what, options] of Object.entries({
  'another branch': {says: {'git rev-parse --abbrev-ref': 'other'}},
  'a merge not finished': {fails: {'git rev-parse -q --verify MERGE_HEAD': 0}},
  'a commit that is not on main': {fails: {'git merge-base': 1}},
  'Docker that does not start': {fails: {'docker info': 1, 'docker desktop start': 1}},
  'compose files that cannot be read': {fails: {'docker compose config': 1}},
  'images that cannot be listed': {fails: {'docker images': 1}},
  'records that cannot be copied': {fails: {'app COPY': 1}},
})) {
  test(`nothing is changed with ${what}`, async () => {
    const s = stage(options);
    assert.equal(await s.go(), 1);
    assert.equal(at(s.calls, 'git merge --no-edit'), -1);
    assert.equal(at(s.calls, 'docker compose build'), -1);
  });
}

for (const [what, options] of Object.entries({
  'there are records': {says: {'docker compose exec -T mongo': '3'}},
  'the records cannot be counted': {fails: {'docker compose exec -T mongo': 1}},
  'the database does not start': {fails: {'docker compose up -d --wait mongo': 1}},
})) {
  test(`without the app's image nothing is changed when ${what}`, async () => {
    const s = stage({...options, says: {'docker images -q': '', ...options.says}});
    assert.equal(await s.go(), 1);
    assert.equal(at(s.calls, 'git merge --no-edit'), -1);
    assert.equal(at(s.calls, 'docker compose build'), -1);
    assert.match(s.lines.at(-1), /^Not updated/);
    assert.equal(s.note.now, undefined);
  });
}

test('a first install, with no image and no record, is built', async () => {
  const s = stage({says: {'docker images -q': '', 'docker compose exec -T mongo': '0'}});
  assert.equal(await s.go(), 0);
  assert.ok(at(s.calls, 'docker compose exec -T mongo') < at(s.calls, 'git merge --no-edit'));
  assert.ok(at(s.calls, 'docker compose build') > 0);
});

test('a clash with changes in the folder leaves the running app alone', async () => {
  const s = stage({fails: {'git merge --no-edit': 1}});
  assert.equal(await s.go(), 1);
  assert.ok(at(s.calls, 'git merge --abort') > 0);
  assert.equal(at(s.calls, 'docker compose build'), -1);
  assert.equal(s.note.now, undefined);
});

for (const [what, options] of Object.entries({
  'does not build': {fails: {'docker compose build': 1}},
  'does not start': {fails: {'docker compose up -d --wait': 1}},
  'does not answer': {page: calls => at(calls, 'docker compose build') < 0 || at(calls, 'git reset --keep before') > 0},
})) {
  test(`the version before comes back when the new one ${what}`, async () => {
    const s = stage(options);
    assert.equal(await s.go(), 1);
    const reset = at(s.calls, 'git reset --keep before'), image = at(s.calls, 'docker tag sha256:old stock-screener:local');
    assert.ok(reset > 0 && image > reset);
    assert.ok(s.calls.slice(image).some(line => line.startsWith('docker compose up -d --no-build')));
    assert.match(s.lines.at(-1), /running again/);
    assert.equal(s.note.now, undefined);
  });
}

test('records still gone after going back are never reported as fine', async () => {
  const s = stage({says: {'app MISSING': '3'}});
  assert.equal(await s.go(), 2);
  assert.ok(at(s.calls, 'git reset --keep before') > 0);
  assert.match(s.lines.at(-1), /3 records .* gone or empty/);
  assert.ok(s.note.now);
});

test('a commit the owner made meanwhile is not taken off main', async () => {
  const s = stage({fails: {'docker compose build': 1}, parents: 'theirs merged'});
  assert.equal(await s.go(), 2);
  assert.equal(at(s.calls, 'git reset'), -1);
  assert.ok(at(s.calls, 'docker tag sha256:old stock-screener:local') > 0);
});

test('an update that was cut short is undone before the next one', async () => {
  const s = stage({kept: {before: 'before', commit: COMMIT, image: 'sha256:kept', stamp: '0'}});
  assert.equal(await s.go(), 0);
  const back = at(s.calls, 'docker tag sha256:kept stock-screener:local');
  assert.ok(at(s.calls, 'git reset --keep before') < back && back > 0 && back < at(s.calls, 'app COPY'));
  assert.equal(s.note.now, undefined);
});

for (const [what, page, code] of [['works is kept, and updated as usual', true, 0], ['does not answer is not touched', false, 2]]) {
  test(`after a cut-short update, a version the owner put in since that ${what}`, async () => {
    const s = stage({kept: {before: 'before', commit: COMMIT, image: 'sha256:kept', stamp: '0'}, parents: 'theirs merged', page: () => page});
    assert.equal(await s.go(), code);
    assert.equal(at(s.calls, 'git reset'), -1);
    assert.equal(at(s.calls, 'docker tag sha256:kept'), -1);
    if (!page) {
      assert.ok(!s.calls.some(line => /^docker (tag|compose (up|build))/.test(line)));
    }
  });
}

test('the scripts run in the app keep one copy an update and see a record gone or emptied', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'update-'));
  try {
    const data = path.join(root, 'data.json');
    const fake = path.join(root, 'open.js');
    fs.writeFileSync(fake, `const all=JSON.parse(require('node:fs').readFileSync(${JSON.stringify(data)}));` +
      `exports.openStorage=async()=>({keys:async()=>Object.keys(all),read:async k=>({value:all[k]??null}),close:async()=>{}});`);
    const node = (script, records) => {
      fs.writeFileSync(data, JSON.stringify(records));
      const text = script.replace(`'/app/tools/store/open-storage'`, JSON.stringify(fake))
        .replace(`'/app/tools/store/backup'`, JSON.stringify(path.join(__dirname, '..', 'store', 'backup.js')));
      return execFileSync(process.execPath, ['-e', text], {env: {...process.env, BACKUP_DIR: root}, encoding: 'utf8'}).trim();
    };
    const records = {a: [1], b: {c: 1}, d: []};
    for (let stamp = 100; stamp < 112; stamp++) {
      assert.equal(node(writeCopyScript(String(stamp)), records), '3');
    }
    assert.equal(fs.readdirSync(path.join(root, 'before-update')).length, 10);
    assert.equal(node(countLostScript('111'), records), '0');
    assert.equal(node(countLostScript('111'), {...records, a: [2]}), '0');
    assert.equal(node(countLostScript('111'), {a: []}), '2');
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});

test('it says so when the version before does not come back either', async () => {
  const s = stage({page: calls => at(calls, 'docker compose build') < 0});
  assert.equal(await s.go(), 2);
  assert.match(s.lines.at(-1), /has to look/);
});

test('Docker is started when it is not running', async () => {
  const s = stage({fails: {'docker info': 2}});
  assert.equal(await s.go(), 0);
  assert.ok(at(s.calls, 'docker desktop start') > 0);
});

test('only a full commit id and a folder are taken', () => {
  assert.deepEqual(readArgs(['--folder', 'x', '--commit', COMMIT]), {folder: 'x', commit: COMMIT});
  assert.equal(readArgs(['--folder', 'x', '--commit', 'main']), undefined);
  assert.equal(readArgs(['--commit', COMMIT]), undefined);
});

test('the user\'s own Windows settings are filled in, and one already given wins', () => {
  const read = () => JSON.stringify({SCREENER_LAN_HOST: '192.0.2.1', SCREENER_PORT: '1', Path: 'x'});
  assert.deepEqual(withUserSettings({SCREENER_PORT: '2'}, read), {SCREENER_LAN_HOST: '192.0.2.1', SCREENER_PORT: '2'});
  assert.deepEqual(withUserSettings({A: '1'}, () => ''), {A: '1'});
});
