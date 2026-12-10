/**
 * 文件系统仓储（Repository 模式）
 *
 * 把"读 JSON / 写 JSON / 列目录 / 清理目录"这些动作收口，
 * 让上层管道只表达意图（loadManifest / saveJson），换实现（内存、S3）不用改业务。
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export interface FileRepository {
  ensureDir(dir: string): void;
  resetDir(dir: string): void;
  exists(target: string): boolean;
  readText(file: string): string;
  writeText(file: string, content: string): void;
  readJson<T>(file: string): T;
  writeJson(file: string, value: unknown, pretty?: boolean): void;
  listDir(dir: string): string[];
  listDirEntries(dir: string): fs.Dirent[];
  copyDir(from: string, to: string): void;
  removeDir(dir: string): void;
  size(file: string): number;
  sha256(text: string): string;
}

export class DiskFileRepository implements FileRepository {
  ensureDir(dir: string): void {
    fs.mkdirSync(dir, { recursive: true });
  }

  resetDir(dir: string): void {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
  }

  exists(target: string): boolean {
    return fs.existsSync(target);
  }

  readText(file: string): string {
    return fs.readFileSync(file, "utf8");
  }

  writeText(file: string, content: string): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content, "utf8");
  }

  readJson<T>(file: string): T {
    return JSON.parse(this.readText(file)) as T;
  }

  writeJson(file: string, value: unknown, pretty = true): void {
    const body = pretty ? `${JSON.stringify(value, null, 2)}\n` : JSON.stringify(value);
    this.writeText(file, body);
  }

  listDir(dir: string): string[] {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir);
  }

  listDirEntries(dir: string): fs.Dirent[] {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true });
  }

  copyDir(from: string, to: string): void {
    fs.cpSync(from, to, { recursive: true });
  }

  removeDir(dir: string): void {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  size(file: string): number {
    return fs.statSync(file).size;
  }

  sha256(text: string): string {
    return crypto.createHash("sha256").update(text, "utf8").digest("hex");
  }
}