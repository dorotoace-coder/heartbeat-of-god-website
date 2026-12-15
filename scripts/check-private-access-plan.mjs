// Offline, read-only release check. Never connects, stages migrations or runs SQL.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, lstatSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const candidate = '20261214222135_private_access_baseline.sql';
const history = 'bb3daa2cc1ce4c2657679293da0aace4dd4721be46f189619ca46899f6754c08';
const repository = 'ac834f2af17806e3f1f346b28458c919af8f1d66e97cc5b3fe5f67f1f1334f06';
const sha256 = data => createHash('sha256').update(data).digest('hex');

export function checkPlan(snapshot, files, expectedHistory = history, expectedRepo = repository) {
  if (snapshot?.already_present !== 0) throw Error('Migration already present or history incomplete');
  if (snapshot.entries !== 75 || snapshot.versions !== snapshot.entries ||
      snapshot.names !== snapshot.entries || snapshot.fingerprint !== expectedHistory) {
    throw Error('Hosted history differs from review');
  }
  const previous = files.filter(file => file !== candidate).sort();
  if (files.length !== 66 || previous.length !== 65 ||
      sha256(previous.join('\n')) !== expectedRepo) throw Error('Migration folder differs from review');
  return candidate;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const dir = new URL('../supabase/migrations/', import.meta.url);
    const files = readdirSync(dir).filter(file => file.endsWith('.sql'));
    const selected = checkPlan(JSON.parse(readFileSync(0, 'utf8')), files);
    const file = new URL(selected, dir);
    if (!lstatSync(file).isFile()) throw Error('Expected a regular migration file');
    console.log('Single-file review only:', selected);
    console.log('File SHA-256:', sha256(readFileSync(file)));
  } catch {
    console.error('STOP: missing, applied or changed migration history or files. Review privately.');
    process.exitCode = 1;
  }
}
