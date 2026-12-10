/**
 * 校验链（Chain of Responsibility 模式）
 *
 * 旧脚本把一个 12 行的 `if` 塞在 walk() 里，条件一改就得改遍历逻辑。
 * 这里每个校验器只回答一个问题，链条自己决定短路还是继续，
 * 新增一条规则 = 新增一个类 + 一行注册，遍历代码不动。
 *
 * 只放"廉价、纯内存"的规则；`node --check` 这种要起子进程的贵检查
 * 由扫描器统一批量并发执行（见 plugin-adapter.ts）。
 */
export interface Verdict {
  readonly ok: boolean;
  /** 不通过时给报告用的原因；通过时可为空 */
  readonly why?: string;
}

export const PASS: Verdict = { ok: true };

export function reject(why: string): Verdict {
  return { ok: false, why };
}

export interface Validator {
  /** 便于日志定位，是哪条规则拦下的 */
  readonly name: string;
  check(input: ValidationInput): Verdict;
}

export interface ValidationInput {
  readonly fileName: string;
  readonly relPath: string;
  readonly code: string;
  readonly bytes: number;
}

/** 链条本身也是 Validator，可以嵌套组合 */
export class ValidatorChain implements Validator {
  readonly name: string;
  private readonly validators: Validator[];

  constructor(name: string, validators: Validator[]) {
    this.name = name;
    this.validators = validators;
  }

  check(input: ValidationInput): Verdict {
    for (const v of this.validators) {
      const verdict = v.check(input);
      if (!verdict.ok) return verdict;
    }
    return PASS;
  }
}

/* ------------------------------ 具体规则 ------------------------------ */

/** 单元测试文件不是插件 */
export class TestFileValidator implements Validator {
  readonly name = "not-a-test-file";

  check(input: ValidationInput): Verdict {
    if (/\.test\.js$/i.test(input.fileName) || /sim\.test/i.test(input.fileName)) {
      return reject("测试文件");
    }
    return PASS;
  }
}

/** 多文件插件（含 import）不符合"自包含"约定 */
export class NoImportValidator implements Validator {
  readonly name = "self-contained";

  check(input: ValidationInput): Verdict {
    if (/^\s*import\s/m.test(input.code)) return reject("含 import，需要模块打包");
    return PASS;
  }
}

/** HPP 1.0 必备：`export const meta = {...}` */
export class MetaExportValidator implements Validator {
  readonly name = "has-meta-export";

  check(input: ValidationInput): Verdict {
    if (!/export\s+const\s+meta/.test(input.code)) return reject("不是 HPP 1.0 单文件插件");
    return PASS;
  }
}

/** HPP 1.0 必备：`export default` 工厂 */
export class DefaultExportValidator implements Validator {
  readonly name = "has-default-export";

  check(input: ValidationInput): Verdict {
    if (!/export\s+default/.test(input.code)) return reject("缺少 export default 工厂");
    return PASS;
  }
}

/**
 * 测试夹具：仓库里有些"套件脚本"也带 `export const meta` + `export default`，
 * 是拿样例插件做断言的测试工具，不是真插件。
 * 特征：请求指向 `.invalid` 保留域名（永远不会解析），或文件名带 suite。
 */
export class FixtureValidator implements Validator {
  readonly name = "not-a-fixture";

  check(input: ValidationInput): Verdict {
    if (/\.invalid\b/.test(input.code)) return reject("测试夹具（.invalid 域名）");
    if (/(^|[-_.])(suite|fixture|mock)([-_.]|$)/i.test(input.fileName)) {
      return reject("测试夹具（文件名）");
    }
    return PASS;
  }
}

/** 体积上限，防止误把打包产物当插件 */
export class MaxSizeValidator implements Validator {
  readonly name = "max-size";
  private readonly limit: number;

  constructor(limitBytes = 2 * 1024 * 1024) {
    this.limit = limitBytes;
  }

  check(input: ValidationInput): Verdict {
    if (input.bytes > this.limit) {
      return reject(`超过体积上限 ${(this.limit / 1024).toFixed(0)} KB`);
    }
    return PASS;
  }
}

/** 默认的廉价规则链：顺序即优先级 */
export function defaultPluginChain(): ValidatorChain {
  return new ValidatorChain("hpp-plugin", [
    new TestFileValidator(),
    new FixtureValidator(),
    new NoImportValidator(),
    new MetaExportValidator(),
    new DefaultExportValidator(),
    new MaxSizeValidator(),
  ]);
}