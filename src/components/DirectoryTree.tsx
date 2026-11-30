import { Collapsible } from 'radix-ui';
import { ChevronRight, Files, ListTree } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import type { Entry } from '../lib/types.ts';
import type { Translate } from '../lib/i18n.ts';
import { loadDirectoryManifest } from '../lib/catalogLoader.ts';
import { Button, FileIcon } from './ui.tsx';

type LoadChildren = (path: string) => Promise<void>;
type RenderBranch = (parent: string, depth: number) => React.ReactNode;

function TreeNode({
  file,
  depth,
  path,
  navigate,
  expanded,
  setExpanded,
  childrenByParent,
  loading,
  failed,
  loadChildren,
  renderBranch,
  t,
}: {
  file: Entry;
  depth: number;
  path: string;
  navigate: (path: string) => void;
  expanded: Set<string>;
  setExpanded: Dispatch<SetStateAction<Set<string>>>;
  childrenByParent: Map<string, Entry[]>;
  loading: Set<string>;
  failed: Set<string>;
  loadChildren: LoadChildren;
  renderBranch: RenderBranch;
  t: Translate;
}) {
  const open = expanded.has(file.path);
  const children = childrenByParent.get(file.path);
  useEffect(() => {
    if (open && !children && !failed.has(file.path))
      void loadChildren(file.path);
  }, [open, children, failed, file.path, loadChildren]);

  return (
    <Collapsible.Root
      open={open}
      onOpenChange={(value) => {
        if (value) void loadChildren(file.path);
        setExpanded((previous) => {
          const next = new Set(previous);
          if (value) next.add(file.path);
          else next.delete(file.path);
          return next;
        });
      }}
    >
      <div
        className="tree-item"
        aria-current={file.path === path ? 'page' : undefined}
        style={{ '--depth': depth } as React.CSSProperties}
      >
        <Collapsible.Trigger asChild>
          <button
            className="tree-disclose"
            aria-label={`${open ? t('collapse') : t('expand')} ${file.name}`}
            disabled={children?.length === 0}
          >
            <ChevronRight />
          </button>
        </Collapsible.Trigger>
        <button className="tree-name" onClick={() => navigate(file.path)}>
          <FileIcon file={file} />
          <span>{file.name}</span>
        </button>
      </div>
      <Collapsible.Content className="tree-children radix-tree">
        {loading.has(file.path) && <span role="status">{t('loading')}</span>}
        {failed.has(file.path) && (
          <Button variant="text" onClick={() => void loadChildren(file.path)}>
            {t('retry')}
          </Button>
        )}
        {children && renderBranch(file.path, depth + 1)}
      </Collapsible.Content>
    </Collapsible.Root>
  );
}

export function DirectoryTree({
  path,
  navigate,
  expanded,
  setExpanded,
  t,
}: {
  path: string;
  navigate: (p: string) => void;
  expanded: Set<string>;
  setExpanded: Dispatch<SetStateAction<Set<string>>>;
  t: Translate;
}) {
  const [childrenByParent, setChildrenByParent] = useState(
    () => new Map<string, Entry[]>(),
  );
  const [loading, setLoading] = useState(() => new Set<string>());
  const [failed, setFailed] = useState(() => new Set<string>());
  const childrenRef = useRef(childrenByParent);
  const pending = useRef(new Set<string>());

  const loadChildren = useCallback<LoadChildren>(async (parent) => {
    if (childrenRef.current.has(parent) || pending.current.has(parent)) return;
    pending.current.add(parent);
    setLoading((current) => new Set(current).add(parent));
    setFailed((current) => {
      const next = new Set(current);
      next.delete(parent);
      return next;
    });
    try {
      const manifest = await loadDirectoryManifest(parent);
      const children = manifest.entries.filter((entry) => entry.dir);
      const next = new Map(childrenRef.current).set(parent, children);
      childrenRef.current = next;
      setChildrenByParent(next);
    } catch {
      setFailed((current) => new Set(current).add(parent));
    } finally {
      pending.current.delete(parent);
      setLoading((current) => {
        const next = new Set(current);
        next.delete(parent);
        return next;
      });
    }
  }, []);

  useEffect(() => {
    void loadChildren('');
  }, [loadChildren]);

  function branch(parent: string, depth: number) {
    return childrenByParent
      .get(parent)
      ?.map((file) => (
        <TreeNode
          key={file.path}
          file={file}
          depth={depth}
          path={path}
          navigate={navigate}
          expanded={expanded}
          setExpanded={setExpanded}
          childrenByParent={childrenByParent}
          loading={loading}
          failed={failed}
          loadChildren={loadChildren}
          renderBranch={branch}
          t={t}
        />
      ));
  }

  return (
    <>
      <div className="sidebar-heading">
        <span>{t('directories')}</span>
        <Button
          id="collapse-tree"
          aria-label={t('collapseAll')}
          title={t('collapseAll')}
          onClick={() => setExpanded(new Set())}
        >
          <ListTree />
        </Button>
      </div>
      <nav id="tree" aria-label={t('directories')}>
        <div
          className="tree-item"
          aria-current={path === '' ? 'page' : undefined}
        >
          <span className="tree-disclose" aria-hidden="true" />
          <button className="tree-name" onClick={() => navigate('')}>
            <Files />
            <span>{t('allFiles')}</span>
          </button>
        </div>
        {loading.has('') && <span role="status">{t('loading')}</span>}
        {failed.has('') && (
          <Button variant="text" onClick={() => void loadChildren('')}>
            {t('retry')}
          </Button>
        )}
        {branch('', 0)}
      </nav>
    </>
  );
}
