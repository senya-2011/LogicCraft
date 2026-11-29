// Меняет номер версии сразу во всех файлах и добавляет раздел в CHANGELOG.md.
//   npm run bump 0.2.0
// Файлы: package.json, package-lock.json, src-tauri/tauri.conf.json, src-tauri/Cargo.toml, src-tauri/Cargo.lock
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v ?? '')) {
  console.error('Использование: npm run bump X.Y.Z   (например 0.2.0)');
  process.exit(2);
}

function patch(file, fn) {
  if (!existsSync(file)) return;
  const before = readFileSync(file, 'utf8');
  const after = fn(before);
  if (after !== before) writeFileSync(file, after);
  console.log(`${after !== before ? 'обновлён' : 'без изменений'}: ${file}`);
}

patch('package.json', (s) => s.replace(/("version":\s*")[^"]+(")/, `$1${v}$2`));
patch('package-lock.json', (s) => {
  const j = JSON.parse(s);
  j.version = v;
  if (j.packages?.['']) j.packages[''].version = v;
  return JSON.stringify(j, null, 2) + '\n';
});
patch('src-tauri/tauri.conf.json', (s) => s.replace(/("version":\s*")[^"]+(")/, `$1${v}$2`));
patch('src-tauri/Cargo.toml', (s) => s.replace(/^(version\s*=\s*")[^"]+(")/m, `$1${v}$2`));
patch('src-tauri/Cargo.lock', (s) => s.replace(/(name = "logiccraft"\nversion = ")[^"]+(")/, `$1${v}$2`));
patch('CHANGELOG.md', (s) => {
  if (s.includes(`\n## ${v}\n`)) return s;
  const unreleased = /## Unreleased\s*\n([\s\S]*?)(?=\n## |$)/;
  const m = unreleased.exec(s);
  if (m) {
    const body = m[1].trim();
    return s.replace(
      unreleased,
      `## Unreleased\n\n- (describe the changes)\n\n## ${v}\n\n${body}`,
    );
  }
  return s.replace('# Changelog\n\n', `# Changelog\n\n## ${v}\n\n- (describe the changes)\n\n`);
});

console.log(`\nVersion ${v}. Fill in the "## ${v}" section of CHANGELOG.md and commit.`);
