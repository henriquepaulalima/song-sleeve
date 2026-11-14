import { useRef, useState } from 'react';
import { LIST_SORTS, type ListSort, type MessageKey } from '@song-sleeve/core';
import { useT } from '../app/i18n';
import { Icon } from './Icon';
import { Menu, MenuDivider, MenuItem, type MenuAnchor } from './Menu';

/**
 * How a list of songs is shown (Songs, a playlist): the custom order, or by name,
 * artist or duration either way. Reorder is offered here, in the custom order only:
 * dragging a sorted list would mean nothing.
 */
export function SortMenu({ value, onChange, onReorder, disabled }: { value: ListSort; onChange: (s: ListSort) => void; onReorder?: () => void; disabled?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const name = (s: ListSort) => t(`sort.${s}` as MessageKey);
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="btn btn-secondary btn-md sort-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('sort.button', { name: name(value) })}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="sort" size={16} />
        <span className="ellipsis">{name(value)}</span>
      </button>
      {open && <SortMenuList anchor={btn} value={value} onChange={onChange} onReorder={onReorder} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The sort choices as a menu; also opened from a playlist's ⋯ on phones. */
export function SortMenuList({ anchor, value, onChange, onReorder, onClose }: { anchor: MenuAnchor; value: ListSort; onChange: (s: ListSort) => void; onReorder?: () => void; onClose: () => void }) {
  const t = useT();
  const name = (s: ListSort) => t(`sort.${s}` as MessageKey);
  const pick = (s: ListSort) => {
    onClose();
    if (s !== value) onChange(s);
  };
  return (
    <Menu anchor={anchor} onClose={onClose} label={t('sort.label')} width={260}>
      {LIST_SORTS.map((s) => (
        <button key={s} type="button" role="menuitemradio" aria-checked={s === value} className="mi" onClick={() => pick(s)}>
          {s === value ? <Icon name="check" size={18} className="mi-icon" /> : <span aria-hidden="true" style={{ width: 18, flex: 'none' }} />}
          <span className="mi-text">{name(s)}</span>
        </button>
      ))}
      <p className="sort-note">{t('sort.syncedNote')}</p>
      {value === 'custom' && onReorder && (
        <>
          <MenuDivider />
          <MenuItem
            icon="grip"
            label={t('reorder.start')}
            sub={t('sort.reorderSub')}
            onSelect={() => {
              onClose();
              onReorder();
            }}
          />
        </>
      )}
    </Menu>
  );
}
