'use strict';
/**
 * `npm start`: the development server, on the records of the app in Docker.
 *
 * The page is built from the code in this folder, and everything it saves, asks of the AI or orders goes to the app
 * that runs in Docker (http://localhost:4200, or SCREENER_PORT): its database, its Claude Code, its practice account
 * at Alpaca. So this page shows your own portfolios, lists and log, and what you do here is real: a change is saved,
 * an AI question is asked, an order is placed at Alpaca's practice account. (The owner, 2026-11-30: "I want the local
 * server to point to the docker db", and of port 4201 itself: "Yes, 4201 too".)
 *
 * It listens on port 4201. The app in Docker must be running (`docker compose up -d`). To try things out on records
 * that are made up and kept nowhere, use `npm run start:sandbox` (port 4202).
 */
const {spawn} = require('node:child_process');

const appPort = Number(process.env.SCREENER_PORT) || 4200;
const app = `http://127.0.0.1:${appPort}`;

async function main() {
  try {
    const answer = await fetch(`${app}/store/recorder-status`, {signal: AbortSignal.timeout(5000)});
    if (!answer.ok) {
      throw new Error(`it answered ${answer.status}`);
    }
  } catch (error) {
    console.error(`The app in Docker does not answer on port ${appPort} (${error.message}).\n` +
      '  Start it with: docker compose up -d\n  Or try things out without your records: npm run start:sandbox');
    process.exit(1);
  }
  console.log(`\n  http://localhost:4201 shows YOUR OWN records, from the app in Docker (port ${appPort}).\n` +
    '  What you change here is saved there. `npm run start:sandbox` (port 4202) is the one that keeps nothing.\n');
  const ng = spawn('npx', ['ng', 'serve', '--port', '4201', '--proxy-config', 'proxy.conf.js'], {
    stdio: 'inherit', shell: process.platform === 'win32', env: {...process.env, REAL_RECORDS: '1'},
  });
  ng.on('exit', code => process.exit(code ?? 0));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => ng.kill(signal));
}

main();
