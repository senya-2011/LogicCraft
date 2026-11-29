// Generates public/catalog.json (the web fallback for the parts palette) from the bundled
// LogicWorks .CLF libraries. Run: npm run gen:catalog
//
// The parser mirrors src-tauri/src/clf.rs: a name record starts with "(8(", a hex length is
// followed by a quoted string, and pins are "(h<hex length> \"NAME)". The files are Latin-1.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

interface CatalogPart {
  name: string;
  pins: string[];
}

function clean(value: string): string {
  return value.replace(/[\0 )]+$/, '').trim();
}

function parseClfBytes(text: string): CatalogPart[] {
  const parts: CatalogPart[] = [];
  let i = 0;
  while (i + 3 <= text.length) {
    const start = text.indexOf('(8(', i);
    if (start < 0) break;
    let pos = start + 3;
    let name: string | undefined;

    if (text[pos] === 'l') {
      const j = text.indexOf('(j', pos);
      if (j >= 0 && j < pos + 80) {
        const m = /^\(j([0-9A-Fa-f]+) "/.exec(text.slice(j));
        if (m) {
          const len = parseInt(m[1], 16);
          const from = j + m[0].length;
          if (from + len <= text.length) name = text.slice(from, from + len);
        }
      }
    } else {
      while (pos < text.length && !/[0-9A-Fa-f]/.test(text[pos])) pos++;
      const m = /^([0-9A-Fa-f]+)\s*"/.exec(text.slice(pos));
      if (m) {
        const len = parseInt(m[1], 16);
        const from = pos + m[0].length;
        if (from + len <= text.length) name = text.slice(from, from + len);
      }
    }

    const next = text.indexOf('(8(', start + 3);
    const end = next < 0 ? text.length : next;
    const block = text.slice(start, end);

    if (name) {
      const n = clean(name);
      if (n && n.length < 80 && !n.includes('\uFFFD')) {
        const pins: string[] = [];
        const re = /\(h([0-9A-Fa-f]+) "/g;
        let pm: RegExpExecArray | null;
        while ((pm = re.exec(block))) {
          const len = parseInt(pm[1], 16);
          const from = pm.index + pm[0].length;
          if (from + len > block.length) continue;
          const pin = clean(block.slice(from, from + len));
          if (pin && pin.length < 40 && !pins.includes(pin)) pins.push(pin);
        }
        parts.push({ name: n, pins });
      }
    }
    i = Math.max(end, start + 3);
  }
  return parts;
}

const LIBS = 'src-tauri/resources/LIBS';
const files = readdirSync(LIBS)
  .filter((f) => f.toLowerCase().endsWith('.clf'))
  .sort();

const byLower = (a: string, b: string) => {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
};

const libraries = files.map((file) => {
  const parts = parseClfBytes(readFileSync(`${LIBS}/${file}`, 'latin1')).sort((a, b) => byLower(a.name, b.name));
  return { name: file, path: file, parts };
});

const catalog = { dir: 'LIBS', libraries, warnings: [] as string[] };
writeFileSync('public/catalog.json', JSON.stringify(catalog, null, 1), 'utf8');
console.log(`libraries ${libraries.length}, parts ${libraries.reduce((n, l) => n + l.parts.length, 0)}`);
