import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Tag } from 'tdesign-react';
import type { FormSelectOption, FormSelectSearch } from '../contract';

/*
 * 先搜再选：关键字为空时用调用方给的 options 兜底，敲字之后走 search.run。
 * 防抖在本层做，调用方只写「拿关键字换候选项」这一个函数，换接口不用动组件。
 * 搜索框用原生 input：TDesign 的 Input 在两端的取值时机不一样，这里只要一个受控字符串。
 */
const DEBOUNCE_MS = 250;

export interface SearchSelectProps {
  label: string;
  value: string;
  options: readonly FormSelectOption[];
  search: FormSelectSearch;
  /** 未选中时的占位说明 */
  placeholder?: string;
  hint?: string;
  error?: string;
  readonly?: boolean;
  onPick: (value: string) => void;
}

export function SearchSelect({
  label,
  value,
  options,
  search,
  placeholder,
  hint,
  error,
  readonly,
  onPick,
}: SearchSelectProps): ReactNode {
  const [keyword, setKeyword] = useState('');
  const [results, setResults] = useState<readonly FormSelectOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** 只认最后一次请求的回包：慢的旧请求回来不能盖掉新结果 */
  const seq = useRef(0);

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
  };

  useEffect(() => clearTimer, []);

  // 换了一条记录（或保存后被服务端刷新）：搜索框与结果都归位
  useEffect(() => {
    setKeyword('');
    setResults([]);
    setFailed(false);
    clearTimer();
  }, [value]);

  const schedule = (text: string) => {
    clearTimer();
    const query = text.trim();
    if (query === '') {
      setResults([]);
      setLoading(false);
      setFailed(false);
      return;
    }
    const mine = ++seq.current;
    timer.current = setTimeout(() => {
      setLoading(true);
      setFailed(false);
      void search
        .run(query)
        .then((next) => {
          if (mine === seq.current) setResults(next);
        })
        .catch(() => {
          if (mine !== seq.current) return;
          setResults([]);
          setFailed(true);
        })
        .finally(() => {
          if (mine === seq.current) setLoading(false);
        });
    }, DEBOUNCE_MS);
  };

  const currentText = useMemo(() => {
    const hit =
      options.find((option) => option.value === value) ??
      results.find((option) => option.value === value);
    return hit ? hit.label : value;
  }, [options, results, value]);

  /** 没敲字就看兜底候选项，敲了就只看搜索结果 */
  const candidates = keyword.trim() === '' ? options : results;

  const emptyText = failed
    ? '搜索失败，稍后再试'
    : keyword.trim() === ''
      ? (placeholder ?? '输入关键字搜索')
      : (search.emptyHint ?? '没搜到');

  return (
    <div className="tds-field">
      <span className="tds-field-label">{label}</span>
      <div className="tds-search-select">
        <div className="tds-search-current">
          {value ? (
            <Tag theme="primary" variant="light">
              {currentText}
            </Tag>
          ) : (
            <span className="tds-hint">{placeholder ?? '还没选'}</span>
          )}
          {value && !readonly ? (
            <button className="tds-search-clear" type="button" onClick={() => onPick('')}>
              清除
            </button>
          ) : null}
        </div>
        {readonly ? (
          <span className="tds-hint">当前账号没有这个字段的写权限，只能查看</span>
        ) : (
          <>
            <input
              className="tds-search-input"
              type="text"
              value={keyword}
              placeholder={search.placeholder ?? '输入关键字搜索'}
              onChange={(event) => {
                setKeyword(event.target.value);
                schedule(event.target.value);
              }}
            />
            {loading ? (
              <span className="tds-hint">搜索中…</span>
            ) : candidates.length > 0 ? (
              <ul className="tds-search-list">
                {candidates.map((option) => (
                  <li key={option.value}>
                    <button
                      className="tds-search-option"
                      type="button"
                      onClick={() => onPick(option.value)}
                    >
                      <span>{option.label}</span>
                      <span className="tds-search-code">{option.value}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="tds-hint">{emptyText}</span>
            )}
          </>
        )}
      </div>
      {error ? (
        <span className="tds-field-error">{error}</span>
      ) : hint ? (
        <span className="tds-hint">{hint}</span>
      ) : null}
    </div>
  );
}
