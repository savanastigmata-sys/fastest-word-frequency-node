// Top-10 word frequency, built for least CPU time.
//
// One scan over the raw bytes with an own open-addressing hash table in
// typed arrays: no string is allocated per word occurrence. The first ten
// letters of a word pack exactly into two int32 keys (5 bits per letter
// plus a sentinel), so a word of up to ten letters is identified by those
// keys alone. A longer word also hashes its remaining letters, and a table
// hit is always confirmed by comparing every remaining byte, so distinct
// words are never merged by a hash collision. The best ten are then picked
// by scanning the distinct words once: count descending, then the word
// ascending byte by byte.
const fs = require('fs');
const imul = Math.imul;

const name = fs.readdirSync('/input')[0];
const fd = fs.openSync('/input/' + name, 'r');
const n = fs.fstatSync(fd).size;
const buf = Buffer.allocUnsafe(n + 1);
let off = 0;
while (off < n) off += fs.readSync(fd, buf, off, n - off, off);
fs.closeSync(fd);
buf[n] = 32; // sentinel: the word scan needs no end check

// Table sized from the file; distinct words are far fewer than the bytes,
// and the table grows by rehashing if the load ever gets high.
let cap = 16384;
while (cap < 262144 && cap * 8 < n) cap <<= 1;
let mask = cap - 1;
let table = new Int32Array(cap); // slot -> entry id + 1, 0 = empty
let hashes = new Int32Array(cap);
let starts = new Int32Array(cap);
let lens = new Int32Array(cap);
let counts = new Int32Array(cap);
let k1s = new Int32Array(cap); // packed first 6 letters
let k2s = new Int32Array(cap); // packed next 4 letters
let distinct = 0;

function grow() {
  cap <<= 1;
  mask = cap - 1;
  table = new Int32Array(cap);
  const nh = new Int32Array(cap);
  const ns = new Int32Array(cap);
  const nl = new Int32Array(cap);
  const nc = new Int32Array(cap);
  const na = new Int32Array(cap);
  const nb = new Int32Array(cap);
  nh.set(hashes.subarray(0, distinct));
  ns.set(starts.subarray(0, distinct));
  nl.set(lens.subarray(0, distinct));
  nc.set(counts.subarray(0, distinct));
  na.set(k1s.subarray(0, distinct));
  nb.set(k2s.subarray(0, distinct));
  hashes = nh; starts = ns; lens = nl; counts = nc; k1s = na; k2s = nb;
  for (let id = 0; id < distinct; id++) {
    const h = hashes[id];
    let slot = (h ^ (h >>> 16)) & mask;
    while (table[slot] !== 0) slot = (slot + 1) & mask;
    table[slot] = id + 1;
  }
}

let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; }
  const start = i;
  let k1 = 1, k2 = 1, len = 0, h = 0;
  for (;;) {
    c = buf[i];
    if (c < 97 || c > 122) break;
    if (len < 6) k1 = (k1 << 5) | (c - 96);
    else if (len < 10) k2 = (k2 << 5) | (c - 96);
    else h = (imul(h, 33) ^ c) | 0;
    len++;
    i++;
  }
  h = (imul(k1, 2654435761) ^ imul(k2, 2246822519) ^ h) | 0;
  let slot = (h ^ (h >>> 16)) & mask;
  for (;;) {
    const e = table[slot];
    if (e === 0) {
      if (distinct + 1 > cap * 0.7) {
        grow();
        slot = (h ^ (h >>> 16)) & mask;
        while (table[slot] !== 0) slot = (slot + 1) & mask;
      }
      const id = distinct++;
      table[slot] = id + 1;
      hashes[id] = h;
      starts[id] = start;
      lens[id] = len;
      counts[id] = 1;
      k1s[id] = k1;
      k2s[id] = k2;
      break;
    }
    const id = e - 1;
    if (hashes[id] === h && lens[id] === len && k1s[id] === k1 && k2s[id] === k2) {
      if (len <= 10) { counts[id]++; break; }
      const s = starts[id];
      let j = 10;
      while (j < len && buf[s + j] === buf[start + j]) j++;
      if (j === len) { counts[id]++; break; }
    }
    slot = (slot + 1) & mask;
  }
}

function wordLess(a, b) {
  const sa = starts[a], sb = starts[b];
  const la = lens[a], lb = lens[b];
  const m = la < lb ? la : lb;
  for (let j = 0; j < m; j++) {
    const d = buf[sa + j] - buf[sb + j];
    if (d !== 0) return d < 0;
  }
  return la < lb;
}

const top = [];
for (let id = 0; id < distinct; id++) {
  const cnt = counts[id];
  if (top.length === 10) {
    const worst = top[9];
    if (cnt < counts[worst]) continue;
    if (cnt === counts[worst] && !wordLess(id, worst)) continue;
  }
  let p = top.length < 10 ? top.length : 9;
  while (p > 0) {
    const o = top[p - 1];
    if (counts[o] > cnt) break;
    if (counts[o] === cnt && wordLess(o, id)) break;
    top[p] = o;
    p--;
  }
  top[p] = id;
  if (top.length > 10) top.length = 10;
}

let out = '';
for (let t = 0; t < top.length; t++) {
  const id = top[t];
  out += buf.toString('latin1', starts[id], starts[id] + lens[id]) + ' ' + counts[id] + '\n';
}
fs.writeFileSync('/output/' + name.replace(/\.in$/, '.out'), out);
