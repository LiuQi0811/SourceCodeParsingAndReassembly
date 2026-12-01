import './api';
import { createApp } from 'vue';
import { applyTheme, installGlobalErrorLogging, reportError, themeStore } from '@tdesignui/shared';
import App from './App.vue';
import { router } from './router';

// 组件库样式 + 两端共用的设计 token / 布局样式
import 'tdesign-vue-next/es/style/index.css';
import '@tdesignui/theme/styles.css';

// 挂载前先应用已保存的主题，避免首屏闪白
applyTheme(themeStore.get());

// 事件回调、watch、生命周期里的异常到不了组件树的错误边界，统一在这里落日志
installGlobalErrorLogging();

const app = createApp(App);
app.config.errorHandler = (error, _instance, info) => {
  reportError(error, `Vue 错误（${info}）`);
};
app.use(router);
app.mount('#app');
