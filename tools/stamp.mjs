// 페이지마다 "올린 시각"을 찍습니다.  v261208.0805  =  2026-12-08 08:05 (한국 시각)
//
//   node tools/stamp.mjs              바뀐 페이지에 지금 시각을 찍습니다 (커밋 직전에 실행)
//   node tools/stamp.mjs --from-git   모든 페이지에 마지막 커밋 시각을 찍습니다 (처음 한 번)
//
// assets/ 안의 파일이 바뀌면 모든 페이지가 함께 바뀐 것이므로 전부 찍습니다.

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = args => execSync(`git ${args}`, { cwd: ROOT, encoding: 'utf8' }).trim();
// status 는 줄 앞 두 칸(상태 표시)이 뜻을 가지므로 통째로 trim 하면 안 됩니다.
const gitRaw = args => execSync(`git ${args}`, { cwd: ROOT, encoding: 'utf8' });
const pad = n => String(n).padStart(2, '0');

/** Date → v261208.0805 (한국 시각) */
function verOf(d){
  const k = new Date(d.getTime() + 9 * 60 * 60 * 1000);   // 어느 시간대에서 돌려도 한국 시각
  return 'v' + String(k.getUTCFullYear()).slice(2) + pad(k.getUTCMonth() + 1) + pad(k.getUTCDate())
       + '.' + pad(k.getUTCHours()) + pad(k.getUTCMinutes());
}

const pages = fs.readdirSync(ROOT)
  .filter(f => f.endsWith('.html') && !f.startsWith('t-'))
  .sort();

const fromGit = process.argv.includes('--from-git');

/** 그 파일을 마지막으로 건드린 커밋 시각 (없으면 null) */
function lastCommit(target){
  const out = git(`log -1 --format=%ct -- "${target}"`);
  return out ? new Date(Number(out) * 1000) : null;
}

let todo;
if(fromGit){
  todo = pages;
} else {
  const changed = gitRaw('status --porcelain')
    .split('\n').map(l => l.slice(3).trim()).filter(Boolean)
    .map(p => p.replace(/^"|"$/g, ''));
  const sharedChanged = changed.some(p => p.startsWith('assets/'));
  todo = sharedChanged ? pages : pages.filter(p => changed.includes(p));
}

if(!todo.length){
  console.log('바뀐 페이지가 없습니다. 찍을 것이 없습니다.');
  process.exit(0);
}

const now = new Date();
const assetsAt = fromGit ? lastCommit('assets') : null;
let n = 0;

for(const page of todo){
  let ver;
  if(fromGit){
    const own = lastCommit(page);
    const at = [own, assetsAt].filter(Boolean).sort((a, b) => b - a)[0];
    if(!at){ console.log(`  ${page} — 커밋 기록이 없어 건너뜁니다.`); continue; }
    ver = verOf(at);
  } else {
    ver = verOf(now);
  }

  const file = path.join(ROOT, page);
  let s = fs.readFileSync(file, 'utf8');
  const tag = `<meta name="version" content="${ver}">`;

  if(/<meta name="version" content="[^"]*">/.test(s)){
    s = s.replace(/<meta name="version" content="[^"]*">/, tag);
  } else if(/<\/title>\r?\n/.test(s)){
    s = s.replace(/(<\/title>\r?\n)/, `$1${tag}\n`);
  } else {
    console.log(`  ${page} — <title> 을 찾지 못해 건너뜁니다.`);
    continue;
  }
  fs.writeFileSync(file, s);
  console.log(`  ${page.padEnd(18)} ${ver}`);
  n++;
}

console.log(`\n${n}개 페이지에 시각을 찍었습니다.`);
