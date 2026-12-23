import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { dismissToast, subscribeToasts, type ToastItem } from '../toast';

/** 写操作回执的容器：页面根节点挂一次即可，内容由 pushToast 推进队列 */
export function Toasts() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => subscribeToasts((next) => setItems(next)), []);

  return createPortal(
    <div className="tds-toasts" role="status" aria-live="polite">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`tds-toast tds-toast--${item.tone}`}
          onClick={() => dismissToast(item.id)}
        >
          <span className="tds-toast__dot" aria-hidden="true" />
          <span className="tds-toast__text">{item.text}</span>
        </button>
      ))}
    </div>,
    document.body,
  );
}
