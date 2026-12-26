import type { ConflictNoticeProps } from '../contract';

/*
 * 共享视图撞车时的那一条（React 侧，与 Vue 侧同构）。
 * 冲突从哪来、覆盖还是放弃，都由页面决定；这里只管画和把点击交出去。
 */
export function ConflictNotice(props: ConflictNoticeProps) {
  const { conflict, texts, busy = false, onKeepMine, onDiscard } = props;
  if (!conflict) return null;
  return (
    <div className="tds-conflict" role="status" aria-live="polite">
      <div className="tds-conflict-main">
        <p className="tds-conflict-title">
          {texts.title}
          {conflict.label ? <span className="tds-conflict-label">{conflict.label}</span> : null}
        </p>
        <p className="tds-conflict-hint">{texts.hint}</p>
        {conflict.meta ? <p className="tds-conflict-meta">{conflict.meta}</p> : null}
      </div>
      <div className="tds-conflict-actions">
        <button
          type="button"
          className="tds-conflict-btn is-primary"
          disabled={busy}
          onClick={onKeepMine}
        >
          {busy ? texts.keeping : texts.keepMine}
        </button>
        <button type="button" className="tds-conflict-btn" disabled={busy} onClick={onDiscard}>
          {texts.discard}
        </button>
      </div>
    </div>
  );
}
