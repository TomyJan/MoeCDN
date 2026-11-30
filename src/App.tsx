import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import {
  ArrowUp,
  ChevronRight,
  CodeXml,
  House,
  Monitor,
  Moon,
  NotebookPen,
  Search,
  SearchX,
  Sun,
} from 'lucide-react';
import type { DirectoryManifest, Entry, Language, Theme } from './lib/types.ts';
import {
  formatSize,
  readDirectoryPath,
  resourceUrl,
  selectEntries,
} from './lib/catalog.ts';
import { loadFileHashes } from './lib/hashIndex.ts';
import { loadDirectoryManifest } from './lib/catalogLoader.ts';
import { translator } from './lib/i18n.ts';
import {
  Button,
  CopyButton,
  FileIcon,
  IconThemeContext,
  Menu,
} from './components/ui.tsx';
import { DirectoryTree } from './components/DirectoryTree.tsx';
import { DirectorySidebar } from './components/DirectorySidebar.tsx';
import type { CopyTarget } from './components/AdvancedCopy.tsx';
import { SortMenu } from './components/SortMenu.tsx';
import { DirectoryReadme } from './components/DirectoryReadme.tsx';
import { useCompactNavigation } from './lib/useCompactNavigation.ts';
import { useDirectoryHistory } from './lib/useDirectoryHistory.ts';
import { legalPageKind } from './lib/legal.ts';
import { useConsent } from './lib/consent.tsx';
import { ConsentNotice } from './components/ConsentNotice.tsx';
import { PageFooter } from './components/PageFooter.tsx';

const HistoryPage = lazy(() =>
  import('./components/HistoryPage.tsx').then(({ HistoryPage }) => ({
    default: HistoryPage,
  })),
);
const LegalPage = lazy(() =>
  import('./components/LegalPage.tsx').then(({ LegalPage }) => ({
    default: LegalPage,
  })),
);
const Preview = lazy(() =>
  import('./components/Preview.tsx').then(({ Preview }) => ({
    default: Preview,
  })),
);
const AdvancedCopy = lazy(() =>
  import('./components/AdvancedCopy.tsx').then(({ AdvancedCopy }) => ({
    default: AdvancedCopy,
  })),
);
const SearchDialog = lazy(() =>
  import('./components/SearchDialog.tsx').then(({ SearchDialog }) => ({
    default: SearchDialog,
  })),
);
function preferences(): { lang?: Language; theme?: Theme } {
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem('moecdn.preferences') || '{}',
    );
    return saved && typeof saved === 'object' && !Array.isArray(saved)
      ? (saved as { lang?: Language; theme?: Theme })
      : {};
  } catch {
    return {};
  }
}
export function App() {
  const { accepted } = useConsent();
  const header = useRef<HTMLElement>(null);
  const compactLinks = useCompactNavigation(header);
  const [catalog, setCatalog] = useState<DirectoryManifest | null>(null),
    [error, setError] = useState(false),
    [attempt, setAttempt] = useState(0),
    [notFound, setNotFound] = useState(false);
  const [lang, setLang] = useState<Language>(() =>
    preferences().lang === 'en' ? 'en' : 'zh-CN',
  );
  const [theme, setTheme] = useState<Theme>(() => {
    const value = preferences().theme;
    return value === 'light' || value === 'dark' ? value : 'system';
  });
  const [systemDark, setSystemDark] = useState(
    () => matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const {
    path,
    setPath,
    sort,
    setSort,
    limit,
    setLimit,
    navigate: navigateHistory,
  } = useDirectoryHistory(
    (() => {
      const route = readDirectoryPath(location.pathname);
      const normalizedRoute =
        route === null || route === ''
          ? route
          : route.endsWith('/')
            ? route
            : route + '/';
      const special =
        normalizedRoute === 'history/' ||
        legalPageKind(normalizedRoute) !== null;
      return Boolean(
        catalog && catalog.path === (special ? '' : normalizedRoute || ''),
      );
    })(),
  );
  const [expandedDirectories, setExpandedDirectories] = useState(
    new Set<string>(),
  );
  const [searchOpen, setSearchOpen] = useState(false),
    [searchLoaded, setSearchLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [preview, setPreview] = useState<Entry | null>(null),
    [copy, setCopy] = useState<CopyTarget | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false),
    [backTop, setBackTop] = useState(false);
  const serial = useRef(0),
    sentinel = useRef<HTMLDivElement>(null),
    main = useRef<HTMLElement>(null),
    navTrigger = useRef<HTMLButtonElement>(null),
    searchTrigger = useRef<HTMLButtonElement>(null),
    previewTrigger = useRef<HTMLButtonElement | null>(null),
    restoreSortFocus = useRef(false),
    direction = useRef(1);
  const t = translator(lang);
  useEffect(() => {
    if (!accepted) {
      setPreview(null);
      setPreviewOpen(false);
      setCopy(null);
    }
  }, [accepted]);
  const scheme = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const change = () => setSystemDark(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    document.documentElement.style.colorScheme = scheme;
    document.documentElement.lang = lang;
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute('content', translator(lang)('siteDescription'));
    try {
      localStorage.setItem(
        'moecdn.preferences',
        JSON.stringify({ lang, theme }),
      );
    } catch {
      /* 存储被禁用时仍可使用。 */
    }
  }, [lang, theme, scheme]);
  useEffect(() => {
    const pop = () => {
      const active = document.activeElement;
      restoreSortFocus.current = Boolean(
        restoreSortFocus.current ||
        (active instanceof HTMLElement &&
          (active.matches('.sort-trigger') ||
            active.closest('.sort-menu, .sort-submenu'))),
      );
      direction.current = -1;
      setSearchOpen(false);
      setPreview(null);
      setCopy(null);
      setMobileNav(false);
    };
    addEventListener('popstate', pop);
    return () => {
      removeEventListener('popstate', pop);
    };
  }, []);
  useEffect(() => {
    if (!copy?.closing) return;
    const timeout = setTimeout(
      () => setCopy((value) => (value?.serial === copy.serial ? null : value)),
      150,
    );
    return () => clearTimeout(timeout);
  }, [copy]);
  useEffect(() => {
    if (!preview || previewOpen) return;
    const timeout = setTimeout(() => setPreview(null), 150);
    return () => clearTimeout(timeout);
  }, [preview, previewOpen]);
  useEffect(() => {
    const element = header.current;
    if (!element) return;
    const position = () =>
      Math.max(
        0,
        Math.min(scrollY, document.documentElement.scrollHeight - innerHeight),
      );
    let previous = position();
    let offset = 0;
    let frame = 0;
    element.style.setProperty('--nav-offset', '0px');
    const update = () => {
      frame = 0;
      const y = position();
      const delta = y - previous;
      previous = y;
      if (delta !== 0 || y <= 80) setBackTop(y > 80 && delta < 0);
      offset =
        preview || mobileNav || searchOpen
          ? 0
          : Math.min(
              element.offsetHeight,
              y / 2,
              Math.max(0, offset + delta / 2),
            );
      element.style.setProperty('--nav-offset', `${offset}px`);
    };
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    addEventListener('scroll', scroll, { passive: true });
    return () => {
      removeEventListener('scroll', scroll);
      cancelAnimationFrame(frame);
    };
  }, [preview, mobileNav, searchOpen]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        (event.key === '/' ||
          ((event.ctrlKey || event.metaKey) &&
            event.key.toLowerCase() === 'k')) &&
        !preview &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(
          (event.target as HTMLElement).tagName,
        ) &&
        !(event.target as HTMLElement).isContentEditable
      ) {
        event.preventDefault();
        setSearchLoaded(true);
        setSearchOpen(true);
        setCopy(null);
        setMobileNav(false);
      }
      if (event.key === 'Escape') setMobileNav(false);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [preview]);
  const normalized =
    path === '' ? '' : path && (path.endsWith('/') ? path : path + '/');
  useEffect(() => {
    setExpandedDirectories((previous) => {
      const next = new Set(previous);
      let current = '';
      for (const segment of (normalized || '').split('/').filter(Boolean)) {
        current += segment + '/';
        next.add(current);
      }
      return next;
    });
  }, [normalized]);
  const isHistory = normalized === 'history/';
  const legalKind = legalPageKind(normalized);
  const manifestPath = isHistory || legalKind ? '' : normalized || '';
  const currentCatalog = catalog?.path === manifestPath ? catalog : null;
  const navigationCatalog =
    currentCatalog || (notFound && catalog?.path === '' ? catalog : null);
  const entries = currentCatalog?.entries;
  useEffect(() => {
    if (!currentCatalog || !restoreSortFocus.current) return;
    const frame = requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>('.sort-trigger')?.focus({
        preventScroll: true,
      });
      restoreSortFocus.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [currentCatalog, path]);
  useEffect(() => {
    const abort = new AbortController();
    setError(false);
    setNotFound(false);
    void loadDirectoryManifest(manifestPath, abort.signal)
      .then((data) => {
        if (data.path !== manifestPath || !Array.isArray(data.entries))
          throw new Error('Invalid directory manifest');
        setCatalog(data);
        setError(false);
      })
      .catch((reason: unknown) => {
        if (abort.signal.aborted) return;
        if (reason instanceof Error && reason.message === 'HTTP 404') {
          setNotFound(true);
          setError(false);
          void loadDirectoryManifest('', abort.signal)
            .then((root) => {
              if (!abort.signal.aborted) setCatalog(root);
            })
            .catch(() => {
              if (!abort.signal.aborted) setCatalog(null);
            });
        } else setError(true);
      });
    return () => abort.abort();
  }, [attempt, manifestPath]);
  const readme = currentCatalog?.readmes?.[0];
  const exists =
    normalized !== null &&
    (normalized === '' ||
      isHistory ||
      legalKind !== null ||
      currentCatalog !== null);
  useEffect(() => {
    if (exists && path !== normalized && normalized !== null) {
      history.replaceState(history.state, '', resourceUrl(normalized));
      setPath(normalized);
    }
  }, [exists, normalized, path]);
  const visible = useMemo(
    () => selectEntries(entries || [], normalized || '', '', 'current', sort),
    [entries, normalized, sort],
  );
  useEffect(() => {
    setLoadingMore(false);
  }, [path, sort]);
  useEffect(() => {
    if (!main.current || matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    const animation = main.current.animate(
      [
        { opacity: 0.25, transform: `translateX(${direction.current * 20}px)` },
        { opacity: 1, transform: 'translateX(0)' },
      ],
      { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
    return () => animation.cancel();
  }, [path]);
  useEffect(() => {
    if (!sentinel.current || limit >= visible.length) return;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(
      (list) => {
        if (!list.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setLoadingMore(true);
        timeout = setTimeout(() => {
          setLimit((value) => value + 100);
          setLoadingMore(false);
        }, 160);
      },
      { rootMargin: '280px' },
    );
    observer.observe(sentinel.current);
    return () => {
      observer.disconnect();
      clearTimeout(timeout);
    };
  }, [visible.length, limit, path, sort]);
  function navigate(next: string) {
    restoreSortFocus.current = false;
    if (next !== normalized) {
      direction.current = next.startsWith(normalized || '') ? 1 : -1;
      navigateHistory(next);
    }
    setSearchOpen(false);
    setPreview(null);
    setCopy(null);
    setMobileNav(false);
  }
  function advanced(file: Entry, event: MouseEvent<HTMLButtonElement>) {
    if (!accepted) return;
    if (copy?.file.path === file.path && !copy.closing) {
      setCopy({ ...copy, closing: true });
      return;
    }
    const anchor = event.currentTarget;
    const requestSerial = ++serial.current;
    setCopy({
      file,
      anchor,
      serial: requestSerial,
      loadingHashes: !file.hashes,
    });
    if (file.hashes) return;
    void loadFileHashes(file.path)
      .then((hashes) => {
        setCopy((current) =>
          current?.serial === requestSerial
            ? { ...current, file: { ...file, hashes }, loadingHashes: false }
            : current,
        );
      })
      .catch(() => {
        setCopy((current) =>
          current?.serial === requestSerial
            ? { ...current, loadingHashes: false, hashError: true }
            : current,
        );
      });
  }
  const folderCount = visible.filter((f) => f.dir).length,
    fileCount = visible.length - folderCount;
  const stats = [
    folderCount ? `${folderCount} ${t('folders')}` : '',
    fileCount ? `${fileCount} ${t('files')}` : '',
    fileCount ? formatSize(visible.reduce((n, f) => n + (f.size || 0), 0)) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const segments = (normalized || '').split('/').filter(Boolean);
  const popup =
    accepted && copy ? (
      <Suspense fallback={null}>
        <AdvancedCopy
          key={copy.serial}
          target={copy}
          close={() =>
            setCopy((value) => (value ? { ...value, closing: true } : null))
          }
          t={t}
        />
      </Suspense>
    ) : null;
  const popupInPreview = Boolean(copy?.anchor.closest('#preview-dialog'));
  const popupInSearch = Boolean(copy?.anchor.closest('#search-dialog'));
  const themeIcon =
    theme === 'system' ? <Monitor /> : theme === 'dark' ? <Moon /> : <Sun />;
  return (
    <IconThemeContext.Provider value={scheme}>
      <div id="app">
        <header
          ref={header}
          data-compact-links={compactLinks}
          className="topbar"
        >
          <div className="top-leading">
            <Button
              ref={navTrigger}
              id="nav-toggle"
              className="mobile-only"
              aria-label={t('directoryNav')}
              aria-expanded={mobileNav}
              aria-controls={catalog ? 'sidebar' : undefined}
              onClick={() => setMobileNav(!mobileNav)}
            >
              <span className="hamburger" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </Button>
            <a
              className="brand"
              href="/"
              aria-label="MoeCDN"
              onClick={(event) => {
                if (
                  event.button !== 0 ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                )
                  return;
                event.preventDefault();
                navigate('');
              }}
            >
              <img className="brand-icon" src="/favicon.ico" alt="" />
              <span>MoeCDN</span>
              <span className="domain">cdn.amoe.cc</span>
            </a>
          </div>
          <div className="top-actions">
            <a
              className="nav-link"
              href="https://vov.moe"
              aria-label={t('home')}
              title={t('home')}
              target="_blank"
              rel="noopener"
            >
              <House />
              <span>{t('home')}</span>
            </a>
            <a
              className="nav-link"
              href="https://blog.tomys.top"
              aria-label={t('blog')}
              title={t('blog')}
              target="_blank"
              rel="noopener"
            >
              <NotebookPen />
              <span>{t('blog')}</span>
            </a>
            <Menu
              label={t('language')}
              value={lang}
              onChange={(value) => setLang(value as Language)}
              options={[
                { value: 'zh-CN', label: '简体中文', icon: <span>中</span> },
                { value: 'en', label: 'English', icon: <span>EN</span> },
              ]}
            >
              <span className="language-glyph">
                {lang === 'zh-CN' ? '中' : 'EN'}
              </span>
            </Menu>
            <Menu
              label={t('appearance')}
              value={theme}
              onChange={(value) => setTheme(value as Theme)}
              options={[
                { value: 'system', label: t('system'), icon: <Monitor /> },
                { value: 'light', label: t('light'), icon: <Sun /> },
                { value: 'dark', label: t('dark'), icon: <Moon /> },
              ]}
            >
              {themeIcon}
            </Menu>
          </div>
        </header>
        {!currentCatalog && !legalKind && !notFound && normalized !== null ? (
          <main className="app-state">
            <Search />
            <p>{error ? t('loadFailed') : t('loading')}</p>
            {error && (
              <Button
                variant="secondary"
                onClick={() => {
                  setError(false);
                  setAttempt((value) => value + 1);
                }}
              >
                {t('retry')}
              </Button>
            )}
          </main>
        ) : (
          <>
            <div
              className={
                'layout' + (!navigationCatalog ? ' layout-without-sidebar' : '')
              }
            >
              {navigationCatalog && (
                <DirectorySidebar
                  open={mobileNav}
                  onOpenChange={setMobileNav}
                  restoreFocus={() => {
                    if (!searchOpen)
                      navTrigger.current?.focus({ preventScroll: true });
                  }}
                  t={t}
                >
                  <DirectoryTree
                    path={normalized || ''}
                    navigate={navigate}
                    expanded={expandedDirectories}
                    setExpanded={setExpandedDirectories}
                    t={t}
                  />
                </DirectorySidebar>
              )}
              <main
                ref={main}
                className={
                  isHistory
                    ? 'history-main'
                    : legalKind
                      ? 'legal-main'
                      : undefined
                }
              >
                <nav
                  id="breadcrumbs"
                  className="breadcrumbs"
                  aria-label={t('directories')}
                >
                  <button aria-label={t('root')} onClick={() => navigate('')}>
                    <House />
                  </button>
                  {segments.map((part, index) => (
                    <span className="breadcrumb-part" key={index}>
                      <ChevronRight />
                      <button
                        onClick={() =>
                          navigate(segments.slice(0, index + 1).join('/') + '/')
                        }
                        aria-current={
                          index === segments.length - 1 ? 'page' : undefined
                        }
                      >
                        {isHistory
                          ? t('history')
                          : legalKind
                            ? t(legalKind)
                            : part}
                      </button>
                    </span>
                  ))}
                </nav>
                {!exists ? (
                  <div id="empty" className="empty-state">
                    <SearchX />
                    <h1>{t('notFound')}</h1>
                    <Button variant="secondary" onClick={() => navigate('')}>
                      {t('backRoot')}
                    </Button>
                  </div>
                ) : isHistory ? (
                  <Suspense
                    fallback={
                      <div className="app-state" role="status">
                        {t('loading')}
                      </div>
                    }
                  >
                    <HistoryPage t={t} />
                  </Suspense>
                ) : legalKind ? (
                  <Suspense
                    fallback={
                      <div className="app-state" role="status">
                        {t('loading')}
                      </div>
                    }
                  >
                    <LegalPage
                      kind={legalKind}
                      lang={lang}
                      navigate={navigate}
                      t={t}
                    />
                  </Suspense>
                ) : (
                  <>
                    <div className="heading">
                      <div className="heading-main">
                        {normalized && (
                          <FileIcon
                            file={{
                              name: '',
                              path: normalized,
                              parent: '',
                              dir: true,
                              size: null,
                              modifiedAt: '',
                            }}
                          />
                        )}
                        <div>
                          <h1 id="title">{segments.at(-1) || t('allFiles')}</h1>
                        </div>
                      </div>
                      <Button
                        ref={searchTrigger}
                        id="open-search"
                        aria-label={t('searchTitle')}
                        title={t('searchTitle')}
                        onClick={() => {
                          setCopy(null);
                          setSearchLoaded(true);
                          setSearchOpen(true);
                        }}
                      >
                        <Search />
                      </Button>
                    </div>
                    <div className="list-toolbar">
                      <div id="result-count" aria-live="polite" hidden={!stats}>
                        {stats}
                      </div>
                      <SortMenu
                        value={sort}
                        onChange={(value) => {
                          restoreSortFocus.current = true;
                          setSort(value);
                        }}
                        t={t}
                      />
                    </div>
                    <table className="file-table">
                      <thead>
                        <tr>
                          <th scope="col">{t('name')}</th>
                          <th scope="col" className="size-column">
                            {t('size')}
                          </th>
                          <th scope="col" className="date-column">
                            {t('time')}
                          </th>
                          <th scope="col" className="action-column">
                            {t('actions')}
                          </th>
                        </tr>
                      </thead>
                      <tbody id="rows">
                        {visible.slice(0, limit).map((file) => (
                          <tr key={file.path}>
                            <td>
                              <button
                                className="file-name"
                                data-file={file.path}
                                disabled={!file.dir && !accepted}
                                title={
                                  !file.dir && !accepted
                                    ? t('acceptRequired')
                                    : undefined
                                }
                                aria-label={`${file.dir ? t('openFolder') : t('previewFile')} ${file.name}`}
                                onClick={(event) => {
                                  if (file.dir) navigate(file.path);
                                  else if (accepted) {
                                    previewTrigger.current =
                                      event.currentTarget;
                                    setCopy(null);
                                    setPreview(file);
                                    setPreviewOpen(true);
                                  }
                                }}
                              >
                                <FileIcon file={file} />
                                <span className="file-label">
                                  <span>{file.name}</span>
                                </span>
                              </button>
                            </td>
                            <td className="size-column">
                              {formatSize(file.size)}
                            </td>
                            <td className="date-column">
                              {file.modifiedAt.slice(0, 10) || '—'}
                            </td>
                            <td className="action-column">
                              <div className="row-actions">
                                <CopyButton
                                  t={t}
                                  label={
                                    file.dir
                                      ? t('copyDirectory')
                                      : t('copyLink')
                                  }
                                  value={
                                    new URL(
                                      resourceUrl(file.path),
                                      location.origin,
                                    ).href
                                  }
                                />
                                {!file.dir && (
                                  <Button
                                    data-advanced={file.path}
                                    disabled={!accepted}
                                    aria-label={t('advanced')}
                                    title={
                                      accepted
                                        ? t('advanced')
                                        : t('acceptRequired')
                                    }
                                    onClick={(event) => advanced(file, event)}
                                  >
                                    <CodeXml />
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!visible.length && (
                      <div id="empty" className="empty-state">
                        <SearchX />
                        <h2>{t('empty')}</h2>
                      </div>
                    )}
                    <div className="list-footer">
                      <span
                        id="load-status"
                        role="status"
                        hidden={!loadingMore}
                      >
                        {t('loading')}
                      </span>
                    </div>
                    <div id="load-sentinel" ref={sentinel} aria-hidden="true" />
                    {readme && (
                      <DirectoryReadme
                        key={readme.path}
                        file={readme}
                        navigate={navigate}
                        t={t}
                      />
                    )}
                  </>
                )}
              </main>
            </div>
            {navigationCatalog && searchLoaded && (
              <Suspense fallback={null}>
                <SearchDialog
                  key={normalized}
                  open={searchOpen}
                  onOpenChange={(open) => {
                    setSearchOpen(open);
                    if (!open) setCopy(null);
                  }}
                  trigger={searchTrigger}
                  fallbackTrigger={navTrigger}
                  searchIndexUrl={navigationCatalog.searchIndexUrl}
                  path={isHistory || legalKind ? '' : normalized || ''}
                  navigate={navigate}
                  preview={(file, anchor) => {
                    if (!accepted) return;
                    previewTrigger.current = anchor;
                    setCopy(null);
                    setPreview(file);
                    setPreviewOpen(true);
                  }}
                  advanced={advanced}
                  t={t}
                >
                  {popupInSearch && popup}
                </SearchDialog>
              </Suspense>
            )}
          </>
        )}
        <PageFooter
          revision={currentCatalog?.revision}
          path={normalized}
          navigate={navigate}
          t={t}
        />
        <ConsentNotice navigate={navigate} t={t} />
        {accepted && preview && (
          <Suspense fallback={null}>
            <Preview
              key={preview.path}
              file={preview}
              open={previewOpen}
              t={t}
              lang={lang}
              theme={scheme}
              restoreFocus={() => {
                if (previewTrigger.current?.isConnected)
                  previewTrigger.current.focus();
                else searchTrigger.current?.focus();
              }}
              close={() => {
                setPreviewOpen(false);
                setCopy(null);
              }}
              advanced={advanced}
            >
              {popupInPreview && popup}
            </Preview>
          </Suspense>
        )}
        {!popupInPreview && !popupInSearch && popup}
        <Button
          id="back-to-top"
          className={'back-to-top' + (backTop ? ' visible' : '')}
          aria-label={t('backTop')}
          inert={!backTop}
          onClick={() =>
            window.scrollTo({
              top: 0,
              behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                ? 'instant'
                : 'smooth',
            })
          }
        >
          <ArrowUp />
        </Button>
        <span className="sr-only" aria-live="polite">
          {catalog ? '' : t('loading')}
        </span>
      </div>
    </IconThemeContext.Provider>
  );
}
