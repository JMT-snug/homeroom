// 로컬 미리보기 서버 — 터미널에서  node tools/serve.mjs  실행 후
// 브라우저에서 http://localhost:8787 을 엽니다.
// Firebase 는 localhost 를 기본으로 승인하므로 로그인도 그대로 됩니다.
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 8787;
const TYPES = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8',   '.json':'application/json; charset=utf-8',
  '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.ico':'image/x-icon',
};

http.createServer((req, res) => {
  let rel = decodeURIComponent(req.url.split('?')[0]);
  if(rel === '/') rel = '/index.html';
  const file = path.join(ROOT, rel);
  if(!file.startsWith(ROOT)){ res.writeHead(403).end('forbidden'); return; }
  fs.readFile(file, (err, buf) => {
    if(err){ res.writeHead(404, { 'Content-Type':'text/plain; charset=utf-8' }).end('없는 파일: ' + rel); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(buf);
  });
}).listen(PORT, () => console.log(`미리보기: http://localhost:${PORT}`));
