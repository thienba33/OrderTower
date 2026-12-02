// SPDX-License-Identifier: Apache-2.0
// Sinh bảng ánh xạ phường/xã CŨ -> MỚI (address-legacy-map.json) cho cả
// nước từ 2 nguồn công khai, KHÔNG gõ tay hàng nghìn dòng.
//
// Nguồn 1 (chính): sapnhap.bando.com.vn, ấn phẩm của Bộ Nông nghiệp và
// Môi trường / Nhà xuất bản Tài nguyên Môi trường và Bản đồ Việt Nam,
// theo NQ 202/2025/QH15 và các nghị quyết sắp xếp đơn vị hành chính cấp
// xã. Lấy dữ liệu thô bằng:
//   curl -s -X POST https://sapnhap.bando.com.vn/p.co_dvhc \
//     -H 'Content-Type: application/json' -d '{"ma":"0"}' > dvhc.json
// (3.355 dòng: 34 tỉnh/thành + 3.321 xã/phường; mỗi xã/phường mới có
// trường truocsapnhap liệt kê các đơn vị cũ hợp thành.)
//
// Nguồn 2 (đối chiếu): Wikipedia, "Danh sách đơn vị hành chính Việt Nam
// được thành lập trong đợt cải cách thể chế 2024-2025". Lấy wikitext bằng:
//   curl -s 'https://vi.wikipedia.org/w/api.php?action=query&prop=revisions&titles=Danh_s%C3%A1ch_%C4%91%C6%A1n_v%E1%BB%8B_h%C3%A0nh_ch%C3%ADnh_Vi%E1%BB%87t_Nam_%C4%91%C6%B0%E1%BB%A3c_th%C3%A0nh_l%E1%BA%ADp_trong_%C4%91%E1%BB%A3t_c%E1%BA%A3i_c%C3%A1ch_th%E1%BB%83_ch%E1%BA%BF_2024%E2%80%932025&rvprop=content&rvslots=main&format=json&formatversion=2' \
//     | python3 -c "import json,sys; print(json.load(sys.stdin)['query']['pages'][0]['revisions'][0]['slots']['main']['content'])" > wiki.wt
// Wikipedia chỉ dùng để lấy quận/huyện cũ và dấu hiệu tách ("Phần lớn" /
// "Một phần"); bảng của Wikipedia còn thiếu nhiều tỉnh nên không dùng làm
// nguồn chính. Khi 2 nguồn mâu thuẫn về "phần chủ yếu" (ví dụ phường Cửa
// Nam cũ: Wikipedia ghi phần lớn về Cửa Nam mới, bảng cũ ghi phần chủ yếu
// về Văn Miếu - Quốc Tử Giám), dòng sinh mới KHÔNG đặt chu-yeu: phường cũ
// tách thì mọi phần đều ghi mot-phan, để người dùng sửa tay thay vì tự
// động áp dụng một phường có thể sai. Các dòng chu-yeu đã có từ trước
// được giữ nguyên.
//
// Cách sinh: mỗi xã/phường mới liệt kê các đơn vị cũ hợp thành; đơn vị cũ
// chỉ xuất hiện ở đúng 1 phường mới (trong cùng tỉnh) thì toan-bo, xuất
// hiện ở 2 phường mới trở lên hoặc được ghi rõ "một phần"/"phần còn lại"
// thì mot-phan. Quận/huyện cũ lấy từ Wikipedia (theo hàng) hoặc từ ghi
// chú trong ngoặc của nguồn bando; không tra được thì để rỗng (hàm đề xuất
// sẽ bỏ qua bộ lọc quận khi đó).
//
// Cách chạy (từ thư mục gốc của repo):
//   node scripts/generate-legacy-map.mjs --dvhc /tmp/dvhc.json --wiki /tmp/wiki.wt
// Ghi đè services/api/src/address/data/address-legacy-map.json và in báo
// cáo: số dòng thêm theo từng tỉnh, dòng nào bị loại (phường mới + mã
// không có trong danh mục) và vì sao. Mã phường mới của các dòng đã có
// được căn lại theo danh mục khi tên phường khớp duy nhất 1 phường trong
// tỉnh; riêng phường Láng giữ mã 00199 (bảng gốc ghi 00199, danh mục ghi
// 00187) theo quyết định đã chốt trước đây, không sửa.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = join(ROOT, 'services', 'api', 'src', 'address', 'data');

const args = process.argv.slice(2);
const argOf = (name) => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
};
const dvhcPath = argOf('--dvhc') || 'dvhc.json';
const wikiPath = argOf('--wiki') || 'wiki.wt';

const normKey = (s) =>
  s
    // Khoảng trắng Unicode (nbsp \u00a0 trong dữ liệu gốc) phải thành
    // khoảng trắng thường TRƯỚC khi lọc ký tự, nếu không "Xã\u00a0Yên"
    // sẽ dính thành "xayen" và không khớp được với gì cả.
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const CENTRAL_CITIES = new Set([
  'ha noi',
  'hai phong',
  'da nang',
  'ho chi minh',
  'can tho',
  'hue',
]);

// "Thủ Đô Hà Nội" / "Thành Phố Hải Phòng" / "Tỉnh Bắc Ninh" ->
// "Thành phố Hà Nội" / "Thành phố Hải Phòng" / "Tỉnh Bắc Ninh".
function canonicalProvinceName(raw) {
  const base = raw
    .replace(/^(thủ đô|thành phố|tỉnh)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const prefix = CENTRAL_CITIES.has(normKey(base)) ? 'Thành phố ' : 'Tỉnh ';
  return prefix + base;
}

function titleCaseUnit(w) {
  const m = {
    phuong: 'Phường',
    xa: 'Xã',
    'thi tran': 'Thị trấn',
    'dac khu': 'Đặc khu',
    quan: 'Quận',
    huyen: 'Huyện',
    'thi xa': 'Thị xã',
    'thanh pho': 'Thành phố',
    tinh: 'Tỉnh',
  };
  return m[normKey(w)] || w;
}

function stripUnitPrefix(name) {
  return name.replace(/^(phường|xã|thị trấn|đặc khu)\s+/i, '').trim();
}

// ---------------------------------------------------------------------------
// Nguồn bando: phân tích trường truocsapnhap.
// ---------------------------------------------------------------------------

function splitTopLevel(s) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

const UNIT = '(phường|xã|thị trấn|đặc khu)';

function parseTruoc(rawText, newWardName) {
  const text = rawText.normalize('NFC');
  if (text.trim().toLowerCase() === 'giữ nguyên') {
    return [{ name: newWardName, explicitPart: false, districtHint: '' }];
  }
  const items = [];
  let mode = 'whole';
  let prefix = '';
  const tokens = splitTopLevel(text);
  for (let tok of tokens) {
    tok = tok.trim();
    if (!tok) continue;
    const subTokens = tok.split(
      /\s+và\s+(?=(?:các\s+)?(?:phường|xã|thị trấn|đặc khu)|một phần|toàn b|phần còn)/i,
    );
    for (let sub of subTokens) {
      sub = sub.trim().replace(/^và\s+/i, '');
      if (!sub) continue;
      let parenPart = false;
      let districtHint = '';
      const paren = sub.match(/\(([^)]*)\)/);
      if (paren) {
        if (/phần còn lại/i.test(paren[1])) parenPart = true;
        else {
          const dm = paren[1].trim().match(/^(quận|huyện|thị xã|thành phố|tỉnh)\s+(.+)$/i);
          if (dm) districtHint = `${titleCaseUnit(dm[1])} ${dm[2].trim()}`;
        }
      }
      sub = sub.replace(/\([^)]*\)/g, '').trim();
      sub = sub.replace(/\s*sau khi sắp xếp.*$/i, '').replace(/[.]+$/, '').trim();
      if (!sub) continue;
      const push = (name, part) => {
        if (!name) return;
        if (/^(huyện|quận|thành phố|thị xã|tỉnh)(?=\s|$)/i.test(name)) return;
        items.push({ name, explicitPart: part, districtHint });
      };
      const extractFromMarker = () => {
        const m =
          sub.match(new RegExp(`của các\\s+${UNIT}\\s+(.+)$`, 'i')) ||
          sub.match(new RegExp(`của\\s+${UNIT}\\s+(.+)$`, 'i')) ||
          sub.match(/^của các\s+(.+)$/i);
        if (m) {
          const name = stripUnitPrefix(m[m.length - 1].trim());
          const pfx =
            m[1] && /^(phường|xã|thị trấn|đặc khu)$/i.test(m[1])
              ? titleCaseUnit(m[1])
              : prefix;
          if (pfx) prefix = pfx;
          return { name: `${pfx} ${name}`.trim(), pfx };
        }
        const tm = sub.match(new RegExp(`${UNIT}\\s+([^,]+)$`, 'i'));
        if (tm) {
          const pfx = titleCaseUnit(tm[1]);
          prefix = pfx;
          return { name: `${pfx} ${stripUnitPrefix(tm[2].trim())}`, pfx };
        }
        return null;
      };
      // So khớp dấu hiệu trên dạng đã bỏ dấu, vì dữ liệu gốc có lỗi gõ
      // ("toàn bố", "phần còn lai") vẫn phải nhận ra.
      const nsub = normKey(sub);
      let m;
      if (/mot phan/.test(nsub)) {
        mode = 'part';
        const it = extractFromMarker();
        if (it) push(it.name, true);
        continue;
      }
      if (/phan con lai/.test(nsub)) {
        mode = 'part';
        const it = extractFromMarker();
        if (it) push(it.name, true);
        continue;
      }
      if (/toan bo/.test(nsub)) {
        mode = 'whole';
        const it = extractFromMarker();
        if (it) push(it.name, false);
        continue;
      }
      m = sub.match(new RegExp(`^${UNIT}\\s+(.+)$`, 'i'));
      if (m) {
        prefix = titleCaseUnit(m[1]);
        const name = stripUnitPrefix(m[2].trim());
        push(`${prefix} ${name}`, mode === 'part' || parenPart);
        continue;
      }
      m =
        sub.match(new RegExp(`của các\\s+${UNIT}\\s+(.+)$`, 'i')) ||
        sub.match(new RegExp(`của\\s+${UNIT}\\s+(.+)$`, 'i'));
      if (m) {
        const pfx = titleCaseUnit(m[1]);
        const name = stripUnitPrefix(m[2].trim());
        push(`${pfx} ${name}`, mode === 'part' || parenPart);
        prefix = pfx;
        continue;
      }
      m = sub.match(/^các\s+(.+)$/i);
      if (m) {
        const raw = m[1].trim();
        const um = raw.match(new RegExp(`^${UNIT}\\s+(.+)$`, 'i'));
        if (um) {
          prefix = titleCaseUnit(um[1]);
          push(`${prefix} ${stripUnitPrefix(um[2].trim())}`, mode === 'part' || parenPart);
        } else {
          push(`${prefix} ${stripUnitPrefix(raw)}`.trim(), mode === 'part' || parenPart);
        }
        continue;
      }
      push(`${prefix} ${sub}`.trim(), mode === 'part' || parenPart);
    }
  }
  return items.filter((it) => it.name && !/^(diện tích|quy mô)/i.test(it.name));
}

// ---------------------------------------------------------------------------
// Nguồn Wikipedia: phân tích bảng wikitext (1 bảng mỗi tỉnh).
// ---------------------------------------------------------------------------

function stripMarkup(s) {
  return s
    .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/<ref[^>]*>.*?<\/ref>/gs, '')
    .replace(/<ref[^/]*\/>/g, '')
    .replace(/{{[^}]*}}/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ');
}

function cleanWiki(s) {
  return stripMarkup(s).replace(/\s+/g, ' ').trim();
}

function parseWikiTable(tableText) {
  const lines = tableText.split('\n');
  const rows = [];
  let cur = null;
  let curCell = null;
  const flushCell = () => {
    if (cur !== null && curCell !== null) cur.push(curCell);
    curCell = null;
  };
  const flushRow = () => {
    flushCell();
    if (cur !== null && cur.length > 0) rows.push(cur);
    cur = null;
  };
  for (const line of lines) {
    if (/^\|-/.test(line)) {
      flushRow();
      cur = [];
      continue;
    }
    if (/^!\s?/.test(line) || /^\|\s?/.test(line)) {
      if (cur === null) cur = [];
      flushCell();
      let content = line.replace(/^[!|]\s?/, '');
      // Thuộc tính ô (rowspan/colspan/style...) đứng trước dấu "|".
      content = content.replace(/^([a-z-]+="[^"]*"\s*)+\|/, '');
      const parts = content.split('||');
      curCell = parts[0];
      for (let i = 1; i < parts.length; i++) {
        flushCell();
        curCell = parts[i];
      }
      continue;
    }
    if (curCell !== null) curCell += '\n' + line;
  }
  flushRow();
  return rows;
}

function parseWikiOldCell(cellRaw) {
  // Bỏ ghi chú thống kê "(... người / ... km2)" trước khi tách: trong đó
  // có dấu phẩy thập phân ("132,5 km2") làm vỡ việc tách mục bằng dấu phẩy.
  const noStats = (s) => s.replace(/\([^)]*(người|km)[^)]*\)/gi, ' ');
  const splitItems = (s) => {
    const out = [];
    let depth = 0;
    let cur = '';
    for (const ch of s) {
      if (ch === '(') depth++;
      if (ch === ')') depth = Math.max(0, depth - 1);
      if (ch === ',' && depth === 0) {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  };
  const segments = cellRaw
    .split(/<br\s*\/?>|\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out = [];
  // Tiền tố đơn vị mang sang đoạn sau trong cùng ô (ví dụ "Xã Mão Điền<br>
  // Hoài Thượng" thì "Hoài Thượng" vẫn là Xã).
  let prefix = '';
  for (const segRaw of segments) {
    let seg = cleanWiki(noStats(segRaw));
    if (!seg) continue;
    let kind = 'toan-bo';
    // (?=\s|$) thay cho \b: \b trong JS chỉ tính ký tự ASCII là ký tự
    // từ, nên \b sau từ kết thúc bằng chữ có dấu (xã, phường, thị xã,
    // thành phố) không bao giờ khớp.
    if (/^phần lớn(?=\s|$)/i.test(seg)) {
      kind = 'chu-yeu';
      seg = seg.replace(/^phần lớn(?=\s|$)/i, '').trim();
    } else if (/^một phần(?=\s|$)/i.test(seg)) {
      kind = 'mot-phan';
      seg = seg.replace(/^một phần(?=\s|$)/i, '').trim();
    } else if (/^phần còn lại(?=\s|$)/i.test(seg)) {
      kind = 'mot-phan';
      seg = seg.replace(/^phần còn lại(?=\s|$)/i, '').trim();
    }
    let list = seg;
    const m = seg.match(/^(các\s+)?(phường|xã|thị trấn|đặc khu)\s+(.*)$/i);
    if (m) {
      prefix = titleCaseUnit(m[2]);
      list = m[3];
    }
    const items = splitItems(list).map((s) => s.trim()).filter(Boolean);
    for (const itemRaw of items) {
      let item = itemRaw;
      let districtHint = null;
      const dm = item.match(/^(.*?)\s*\(([^)]*)\)\s*$/i);
      if (dm && /^(quận|huyện|thị xã|thành phố|tỉnh)(?=\s|$)/i.test(dm[2])) {
        item = dm[1].trim();
        // Chỉ lấy nội dung trong ngoặc làm gợi ý quận, không lấy cả tên
        // phường (dm[0] là toàn bộ "Tên (quận X)" nên cắt ra sẽ cụt).
        const hm = dm[2].match(
          /^(quận|huyện|thị xã|thành phố|tỉnh)\s+(.*)$/i,
        );
        districtHint = hm
          ? `${titleCaseUnit(hm[1])} ${hm[2]}`
          : cleanWiki(dm[2]);
      }
      item = item.replace(/\s*\([^)]*\)\s*$/, '').trim();
      if (!item) continue;
      let name;
      const pm = item.match(/^(phường|xã|thị trấn|đặc khu)(?=\s|$)(.*)$/i);
      if (pm) name = `${titleCaseUnit(pm[1])}${pm[2]}`;
      else if (prefix) name = `${prefix} ${item}`;
      else name = item;
      name = name.replace(/\s+/g, ' ').trim();
      out.push({ name, form: kind, districtHint });
    }
  }
  return out;
}

function parseWiki(wt) {
  const sectionRe = /^=== (.+?) ===$/gm;
  const sections = [];
  let m;
  while ((m = sectionRe.exec(wt)) !== null) {
    sections.push({ name: m[1].trim(), start: m.index + m[0].length });
  }
  sections.push({ name: '__END__', start: wt.length });
  const rows = [];
  for (let si = 0; si < sections.length - 1; si++) {
    const sec = sections[si];
    const body = wt.slice(sec.start, sections[si + 1].start);
    const tStart = body.indexOf('{|');
    const tEnd = body.lastIndexOf('|}');
    if (tStart === -1 || tEnd === -1) continue;
    const table = body.slice(tStart, tEnd);
    const trs = parseWikiTable(table);
    let currentDistrict = '';
    let currentNewWard = '';
    for (const cells of trs) {
      const joined = cells.map((c) => cleanWiki(c)).join(' ');
      if (/cấp huyện cũ/i.test(joined) && /cấp xã cũ/i.test(joined)) continue;
      // Bỏ ô tham khảo (chứa <ref>) và ô rỗng; còn lại theo đúng thứ tự
      // cột: [quận/huyện cũ?, xã cũ, xã mới]. Ô quận/huyện và ô xã mới
      // đều có rowspan nên hàng tiếp theo có thể chỉ còn 1 ô (xã cũ) hoặc
      // 2 ô (xã cũ + xã mới). Không phân loại ô xã cũ theo nội dung vì
      // ô đó thường bắt đầu bằng "Phường/Xã" giống hệt ô xã mới.
      const content = cells.filter(
        (c) => !/<ref/i.test(c) && cleanWiki(c).length > 0,
      );
      if (content.length === 0) continue;
      let idx = 0;
      const first = cleanWiki(content[0]);
      if (/^(thành phố|huyện|thị xã|quận)(?=\s|$)/i.test(first)) {
        const dm = first.match(/^(thành phố|huyện|thị xã|quận)\s+(.*)$/i);
        currentDistrict = dm ? `${titleCaseUnit(dm[1])} ${dm[2]}` : first;
        idx = 1;
      }
      const rest = content.slice(idx);
      if (rest.length === 0) continue;
      let oldCell;
      if (rest.length >= 2) {
        oldCell = rest[0];
        // Ô xã mới có khi kèm dòng thống kê "(... người / ... km2)":
        // bỏ đi, chỉ giữ tên xã/phường.
        currentNewWard = cleanWiki(rest[1])
          .replace(/\s*\([^)]*(người|km)[^)]*\)\s*$/i, '')
          .trim();
      } else {
        oldCell = rest[0];
      }
      if (!currentNewWard) continue;
      const olds = parseWikiOldCell(oldCell);
      for (const o of olds) {
        rows.push({
          provinceSection: sec.name,
          oldDistrict: o.districtHint || currentDistrict,
          oldWard: o.name,
          newWard: currentNewWard,
          form: o.form,
        });
      }
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Gộp + kiểm tra với danh mục + ghi file.
// ---------------------------------------------------------------------------

function main() {
  const dvhc = JSON.parse(readFileSync(dvhcPath, 'utf8'));
  const wikiText = readFileSync(wikiPath, 'utf8');
  const gazetteer = JSON.parse(
    readFileSync(join(DATA_DIR, 'address-gazetteer.json'), 'utf8'),
  );
  const existing = JSON.parse(
    readFileSync(join(DATA_DIR, 'address-legacy-map.json'), 'utf8'),
  );

  const provByCode = {};
  for (const x of dvhc) if (x.magoc === '0') provByCode[x.ma] = x.ten;

  // Chỉ mục danh mục: tỉnh -> phường -> mã (mã lưu dạng chuỗi 5 chữ số).
  // Một khóa tên bỏ dấu có thể ứng với 2 phường khác nhau trong cùng tỉnh
  // (Văn Lang / Văn Lăng, Sơn Hà / Sơn Hạ, Ba Tô / Ba Tơ...) nên mỗi khóa
  // giữ DANH SÁCH phường, không ghi đè; tra cứu chính xác theo mã hành
  // chính (bando cho mã của phường mới) qua gazByCode.
  const gazIndex = new Map();
  const gazByCode = new Map();
  for (const p of gazetteer.provinces) {
    const wards = new Map();
    for (const w of p.wards) {
      const entry = { name: w.name, code: String(w.code).padStart(5, '0') };
      const k = normKey(w.name);
      if (!wards.has(k)) wards.set(k, []);
      wards.get(k).push(entry);
      gazByCode.set(entry.code, {
        ...entry,
        provinceShort: p.name.replace(/^(tỉnh|thành phố)\s+/i, ''),
      });
    }
    gazIndex.set(normKey(p.name), { name: p.name, wards });
  }
  // Tra tỉnh theo tên ngắn đã chuẩn hóa ("Bắc Ninh" khớp cả "Tỉnh Bắc Ninh").
  const gazByShortName = new Map();
  for (const [, p] of gazIndex) {
    gazByShortName.set(
      normKey(p.name.replace(/^(tỉnh|thành phố)\s+/i, '')),
      p,
    );
  }
  const gazProvince = (provinceFullName) =>
    gazByShortName.get(
      normKey(provinceFullName.replace(/^(tỉnh|thành phố)\s+/i, '')),
    );

  // Cặp (phường cũ, phường mới, tỉnh mới) -> { explicitPart, districts }.
  // Khóa gồm cả mã phường mới: hai phường khác nhau trong cùng tỉnh có thể
  // trùng tên bỏ dấu (Thanh An/Thạnh An ở TP Hồ Chí Minh), cặp của chúng
  // trùng khóa tên thì phường sau sẽ mất hẳn.
  const pairs = new Map();
  const pairKey = (oldWard, newWard, newProvince, code) =>
    `${normKey(oldWard)}|${normKey(newWard)}|${normKey(newProvince)}|${code || ''}`;
  const ensurePair = (oldWard, newWard, newProvince, code) => {
    const key = pairKey(oldWard, newWard, newProvince, code);
    if (!pairs.has(key)) {
      pairs.set(key, {
        oldWard,
        newWard,
        newProvince,
        // Mã hành chính của phường mới (bando cho sẵn): tra danh mục theo
        // mã thì không nhầm với phường cùng tên bỏ dấu trong tỉnh.
        code: code || '',
        explicitPart: false,
        districts: new Set(),
      });
    }
    return pairs.get(key);
  };

  const bandoProblems = [];
  for (const x of dvhc) {
    if (x.magoc === '0') continue;
    const prov = canonicalProvinceName(provByCode[x.magoc]);
    if (!x.truocsapnhap) {
      bandoProblems.push(`${x.ten} (${prov}): truocsapnhap rỗng`);
      continue;
    }
    const items = parseTruoc(x.truocsapnhap, x.ten);
    if (items.length === 0) {
      bandoProblems.push(`${x.ten} (${prov}): không tách được: ${x.truocsapnhap.slice(0, 120)}`);
      continue;
    }
    for (const it of items) {
      const pair = ensurePair(it.name, x.ten, prov, x.ma);
      if (it.explicitPart) pair.explicitPart = true;
      if (it.districtHint) pair.districts.add(it.districtHint);
    }
  }

  const wikiRows = parseWiki(wikiText);
  // Wikipedia CHỈ phủ thêm thông tin cho cặp đã có từ bando (quận/huyện
  // cũ + dấu hiệu tách): bảng Wikipedia còn thiếu nhiều tỉnh và có hàng
  // rowspan/colspan dễ gán nhầm (ví dụ hàng colspan="2" là phường giữ
  // nguyên tên, hàng rowspan mang phường mới của khối trên). Cặp chỉ có
  // trên Wikipedia mà bando không có thì bỏ qua, không tự thêm.
  // Chỉ mục cặp theo (cũ, mới, tỉnh) để phủ Wikipedia: một khóa có thể
  // ứng với 2 cặp khác mã (Thanh An/Thạnh An), phủ cho cả hai.
  const pairIndex = new Map();
  for (const pair of pairs.values()) {
    const k = `${normKey(pair.oldWard)}|${normKey(pair.newWard)}|${normKey(
      pair.newProvince.replace(/^(tỉnh|thành phố)\s+/i, ''),
    )}`;
    if (!pairIndex.has(k)) pairIndex.set(k, []);
    pairIndex.get(k).push(pair);
  }
  let wikiOverlay = 0;
  let wikiSkipped = 0;
  let wikiAmbiguous = 0;
  for (const r of wikiRows) {
    const sectionShort = normKey(
      r.provinceSection.replace(/^(tỉnh|thành phố)\s+/i, ''),
    );
    const k = `${normKey(r.oldWard)}|${normKey(r.newWard)}|${sectionShort}`;
    const matches = pairIndex.get(k);
    if (!matches) {
      wikiSkipped += 1;
      continue;
    }
    if (matches.length > 1) {
      // Hai phường khác nhau cùng tỉnh trùng tên bỏ dấu (Thanh An/Thạnh
      // An): không biết quận/huyện của dòng Wikipedia thuộc về phường nào,
      // phủ cho cả hai sẽ gán nhầm quận (ví dụ Huyện Cần Giờ của Thạnh An
      // sang Thanh An ở Dầu Tiếng). Bỏ qua phủ cho khóa này, giữ dòng
      // không quận để luật tự xử lý mơ hồ thay vì áp sai.
      wikiAmbiguous += 1;
      continue;
    }
    const pair = matches[0];
    if (r.form !== 'toan-bo') pair.explicitPart = true;
    if (r.oldDistrict) pair.districts.add(r.oldDistrict);
    wikiOverlay += 1;
  }

  // Số phường mới khác nhau mà mỗi phường cũ (theo tên + tỉnh) trỏ tới.
  const occurrences = new Map();
  for (const pair of pairs.values()) {
    if (!pair.newProvince) continue;
    const k = `${normKey(pair.oldWard)}|${normKey(pair.newProvince)}`;
    if (!occurrences.has(k)) occurrences.set(k, new Set());
    occurrences.get(k).add(normKey(pair.newWard));
  }

  // Dòng đã có: giữ nguyên, trừ oldProvince "Tỉnh Hải Dương" (tỉnh cũ
  // không còn trong danh mục, hàm đề xuất lọc theo tỉnh mới nên các dòng
  // đó không bao giờ tới được) thì chuẩn hóa thành "Thành phố Hải Phòng".
  const finalRows = [];
  const seenTriple = new Set();
  const existingPairKeys = new Set();
  const tripleKey = (r) =>
    `${normKey(r.oldWard)}|${normKey(r.oldDistrict)}|${normKey(r.newWard)}|${normKey(r.oldProvince)}|${r.newWardCode || ''}`;
  // Khóa không mã: dòng sinh mới trùng y hệt dòng gốc (cùng phường cũ,
  // quận, phường mới, tỉnh) thì bỏ, kể cả khi mã phường mới lệch nhau
  // (ví dụ phường Láng: bảng gốc ghi 00199, danh mục ghi 00187).
  const tripleKeyNoCode = (r) =>
    `${normKey(r.oldWard)}|${normKey(r.oldDistrict)}|${normKey(r.newWard)}|${normKey(r.oldProvince)}`;
  const seenTripleNoCode = new Set();
  let haiDuongFixed = 0;
  const codeFixed = [];
  const codeUnfixed = [];
  const fixedExisting = [];
  for (const row of existing.mappings) {
    const copy = { ...row };
    if (
      normKey(copy.oldProvince.replace(/^(tỉnh|thành phố)\s+/i, '')) ===
      'hai duong'
    ) {
      copy.oldProvince = 'Thành phố Hải Phòng';
      haiDuongFixed += 1;
    }
    // Căn mã phường mới của dòng đã có theo danh mục: chỉ sửa khi tên
    // phường mới khớp đúng 1 phường trong tỉnh, không đoán khi trùng tên.
    // Ngoại lệ: giữ nguyên mã 00199 của phường Láng (bảng gốc ghi 00199,
    // danh mục ghi 00187) theo quyết định đã chốt trước đây.
    const isLangRow =
      normKey(copy.newWard) === 'phuong lang' &&
      copy.newWardCode === '00199';
    if (!isLangRow) {
      const gazProv = gazProvince(copy.newProvince);
      const candidates = gazProv?.wards.get(normKey(copy.newWard)) ?? [];
      if (candidates.length === 1 && candidates[0].code !== copy.newWardCode) {
        codeFixed.push(
          `${copy.oldWard} -> ${copy.newWard} (${copy.newProvince}): ${copy.newWardCode} -> ${candidates[0].code}`,
        );
        copy.newWardCode = candidates[0].code;
      } else if (candidates.length !== 1) {
        codeUnfixed.push(
          `${copy.oldWard} -> ${copy.newWard} (${copy.newProvince}): mã ${copy.newWardCode}, danh mục có ${candidates.length} phường tên này`,
        );
      }
    }
    fixedExisting.push(copy);
    finalRows.push(copy);
    seenTriple.add(tripleKey(copy));
    seenTripleNoCode.add(tripleKeyNoCode(copy));
    existingPairKeys.add(
      `${normKey(copy.oldWard)}|${normKey(copy.newWard)}|${normKey(copy.oldProvince)}`,
    );
  }

  // Tra phường mới trong danh mục: khớp chính xác trước; nếu không có thì
  // khớp theo tên gốc (bỏ tiền tố phường/xã, vì nguồn bando có chỗ ghi
  // "Phường Dầu Giây" trong khi danh mục ghi "Xã Dầu Giây"), kèm biến thể
  // nhầm lẫn I/l ở các tên "Ia" ("Ia"/"Ai"/"La"/"Al"). Chỉ nhận khi duy
  // nhất 1 phường trong tỉnh khớp, nếu không thì loại dòng, không đoán.
  const baseNameOf = (name) =>
    normKey(name).replace(/^(phuong|xa|thi tran|dac khu)\s+/, '');
  // Biến thể nhầm lẫn I/l ở các tên "Ia" ("Ia"/"Ai"/"La"/"Al").
  const nameVariants = (base) => {
    const variants = new Set([base]);
    const m = base.match(/^(ia|ai|la|al)\s+(.+)$/);
    if (m) {
      for (const pfx of ['ia', 'ai', 'la', 'al']) {
        variants.add(`${pfx} ${m[2]}`);
      }
    }
    return variants;
  };
  const gazWardLookup = (gazProv, newWardName, code) => {
    // Tra theo tên trước: tên là căn cứ chính, mã chỉ dùng để phân biệt
    // khi tên bỏ dấu trùng nhau trong tỉnh (Văn Lang/Văn Lăng...) hoặc khi
    // tên lệch tiền tố đơn vị (Phường Dầu Giây / Xã Dầu Giây). Dùng mã làm
    // căn cứ chính sẽ sai khi mã trong nguồn lệch với danh mục (bando ghi
    // mã 31207 cho phường Thốt Nốt trong khi danh mục ghi 31207 là phường
    // Thuận Hưng), nên mã chỉ được nhận khi tên cũng khớp.
    const exactList = gazProv.wards.get(normKey(newWardName)) || [];
    if (exactList.length === 1) return { ward: exactList[0], via: 'exact' };
    if (exactList.length > 1) {
      if (code) {
        const byCode = gazByCode.get(String(code).padStart(5, '0'));
        const hit = byCode && exactList.find((w) => w.code === byCode.code);
        if (hit) return { ward: hit, via: 'code' };
      }
      // Nhiều phường cùng tên bỏ dấu: chỉ nhận khi tên ghi trong nguồn
      // khớp y hệt (cả dấu) đúng 1 phường trong tỉnh, nếu không thì loại.
      const exactName = exactList.filter((w) => w.name === newWardName);
      if (exactName.length === 1) {
        return { ward: exactName[0], via: 'exact-name' };
      }
      return null;
    }
    if (code) {
      const byCode = gazByCode.get(String(code).padStart(5, '0'));
      if (
        byCode &&
        normKey(byCode.provinceShort) ===
          normKey(gazProv.name.replace(/^(tỉnh|thành phố)\s+/i, '')) &&
        nameVariants(baseNameOf(newWardName)).has(baseNameOf(byCode.name))
      ) {
        return { ward: { name: byCode.name, code: byCode.code }, via: 'code' };
      }
    }
    const variants = nameVariants(baseNameOf(newWardName));
    const candidates = [];
    for (const list of gazProv.wards.values()) {
      for (const w of list) {
        if (variants.has(baseNameOf(w.name))) candidates.push(w);
      }
    }
    if (candidates.length === 1) return { ward: candidates[0], via: 'base-name' };
    return null;
  };

  // Dòng sinh mới: kiểm tra phường mới + mã với danh mục, loại dòng
  // không khớp và liệt kê lại, không tự sửa mã.
  const dropped = [];
  const perProvince = new Map();
  const viaCounts = new Map();
  const pairExistsKey = (row) =>
    existingPairKeys.has(
      `${normKey(row.oldWard)}|${normKey(row.newWard)}|${normKey(row.oldProvince)}`,
    );
  const pairKeys = [...pairs.keys()].sort();
  for (const key of pairKeys) {
    const pair = pairs.get(key);
    const gazProv = gazProvince(pair.newProvince);
    if (!gazProv) {
      dropped.push(`${pair.oldWard} -> ${pair.newWard}: tỉnh "${pair.newProvince}" không có trong danh mục`);
      continue;
    }
    const found = gazWardLookup(gazProv, pair.newWard, pair.code);
    if (!found) {
      dropped.push(`${pair.oldWard} -> ${pair.newWard} (${pair.newProvince}): phường mới không có trong danh mục`);
      continue;
    }
    const gazWard = found.ward;
    viaCounts.set(found.via, (viaCounts.get(found.via) || 0) + 1);
    const occ = occurrences.get(
      `${normKey(pair.oldWard)}|${normKey(pair.newProvince)}`,
    );
    const form =
      pair.explicitPart || (occ && occ.size > 1) ? 'mot-phan' : 'toan-bo';
    const districts =
      pair.districts.size > 0 ? [...pair.districts].sort() : [''];
    for (const district of districts) {
      const row = {
        oldWard: pair.oldWard,
        oldDistrict: district,
        oldProvince: pair.newProvince,
        newWard: gazWard.name,
        newProvince: pair.newProvince,
        newWardCode: gazWard.code,
        form,
      };
      if (seenTriple.has(tripleKey(row))) continue;
      if (seenTripleNoCode.has(tripleKeyNoCode(row))) continue;
      // Dòng đã có cho cùng cặp (cũ -> mới, cùng tỉnh) nhưng quận rỗng thì
      // không thêm dòng trùng lặp: dòng cũ đã bao phủ cặp này. Chỉ đối
      // chiếu với các dòng GỐC (không thêm dòng sinh mới vào tập trong lúc
      // chạy): hai phường khác nhau cùng tỉnh trùng tên bỏ dấu (Thanh An
      // ở Dầu Tiếng và Thạnh An ở Cần Giờ) có cùng khóa chuẩn hóa, dòng
      // sinh trước mà ghi vào tập sẽ chặn nhầm dòng sinh sau.
      if (pairExistsKey(row) && district === '') continue;
      finalRows.push(row);
      seenTriple.add(tripleKey(row));
      perProvince.set(
        pair.newProvince,
        (perProvince.get(pair.newProvince) || 0) + 1,
      );
    }
  }

  // Kiểm tra lại các dòng đã có SAU KHI căn mã: mã phường mới phải khớp
  // danh mục (trừ phường Láng giữ mã 00199 theo quyết định đã chốt).
  const existingCodeMismatch = [];
  for (const row of fixedExisting) {
    const byCode = gazByCode.get(row.newWardCode);
    if (
      !byCode ||
      normKey(byCode.name) !== normKey(row.newWard) ||
      normKey(byCode.provinceShort) !==
        normKey(row.newProvince.replace(/^(tỉnh|thành phố)\s+/i, ''))
    ) {
      existingCodeMismatch.push(
        `${row.oldWard} -> ${row.newWard} (${row.newProvince}): mã trong bảng ${row.newWardCode}, danh mục ${byCode?.code ?? 'không có'}`,
      );
    }
  }

  const note =
    'Bảng ánh xạ phường/xã CŨ -> MỚI sau sáp nhập 01/07/2025 cho cả nước ' +
    '(34 tỉnh/thành). Nguồn: (1) Bản đồ số sapnhap.bando.com.vn (Bộ Nông nghiệp ' +
    'và Môi trường / Nhà xuất bản Tài nguyên Môi trường và Bản đồ Việt Nam), ' +
    'theo NQ 202/2025/QH15 và các nghị quyết sắp xếp đơn vị hành chính cấp xã; ' +
    "(2) Wikipedia 'Danh sách đơn vị hành chính Việt Nam được thành lập trong " +
    'đợt cải cách thể chế 2024-2025' +
    "' (đối chiếu chéo, lấy quận/huyện cũ và dấu hiệu tách). Sinh bằng " +
    'scripts/generate-legacy-map.mjs, không gõ tay. Mã phường mới của các dòng ' +
    'đã có đã được căn lại theo danh mục khi tên phường khớp duy nhất 1 phường ' +
    'trong tỉnh; riêng phường Láng giữ mã 00199 theo quyết định trước (danh mục ' +
    'ghi 00187). Chỉ dùng để đối chiếu địa ' +
    'chỉ cũ sang địa chỉ mới; danh mục chuẩn là address-gazetteer.json theo ' +
    'Quyết định 19/2025/QĐ-TTg. form: toan-bo = phường cũ hợp nhất toàn bộ về ' +
    '1 phường mới; chu-yeu = phường cũ tách, phần chủ yếu về phường mới này ' +
    '(chỉ giữ các dòng đã có từ trước, dòng sinh mới không đặt chu-yeu vì ' +
    'nguồn không phân biệt được phần chủ yếu một cách chắc chắn); mot-phan = ' +
    'phường cũ tách, chỉ một phần về phường mới này.';

  writeFileSync(
    join(DATA_DIR, 'address-legacy-map.json'),
    JSON.stringify({ note, mappings: finalRows }, null, 2) + '\n',
    'utf8',
  );

  console.log(`Dòng đã có giữ nguyên: ${existing.mappings.length} (trong đó ${haiDuongFixed} dòng Hải Dương chuẩn hóa oldProvince thành "Thành phố Hải Phòng")`);
  console.log(`Tra danh mục cho dòng sinh mới theo: ${[...viaCounts.entries()].map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`Wikipedia phủ thêm quận/huyện/dấu hiệu tách cho ${wikiOverlay} dòng; bỏ qua ${wikiSkipped} dòng Wikipedia không có cặp tương ứng trong bando; bỏ qua ${wikiAmbiguous} dòng Wikipedia mà khóa (cũ, mới, tỉnh) ứng với 2 phường trùng tên bỏ dấu`);
  let added = 0;
  for (const [prov, n] of [...perProvince.entries()].sort()) {
    console.log(`  + ${prov}: ${n} dòng mới`);
    added += n;
  }
  console.log(`Tổng dòng mới thêm: ${added}`);
  console.log(`Tổng dòng trong bảng: ${finalRows.length}`);
  console.log(`Vấn đề khi tách nguồn bando: ${bandoProblems.length}`);
  for (const p of bandoProblems) console.log(`  - ${p}`);
  console.log(`Dòng sinh mới bị loại (phường/mã không khớp danh mục): ${dropped.length}`);
  for (const p of dropped) console.log(`  - ${p}`);
  console.log(`Dòng đã có mà mã không khớp danh mục: ${existingCodeMismatch.length}`);
  for (const p of existingCodeMismatch) console.log(`  - ${p}`);
  console.log(`Dòng đã có được căn mã theo danh mục: ${codeFixed.length}`);
  for (const p of codeFixed) console.log(`  - ${p}`);
  console.log(`Dòng đã có không căn được mã (trùng tên hoặc không có trong danh mục): ${codeUnfixed.length}`);
  for (const p of codeUnfixed) console.log(`  - ${p}`);
}

main();
