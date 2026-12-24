// Fails when a tracked or new file holds something that looks like a key, a token or a path on somebody's computer.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const RULES = [
  ['Apify token', /apify_api_[A-Za-z0-9]{10,}/], ['Telegram bot token', /\b\d{8,10}:[A-Za-z0-9_-]{30,}/], ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/],
  ['Netlify token', /\bnf[a-z]_[A-Za-z0-9]{20,}/], ['API key', /\bsk-[A-Za-z0-9_-]{16,}|\bAIza[A-Za-z0-9_-]{30,}|\bAKIA[A-Z0-9]{16}\b/], ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['database address', /mongodb(?:\+srv)?:\/\/[^\s"']+/], ['Windows path', /\b[A-Za-z]:(?:\\\\?|\/)(?!\/)[\w.-]+/], ['home folder', /\/(?:home|Users)\/[\w.-]+/], ['email address', /[\w.+-]+@(?!types\b|modelcontextprotocol\b|sdk\b)[\w-]+\.(?:com|net|org|io|co|il)\b/i],
];
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter((f) => f && f !== 'scripts/secret-scan.mjs' && fs.existsSync(f));
let found = 0;
for (const f of files) {
  if (/(^|\/)\.env/.test(f)) { found += 1; console.error(`${f}: an env file must not be committed`); }
  fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => { for (const [name, re] of RULES) if (re.test(line)) { found += 1; console.error(`${f}:${i + 1}: ${name}`); } });
}
console.log(found ? `${found} problem(s) found` : `clean: ${files.length} files`); process.exit(found ? 1 : 0);
