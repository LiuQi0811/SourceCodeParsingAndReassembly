/*
 * 手写层：gen:feature 只写 customers.gen.ts，这个文件永远不会被覆盖。
 * 覆盖一条规则：import * as gen from './customers.gen'; 再导出同名实现（本地导出优先于 export *）。
 * 加新字段处理、改默认筛选、补业务校验，都写在这里。
 */
export * from './customers.gen';
