import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DetailPage } from '@tdesignui/ui-kit/react';
import type { DetailField, FormSelectOption, DetailStatus } from '@tdesignui/ui-kit/contract';
import {
  getTicket,
  ticketPriorityLabel,
  ticketStatusLabel,
  ticketStatusTheme,
  CUSTOMER_PERMISSION_READ,
  DEFAULT_CUSTOMER_FILTER,
  fetchCustomers,
  type TicketItem,
} from '@tdesignui/demo-domain';
import { allows, safeBackTarget } from '@tdesignui/shared';
import { useAuth } from '../useAuth';

/** 工单详情：只读；数据来自 getTicket（后端或样例），404 落到「不存在」 */
export interface TicketDetailPageProps {
  /** 手写层扩展点：追加到生成字段之后，只读展示 */
  extraFields?: DetailField[];
}

export default function TicketDetailPage({ extraFields = [] }: TicketDetailPageProps) {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [item, setItem] = useState<TicketItem | null>(null);
  const [status, setStatus] = useState<DetailStatus>('loading');
  const [error, setError] = useState('');

  // 关联字段的名称：与列表页同一套降级策略，没有读权限就显示编号
  const auth = useAuth();
  const [customerIdOptions, setCustomerIdOptions] = useState<FormSelectOption[]>([]);
  const customerIdLabel = (id: string) =>
    customerIdOptions.find((option) => option.value === id)?.label ?? (id || '—');
  const canReadCustomerId = allows(auth, CUSTOMER_PERMISSION_READ);
  useEffect(() => {
    if (!canReadCustomerId) return undefined;
    let alive = true;
    void fetchCustomers({ ...DEFAULT_CUSTOMER_FILTER, page: 1, pageSize: 100 }).then((page) => {
      if (alive) setCustomerIdOptions(page.rows.map((row) => ({ value: row.id, label: row.name })));
    });
    return () => {
      alive = false;
    };
  }, [canReadCustomerId]);

  useEffect(() => {
    let alive = true;
    void getTicket(id)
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
        { key: 'title', label: '工单标题', value: item.title },
        { key: 'owner', label: '负责人', value: item.owner },
        { key: 'priority', label: '优先级', value: ticketPriorityLabel(item.priority) },
        {
          key: 'status',
          label: '状态',
          value: ticketStatusLabel(item.status),
          tag: { text: ticketStatusLabel(item.status), theme: ticketStatusTheme(item.status) },
        },
        { key: 'hours', label: '预计工时（小时）', value: item.hours.toLocaleString('zh-CN') },
        { key: 'dueAt', label: '截止日期', value: item.dueAt },
        { key: 'customerId', label: '客户', value: customerIdLabel(item.customerId) },
        { key: 'note', label: '处理备注', value: item.note, wide: true },
        { key: 'updatedAt', label: '更新时间', value: item.updatedAt },
      ]
    : [];

  // 手写层扩展：追加字段排在生成字段之后
  const allFields = [...fields, ...extraFields];

  return (
    <DetailPage
      title="工单详情"
      subtitle="由 gen:feature 生成，只读查看；修改仍在列表页弹层里"
      backLabel="返回列表"
      fields={allFields}
      status={status}
      error={error}
      onBack={() => navigate(safeBackTarget(searchParams.get('from'), '/tickets'))}
    />
  );
}
