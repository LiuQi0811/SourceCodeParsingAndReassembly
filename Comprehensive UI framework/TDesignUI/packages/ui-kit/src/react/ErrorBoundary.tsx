import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError, summarizeError, type ErrorSummary } from '@tdesignui/shared';
import type { ErrorBoundaryProps } from '../contract';
import { ErrorState } from './ErrorState';

export interface ErrorBoundaryReactProps extends ErrorBoundaryProps {
  children: ReactNode;
}

interface State {
  fault: ErrorSummary | null;
}

/** React 侧只能用类来实现错误边界；Vue 侧对应 onErrorCaptured 版本 */
export class ErrorBoundary extends Component<ErrorBoundaryReactProps, State> {
  state: State = { fault: null };

  // render 阶段会被反复调用，这里只能是纯函数，落日志放到 componentDidCatch
  static getDerivedStateFromError(error: unknown): State {
    return { fault: summarizeError(error) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    const frame = (info.componentStack ?? '').trim().split('\n')[0]?.trim() ?? '';
    reportError(error, `页面渲染失败（${frame || 'componentStack 不可用'}）`);
  }

  reset = (): void => {
    // React 抛出后已卸载子树，清掉 fault 就会重新挂载，等价于重试
    this.setState({ fault: null });
  };

  render(): ReactNode {
    const { fault } = this.state;
    if (!fault) return this.props.children;

    return (
      <ErrorState
        title={this.props.title}
        description={this.props.description}
        detail={fault.detail ? `${fault.message}\n\n${fault.detail}` : fault.message}
        actionLabel="重试"
        onAction={this.reset}
      />
    );
  }
}
