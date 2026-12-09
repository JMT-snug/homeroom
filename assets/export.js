// 표 하나를 csv · xlsx 파일로 만들어 내려받습니다. 바깥 라이브러리는 쓰지 않습니다.
//
// xlsx 는 zip 안에 xml 몇 개를 넣어 둔 것입니다. 여기서는 압축을 하지 않고
// 그대로 담습니다(STORE). 엑셀도, 구글 스프레드시트도 그대로 엽니다.

const enc = new TextEncoder();

/** xml 에 넣을 수 없는 글자를 치웁니다. */
const xe = v => String(v ?? '')
  .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
  .replace(/[&<>]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;' }[c]));

/* ── csv ──────────────────────────────────────────────── */

/** rows: [[셀, 셀, ...], ...] → csv 글자열. 엑셀이 한글을 깨지 않도록 BOM 을 붙입니다. */
export function toCsv(rows){
  const cell = v => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/* ── zip (압축 없이 담기만) ───────────────────────────── */

let CRC = null;
function crc32(buf){
  if(!CRC){
    CRC = new Uint32Array(256);
    for(let i = 0; i < 256; i++){
      let c = i;
      for(let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      CRC[i] = c >>> 0;
    }
  }
  let c = 0xFFFFFFFF;
  for(let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const u16 = n => [n & 255, (n >>> 8) & 255];
const u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];

/** files: [{ name, data:Uint8Array }] → zip 한 덩어리 */
function zipStore(files){
  const parts = [], dir = [];
  let off = 0;
  for(const f of files){
    const name = enc.encode(f.name), crc = crc32(f.data), n = f.data.length;
    const head = Uint8Array.from([
      ...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(crc), ...u32(n), ...u32(n), ...u16(name.length), ...u16(0),
    ]);
    parts.push(head, name, f.data);
    dir.push({ name, crc, n, off });
    off += head.length + name.length + n;
  }
  let clen = 0;
  const cen = [];
  for(const d of dir){
    const h = Uint8Array.from([
      ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(d.crc), ...u32(d.n), ...u32(d.n), ...u16(d.name.length),
      ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(d.off),
    ]);
    cen.push(h, d.name);
    clen += h.length + d.name.length;
  }
  const end = Uint8Array.from([
    ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(dir.length), ...u16(dir.length),
    ...u32(clen), ...u32(off), ...u16(0),
  ]);
  const all = [...parts, ...cen, end];
  const out = new Uint8Array(all.reduce((s, a) => s + a.length, 0));
  let p = 0;
  for(const a of all){ out.set(a, p); p += a.length; }
  return out;
}

/* ── xlsx ─────────────────────────────────────────────── */

/** 0 → A, 25 → Z, 26 → AA */
function colName(i){
  let s = '';
  for(let n = i + 1; n > 0; ){ const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; }
  return s;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NS  = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const CONTENT_TYPES = `${XML}
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

const ROOT_RELS = `${XML}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

const BOOK_RELS = `${XML}
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/>
</Relationships>`;

// 1 = 머리글(굵게·회색), 2 = 본문(줄바꿈 보이게, 위로 붙임)
const STYLES = `${XML}
<styleSheet xmlns="${NS}">
<fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFECECF3"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** 시트 이름에 못 쓰는 글자를 바꾸고 31자로 자릅니다. */
const safeSheet = s => (String(s || 'Sheet1').replace(/[\[\]:*?\/\\]/g, ' ').trim() || 'Sheet1').slice(0, 31);

/**
 * rows: [[셀, ...], ...] — 첫 줄은 머리글로 꾸밉니다. 숫자는 숫자 칸으로 들어갑니다.
 * opts: { sheet:'시트 이름', widths:[열 너비...] }
 */
export function toXlsx(rows, { sheet = 'Sheet1', widths = [] } = {}){
  const body = rows.map((r, ri) => {
    const cells = r.map((v, ci) => {
      const ref = colName(ci) + (ri + 1);
      const st = ri === 0 ? 1 : 2;
      if(typeof v === 'number' && isFinite(v)) return `<c r="${ref}" s="${st}"><v>${v}</v></c>`;
      const t = xe(v);
      return t === '' ? '' : `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${t}</t></is></c>`;
    }).join('');
    return `<row r="${ri + 1}">${cells}</row>`;
  }).join('');

  const cols = widths.length
    ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    : '';

  const sheetXml = `${XML}
<worksheet xmlns="${NS}">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${body}</sheetData></worksheet>`;

  const bookXml = `${XML}
<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets><sheet name="${xe(safeSheet(sheet))}" sheetId="1" r:id="rId1"/></sheets></workbook>`;

  return zipStore([
    { name:'[Content_Types].xml',        data: enc.encode(CONTENT_TYPES) },
    { name:'_rels/.rels',                data: enc.encode(ROOT_RELS) },
    { name:'xl/workbook.xml',            data: enc.encode(bookXml) },
    { name:'xl/_rels/workbook.xml.rels', data: enc.encode(BOOK_RELS) },
    { name:'xl/styles.xml',              data: enc.encode(STYLES) },
    { name:'xl/worksheets/sheet1.xml',   data: enc.encode(sheetXml) },
  ]);
}

/* ── 내려받기 ─────────────────────────────────────────── */

export function download(name, data, mime){
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const downloadCsv  = (name, rows)       => download(name, toCsv(rows), 'text/csv;charset=utf-8');
export const downloadXlsx = (name, rows, opts) => download(name, toXlsx(rows, opts),
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
