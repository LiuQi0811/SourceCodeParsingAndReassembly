import { Loading, Tag } from 'tdesign-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { BatchHistoryProps } from '../contract';

/*
 * 操作单历史（React 版）：右侧滑出一列「我刚改过什么」。
 * 与 Vue 版同一份契约：给几行画几行，撤不撤由页面接 onUndo 决定。
 */
export function BatchHistoryDrawer({
  open,
  rows,
  loading = false,
  undoingId = '',
  texts,
  onClose,
  onUndo,
}: BatchHistoryProps) {
  // Esc 关掉：抽屉盖住半屏，键盘用户的第一反应是 Esc
  useEffect(() => {
    if (!open) return undefined;
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeydown);
    return () => window.removeEventListener('keydown', onKeydown);
  }, [open, onClose]);

  if (!open) return null;
  // 抽屉要盖住整页：挂在 body 上，免得被列表容器的 overflow 裁掉
  if (typeof document === 'undefined') return null;

  const countText = (count: number) => texts.count.replace('{count}', String(count));

  return createPortal(
    <div className="tds-batch-drawer">
      {/* 遮罩点一下就关：跟弹层一个习惯，不用去找那个 × */}
      <div className="tds-batch-drawer-mask" onClick={() => onClose?.()} />
      <aside
        className="tds-batch-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label={texts.title}
      >
        <header className="tds-batch-drawer-head">
          <div>
            <h2 className="tds-batch-drawer-title">{texts.title}</h2>
            <p className="tds-batch-drawer-hint">{texts.hint}</p>
          </div>
          <button type="button" className="tds-batch-drawer-close" onClick={() => onClose?.()}>
            {texts.close}
          </button>
        </header>

        {loading && rows.length === 0 ? (
          <p className="tds-batch-drawer-note">
            <Loading size="14px" />
          </p>
        ) : rows.length === 0 ? (
          <p className="tds-batch-drawer-note">{texts.empty}</p>
        ) : (
          <ul className="tds-batch-list">
            {rows.map((entry) => (
              <li
                key={entry.id}
                className={[
                  'tds-batch-item',
                  entry.reverted ? 'is-reverted' : '',
                  entry.expired ? 'is-expired' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <div className="tds-batch-item-head">
                  <span className="tds-batch-item-time">{entry.createdAt}</span>
                  <span className="tds-batch-item-count">{countText(entry.count)}</span>
                  {entry.reverted ? (
                    <Tag theme="default" variant="light" className="tds-pill">
                      {texts.reverted}
                    </Tag>
                  ) : entry.expired ? (
                    <Tag theme="warning" variant="light" className="tds-pill">
                      {texts.expired}
                    </Tag>
                  ) : null}
                </div>
                {/* 改了什么：一列一句「状态 处理中」，几列就几颗 */}
                <div className="tds-batch-item-changes">
                  {entry.changes.map((change) => (
                    <span key={change.label} className="tds-batch-item-change">
                      <span className="tds-batch-item-field">{change.label}</span>
                      <span className="tds-batch-item-value">{change.value}</span>
                    </span>
                  ))}
                </div>
                <div className="tds-batch-item-foot">
                  <span className="tds-batch-item-ids">{entry.rowIds.join('、')}</span>
                  {!entry.reverted && !entry.expired ? (
                    <button
                      type="button"
                      className="tds-batch-item-undo"
                      disabled={Boolean(undoingId)}
                      onClick={() => onUndo?.(entry.id)}
                    >
                      {undoingId === entry.id ? texts.undoing : texts.undo}
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>,
    document.body,
  );
}
