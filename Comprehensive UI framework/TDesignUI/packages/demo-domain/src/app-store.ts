// 应用级共享单例：同一份应用里所有页面共用这一个 store，
// 「新建应用」页写入后，列表页订阅会立刻收到新快照，不需要额外的事件总线。
// 数据源是远端：初始 status 为 loading，任一端挂载后调用 refresh() 拉取。
import { appApi } from './app-api';
import { createAppListStore } from './apps';

export const appListStore = createAppListStore([], 4, () => appApi.fetchApps());
