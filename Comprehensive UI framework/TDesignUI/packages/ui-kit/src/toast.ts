// 写操作的回执：一个模块级的极简队列，两端共用同一份。
// 不用 TDesign 的 MessagePlugin —— 1.19 的 React 端还在调已移除的 react-dom.render，
// 而 Vue 端的 message 也不受我们的主题 token 管；这里自己管，两端长得一样。
export type ToastTone = 'success' | 'error';

export interface ToastItem {
  id: number;
  text: string;
  tone: ToastTone;
}

type Listener = (items: ToastItem[]) => void;

// 3 秒够读完一句「已保存」，再长就挡事了
const TTL = 3000;
// 连点几下也不该糊满屏：只留最近 4 条
const MAX = 4;

let nextId = 1;
let items: ToastItem[] = [];
const listeners = new Set<Listener>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function emit(): void {
  for (const listener of listeners) listener([...items]);
}

function drop(id: number): void {
  const timer = timers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    timers.delete(id);
  }
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) return;
  items = next;
  emit();
}

/** 弹一条回执：成功绿点、失败红点，3 秒自己退场 */
export function pushToast(text: string, tone: ToastTone = 'success'): void {
  const id = nextId++;
  items = [...items, { id, text, tone }].slice(-MAX);
  emit();
  timers.set(
    id,
    setTimeout(() => drop(id), TTL),
  );
}

/** 手动关一条：点卡片时用 */
export function dismissToast(id: number): void {
  drop(id);
}

/** 容器挂载时订阅，返回退订函数（正好给 useEffect / onBeforeUnmount 用） */
export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  listener([...items]);
  return () => {
    listeners.delete(listener);
  };
}
