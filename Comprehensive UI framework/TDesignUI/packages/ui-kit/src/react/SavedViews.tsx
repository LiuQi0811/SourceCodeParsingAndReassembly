import { Button, Select } from 'tdesign-react';
import type { SavedViewsProps } from '../contract';

// 视图条：选一个存过的视图，或者把眼前这屏存下来。查询串怎么用、存到哪，组件都不管
export interface SavedViewsReactProps extends SavedViewsProps {
  onApply: (id: string) => void;
  onSave: () => void;
  onRemove: () => void;
}

export function SavedViews({
  views,
  activeId = '',
  placeholder = '选择视图',
  saveLabel = '存为视图',
  deleteLabel = '删除视图',
  hint = '',
  onApply,
  onSave,
  onRemove,
}: SavedViewsReactProps) {
  return (
    <div className="tds-views">
      {views.length > 0 ? (
        <Select
          size="small"
          clearable
          value={activeId}
          placeholder={placeholder}
          options={views.map((view) => ({ label: view.name, value: view.id }))}
          onChange={(value) => {
            if (typeof value === 'string' && value !== '') onApply(value);
          }}
        />
      ) : null}
      <Button size="small" variant="outline" onClick={onSave}>
        {saveLabel}
      </Button>
      <Button size="small" variant="outline" disabled={activeId === ''} onClick={onRemove}>
        {deleteLabel}
      </Button>
      {hint ? <span className="tds-hint">{hint}</span> : null}
    </div>
  );
}
