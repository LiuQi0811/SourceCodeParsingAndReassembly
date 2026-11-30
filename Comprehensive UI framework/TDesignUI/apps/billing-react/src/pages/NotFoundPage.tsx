import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ErrorState } from '@tdesignui/ui-kit/react';

// 未匹配的路径落到这里：显示实际访问的地址，顺手给一条回首页的路
export default function NotFoundPage(): ReactNode {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <ErrorState
      title="页面不存在"
      description={`地址 ${location.pathname} 没有对应的页面，可能是链接写错了，或者这个页面已经被移除。`}
      actionLabel="回到首页"
      onAction={() => void navigate('/')}
    />
  );
}
