import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_MAX_UPLOAD,
  appendAttachment,
  attachmentGlyph,
  attachmentKind,
  formatBytes,
  isAccepted,
  parseAttachments,
  serializeAttachments,
  type AttachmentItem,
} from '@tdesignui/shared';
import type { FormAttachField, FormAttachTexts } from '../contract';

/*
 * 附件字段（React 侧）：与 Vue 版同一套 props 与同一批 class 名，
 * 上传动作由页面注入，组件只追加「传好了的这一条」。
 * 交互细节的取舍见 Vue 版注释：按上限截断、选文件时就挡大小与类型、
 * 上传中逐条占位、串行上传并用本地游标累加值（props 要下一帧才回来）。
 */
const DEFAULT_TEXTS: FormAttachTexts = {
  pick: '选择文件',
  drop: '也可以拖进来',
  uploading: '上传中…',
  retry: '重试',
  remove: '移除',
  open: '在新窗口打开',
  limit: '最多 {max} 个附件',
  empty: '还没有附件',
  tooLarge: '{name} 超过 {size}',
  wrongType: '{name} 的类型不在允许范围',
  failed: '{name} 没传上去：{reason}',
};

const fill = (template: string, values: Record<string, string>) =>
  Object.entries(values).reduce(
    (text, [key, value]) => text.split(`{${key}}`).join(value),
    template,
  );

export interface AttachmentFieldProps {
  field: FormAttachField;
  onChange: (key: string, value: string) => void;
}

/** 上传中的占位行；失败的留在原地（error 有值）等一句「重试」，不逼人重新选文件 */
interface PendingUpload {
  id: number;
  name: string;
  file: File;
  error: string;
}

export function AttachmentField({ field, onChange }: AttachmentFieldProps) {
  const copy: FormAttachTexts = { ...DEFAULT_TEXTS, ...field.texts };
  const items = parseAttachments(field.value);
  const maxCount = field.maxCount ?? 5;
  const maxSize = field.maxSize ?? DEFAULT_MAX_UPLOAD;

  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState('');
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const input = useRef<HTMLInputElement | null>(null);
  const seq = useRef(0);
  const cursor = useRef(field.value);

  // 父层换了值（重置表单、切到另一条记录）时游标跟着走：
  // 不然「换条记录再传附件」会把上一条的附件一起拼进来
  useEffect(() => {
    cursor.current = field.value;
  }, [field.value]);

  const full = items.length + pending.length >= maxCount;

  const push = (item: AttachmentItem) => {
    cursor.current = serializeAttachments(appendAttachment(cursor.current, item));
    onChange(field.key, cursor.current);
  };

  const remove = (item: AttachmentItem) => {
    cursor.current = serializeAttachments(items.filter((one) => one.url !== item.url));
    onChange(field.key, cursor.current);
  };

  /** 传一个占位行：成功就把它换成条目，失败把原因留在这一行上，重试仍从这行发 */
  const deliver = async (entry: PendingUpload) => {
    setPending((list) => list.map((one) => (one.id === entry.id ? { ...one, error: '' } : one)));
    try {
      push(await field.upload(entry.file));
      setPending((list) => list.filter((one) => one.id !== entry.id));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      setPending((list) =>
        list.map((one) => (one.id === entry.id ? { ...one, error: reason } : one)),
      );
    }
  };

  const take = async (files: FileList | File[] | null) => {
    const list = Array.from(files ?? []);
    if (list.length === 0) return;
    setLocalError('');

    const room = maxCount - items.length - pending.length;
    if (room <= 0) {
      setLocalError(fill(copy.limit, { max: String(maxCount) }));
      return;
    }

    const problems: string[] = [];
    const accepted: File[] = [];
    if (list.length > room) problems.push(fill(copy.limit, { max: String(maxCount) }));
    for (const file of list.slice(0, room)) {
      if (!isAccepted(file, field.accept)) {
        problems.push(fill(copy.wrongType, { name: file.name }));
        continue;
      }
      if (file.size > maxSize) {
        problems.push(fill(copy.tooLarge, { name: file.name, size: formatBytes(maxSize) }));
        continue;
      }
      accepted.push(file);
    }
    if (problems.length > 0) setLocalError(problems.join('；'));

    // 串行：三个文件同时发，先回来的那条可能不是先选的，列表顺序会跳
    for (const file of accepted) {
      const entry: PendingUpload = { id: ++seq.current, name: file.name, file, error: '' };
      setPending((list) => [...list, entry]);
      await deliver(entry);
    }
  };

  const open = () => {
    if (field.readonly || full) return;
    input.current?.click();
  };

  const onPick = (event: React.ChangeEvent<HTMLInputElement>) => {
    void take(event.target.files);
    // 清空，否则「再选同一个文件」不会触发 change
    event.target.value = '';
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (field.readonly || full) return;
    void take(event.dataTransfer?.files ?? null);
  };

  return (
    <div
      className={`tds-form-field tds-attach${field.wide ? ' is-wide' : ''}${
        field.error || localError ? ' is-error' : ''
      }`}
    >
      <span className="tds-form-label">{field.label}</span>

      {items.length === 0 && field.readonly ? (
        <span className="tds-attach-empty">{copy.empty}</span>
      ) : null}

      {items.length > 0 ? (
        <div className="tds-attach-list">
          {items.map((item) => {
            const size = formatBytes(item.size);
            return (
              <a
                key={item.url}
                className="tds-attach-item"
                href={item.url}
                target="_blank"
                rel="noreferrer"
                title={copy.open}
              >
                <span className="tds-attach-glyph" data-kind={attachmentKind(item)}>
                  {attachmentGlyph(item)}
                </span>
                <span className="tds-attach-name">{item.name}</span>
                {size ? <span className="tds-attach-size">{size}</span> : null}
                {field.readonly ? null : (
                  <button
                    type="button"
                    className="tds-attach-x"
                    title={copy.remove}
                    aria-label={copy.remove}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      remove(item);
                    }}
                  >
                    ×
                  </button>
                )}
              </a>
            );
          })}
        </div>
      ) : null}

      {pending.map((one) => (
        <div key={one.id} className={`tds-attach-item ${one.error ? 'is-failed' : 'is-pending'}`}>
          <span className="tds-attach-glyph" data-kind="file">
            {one.error ? '!' : '…'}
          </span>
          <span className="tds-attach-name">{one.name}</span>
          <span className="tds-attach-size">{one.error ? one.error : copy.uploading}</span>
          {one.error ? (
            <button type="button" className="tds-attach-retry" onClick={() => void deliver(one)}>
              {copy.retry}
            </button>
          ) : null}
        </div>
      ))}

      {field.readonly ? null : (
        <div
          className={`tds-attach-drop${dragging ? ' is-drag' : ''}${full ? ' is-full' : ''}`}
          role="button"
          tabIndex={0}
          onClick={open}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              open();
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <input
            ref={input}
            className="tds-attach-input"
            type="file"
            multiple
            accept={field.accept}
            onChange={onPick}
          />
          <span className="tds-attach-pick">
            {full ? fill(copy.limit, { max: String(maxCount) }) : copy.pick}
          </span>
          {full ? null : <span className="tds-attach-drop-hint">{copy.drop}</span>}
        </div>
      )}

      {field.error || localError || field.hint ? (
        <span className={`tds-form-tips${field.error || localError ? ' is-error' : ''}`}>
          {field.error || localError || field.hint}
        </span>
      ) : null}
    </div>
  );
}
