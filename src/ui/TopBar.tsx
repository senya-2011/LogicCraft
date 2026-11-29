import { useEffect, useRef, useState } from 'react';
import { REPO_URL, fetchLatestAssets, isNewerVersion, isTauri, openRepoUrl, type ReleaseAsset } from '../platform';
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

const GITHUB_MARK = (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="currentColor">
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.5 7.5 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
  </svg>
);

/**
 * Top-right corner of the menu bar: "update available" notice (app and web), a GitHub button
 * (the repository) and, in the browser version, a Download menu with the installers.
 */
export function TopBar() {
  useLang();
  const [rel, setRel] = useState<{ tag: string; page: string; assets: ReleaseAsset[] } | null>(null);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const os = detectOs();
  useEffect(() => {
    let live = true;
    void fetchLatestAssets().then((r) => live && setRel(r));
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  const go = (url: string) => (e: React.MouseEvent) => {
    if (isTauri) { e.preventDefault(); void openRepoUrl(url); }
  };
  const latestUrl = `${REPO_URL}/releases/latest`;
  const newer = !!rel && isNewerVersion(rel.tag, __APP_VERSION__);
  const a = rel?.assets ?? [];
  const items: { key: Os; label: string; href: string }[] = [
    { key: 'mac', label: 'macOS (Apple Silicon)', href: find(a, /\.dmg$/i, /x64|x86_64|intel/i)?.url ?? latestUrl },
    { key: 'mac', label: 'macOS (Intel)', href: find(a, /(x64|x86_64|intel).*\.dmg$/i)?.url ?? latestUrl },
    { key: 'win', label: 'Windows', href: (find(a, /setup\.exe$/i) ?? find(a, /\.exe$/i) ?? find(a, /\.msi$/i))?.url ?? latestUrl },
    { key: 'linux', label: 'Linux (.AppImage)', href: find(a, /\.AppImage$/i)?.url ?? latestUrl },
    { key: 'linux', label: 'Linux (.deb)', href: find(a, /\.deb$/i)?.url ?? latestUrl },
  ];
  const mine = items.find((i) => i.key === os);
  const osName = os === 'mac' ? 'macOS' : os === 'win' ? 'Windows' : os === 'linux' ? 'Linux' : '';

  return (
    <div className="topright" ref={boxRef}>
      {newer && rel && (
        <a className="top-update" href={latestUrl} target="_blank" rel="noopener noreferrer" onClick={go(latestUrl)} title={`${t('Current version')} ${__APP_VERSION__}`}>
          ⬆ {t('Update available')}: {rel.tag}
        </a>
      )}
      <a className="top-btn" href={REPO_URL} target="_blank" rel="noopener noreferrer" onClick={go(REPO_URL)} title={REPO_URL}>
        {GITHUB_MARK}
        <span>GitHub</span>
      </a>
      {!isTauri && (
        <div className="top-drop">
          <div className="top-split">
            <a className="top-btn primary" href={mine?.href ?? latestUrl} target="_blank" rel="noopener noreferrer" title={mine ? `${mine.label}${rel ? ` · ${rel.tag}` : ''}` : t('All releases')}>
              ⤓ {osName ? `${t('Download for')} ${osName}` : t('Download')}
            </a>
            <button type="button" className="top-btn primary caret" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={t('Other platforms')}>
              ▾
            </button>
          </div>
          {open && (
            <div className="top-menu">
              {items.map((i) => (
                <a key={i.label} href={i.href} target="_blank" rel="noopener noreferrer" className={i === mine ? 'rec' : undefined} onClick={() => setOpen(false)}>{i === mine ? '★ ' : ''}{i.label}</a>
              ))}
              <hr />
              <a href={rel?.page ?? latestUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>{t('All releases')}</a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
