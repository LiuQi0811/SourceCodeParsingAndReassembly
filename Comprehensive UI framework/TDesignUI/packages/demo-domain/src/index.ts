// @tdesignui/demo-domain —— 「应用列表」示例的业务领域，纯 TS
// 这是 demo，不是框架能力：换掉这个包，工程骨架照样能用。

export const APP_SPEC = {
  product: 'TDesign UI',
  version: '1.0.0',
  tagline: 'Vue 3 与 React 19 共用同一份领域逻辑',
} as const;

export * from './counter';
export * from './routes';
export * from './apps';
export * from './app-form';
export * from './app-api';
export * from './app-store';
// gen:feature exports —— 生成的领域模块会插在这行下面
export * from './customers';
export * from './customers-api';
export * from './customers-store';
export * from './tickets';
export * from './tickets-api';
export * from './tickets-store';
export * from './customers';
export * from './customers.messages.gen';
export * from './customers-api';
export * from './customers-store';
export * from './tickets';
export * from './tickets.messages.gen';
export * from './tickets-api';
export * from './tickets-store';
