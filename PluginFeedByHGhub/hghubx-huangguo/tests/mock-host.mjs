import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// 极简宿主：模拟 HGhubX v1 的同步 host.fetch / storage，记录每次请求。
export function createHost(handler) {
  const calls = [];
  const host = {
    info: {
      sourceId: 'huangguoai.drama',
      name: '黄果短剧',
      version: '1.0.0',
      baseUrl: 'https://huangguoai.com',
      origins: ['https://huangguoai.com'],
      mediaOrigins: [],
      publishOrigins: [],
      networkMode: 'http',
      limits: { maxHtmlBytes: 2 * 1024 * 1024, maxResponseBytes: 2 * 1024 * 1024, timeoutMs: 12000 }
    },
    auth: { token: null },
    storage: {
      get() { return null; },
      set() {}
    },
    htmlQuery() { return []; },
    fetch(req) {
      calls.push(req);
      const result = handler(req) || {};
      const status = result.status || 200;
      const text = typeof result.text === 'string' ? result.text : JSON.stringify(result.json === undefined ? {} : result.json);
      return {
        ok: status >= 200 && status < 300,
        status,
        url: req.url,
        headers: {},
        cookies: {},
        cookieHeader: '',
        text
      };
    }
  };
  return { host, calls };
}

export function loadSource(host) {
  const code = readFileSync(new URL('../source.js', import.meta.url), 'utf8');
  const module = { exports: {} };
  const sandbox = {
    module,
    exports: module.exports,
    host,
    URL,
    console,
    JSON,
    Math,
    Number,
    String,
    Array,
    Object,
    Date,
    Error,
    encodeURIComponent
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'source.js' });
  return module.exports;
}
