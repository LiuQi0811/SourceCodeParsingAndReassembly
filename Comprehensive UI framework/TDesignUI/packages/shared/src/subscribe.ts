// 订阅原语：任何 store 都用得上的最小契约，避免各包各写一份
export type Unsubscribe = () => void;

export interface Listenable<T> {
  subscribe: (listener: (value: T) => void) => Unsubscribe;
}
