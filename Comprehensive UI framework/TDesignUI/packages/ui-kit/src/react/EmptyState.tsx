import type { ReactNode } from 'react';
import { Empty } from 'tdesign-react';

export interface EmptyStateProps {
  description: string;
}

export function EmptyState({ description }: EmptyStateProps): ReactNode {
  return (
    <div className="tds-empty">
      <Empty description={description} />
    </div>
  );
}
