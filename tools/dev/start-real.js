'use strict';
/**
 * `npm run start:real`: the development server on the records of the app in Docker.
 *
 * The page is built from the code in this folder, as `npm start` builds it, and everything it saves, asks of the AI
 * or orders goes to the app that runs in Docker (http://localhost:4200, or SCREENER_PORT): its database, its Claude
 * Code, its practice account at Alpaca. So this page shows your own portfolios, lists and log, and what you do here
 * is real: a change is saved, an AI question is asked, an order is placed at Alpaca's practice account.
 *
 * It listens on port 4202, not 4201: `npm start` on 4201 stays the server that keeps nothing, for trying things out.
 * The app in Docker must be running (`docker compose up -d`).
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
    console.error(`The app in Docker does not answer on port ${appPort} (${error.message}). Start it with: docker compose up -d`);
    process.exit(1);
  }
  console.log(`\n  http://localhost:4202 shows YOUR OWN records, from the app in Docker (port ${appPort}).\n` +
    '  What you change here is saved there. `npm start` (port 4201) is still the one that keeps nothing.\n');
  const ng = spawn('npx', ['ng', 'serve', '--port', '4202', '--proxy-config', 'proxy.conf.js'], {
    stdio: 'inherit', shell: process.platform === 'win32', env: {...process.env, REAL_RECORDS: '1'},
  });
  ng.on('exit', code => process.exit(code ?? 0));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => ng.kill(signal));
}

main();
