import { Button } from 'tdesign-react';
import type { ReactNode } from 'react';
import type { ErrorStateProps } from '../contract';

export interface ErrorStateReactProps extends ErrorStateProps {
  onAction?: () => void;
}

export function ErrorState({
  title = '这一页没能渲染出来',
  description = '页面渲染时抛了错，已经记录到浏览器控制台。',
  detail = '',
  actionLabel,
  onAction,
}: ErrorStateReactProps): ReactNode {
  return (
    <div className="tds-error" role="alert">
      <div className="tds-error-icon" aria-hidden="true">
        !
      </div>
      <h2 className="tds-error-title">{title}</h2>
      <p className="tds-error-desc">{description}</p>
      {detail ? <pre className="tds-error-detail">{detail}</pre> : null}
      {actionLabel ? (
        <div className="tds-error-actions">
          <Button theme="primary" variant="outline" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
