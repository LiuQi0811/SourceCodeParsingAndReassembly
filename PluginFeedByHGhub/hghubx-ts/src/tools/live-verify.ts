/**
 * 全量可用性验证（现场联网）
 *
 * 官方 verify-source.mjs 一次只能验一个源，且失败信息散落在人读日志里。
 * 这里做三件事，不改官方脚本一行：
 *   1. 并发限流跑完整个 sources/（每个源一个子进程，互不干扰）；
 *   2. 把非零退出归因到可分类的原因（死站 / 403 风控 / 超时 / 接口变更）；
 *   3. 产出机器可读 JSON + 人读 Markdown 两份清单。
 *
 * 归因只根据子进程输出文本做模式匹配，属于"分类"而非"诊断"：
 * 同一类原因里可能混着不同根因（比如 403 既可能是 Cloudflare 也可能是防盗链）。
 */
import fs from "node:fs";
import path from "node:path";
import { mapLimit } from "../infra/concurrency.ts";
import { runProcess } from "../infra/process.ts";

export type LiveVerdict = "pass" | "fail" | "error";

export interface LiveCheckDetail {
  /** 首页条目数 */
  readonly home: number | null;
  /** 搜索命中数 */
  readonly search: number | null;
  /** 播放探测结果，如 "segment 206" */
  readonly playback: string | null;
}

export interface LiveResult {
  readonly id: string;
  readonly version: string | null;
  readonly verdict: LiveVerdict;
  readonly ms: number;
  /** 归因分桶，用于统计分布 */
  readonly reason: string;
  /** 官方脚本给出的原始说明（可能为空） */
  readonly message: string;
  readonly detail: LiveCheckDetail;
  /** 站点首个可用 origin 的状态码；000 表示全连不上，null 表示没探测 */
  readonly originStatus: number | null;
  /** 站点返回的是反爬挑战页而不是内容 */
  readonly challenge: boolean;
  /** 实际跑了几次（重试命中时 >1，说明这个源不稳定） */
  readonly attempts: number;
  /** 单源完整日志的相对路径 */
  readonly log: string;
}

export interface LiveReport {
  readonly generatedAt: string;
  readonly verifier: string;
  readonly jobs: number;
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
  readonly errored: number;
  readonly results: ReadonlyArray<LiveResult>;
}

/** 失败归因表：顺序敏感，先匹配到的先算 */
const CAUSES: ReadonlyArray<readonly [RegExp, string]> = [
  [/getaddrinfo|ENOTFOUND|EAI_AGAIN/i, "域名解析失败"],
  [/ECONNREFUSED/i, "连接被拒绝"],
  [/CERT_|EPROTO|SSL routines|self.signed|certificate/i, "TLS/证书异常"],
  [/ETIMEDOUT|timed out|timeout|超时/i, "请求超时"],
  [/ECONNRESET|socket hang up|EPIPE/i, "连接被重置"],
  [/\b403\b/, "HTTP 403（风控/防盗链）"],
  [/\b404\b/, "HTTP 404（接口路径已变）"],
  [/\b429\b/, "HTTP 429（限流）"],
  [/\b5\d{2}\b/, "HTTP 5xx（服务端错误）"],
  [/preflight|forbiddenScan/i, "静态预检不通过"],
  [/no (?:media|stream|result)|empty|0 (?:items|hits)/i, "接口返回空数据"],
];

const LOG_PREFIX = /^\s*(?:✗|×|FAIL|Error:|error:)\s*/i;

/** 官方脚本最有用的一句是「原因：⋯」，优先取它 */
function officialReason(text: string): string {
  const m = /原因[：:]\s*(.+)/.exec(text);
  if (!m) return "";
  return m[1].replace(/\s+/g, " ").trim().slice(0, 200);
}

/** 把原因归到有限的几类，否则 128 个源会有 60 种"原因"，没法统计 */
const BUCKETS: ReadonlyArray<readonly [RegExp, string]> = [
  [/登录|账号|会员|付费/i, "需登录/会员墙"],
  [/403|风控|频繁|限制|封|拒绝访问|cloudflare|验证码/i, "风控拦截"],
  [/404|不存在|找不到|已失效|迁移/i, "接口失效（404/路径变更）"],
  [/解析|结构|字段|schema|格式|不支持/i, "解析失败（页面结构变法）"],
  [/空|0 条|无数据|没有结果/i, "接口返回空数据"],
];

export function classify(text: string): { reason: string; message: string } {
  const message = officialReason(text);
  for (const [pattern, label] of CAUSES) {
    if (pattern.test(text)) return { reason: label, message: message || pattern.exec(text)![0].slice(0, 120) };
  }
  if (message) {
    for (const [pattern, label] of BUCKETS) {
      if (pattern.test(message)) return { reason: label, message };
    }
    return { reason: message.slice(0, 40), message };
  }
  const line = text
    .split("\n")
    .map((l) => l.trim())
    .find((l) => /^[✗×]/.test(l) || /^fail/i.test(l) || /error/i.test(l));
  return { reason: "未知原因", message: (line ?? "").replace(LOG_PREFIX, "").slice(0, 160) };
}

/** 从官方脚本的输出里抠出结构化片段；抠不到就返回 null */
export function parseChecks(stdout: string): { home: number | null; search: number | null; playback: string | null; version: string | null } {
  const start = stdout.indexOf("{");
  const end = stdout.lastIndexOf("}");
  if (start < 0 || end <= start) return { home: null, search: null, playback: null, version: null };
  try {
    const j = JSON.parse(stdout.slice(start, end + 1)) as Record<string, any>;
    const checks = (j.checks ?? {}) as Record<string, any>;
    const play = checks.playbackProbe;
    return {
      home: typeof checks.home?.count === "number" ? checks.home.count : null,
      search: typeof checks.search?.hits === "number" ? checks.search.hits : null,
      playback: play?.ok
        ? `segment ${String(play.status ?? "")}`.trim()
        : play
          ? `失败@${String(play.stage ?? "?")}`
          : null,
      version: typeof j.version === "string" ? j.version : null,
    };
  } catch {
    return { home: null, search: null, playback: null, version: null };
  }
}

/**
 * 直连探测站点 origin。
 *
 * 两个目的：
 *   1. 把「源写错了」和「这台机器连不上那个网站」分开——后者占失败总数的一大半；
 *   2. 认出反爬挑战页（"Loading..." + window.location.replace、Cloudflare 5 秒盾）。
 *      这类站点对 QuickJS 源来说等于不可用，但表现是"首页 0 条"，很容易被误判成解析 bug。
 *
 * 只探前 4 个非通配 origin：有的源把 github.com 之类顺手写进 origins，
 * 只看第一个会得出错误结论。
 */
interface OriginProbe {
  readonly status: number | null;
  readonly challenge: boolean;
}

const CHALLENGE_MARKS = [
  /window\.location\.replace/i,
  /Just a moment/i,
  /cf-browser-verification|challenge-platform/i,
  /请稍候|正在验证您的浏览器/i,
];

async function probeOrigins(sourcesDir: string, id: string): Promise<OriginProbe> {
  let origins: string[] = [];
  try {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(sourcesDir, id, "manifest.json"), "utf8"),
    ) as { network?: { origins?: string[] } };
    origins = [...new Set((manifest.network?.origins ?? []).filter((o) => o.startsWith("http") && !o.includes("*")))];
  } catch {
    return { status: null, challenge: false };
  }
  if (!origins.length) return { status: null, challenge: false };

  let best: number | null = null;
  for (const origin of origins.slice(0, 4)) {
    const r = await runProcess(
      "curl",
      [
        "-sS",
        "-L",
        "--max-time",
        "12",
        "-A",
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36",
        "-w",
        "\n__STATUS__%{http_code}",
        origin,
      ],
      25_000,
    );
    const idx = r.stdout.lastIndexOf("__STATUS__");
    const code = idx >= 0 ? Number.parseInt(r.stdout.slice(idx + 10).trim(), 10) : 0;
    const body = idx >= 0 ? r.stdout.slice(0, idx) : r.stdout;
    if (Number.isFinite(code) && code > 0) {
      best = best ?? code;
      if (CHALLENGE_MARKS.some((re) => re.test(body))) {
        return { status: best, challenge: true };
      }
    }
  }
  return { status: best ?? 0, challenge: false };
}

export interface LiveVerifyOptions {
  readonly verifier: string;
  readonly sourcesDir: string;
  readonly reportsDir: string;
  readonly jobs: number;
  readonly timeoutMs: number;
  /** 失败后重试次数（默认 0）；用来把"偶发失败"和"真坏"分开 */
  readonly retries?: number;
  /** 只验部分源（调试用） */
  readonly only?: ReadonlyArray<string>;
}

export class LiveVerifier {
  private readonly options: LiveVerifyOptions;

  constructor(options: LiveVerifyOptions) {
    this.options = options;
  }

  async run(): Promise<LiveReport> {
    const { verifier, sourcesDir, reportsDir, jobs, timeoutMs } = this.options;
    if (!fs.existsSync(verifier)) {
      throw new Error(`找不到官方验证脚本：${verifier}（可用 --verifier 指定 HGhubX 仓库路径）`);
    }
    const logDir = path.join(reportsDir, "live");
    fs.mkdirSync(logDir, { recursive: true });

    let ids = fs
      .readdirSync(sourcesDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
    if (this.options.only?.length) ids = ids.filter((id) => this.options.only!.includes(id));

    const results = await mapLimit(ids, jobs, async (id) => {
      const attemptsAllowed = Math.max(1, (this.options.retries ?? 0) + 1);
      let attempt = 0;
      let out: LiveResult | null = null;

      while (attempt < attemptsAllowed) {
        attempt += 1;
        const started = Date.now();
        const { code, stdout, stderr } = await runProcess(
          process.execPath,
          [verifier, path.join(sourcesDir, id), "--json", "--skip-extended"],
          timeoutMs,
        );
        const ms = Date.now() - started;
        const combined = `${stdout}\n${stderr}`;
        const checks = parseChecks(stdout);
        const logRel = path.join("live", `${id}.log`);
        fs.writeFileSync(
          path.join(reportsDir, logRel),
          `# ${id} · 第 ${String(attempt)} 次 · exit=${String(code)} · ${String(ms)}ms\n\n${combined}`,
          "utf8",
        );

        const timedOut = ms >= timeoutMs - 2000;
        const hasSignal = /\[FAIL\]|验收失败|原因[：:]|checks/i.test(combined);
        const cause = timedOut ? { reason: "单源超时", message: `超过 ${String(timeoutMs)}ms` } : classify(combined);
        const verdict: LiveVerdict = code === 0 ? "pass" : timedOut || !hasSignal ? "error" : "fail";

        // 失败才去探站点；通过的不浪费这一跳
        const probe =
          verdict === "pass" ? { status: null, challenge: false } : await probeOrigins(sourcesDir, id);
        const unreachable = probe.status === 0;
        // 挑战页只在"原因很泛"时才盖戳：官方已经说清是登录墙/解析失败时，
        // 那句更具体，不能被"防爬"吞掉。
        const genericCause = /fetch failed|aborted|操作已取消|未知原因|首页没有取到内容|至少 1 条条目|空数据/i.test(
          `${cause.reason} ${cause.message}`,
        );
        const reason =
          code === 0
            ? "通过"
            : probe.challenge && genericCause
              ? "站点防爬（挑战页/需 JS 验证）"
              : unreachable && /fetch failed|超时|ECONN|ETIMEDOUT|操作已取消|aborted/i.test(combined)
                ? "站点不可达（本机网络/DNS）"
                : cause.reason;

        out = {
          id,
          version: checks.version,
          verdict,
          ms,
          reason,
          message: code === 0 ? "" : cause.message,
          detail: { home: checks.home, search: checks.search, playback: checks.playback },
          originStatus: probe.status,
          challenge: probe.challenge,
          attempts: attempt,
          log: logRel,
        } satisfies LiveResult;
        if (verdict === "pass") break;
      }
      return out!;
    });

    const report: LiveReport = {
      generatedAt: new Date().toISOString(),
      verifier,
      jobs,
      total: results.length,
      passed: results.filter((r) => r.verdict === "pass").length,
      failed: results.filter((r) => r.verdict === "fail").length,
      errored: results.filter((r) => r.verdict === "error").length,
      results,
    };

    fs.writeFileSync(path.join(reportsDir, "live-verify.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
    fs.writeFileSync(path.join(reportsDir, "live-verify.md"), renderMarkdown(report), "utf8");
    return report;
  }
}

function pct(part: number, total: number): string {
  return total === 0 ? "0%" : `${((part / total) * 100).toFixed(0)}%`;
}

function renderMarkdown(report: LiveReport): string {
  const lines: string[] = [];
  lines.push("# 源可用性验证", "");
  lines.push(`- 生成时间：${report.generatedAt}`);
  lines.push(`- 验证器：\`${report.verifier}\``);
  lines.push(`- 并发：${String(report.jobs)} 路 · 单源超时上限见命令参数`);
  lines.push(
    `- 结果：**${String(report.passed)} 通过 / ${String(report.failed)} 失败 / ${String(report.errored)} 异常**（共 ${String(report.total)} 个，通过率 ${pct(report.passed, report.total)}）`,
    "",
  );
  const unreachable = report.results.filter((r) => r.originStatus === 0).length;
  const challenged = report.results.filter((r) => r.challenge).length;
  const flaky = report.results.filter((r) => r.verdict === "pass" && r.attempts > 1).length;
  lines.push(
    `- 其中 **${String(unreachable)}** 个源的站点在本机直连不通（DNS/连接失败），**${String(challenged)}** 个返回反爬挑战页——这两类都是站点侧问题，不是插件写错了`,
    flaky > 0 ? `- 另 **${String(flaky)}** 个源是重试后才通过的（不稳定，建议多跑几次再定论）` : "",
    "",
  );

  const byReason = new Map<string, LiveResult[]>();
  for (const r of report.results) {
    if (r.verdict === "pass") continue;
    const list = byReason.get(r.reason) ?? [];
    list.push(r);
    byReason.set(r.reason, list);
  }
  lines.push("## 失败原因分布", "");
  for (const [reason, list] of [...byReason.entries()].sort((a, b) => b[1].length - a[1].length)) {
    lines.push(`- **${reason}** · ${String(list.length)} 个`);
  }
  lines.push("");

  lines.push("## 逐源明细", "");
  lines.push("| 源 | 版本 | 结果 | 站点直连 | 首页条数 | 搜索命中 | 播放 | 耗时 | 说明 |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const r of [...report.results].sort((a, b) => Number(b.verdict === "pass") - Number(a.verdict === "pass"))) {
    const mark = r.verdict === "pass" ? "✅ 通过" : r.verdict === "error" ? "⛔ 异常" : "❌ 失败";
    const site = r.challenge
      ? "防爬"
      : r.originStatus === null
        ? "-"
        : r.originStatus === 0
          ? "连不上"
          : String(r.originStatus);
    lines.push(
      `| \`${r.id}\` | ${r.version ?? "-"} | ${mark} | ${site} | ${r.detail.home ?? "-"} | ${r.detail.search ?? "-"} | ${r.detail.playback ?? "-"} | ${(r.ms / 1000).toFixed(1)}s | ${r.verdict === "pass" ? (r.attempts > 1 ? `重试 ${String(r.attempts)} 次才通过` : "") : (r.message || r.reason).replace(/\|/g, "/")} |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}