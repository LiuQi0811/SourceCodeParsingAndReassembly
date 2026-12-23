import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Tag } from 'tdesign-react';
import type { FormSelectOption, FormSelectSearch } from '../contract';

/*
 * 先搜再选：关键字为空时用调用方给的 options 兜底，敲字之后走 search.run。
 * 防抖在本层做，调用方只写「拿关键字换候选项」这一个函数，换接口不用动组件。
 * 搜索框用原生 input：TDesign 的 Input 在两端的取值时机不一样，这里只要一个受控字符串。
 * 多选：值仍是逗号分隔的一串编号（存库只多一列文本），选中的先摊开，点 × 单独去掉。
 */
const DEBOUNCE_MS = 250;

const splitIds = (raw: string) =>
  raw
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id !== '');

export interface SearchSelectProps {
  label: string;
  value: string;
  options: readonly FormSelectOption[];
  /** 有值就走远程；没值就在 options 里本地过滤，多选的静态候选也走这条路 */
  search?: FormSelectSearch;
  /** 多选：value 是逗号分隔的编号串 */
  multiple?: boolean;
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
  multiple = false,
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
  /** 候选列表只在「正在这个字段上操作」时展开（聚焦或已经敲了字） */
  const [active, setActive] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** 只认最后一次请求的回包：慢的旧请求回来不能盖掉新结果 */
  const seq = useRef(0);

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
  };

  useEffect(() => clearTimer, []);

  // 换了一条记录（或保存后被服务端刷新）：搜索框与结果都归位。
  // 多选时自己刚加的那一项不清空关键字，方便连着选几个。
  const previous = useRef(value);
  useEffect(() => {
    const prev = previous.current;
    previous.current = value;
    if (multiple && value !== '' && splitIds(value).length > splitIds(prev).length) return;
    setKeyword('');
    setResults([]);
    setFailed(false);
    clearTimer();
  }, [value, multiple]);

  const schedule = (text: string) => {
    clearTimer();
    const query = text.trim();
    if (!search || query === '') {
      setResults([]);
      setLoading(false);
      setFailed(false);
      return;
    }
    const run = search.run;
    const mine = ++seq.current;
    timer.current = setTimeout(() => {
      setLoading(true);
      setFailed(false);
      void run(query)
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

  /** 当前选中的编号：单选 0/1 个，多选 0..n 个 */
  const selected = useMemo(
    () => (multiple ? splitIds(value) : value === '' ? [] : [value]),
    [multiple, value],
  );

  /** 编号到名称：兜底候选与搜索结果合起来查，结果里的也能立刻显示名字 */
  const known = useMemo(() => {
    const map = new Map<string, string>();
    for (const option of [...options, ...results]) map.set(option.value, option.label);
    return map;
  }, [options, results]);

  const labelOf = (id: string) => known.get(id) ?? (id === '' ? '—' : id);

  /** 没敲字就看兜底候选项，敲了就只看搜索结果；多选时已选中的不再列出来 */
  const candidates = useMemo(() => {
    const query = keyword.trim();
    const remote = search !== undefined && query !== '';
    const pool = remote ? results : options;
    const lower = query.toLowerCase();
    return pool.filter((option) => {
      if (selected.includes(option.value)) return false;
      // 远程结果已经按关键字筛过，本地只需再看一眼是否已选
      if (remote || query === '') return true;
      return (
        option.label.toLowerCase().includes(lower) || option.value.toLowerCase().includes(lower)
      );
    });
  }, [keyword, options, results, search, selected]);

  const emptyText = failed
    ? '搜索失败，稍后再试'
    : keyword.trim() === ''
      ? multiple && selected.length > 0
        ? '候选都选上了'
        : (placeholder ?? '输入关键字搜索')
      : (search?.emptyHint ?? '没搜到');

  const inputPlaceholder = search ? (search.placeholder ?? '输入关键字搜索') : '输入关键字筛选';

  const pickValue = (id: string) => {
    if (readonly) return;
    if (!multiple) {
      onPick(id);
      return;
    }
    if (selected.includes(id)) return;
    onPick([...selected, id].join(','));
  };

  const removeValue = (id: string) => {
    if (readonly) return;
    onPick(selected.filter((item) => item !== id).join(','));
  };

  return (
    <div className="tds-field">
      <span className="tds-field-label">{label}</span>
      <div className="tds-search-select">
        {/* 一个还没选中的字段不再留一行占位：搜索框自己的占位已经把该干嘛说清楚了，
            多这一行只是把同一句话堆两遍，弹层里还会把表单撑高 */}
        {value ? (
          <div className="tds-search-current">
            {multiple ? (
              selected.length > 0 ? (
                <>
                  {selected.map((id) => (
                    <span key={id} className="tds-search-chip">
                      <span className="tds-search-chip-text">{labelOf(id)}</span>
                      {readonly ? null : (
                        <button
                          className="tds-search-chip-x"
                          type="button"
                          aria-label={`移除 ${labelOf(id)}`}
                          onClick={() => removeValue(id)}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                  {readonly ? null : (
                    <button className="tds-search-clear" type="button" onClick={() => onPick('')}>
                      清除
                    </button>
                  )}
                </>
              ) : (
                <span className="tds-hint">{placeholder ?? '还没选'}</span>
              )
            ) : (
              <>
                <Tag theme="primary" variant="light">
                  {labelOf(value)}
                </Tag>
                {readonly ? null : (
                  <button className="tds-search-clear" type="button" onClick={() => onPick('')}>
                    清除
                  </button>
                )}
              </>
            )}
          </div>
        ) : null}
        {readonly ? (
          <span className="tds-hint">当前账号没有这个字段的写权限，只能查看</span>
        ) : (
          <>
            <input
              className="tds-search-input"
              type="text"
              value={keyword}
              placeholder={inputPlaceholder}
              onFocus={() => setActive(true)}
              onBlur={() => {
                // 失焦稍等一下再收起：点候选时先 mousedown 再 blur，立刻收起会让那一下落空
                window.setTimeout(() => setActive(false), 120);
              }}
              onChange={(event) => {
                setKeyword(event.target.value);
                schedule(event.target.value);
              }}
            />
            {/* 候选只在聚焦或已经敲字时展开，否则弹层里两个关联字段就占掉一整屏 */}
            {active || keyword.trim() !== '' ? (
              loading ? (
                <span className="tds-hint">搜索中…</span>
              ) : candidates.length > 0 ? (
                <ul className="tds-search-list">
                  {candidates.map((option) => (
                    <li key={option.value}>
                      <button
                        className="tds-search-option"
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => pickValue(option.value)}
                      >
                        <span>{option.label}</span>
                        <span className="tds-search-code">{option.value}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="tds-hint">{emptyText}</span>
              )
            ) : null}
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
