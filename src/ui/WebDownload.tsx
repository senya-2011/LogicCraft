import { useEffect, useState } from 'react';
import { REPO_URL, fetchLatestAssets, type ReleaseAsset } from '../platform';
import { t, useLang } from '../i18n';

type Os = 'mac' | 'win' | 'linux' | 'other';

function detectOs(): Os {
  const ua = navigator.userAgent;
  if (/Mac/i.test(ua) && !/iPhone|iPad|iPod/i.test(ua)) return 'mac';
  if (/Windows/i.test(ua)) return 'win';
  if (/Linux|X11/i.test(ua) && !/Android/i.test(ua)) return 'linux';
  return 'other';
}

const find = (assets: ReleaseAsset[], re: RegExp, not?: RegExp) => assets.find((a) => re.test(a.name) && !(not && not.test(a.name)));

/** "Download for macOS / Windows / Linux" links, shown in the browser version only. */
export function WebDownload() {
  useLang();
  const [rel, setRel] = useState<{ tag: string; page: string; assets: ReleaseAsset[] } | null>(null);
  const os = detectOs();
  useEffect(() => {
    let live = true;
    void fetchLatestAssets().then((r) => live && setRel(r));
    return () => { live = false; };
  }, []);
  const fallback = `${REPO_URL}/releases/latest`;
  const a = rel?.assets ?? [];
  const items: { key: Os; label: string; href: string }[] = [
    { key: 'mac', label: 'macOS (Apple Silicon)', href: find(a, /\.dmg$/i, /x64|x86_64|intel/i)?.url ?? fallback },
    { key: 'mac', label: 'macOS (Intel)', href: find(a, /(x64|x86_64|intel).*\.dmg$/i)?.url ?? fallback },
    { key: 'win', label: 'Windows', href: (find(a, /setup\.exe$/i) ?? find(a, /\.exe$/i) ?? find(a, /\.msi$/i))?.url ?? fallback },
    { key: 'linux', label: 'Linux (.AppImage)', href: find(a, /\.AppImage$/i)?.url ?? fallback },
    { key: 'linux', label: '.deb', href: find(a, /\.deb$/i)?.url ?? fallback },
  ];
  return (
    <div className="web-download" title={rel ? `${t('Latest release')}: ${rel.tag}` : t('Latest release')}>
      <span className="wd-label">{t('Download app')}:</span>
      {items.map((i) => (
        <a key={i.label} href={i.href} target="_blank" rel="noopener noreferrer" className={i.key === os ? 'wd-link mine' : 'wd-link'}>
          {i.label}
        </a>
      ))}
      <a href={rel?.page ?? fallback} target="_blank" rel="noopener noreferrer" className="wd-link">GitHub{rel ? ` ${rel.tag}` : ''}</a>
    </div>
  );
}
