#!/usr/bin/env node
/* Set or change the site-wide admin passcode (unlocks Setup and Delete an old room on the start page).
   Run: node tools/admin-hash.js          (asks for the passcode, writes admin-config.js)
        node tools/admin-hash.js --print  (prints the file instead of writing it)
   Optional: the start page's Admin link can set the passcode in the database without a computer.
   Only a salted, stretched hash goes in the repo, never the passcode. Commit admin-config.js and
   deploy. Changing the passcode locks every device that had unlocked with the old one. */
const fs = require('fs'), path = require('path'), crypto = require('crypto'), readline = require('readline');
const A = require('../core/admin.js');
const ITER = 200000;

function ask(q) {
  return new Promise(res => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = s => { if (s.startsWith(q)) rl.output.write(q); };
    rl.question(q, a => { rl.close(); process.stdout.write('\n'); res(a); });
  });
}
(async () => {
  const p1 = await ask('New admin passcode: ');
  if (p1.trim().length < 8) { console.error('Use at least 8 characters. A few words works well.'); process.exit(1); }
  const p2 = await ask('Type it again: ');
  if (p1.trim() !== p2.trim()) { console.error('They do not match.'); process.exit(1); }
  const salt = crypto.randomBytes(16).toString('hex');
  const cfg = { salt, iter: ITER, hash: A.derive(p1, salt, ITER) };
  const body = '/* Site-wide admin passcode, stored only as a salted hash. Change it with: node tools/admin-hash.js */\n' +
    'window.HOB_ADMIN = ' + JSON.stringify(cfg) + ';\n';
  if (process.argv.includes('--print')) return process.stdout.write(body);
  fs.writeFileSync(path.join(__dirname, '..', 'admin-config.js'), body);
  console.log('Wrote admin-config.js. Commit and push it, then unlock with Admin at the bottom of the start page.');
})();
