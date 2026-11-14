import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { planMoves } from '@song-sleeve/core';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useBackLayer } from '../app/back';
import { useT } from '../app/i18n';
import { useToasts } from '../app/toasts';
import { Icon } from './Icon';

export interface RowHandle {
  grip: ReactNode;
  setNodeRef: (el: HTMLElement | null) => void;
  style: CSSProperties;
  dragging: boolean;
  /** Move to top / bottom for long lists (R-ORG-6). */
  moveToTop?: () => void;
  moveToBottom?: () => void;
}

type MoveFn<T> = (item: T, afterId: string | null, beforeId: string | null) => Promise<boolean>;

/**
 * An ordered list with manual ordering (R-ORG-6). Reordering is a mode (useReorder):
 * the handles appear, drops and ↑ ↓ on a focused handle only change a draft, and
 * Save sends it (§7.6, R-MUT-2: nothing shows as saved before the server accepts
 * it). Outside the mode, Move to top / bottom apply at once, with the dropped order
 * shown only until the server answers. Long lists render incrementally.
 */
export function ReorderableList<T>({
  items,
  getId,
  getName,
  renderRow,
  onMove,
  draft = null,
  onDraftChange,
  canMove = true,
  label,
  className = 'song-list',
  pageSize = 150,
  revealId,
  grid,
  lead,
}: {
  items: T[];
  getId: (t: T) => string;
  getName: (t: T) => string;
  renderRow: (item: T, handle: RowHandle) => ReactNode;
  onMove: MoveFn<T>;
  /** The order being edited in Reorder mode (useReorder), or null. */
  draft?: string[] | null;
  onDraftChange?: (next: string[]) => void;
  /** Move to top / bottom outside the mode (off while the list is filtered). */
  canMove?: boolean;
  label: string;
  className?: string;
  pageSize?: number;
  /** Renders at least up to this item, so it can be scrolled to. */
  revealId?: string | null;
  /** The items are laid out in a grid (className sets its columns): drags move in two dimensions. */
  grid?: boolean;
  /** A fixed first entry that is not an item (an "Add" row or card); hidden while reordering. */
  lead?: ReactNode;
}) {
  const [preview, setPreview] = useState<string[] | null>(null);
  const [limit, setLimit] = useState(pageSize);
  useEffect(() => {
    if (!revealId) return;
    const i = items.findIndex((x) => getId(x) === revealId);
    if (i >= 0) setLimit((l) => Math.max(l, i + 1));
  }, [revealId, items, getId]);
  const sentinel = useRef<HTMLLIElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  // The accepted order replaces any preview as soon as it changes.
  const accepted = useMemo(() => items.map(getId), [items, getId]);
  useEffect(() => setPreview(null), [accepted]);

  const byId = useMemo(() => new Map(items.map((i) => [getId(i), i])), [items, getId]);
  const reordering = draft !== null;
  // The draft keeps its order; items that arrived meanwhile go at the end.
  const orderIds = reordering ? [...draft.filter((id) => byId.has(id)), ...accepted.filter((id) => !draft.includes(id))] : (preview ?? accepted);
  const ordered = orderIds.map((id) => byId.get(id)).filter((x): x is T => !!x);
  const visible = ordered.slice(0, limit);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || ordered.length <= limit) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setLimit((l) => l + pageSize);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [ordered.length, limit, pageSize]);

  const move = async (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= orderIds.length) return;
    const next = arrayMove(orderIds, fromIdx, toIdx);
    if (reordering) {
      onDraftChange?.(next);
      return;
    }
    const id = orderIds[fromIdx]!;
    const after = next[toIdx - 1] ?? null;
    const before = next[toIdx + 1] ?? null;
    setPreview(next);
    const ok = await onMove(byId.get(id)!, after, before);
    if (!ok) setPreview(null);
  };

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    void move(orderIds.indexOf(String(e.active.id)), orderIds.indexOf(String(e.over.id)));
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={visible.map(getId)} strategy={grid ? rectSortingStrategy : verticalListSortingStrategy}>
        <ol aria-label={label} className={className}>
          {lead && !reordering && <li>{lead}</li>}
          {visible.map((item) => {
            const id = getId(item);
            const idx = orderIds.indexOf(id);
            return (
              <SortableRow
                key={id}
                id={id}
                name={getName(item)}
                enabled={reordering}
                onKeyMove={(delta) => void move(idx, idx + delta)}
                render={(h) =>
                  renderRow(item, {
                    ...h,
                    moveToTop: (reordering || canMove) && idx > 0 ? () => void move(idx, 0) : undefined,
                    moveToBottom: (reordering || canMove) && idx < orderIds.length - 1 ? () => void move(idx, orderIds.length - 1) : undefined,
                  })
                }
              />
            );
          })}
          {ordered.length > limit && <li ref={sentinel} aria-hidden="true" style={{ height: 1 }} />}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({ id, name, enabled, onKeyMove, render }: { id: string; name: string; enabled: boolean; onKeyMove: (delta: number) => void; render: (h: RowHandle) => ReactNode }) {
  const t = useT();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: !enabled });
  const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition };
  const grip = enabled ? (
    <button
      ref={setActivatorNodeRef}
      type="button"
      className="icon-btn grip"
      aria-label={t('common.reorder', { name })}
      {...attributes}
      {...listeners}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          onKeyMove(e.key === 'ArrowUp' ? -1 : 1);
          const btn = e.currentTarget;
          setTimeout(() => btn.focus(), 0);
        }
      }}
    >
      <Icon name="grip" />
    </button>
  ) : null;
  return <li ref={setNodeRef} style={style}>{render({ grip, setNodeRef: () => undefined, style: {}, dragging: isDragging })}</li>;
}

export interface Reorder {
  /** The draft order while reordering, else null. */
  draft: string[] | null;
  setDraft: (next: string[]) => void;
  start: () => void;
  cancel: () => void;
  save: () => Promise<void>;
  saving: boolean;
  changed: boolean;
}

/**
 * Reorder mode for a list: Start copies the saved order into a draft, Cancel drops
 * it, Save sends the fewest moves that reach it (planMoves), one by one, stopping
 * at the first the server refuses; the list then shows what the server has.
 */
export function useReorder<T>(items: T[], getId: (t: T) => string, onMove: MoveFn<T>): Reorder {
  const t = useT();
  const toasts = useToasts();
  const [draft, setDraft] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const saved = items.map(getId);
  const changed = draft !== null && draft.join() !== saved.join();
  // Back leaves Reorder mode, like Cancel.
  useBackLayer(() => setDraft(null), draft !== null);
  const save = async () => {
    if (!draft) return;
    const byId = new Map(items.map((i) => [getId(i), i]));
    setSaving(true);
    let done = true;
    for (const m of planMoves(saved, draft)) {
      const item = byId.get(m.id);
      if (!item || !(await onMove(item, m.after, m.before))) {
        done = false;
        break;
      }
    }
    setSaving(false);
    setDraft(null);
    if (!done) toasts.show(t('reorder.partial'), { kind: 'alert' });
  };
  return { draft, setDraft, start: () => setDraft(saved), cancel: () => setDraft(null), save, saving, changed };
}

/** The bar shown while reordering: what to do, Cancel and Save. */
export function ReorderBar({ r }: { r: Reorder }) {
  const t = useT();
  if (!r.draft) return null;
  return (
    <div className="reorder-bar" role="toolbar" aria-label={t('reorder.start')}>
      <span className="reorder-hint">
        <Icon name="grip" size={18} />
        {t('reorder.hint')}
      </span>
      <button type="button" className="btn btn-secondary btn-sm" disabled={r.saving} onClick={r.cancel}>
        {t('common.cancel')}
      </button>
      <button type="button" className="btn btn-primary btn-sm" disabled={r.saving || !r.changed} onClick={() => void r.save()}>
        {r.saving ? t('reorder.saving') : t('reorder.save')}
      </button>
    </div>
  );
}

/** Plain incremental list for read-only orders (artist pages, search results). */
export function IncrementalList<T>({ items, render, label, pageSize = 150, getId }: { items: T[]; render: (t: T) => ReactNode; label: string; pageSize?: number; getId: (t: T) => string }) {
  const [limit, setLimit] = useState(pageSize);
  const sentinel = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || items.length <= limit) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setLimit((l) => l + pageSize));
    io.observe(el);
    return () => io.disconnect();
  }, [items.length, limit, pageSize]);
  return (
    <ol aria-label={label} className="song-list">
      {items.slice(0, limit).map((i) => (
        <li key={getId(i)}>{render(i)}</li>
      ))}
      {items.length > limit && <li ref={sentinel} aria-hidden="true" style={{ height: 1 }} />}
    </ol>
  );
}
