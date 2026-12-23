// 上传一个文件，拿回一条能存进附件字段的记录。
//
// 走二进制而不是 base64 塞 JSON：10MB 的文件转成 base64 是 13MB 的字符串，
// 进内存、进请求体、进日志都不划算；真后端的对象存储接口收的也是原始字节。
// 文件名放 `x-file-name`（encodeURIComponent 过一遍，中文名不会被 HTTP 头吃掉）。
import { api } from './api';
import type { AttachmentItem } from './attachment';

/** 单文件上限：10MB。超了在选文件那一刻就拦，不等到保存时后端回 413 */
export const DEFAULT_MAX_UPLOAD = 10 * 1024 * 1024;

export interface UploadOptions {
  /** 上传接口路径，默认 /upload */
  path?: string;
  /** 单文件上限（字节），默认 10MB */
  maxSize?: number;
  /** 允许的类型（accept 语法）；这里只是兜底，界面应在选文件时就挡 */
  accept?: string;
  /** 上传超时；大文件别用默认的 15 秒 */
  timeoutMs?: number;
}

export class UploadError extends Error {
  readonly kind: 'tooLarge' | 'wrongType' | 'empty' | 'failed';
  constructor(kind: UploadError['kind'], message: string) {
    super(message);
    this.name = 'UploadError';
    this.kind = kind;
  }
}

interface UploadResponse {
  url?: unknown;
  name?: unknown;
  size?: unknown;
  type?: unknown;
}

export async function uploadFile(file: File, options: UploadOptions = {}): Promise<AttachmentItem> {
  const maxSize = options.maxSize ?? DEFAULT_MAX_UPLOAD;
  if (file.size > maxSize) {
    throw new UploadError('tooLarge', `${file.name} 超过 ${Math.round(maxSize / 1024 / 1024)}MB`);
  }
  if (file.size === 0) throw new UploadError('empty', `${file.name} 是空文件`);

  const body = await file.arrayBuffer();
  const payload = await api.upload<UploadResponse>(options.path ?? '/upload', body, {
    timeoutMs: options.timeoutMs ?? 60_000,
    headers: {
      // 没带类型的文件按八位字节流发，服务端才能原样落盘
      'content-type': file.type || 'application/octet-stream',
      'x-file-name': encodeURIComponent(file.name),
    },
  });

  const url = typeof payload?.url === 'string' ? payload.url : '';
  if (!url) throw new UploadError('failed', `${file.name} 上传后没拿到地址`);
  const size = Number(payload?.size);
  return {
    name: typeof payload?.name === 'string' && payload.name ? payload.name : file.name,
    url,
    size: Number.isFinite(size) && size >= 0 ? size : file.size,
    type: (typeof payload?.type === 'string' && payload.type) || file.type || undefined,
  };
}
