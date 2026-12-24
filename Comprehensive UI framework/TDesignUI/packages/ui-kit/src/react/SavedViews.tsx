import { useState } from 'react';
import { Button, Input, Select } from 'tdesign-react';
import type { SavedViewsProps } from '../contract';

// 视图条：选一个存过的视图、把眼前这屏存下来、改名或删掉。查询串怎么用、存到哪，组件都不管
export interface SavedViewsReactProps extends SavedViewsProps {
  onApply: (id: string) => void;
  onSave: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onPin: (id: string, pinned: boolean) => void;
  onMove: (id: string, offset: number) => void;
  onRemove: () => void;
  /** 把自己这条视图发布给同事；不传就不渲染那个按钮 */
  onPublish?: (id: string) => void;
  /** 从共享区撤回自己发布的那条 */
  onUnpublish?: (id: string) => void;
}

export function SavedViews({
  views,
  sharedViews = [],
  activeId = '',
  activeSharedId = '',
  placeholder = '选择视图',
  defaultName = '',
  saveLabel = '存为视图',
  renameLabel = '重命名',
  pinLabel = '置顶',
  unpinLabel = '取消置顶',
  moveUpLabel = '上移',
  moveDownLabel = '下移',
  deleteLabel = '删除视图',
  shareLabel = '共享给同事',
  unshareLabel = '取消共享',
  sharedPrefix = '共享 · ',
  sharedHint = '同事共享的视图，只能套用',
  hint = '',
  onApply,
  onSave,
  onRename,
  onPin,
  onMove,
  onRemove,
  onPublish,
  onUnpublish,
}: SavedViewsReactProps) {
  // 改名与存视图共用一行内联输入：默认名照筛选拼，回车或点「保存」提交
  const [editing, setEditing] = useState<'' | 'save' | 'rename'>('');
  const [draft, setDraft] = useState('');
  const [nameError, setNameError] = useState('');
  const activeIndex = views.findIndex((view) => view.id === activeId);
  // 当前视图是否已置顶：按钮文案与动作都跟着它翻，不用页面再传一份状态
  const activePinned = views[activeIndex]?.pinned === true;
  const activeShared = sharedViews.find((view) => view.id === activeSharedId);
  // 当前这条自己存过的视图，是不是已经发布出去了（发布后共享区里会有一条同 id 的 mine）
  const activePublished =
    activeId !== '' && sharedViews.some((view) => view.id === activeId && view.mine === true);
  /*
   * 下拉里两段：自己的（带「置顶 · 」前缀）和别人的（带「共享 · 」前缀）。
   * 共享条的 value 加 `shared:` 前缀，是因为 id 可能和自己那条同名——
   * 自己发布的共享视图，两条 id 是一模一样的。
   */
  const options = [
    ...views.map((view) => ({
      label: view.pinned ? `置顶 · ${view.name}` : view.name,
      value: view.id,
    })),
    ...sharedViews.map((view) => ({
      label: `${sharedPrefix}${view.name}`,
      value: `shared:${view.id}`,
    })),
  ];
  const selectValue = activeSharedId !== '' ? `shared:${activeSharedId}` : activeId;

  const begin = (mode: 'save' | 'rename') => {
    if (mode === 'rename' && activeId === '') return;
    setEditing(mode);
    setDraft(
      mode === 'save' ? defaultName : (views.find((view) => view.id === activeId)?.name ?? ''),
    );
    setNameError('');
  };

  const submit = () => {
    const name = draft.trim();
    if (name === '') {
      setNameError('名字不能为空');
      return;
    }
    if (name.length > 30) {
      setNameError('名字最多 30 字');
      return;
    }
    // 存视图允许和旧名相同（页面会覆盖同名那条）；改名不许撞上别人，否则两条视图分不清
    if (editing === 'rename' && views.some((view) => view.name === name && view.id !== activeId)) {
      setNameError('已有同名视图');
      return;
    }
    if (editing === 'save') onSave(name);
    else onRename(activeId, name);
    setEditing('');
    setNameError('');
  };

  return (
    <div className="tds-views">
      {(views.length > 0 || sharedViews.length > 0) && editing === '' ? (
        <Select
          size="small"
          clearable
          value={selectValue}
          placeholder={placeholder}
          options={options}
          onChange={(value) => {
            if (typeof value !== 'string' || value === '') return;
            onApply(value.startsWith('shared:') ? value.slice('shared:'.length) : value);
          }}
        />
      ) : null}
      {editing !== '' ? (
        <>
          <Input
            size="small"
            className="tds-views-input"
            value={draft}
            placeholder="视图名字"
            autofocus
            onChange={(value) => setDraft(String(value))}
            onEnter={submit}
          />
          <Button size="small" theme="primary" variant="base" onClick={submit}>
            保存
          </Button>
          <Button size="small" variant="outline" onClick={() => setEditing('')}>
            取消
          </Button>
        </>
      ) : (
        <>
          <Button size="small" variant="outline" onClick={() => begin('save')}>
            {saveLabel}
          </Button>
          {/* 选中共享条：只有一句说明（自己的那条还多一个「取消共享」），改名挪位删除都不该出现 */}
          {activeShared ? (
            <>
              <span className="tds-hint">{sharedHint}</span>
              {activeShared.mine && onUnpublish ? (
                <Button size="small" variant="outline" onClick={() => onUnpublish(activeShared.id)}>
                  {unshareLabel}
                </Button>
              ) : null}
            </>
          ) : null}
          {/* 没选中视图时，改名 / 置顶 / 上下移 / 删除 全是灰的死按钮：
              一排灰按钮只让标题栏显得吵，选中视图后再一起出现 */}
          {!activeShared && activeId !== '' ? (
            <>
              <Button size="small" variant="outline" onClick={() => begin('rename')}>
                {renameLabel}
              </Button>
              <Button size="small" variant="outline" onClick={() => onPin(activeId, !activePinned)}>
                {activePinned ? unpinLabel : pinLabel}
              </Button>
              <Button
                size="small"
                variant="outline"
                disabled={activeIndex <= 0}
                onClick={() => onMove(activeId, -1)}
              >
                {moveUpLabel}
              </Button>
              <Button
                size="small"
                variant="outline"
                disabled={activeIndex < 0 || activeIndex >= views.length - 1}
                onClick={() => onMove(activeId, 1)}
              >
                {moveDownLabel}
              </Button>
              {/* 共享 / 取消共享：同一条按钮按「有没有发布过」翻文案 */}
              {onPublish || onUnpublish ? (
                <Button
                  size="small"
                  variant="outline"
                  onClick={() =>
                    activePublished ? onUnpublish?.(activeId) : onPublish?.(activeId)
                  }
                >
                  {activePublished ? unshareLabel : shareLabel}
                </Button>
              ) : null}
              <Button size="small" variant="outline" onClick={onRemove}>
                {deleteLabel}
              </Button>
            </>
          ) : null}
        </>
      )}
      {nameError !== '' || hint !== '' ? (
        <span className={nameError !== '' ? 'tds-hint tds-hint-error' : 'tds-hint'}>
          {nameError !== '' ? nameError : hint}
        </span>
      ) : null}
    </div>
  );
}
