'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {update, readArgs, withUserSettings} = require('./update');

const COMMIT = 'c'.repeat(40);

/** A stand-in for git and Docker. `fails` maps the start of a command to how often it fails; `says` to what it prints. */
function stage({fails = {}, says = {}, page = () => true} = {}) {
  const calls = [], lines = [];
  const left = {'git rev-parse -q --verify MERGE_HEAD': Infinity, ...fails};
  const answers = {'git rev-parse --abbrev-ref': 'main', 'git rev-parse HEAD': 'before', 'docker compose port': '127.0.0.1:4200',
    'docker compose config --images': 'mongo:8.0\nstock-screener:local', ...says};
  const starting = (table, line) => Object.keys(table).find(start => line.startsWith(start));
  const run = (program, args) => {
    const script = args.includes('-e') ? (args.at(-1).includes('await writeCopy') ? 'COPY' : 'MISSING') : undefined;
    const line = script ? `app ${script}` : [program, ...args].join(' ');
    calls.push(line);
    const failing = starting(left, line);
    if (failing && left[failing]-- > 0) {
      return {ok: false, out: '', why: 'no'};
    }
    return {ok: true, out: answers[starting(answers, line)] ?? (script === 'COPY' ? '12' : script ? '0' : ''), why: ''};
  };
  return {calls, lines, go: () => update({commit: COMMIT, run, answers: async () => page(calls), pause: async () => {}, log: line => lines.push(line)})};
}
const at = (calls, start) => calls.findIndex(line => line.startsWith(start));

test('the records are copied before anything changes, and checked after', async () => {
  const s = stage();
  assert.equal(await s.go(), 0);
  const order = ['app COPY', 'git merge --no-edit', 'docker tag stock-screener:local', 'docker compose build', 'app MISSING'].map(start => at(s.calls, start));
  assert.ok(order.every((place, i) => place >= 0 && (i === 0 || place > order[i - 1])), order.join());
  assert.equal(at(s.calls, 'git reset'), -1);
  assert.equal(at(s.calls, 'docker desktop start'), -1);
});

for (const [what, options] of Object.entries({
  'another branch': {says: {'git rev-parse --abbrev-ref': 'other'}},
  'a merge not finished': {fails: {'git rev-parse -q --verify MERGE_HEAD': 0}},
  'a commit that is not on main': {fails: {'git merge-base': 1}},
  'Docker that does not start': {fails: {'docker info': 1, 'docker desktop start': 1}},
  'records that cannot be copied': {fails: {'app COPY': 1}},
})) {
  test(`nothing is changed with ${what}`, async () => {
    const s = stage(options);
    assert.equal(await s.go(), 1);
    assert.equal(at(s.calls, 'git merge --no-edit'), -1);
    assert.equal(at(s.calls, 'docker compose build'), -1);
  });
}

test('a clash with changes in the folder leaves the running app alone', async () => {
  const s = stage({fails: {'git merge --no-edit': 1}});
  assert.equal(await s.go(), 1);
  assert.ok(at(s.calls, 'git merge --abort') > 0);
  assert.equal(at(s.calls, 'docker compose build'), -1);
});

for (const [what, options] of Object.entries({
  'does not build': {fails: {'docker compose build': 1}},
  'does not start': {fails: {'docker compose up -d --wait': 1}},
  'does not answer': {page: calls => at(calls, 'docker compose build') < 0 || at(calls, 'git reset --keep before') > 0},
  'misses records': {says: {'app MISSING': '3'}},
})) {
  test(`the version before comes back when the new one ${what}`, async () => {
    const s = stage(options);
    assert.equal(await s.go(), 1);
    const reset = at(s.calls, 'git reset --keep before'), image = at(s.calls, 'docker tag stock-screener:local-previous stock-screener:local');
    assert.ok(reset > 0 && image > reset);
    assert.ok(s.calls.slice(image).some(line => line.startsWith('docker compose up -d --no-build')));
    assert.match(s.lines.at(-1), /running again/);
  });
}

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
  const read = () => '\r\nHKEY_CURRENT_USER\\Environment\r\n    SCREENER_LAN_HOST    REG_SZ    192.0.2.1\r\n    SCREENER_PORT    REG_SZ    1\r\n    Path    REG_SZ    x\r\n';
  assert.deepEqual(withUserSettings({SCREENER_PORT: '2'}, read), {SCREENER_LAN_HOST: '192.0.2.1', SCREENER_PORT: '2'});
});
