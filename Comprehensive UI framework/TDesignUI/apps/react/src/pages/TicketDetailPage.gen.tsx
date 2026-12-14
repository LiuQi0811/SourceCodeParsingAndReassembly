import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DetailPage } from '@tdesignui/ui-kit/react';
import { TicketFormDialog } from '../components/gen/TicketFormDialog';
import { useI18n } from '../i18n';
import type {
  DetailField,
  FormSelectOption,
  FormSelectSearch,
  FormSelectCascade,
  DetailStatus,
} from '@tdesignui/ui-kit/contract';
import {
  DEFAULT_TICKET_FILTER,
  fetchTickets,
  getTicket,
  updateTicket,
  type TicketInput,
  ticketPriorityLabel,
  ticketStatusLabel,
  ticketStatusTheme,
  CUSTOMER_PERMISSION_READ,
  DEFAULT_CUSTOMER_FILTER,
  fetchCustomers,
  getCustomer,
  ccCustomerIdsCascadeQuery,
  type TicketItem,
} from '@tdesignui/demo-domain';
import { allows, isHttpError, readFieldErrors, safeBackTarget } from '@tdesignui/shared';
import { useAuth } from '../useAuth';
/** 详情分段：字段键 → 段标题；编号跟第一段走、更新时间跟最后一段走，免得出现只放编号的空段 */
const DETAIL_SECTION: Readonly<Record<string, string>> = {
  id: '基本信息',
  title: '基本信息',
  owner: '基本信息',
  priority: '处理安排',
  status: '处理安排',
  hours: '处理安排',
  dueAt: '处理安排',
  customerId: '关联客户',
  ccCustomerIds: '关联客户',
  note: '处理备注',
  updatedAt: '处理备注',
};

/** 工单详情：字段只读展示，编辑走与列表页同一个弹层；数据来自 getTicket（后端或样例），404 落到「不存在」 */
export interface TicketDetailPageProps {
  /** 手写层扩展点：追加到生成字段之后，只读展示 */
  extraFields?: DetailField[];
}

export default function TicketDetailPage({ extraFields = [] }: TicketDetailPageProps) {
  // 详情页的标题与按钮文案也走字典，切语言时跟着换
  const { t } = useI18n();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [item, setItem] = useState<TicketItem | null>(null);
  const [status, setStatus] = useState<DetailStatus>('loading');
  const [error, setError] = useState('');
  // 保存成功后加一，让下面的加载 effect 重新取这一条
  const [reloadToken, setReloadToken] = useState(0);

  // 关联字段的名称：与列表页同一套降级策略，没有读权限就显示编号
  const auth = useAuth();
  const [customerIdOptions, setCustomerIdOptions] = useState<FormSelectOption[]>([]);
  const customerIdLabel = (id: string) =>
    customerIdOptions.find((option) => option.value === id)?.label ?? (id || '—');
  const [ccCustomerIdsOptions, setCcCustomerIdsOptions] = useState<FormSelectOption[]>([]);
  const ccCustomerIdsLabel = (ids: string) =>
    ids === ''
      ? '—'
      : ids
          .split(',')
          .map((id) => ccCustomerIdsOptions.find((option) => option.value === id)?.label ?? id)
          .join('、');
  const canReadCustomerId = allows(auth, CUSTOMER_PERMISSION_READ);
  const canReadCcCustomerIds = allows(auth, CUSTOMER_PERMISSION_READ);
  useEffect(() => {
    let alive = true;
    if (canReadCustomerId || canReadCcCustomerIds) {
      void fetchCustomers({ ...DEFAULT_CUSTOMER_FILTER, page: 1, pageSize: 100 }).then((page) => {
        const options = page.rows.map((row) => ({ value: row.id, label: row.name }));
        if (!alive) return;
        if (canReadCustomerId) setCustomerIdOptions(options);
        if (canReadCcCustomerIds) setCcCustomerIdsOptions(options);
      });
    }
    return () => {
      alive = false;
    };
  }, [canReadCustomerId, canReadCcCustomerIds]);

  // 弹层里的下拉：详情页也要给候选项，否则编辑时只有编号、没有可选项
  const relationOptions: Record<string, FormSelectOption[]> = {
    customerId: customerIdOptions,
    ccCustomerIds: ccCustomerIdsOptions,
  };

  // 关联字段的远程搜索：敲字后才请求（一次最多 20 条），没有目标表的读权限就不给搜
  const relationSearches: Record<string, FormSelectSearch> = {};
  if (allows(auth, CUSTOMER_PERMISSION_READ)) {
    relationSearches.customerId = {
      run: async (keyword: string) => {
        const page = await fetchCustomers({
          ...DEFAULT_CUSTOMER_FILTER,
          page: 1,
          pageSize: 20,
          keyword,
        });
        return page.rows.map((row) => ({ value: row.id, label: row.name }));
      },
      placeholder: '输入客户名称搜索，如「苏州」',
      emptyHint: '没搜到这个客户',
    };
  }
  if (allows(auth, CUSTOMER_PERMISSION_READ)) {
    relationSearches.ccCustomerIds = {
      run: async (keyword: string) => {
        const page = await fetchCustomers({
          ...DEFAULT_CUSTOMER_FILTER,
          page: 1,
          pageSize: 20,
          keyword,
        });
        return page.rows.map((row) => ({ value: row.id, label: row.name }));
      },
      placeholder: '输入客户名称搜索，可多选',
      emptyHint: '没搜到这个客户',
    };
  }

  // 级联候选：主字段变了才重新取；收窄条件由 <字段>CascadeQuery 在领域层拼好
  const relationCascades: Record<string, FormSelectCascade> = {};
  if (allows(auth, CUSTOMER_PERMISSION_READ)) {
    relationCascades.ccCustomerIds = {
      dependsOn: 'customerId',
      load: async (parentId: string) => {
        const parent = parentId === '' ? null : await getCustomer(parentId);
        if (parentId !== '' && !parent) return [];
        const page = await fetchCustomers(ccCustomerIdsCascadeQuery(parent));
        // 主客户自己不算「抄送对象」
        return page.rows
          .filter((row) => row.id !== parentId)
          .map((row) => ({ value: row.id, label: row.name }));
      },
    };
  }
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
  }, [id, reloadToken]);

  /*
   * 编辑：与列表页共用同一个弹层（生成的 TicketFormDialog），字段和校验都没有第二份。
   * 保存成功就重新取这一条，页面上看到的是服务端回来的值，不是本地草稿。
   */
  const [dialogVisible, setDialogVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  // 服务端 422 的字段级错误：详情页没有列表 store，自己留一份给弹层
  const [saveFieldErrors, setSaveFieldErrors] = useState<Record<string, string>>({});
  // 撞过 409 的那份草稿：弹层刷新成服务端的值之后，覆盖保存仍然用这一份
  const [pendingInput, setPendingInput] = useState<TicketInput | null>(null);
  // 弹层回填用的是「打开那一刻」的这条记录：409 之后详情会刷新，但草稿不能被冲掉
  const [editBase, setEditBase] = useState<TicketItem | null>(null);
  // 重名检查要一份排除自己的名单：详情页没有列表 store，就按分页接口拉一页大的
  const [dialogNames, setDialogNames] = useState<readonly string[]>([]);

  const closeDialog = () => {
    setDialogVisible(false);
    setSaveError('');
    setSaveFieldErrors({});
    setPendingInput(null);
  };

  const openEdit = () => {
    setSaveError('');
    setSaveFieldErrors({});
    setPendingInput(null);
    setEditBase(item);
    setDialogVisible(true);
    void fetchTickets({ ...DEFAULT_TICKET_FILTER, page: 1, pageSize: 200 })
      .then((page) => {
        setDialogNames(page.rows.filter((row) => row.id !== item?.id).map((row) => row.title));
      })
      // 拉不到名单就不拦重名：宁可放过，也别让人连编辑都打不开
      .catch(() => setDialogNames([]));
  };

  const save = async (input: TicketInput, force = false) => {
    const current = item;
    if (!current || saving) return;
    setSaving(true);
    setSaveError('');
    setSaveFieldErrors({});
    try {
      // force 时不要版本号：这是人已经看过冲突、明确要覆盖对方的改动
      const updated = await updateTicket(
        current.id,
        input,
        force ? undefined : current.updatedAt,
        force,
      );
      if (!updated) {
        setSaveError('保存失败，请稍后重试');
        return;
      }
      closeDialog();
      setReloadToken((token) => token + 1);
    } catch (err) {
      // 409：打开这一条之后别人先改了——不拿草稿盖别人，但草稿留着，让人自己决定要不要覆盖
      if (isHttpError(err) && err.status === 409 && !force) {
        setPendingInput(input);
        setSaveError('这条已被别人改过；你改的那版还在，要覆盖对方的改动就点「仍然保存我的」');
        setReloadToken((token) => token + 1);
        return;
      }
      // 422：服务端逐字段说哪里不合格，弹层直接标在对应输入框上
      const fields = isHttpError(err) && err.status === 422 ? readFieldErrors(err.body) : {};
      setSaveFieldErrors(fields);
      // 逐字段都写清楚了，就别在顶部再喊一遍方法和地址
      setSaveError(
        Object.keys(fields).length > 0
          ? ''
          : err instanceof Error
            ? err.message
            : '保存失败，请稍后重试',
      );
    } finally {
      setSaving(false);
    }
  };

  // 「仍然保存我的」：用的是撞冲突时的草稿，不是刷新后弹层里看到的那份
  const saveAnyway = (input: TicketInput) => {
    void save(pendingInput ?? input, true);
  };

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
        { key: 'ccCustomerIds', label: '抄送客户', value: ccCustomerIdsLabel(item.ccCustomerIds) },
        { key: 'note', label: '处理备注', value: item.note, wide: true },
        { key: 'updatedAt', label: '更新时间', value: item.updatedAt },
      ]
    : [];

  // 手写层扩展：追加字段排在生成字段之后
  const allFields = [...fields, ...extraFields];

  // 分段：段标题与顺序都由 spec 定；页面追加的字段（没有 section）落在无标题那段
  const detailSections = (() => {
    const order: string[] = [];
    const buckets = new Map<string, DetailField[]>();
    for (const field of allFields) {
      const title = DETAIL_SECTION[field.key] ?? '';
      const bucket = buckets.get(title);
      if (bucket) bucket.push(field);
      else {
        buckets.set(title, [field]);
        order.push(title);
      }
    }
    return order.map((title) => ({ title, fields: buckets.get(title) ?? [] }));
  })();
  return (
    <>
      <DetailPage
        title={t('tickets.detailTitle')}
        subtitle={t('tickets.detailSubtitle')}
        backLabel={t('tickets.backLabel')}
        actionLabel={t('tickets.editLabel')}
        fields={allFields}
        sections={detailSections}
        status={status}
        error={error}
        onBack={() => navigate(safeBackTarget(searchParams.get('from'), '/tickets'))}
        onAction={openEdit}
      />

      <TicketFormDialog
        visible={dialogVisible}
        item={editBase}
        names={dialogNames}
        relationOptions={relationOptions}
        relationSearches={relationSearches}
        relationCascades={relationCascades}
        submitting={saving}
        error={saveError}
        fieldErrors={saveFieldErrors}
        secondary={
          pendingInput ? { label: '仍然保存我的', note: '会覆盖对方先提交的改动' } : undefined
        }
        hint="保存后会重新读取这一条"
        onSubmit={save}
        onSecondary={saveAnyway}
        onCancel={closeDialog}
      />
    </>
  );
}
