// 列表单例：有后端就走接口，没后端就走样例 —— 页面只订阅这一份状态
import { hasApiBackend } from '@tdesignui/shared';
import {
  CUSTOMER_CATALOG,
  CUSTOMER_PAGE_SIZE,
  createCustomerListStore,
  type CustomerWriter,
} from './customers.gen';
import {
  createCustomer,
  exportCustomers,
  exportCustomersCsv,
  fetchCustomers,
  importCustomers,
  patchCustomer,
  patchCustomers,
  removeCustomer,
  removeCustomers,
  updateCustomer,
} from './customers-api.gen';

// 有后端就把筛选/分页交给接口；没后端留在本地全量筛（演示不用起服务）
// source 在模块求值时确定，所以 src/api.ts 必须是 main 的第一个 import（README「接真后端」）
const source = hasApiBackend() ? fetchCustomers : undefined;

// 写操作每次调用重新判断：退出登录后不用重建 store 也能回到本地演示
const writer: CustomerWriter = {
  create: (input) => (hasApiBackend() ? createCustomer(input) : Promise.resolve(null)),
  update: (id, input, expectedUpdatedAt, force) =>
    hasApiBackend() ? updateCustomer(id, input, expectedUpdatedAt, force) : Promise.resolve(null),
  remove: (id) => (hasApiBackend() ? removeCustomer(id) : Promise.resolve()),
  removeMany: (ids) => (hasApiBackend() ? removeCustomers(ids) : Promise.resolve()),
  patchMany: (ids, patch, expected) =>
    hasApiBackend() ? patchCustomers(ids, patch, expected) : Promise.resolve(),
  patchOne: (id, patch, expectedUpdatedAt) =>
    hasApiBackend() ? patchCustomer(id, patch, expectedUpdatedAt) : Promise.resolve(),
  // 导入一批：没后端时不发请求，store 自己在内存里落地（演示也能走完整个流程）
  importMany: (rows) =>
    hasApiBackend() ? importCustomers(rows) : Promise.resolve({ created: [], errors: [] }),
};

export const customerListStore = createCustomerListStore(
  CUSTOMER_CATALOG,
  CUSTOMER_PAGE_SIZE,
  source,
  writer,
  // 导出走服务端：不分页、不收前端上限，筛选与排序都由后端算
  hasApiBackend() ? exportCustomers : undefined,
  // CSV 也交给服务端出：列与顺序一起发过去，页面只管下载
  hasApiBackend() ? exportCustomersCsv : undefined,
);
