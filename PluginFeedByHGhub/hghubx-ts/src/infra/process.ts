/**
 * 子进程（异步）+ 语法检查
 *
 * 注意：旧脚本用 spawnSync，一个进程一个进程地卡着跑，开并发也不会提速。
 * 这里统一走 execFile 的 Promise 版，才能真正并行。
 */
import { execFile } from "node:child_process";

export interface ProcessResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

export function runProcess(file: string, args: string[], timeoutMs = 120_000): Promise<ProcessResult> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: timeoutMs },
      (error, stdout, stderr) => {
        const code =
          error && typeof (error as NodeJS.ErrnoException).code === "number"
            ? Number((error as NodeJS.ErrnoException).code)
            : error
              ? 1
              : 0;
        resolve({ code, stdout: stdout ?? "", stderr: stderr ?? "" });
      },
    );
  });
}

/** ESM 语法检查：node --check */
export async function nodeSyntaxChecker(file: string): Promise<{ ok: boolean; why?: string }> {
  const r = await runProcess(process.execPath, ["--check", file]);
  if (r.code === 0) return { ok: true };
  const why = r.stderr.split("\n").slice(0, 2).join(" ").trim();
  return { ok: false, why: why || "语法错误" };
}