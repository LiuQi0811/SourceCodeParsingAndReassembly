#!/usr/bin/env node
// 开发用：按 HGhubX 契约真联网跑一个源，打印每一步结果与每次请求。
// 用法：node tools/probe-live.mjs <源目录> [--id <数字ID>] [--stack] [--quiet]
import path from "node:path";
import { runSource } from "./live-harness.mjs";

const args = process.argv.slice(2);
const dir = path.resolve(args[0] || "");
const idArg = args.includes("--id") ? Number(args[args.indexOf("--id") + 1]) : 0;
const quiet = args.includes("--quiet");
const showStack = args.includes("--stack");
const steps = args.includes("--no-play")
  ? ["init", "home", "search", "detail", "category"]
  : ["init", "home", "search", "detail", "playback", "category"];

if (!dir) {
  console.error("用法：node tools/probe-live.mjs <源目录> [--id N] [--stack] [--quiet]");
  process.exit(2);
}

const result = await runSource(dir, {
  allowAll: true,
  log: quiet ? () => {} : (line) => console.log(line),
  steps
});

console.log(`\n== ${result.manifest.id} (v${result.manifest.version}) ==`);
for (const r of result.results) {
  if (r.ok) {
    const v = r.value || {};
    const summary = v.items ? `${v.items.length} 条`
      : v.episodes ? `${v.episodes.length} 集`
        : v.video_url ? String(v.video_url).slice(0, 70)
          : JSON.stringify(v).slice(0, 60);
    console.log(`  PASS ${String(r.label).padEnd(10)} ${String(r.ms).padStart(6)}ms  ${summary}`);
  } else {
    console.log(`  FAIL ${String(r.label).padEnd(10)} ${String(r.ms).padStart(6)}ms  ${r.error?.message || r.error}`);
    if (showStack) console.log(r.error?.stack);
  }
}
if (idArg) {
  console.log(`  （--id ${idArg} 仅作记录；详情使用首页首条 id=${result.firstId}）`);
}
console.log(`  请求 ${result.observed.length} 次，白名单外 ${result.blocked.length} 个，总耗时 ${result.ms}ms`);
for (const b of result.blocked.slice(0, 10)) console.log(`    ! 白名单外：${b.origin}`);
process.exitCode = result.results.some((r) => !r.ok) ? 1 : 0;