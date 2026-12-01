'use strict';
/**
 * `npm run start:lan`: the development server, reachable from a phone on the same Wi-Fi.
 *
 * Finds this computer's address on the local network, then starts `ng serve` listening there and lets the dev
 * store (proxy.conf.js) answer that address too. Like `npm run start:sandbox`, it keeps nothing. Never use it on a network
 * you do not trust: anyone on it can open the page.
 */
const os = require('node:os');
const {spawn} = require('node:child_process');

const isPrivate = a => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a);
const address = process.env.DEV_LAN_HOST || Object.values(os.networkInterfaces()).flat()
  .find(i => i && i.family === 'IPv4' && !i.internal && isPrivate(i.address))?.address;

if (!address) {
  console.error('No address on a local network was found. Is Wi-Fi on? Set DEV_LAN_HOST to give one.');
  process.exit(1);
}
console.log(`\n  On your phone (same Wi-Fi): http://${address}:4201\n`);
const ng = spawn('npx', ['ng', 'serve', '--port', '4201', '--proxy-config', 'proxy.conf.js',
  '--host', '0.0.0.0', '--allowed-hosts', address], {stdio: 'inherit', shell: process.platform === 'win32',
  env: {...process.env, DEV_LAN_HOST: address}});
ng.on('exit', code => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => ng.kill(signal));
