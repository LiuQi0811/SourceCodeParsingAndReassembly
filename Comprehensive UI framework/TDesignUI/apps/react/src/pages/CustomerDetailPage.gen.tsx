import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DetailPage } from '@tdesignui/ui-kit/react';
import type { DetailField, DetailStatus } from '@tdesignui/ui-kit/contract';
import {
  getCustomer,
  customerLevelLabel,
  customerStatusLabel,
  customerStatusTheme,
  type CustomerItem,
} from '@tdesignui/demo-domain';
import { safeBackTarget } from '@tdesignui/shared';

/** 客户详情：只读；数据来自 getCustomer（后端或样例），404 落到「不存在」 */
export interface CustomerDetailPageProps {
  /** 手写层扩展点：追加到生成字段之后，只读展示 */
  extraFields?: DetailField[];
}

export default function CustomerDetailPage({ extraFields = [] }: CustomerDetailPageProps) {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [item, setItem] = useState<CustomerItem | null>(null);
  const [status, setStatus] = useState<DetailStatus>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    void getCustomer(id)
      .then((next) => {
        if (!alive) return;
        setItem(next);
        setStatus(next ? 'ready' : 'missing');
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : '加载失败');
        setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [id]);

  const fields: DetailField[] = item
    ? [
        { key: 'id', label: '编号', value: item.id },
        { key: 'name', label: '客户名称', value: item.name },
        { key: 'owner', label: '负责人', value: item.owner },
        { key: 'level', label: '客户等级', value: customerLevelLabel(item.level) },
        {
          key: 'status',
          label: '合作状态',
          value: customerStatusLabel(item.status),
          tag: { text: customerStatusLabel(item.status), theme: customerStatusTheme(item.status) },
        },
        {
          key: 'creditLimit',
          label: '授信额度（元）',
          value: item.creditLimit.toLocaleString('zh-CN'),
        },
        { key: 'signedAt', label: '签约日期', value: item.signedAt },
        { key: 'note', label: '合作备注', value: item.note, wide: true },
        { key: 'updatedAt', label: '更新时间', value: item.updatedAt },
      ]
    : [];

  // 手写层扩展：追加字段排在生成字段之后
  const allFields = [...fields, ...extraFields];

  return (
    <DetailPage
      title="客户详情"
      subtitle="由 gen:feature 生成，只读查看；修改仍在列表页弹层里"
      backLabel="返回列表"
      fields={allFields}
      status={status}
      error={error}
      onBack={() => navigate(safeBackTarget(searchParams.get('from'), '/customers'))}
    />
  );
}
