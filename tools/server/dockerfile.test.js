'use strict';
// The app's image copies only some folders (Dockerfile, its last stage). A file the server loads that is not
// copied is found only when the container starts and stops at once, as it did on 2026-11-29 with tools/shadow.
// This walks every fixed require() from the server's entry point and checks each file is in a COPY line.
// require() calls with a computed path are not followed; the ones in tools/ load from src/app, which is copied whole.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const ENTRY = 'tools/server/main.js';

/** The sources of the COPY lines of the image's last stage (not those copied from the build stage). */
function copied() {
  const stages = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8').split(/^FROM\s/m);
  return stages[stages.length - 1].split('\n')
    .map(line => /^COPY\s+(?!--from)(.+)$/.exec(line.trim()))
    .filter(Boolean)
    .flatMap(match => match[1].split(/\s+/).slice(0, -1))
    .map(source => source.replace(/^\.\//, '').replace(/\/$/, ''));
}

function resolve(from, request) {
  const base = path.resolve(path.dirname(from), request);
  for (const candidate of [base, `${base}.js`, `${base}.json`, path.join(base, 'index.js')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return undefined;
}

/** Every file the entry point loads through a fixed relative require(), itself included. */
function loaded(entry) {
  const seen = new Set();
  const visit = file => {
    if (seen.has(file)) {
      return;
    }
    seen.add(file);
    if (!file.endsWith('.js')) {
      return;
    }
    for (const match of fs.readFileSync(file, 'utf8').matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
      const target = resolve(file, match[1]);
      assert.ok(target, `${path.relative(ROOT, file)} requires ${match[1]}, which is not there`);
      visit(target);
    }
  };
  visit(path.join(ROOT, entry));
  return [...seen].map(file => path.relative(ROOT, file).split(path.sep).join('/'));
}

test('the image has every file the server loads', () => {
  const sources = copied();
  const files = loaded(ENTRY);
  assert.ok(files.length > 20, `followed ${files.length} files from ${ENTRY}`);
  const missing = files.filter(file => !sources.some(source => file === source || file.startsWith(`${source}/`)));
  assert.deepEqual(missing, [], 'add a COPY line to the Dockerfile for these');
});

test('the check reads the Dockerfile as it is', () => {
  const sources = copied();
  assert.ok(sources.includes('tools/server') && sources.includes('src/app'), sources.join(', '));
  assert.ok(!sources.some(source => source.startsWith('/app/dist')), 'what is copied from the build stage is left out');
});
