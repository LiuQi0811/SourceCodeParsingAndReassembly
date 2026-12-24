import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DetailPage, RelatedList, Toasts, pushToast } from '@tdesignui/ui-kit/react';
import { CustomerFormDialog } from '../components/gen/CustomerFormDialog';
import { useI18n } from '../i18n';
import type {
  DetailField,
  RelatedRow,
  DetailStatus,
  HeroBadge,
  HeroFact,
  HeroMeta,
} from '@tdesignui/ui-kit/contract';
import {
  DEFAULT_CUSTOMER_FILTER,
  customerQueryFromSearch,
  fetchCustomers,
  getCustomer,
  updateCustomer,
  type CustomerInput,
  customerStatusTheme,
  type CustomerLevel,
  type CustomerStatus,
  DEFAULT_TICKET_FILTER,
  fetchTickets,
  TICKET_PERMISSION_READ,
  ticketStatusTheme,
  type TicketItem,
  type CustomerItem,
} from '@tdesignui/demo-domain';
import {
  allows,
  amountWithRatio,
  isHttpError,
  parseAttachments,
  readFieldErrors,
  safeBackTarget,
} from '@tdesignui/shared';
import { useAuth } from '../useAuth';
/** 详情分段：字段键 → 段标题（编号 / 状态 / 更新时间归页头，不在这里） */
const DETAIL_SECTION: Readonly<Record<string, string>> = {
  name: '基本信息',
  owner: '基本信息',
  usedCredit: '商业条款',
  signedAt: '商业条款',
  note: '备注',
  contracts: '合同',
};

/** 客户详情：字段只读展示，编辑走与列表页同一个弹层；数据来自 getCustomer（后端或样例），404 落到「不存在」 */
export interface CustomerDetailPageProps {
  /** 手写层扩展点：追加到生成字段之后，只读展示 */
  extraFields?: DetailField[];
}

export default function CustomerDetailPage({ extraFields = [] }: CustomerDetailPageProps) {
  // 详情页的标题与按钮文案也走字典，切语言时跟着换
  const { t } = useI18n();
  // 详情页的枚举展示也走字典：键与列表页的枚举单元格是同一批
  const levelText = (value: CustomerLevel) => t(`customers.enum.level.${value}`);
  const statusText = (value: CustomerStatus) => t(`customers.enum.status.${value}`);
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [item, setItem] = useState<CustomerItem | null>(null);
  const [status, setStatus] = useState<DetailStatus>('loading');
  const [error, setError] = useState('');
  // 上下条要用的相邻记录（编号 + 名字）：详情页没有列表 store，取一次放这儿
  const [siblings, setSiblings] = useState<readonly { id: string; label: string }[]>([]);
  // 保存成功后加一，让下面的加载 effect 重新取这一条
  const [reloadToken, setReloadToken] = useState(0);
  const auth = useAuth();

  // 反向区「该客户的工单」：只取 2 条，多了用「看全部」引到那边已经筛好的列表
  const [relatedTicketsRows, setRelatedTicketsRows] = useState<RelatedRow[]>([]);
  const [relatedTicketsTotal, setRelatedTicketsTotal] = useState(0);
  const [relatedTicketsLoading, setRelatedTicketsLoading] = useState(false);
  const [relatedTicketsError, setRelatedTicketsError] = useState('');
  const relatedTicketsId = item?.id ?? '';
  // 依赖里放布尔：auth 对象每次渲染都是新的，直接放进依赖会一直重取
  const canReadRelatedTickets = allows(auth, TICKET_PERMISSION_READ);

  useEffect(() => {
    let alive = true;
    // 没读权限就不问：宁可这一块空着，也别让人看见一行「无权查看」
    if (!relatedTicketsId || !canReadRelatedTickets) {
      // effect 里不直接 setState：换一条记录时用一次微任务把上一块清掉，界面上看不出差别
      queueMicrotask(() => {
        if (!alive) return;
        setRelatedTicketsError('');
        setRelatedTicketsRows([]);
        setRelatedTicketsTotal(0);
      });
      return () => {
        alive = false;
      };
    }
    queueMicrotask(() => {
      if (alive) setRelatedTicketsLoading(true);
    });
    void fetchTickets({
      ...DEFAULT_TICKET_FILTER,
      customerId: relatedTicketsId,
      page: 1,
      pageSize: 2,
      sorts: 'dueAt:asc',
    })
      .then((page) => {
        if (!alive) return;
        setRelatedTicketsError('');
        setRelatedTicketsRows(
          page.rows.map((row: TicketItem) => ({
            key: row.id,
            title: row.title,
            href: `/tickets/${encodeURIComponent(row.id)}`,
            meta: row.dueAt,
            tag: {
              text: t(`tickets.enum.status.${row.status}`),
              theme: ticketStatusTheme(row.status),
            },
          })),
        );
        setRelatedTicketsTotal(page.total);
      })
      .catch((err: unknown) => {
        // 主体已经画出来了，这一块取不到就只在这里说一句，别把整页翻成错误态
        if (!alive) return;
        setRelatedTicketsError(
          err instanceof Error ? err.message : t('customers.ui.relatedFailed'),
        );
      })
      .finally(() => {
        if (alive) setRelatedTicketsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [relatedTicketsId, canReadRelatedTickets, reloadToken, t]);
  // 权限变了（多半是刚点「刷新权限」）：重新取这一条，新字段才会出现在回包里
  const permissionSig = auth.user?.permissions.join('|') ?? '';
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
        setError(err instanceof Error ? err.message : t('customers.ui.loadFailed'));
        setStatus('error');
      });
    return () => {
      alive = false;
    };
    // t 是随语言换的 useCallback：放进依赖会在切语言时重取一遍，只为一句错误文案不值当
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, reloadToken, permissionSig]);
  /*
   * 相邻记录：与主体并行取，拿到就用；拿不到只是少一条上下条，详情照常看。
   * 顺序跟着「进来前那一屏」的筛选与排序走 —— 列表按状态筛过、按截止日期排过，这里就按同一套编号；
   * 一律用默认筛选的话，从「处理中」那屏点进来点「下一条」会跳到别屏的单子。没带 from 就退回默认筛选。
   */
  // 查询串取成字符串进依赖：直接放 searchParams 每次渲染都是新对象，会一直重取
  const fromSearch = searchParams.get('from') ?? '';
  useEffect(() => {
    let alive = true;
    void fetchCustomers(customerQueryFromSearch(fromSearch))
      .then((page) => {
        if (!alive) return;
        setSiblings(page.rows.map((row) => ({ id: row.id, label: String(row.name ?? '') })));
      })
      .catch(() => {
        if (alive) setSiblings([]);
      });
    return () => {
      alive = false;
    };
  }, [id, reloadToken, fromSearch]);

  /*
   * 编辑：与列表页共用同一个弹层（生成的 CustomerFormDialog），字段和校验都没有第二份。
   * 保存成功就重新取这一条，页面上看到的是服务端回来的值，不是本地草稿。
   */
  const [dialogVisible, setDialogVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  // 服务端 422 的字段级错误：详情页没有列表 store，自己留一份给弹层
  const [saveFieldErrors, setSaveFieldErrors] = useState<Record<string, string>>({});
  // 撞过 409 的那份草稿：弹层刷新成服务端的值之后，覆盖保存仍然用这一份
  const [pendingInput, setPendingInput] = useState<CustomerInput | null>(null);
  // 弹层回填用的是「打开那一刻」的这条记录：409 之后详情会刷新，但草稿不能被冲掉
  const [editBase, setEditBase] = useState<CustomerItem | null>(null);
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
    void fetchCustomers({ ...DEFAULT_CUSTOMER_FILTER, page: 1, pageSize: 200 })
      .then((page) => {
        setDialogNames(page.rows.filter((row) => row.id !== item?.id).map((row) => row.name));
      })
      // 拉不到名单就不拦重名：宁可放过，也别让人连编辑都打不开
      .catch(() => setDialogNames([]));
  };

  const save = async (input: CustomerInput, force = false) => {
    const current = item;
    if (!current || saving) return;
    setSaving(true);
    setSaveError('');
    setSaveFieldErrors({});
    try {
      // force 时不要版本号：这是人已经看过冲突、明确要覆盖对方的改动
      const updated = await updateCustomer(
        current.id,
        input,
        force ? undefined : current.updatedAt,
        force,
      );
      if (!updated) {
        setSaveError(t('customers.ui.saveFailed'));
        return;
      }
      closeDialog();
      setReloadToken((token) => token + 1);
      // 详情页改完也要回一句：弹层关上就什么都没说，人不敢确定已经落库
      pushToast(t('customers.ui.saved', { name: String(input.name ?? '') }));
    } catch (err) {
      // 409：打开这一条之后别人先改了——不拿草稿盖别人，但草稿留着，让人自己决定要不要覆盖
      if (isHttpError(err) && err.status === 409 && !force) {
        setPendingInput(input);
        setSaveError(t('customers.ui.conflictHint'));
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
            : t('customers.ui.saveFailed'),
      );
    } finally {
      setSaving(false);
    }
  };

  // 「仍然保存我的」：用的是撞冲突时的草稿，不是刷新后弹层里看到的那份
  const saveAnyway = (input: CustomerInput) => {
    void save(pendingInput ?? input, true);
  };

  const fields: DetailField[] = item
    ? [
        { key: 'name', label: t('customers.field.name'), value: item.name },
        { key: 'owner', label: t('customers.field.owner'), value: item.owner },
        ...(['active', 'paused'].includes(item.status)
          ? []
          : [
              {
                key: 'usedCredit',
                label: t('customers.field.usedCredit'),
                value:
                  auth && allows(auth, 'customers:credit')
                    ? item.usedCredit.toLocaleString('zh-CN')
                    : t('customers.ui.notAllowed'),
              },
            ]),
        ...(String(item.status ?? '').trim() === 'active'
          ? []
          : [{ key: 'signedAt', label: t('customers.field.signedAt'), value: item.signedAt }]),
        { key: 'note', label: t('customers.field.note'), value: item.note, wide: true },
        {
          key: 'contracts',
          label: t('customers.field.contracts'),
          value: '',
          attachments: parseAttachments(item.contracts),
          attachmentsEmpty: t('customers.ui.noAttachment'),
          wide: true,
        },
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
    // 段标题也走字典：spec 里的段名是键的一部分，切语言时同一段整块换掉。
    // 段标题跟段里第一个字段同名时（如「处理备注」段下的「处理备注」字段），标题只是把同一句话说两遍，省掉
    return order.map((title) => {
      const fields = buckets.get(title) ?? [];
      const label = title === '' ? '' : t(`customers.section.${title}`);
      const redundant = label !== '' && label === fields[0]?.label;
      return { title: redundant ? '' : label, fields };
    });
  })();
  // 页头：状态胶囊 + 元信息（编号 · 更新时间）。数据还没回来就不传，别先闪一个空胶囊
  const heroBadge: HeroBadge | undefined = item
    ? { label: statusText(item.status), theme: customerStatusTheme(item.status) }
    : undefined;
  const heroMeta: HeroMeta[] = item
    ? [
        { label: t('customers.ui.id'), value: item.id },
        { label: t('customers.ui.updatedAtFull'), value: item.updatedAt },
      ]
    : [];
  // 页头关键事实：level / creditLimit / usedCredit（有条件） / signedAt（有条件） 这些决定「要不要现在处理」的数字，从字段区提到标题下面
  const heroFacts: HeroFact[] = item
    ? [
        { label: t('customers.field.level'), value: levelText(item.level) },
        {
          label: t('customers.field.creditLimit'),
          value:
            auth && allows(auth, 'customers:credit')
              ? item.creditLimit.toLocaleString('zh-CN')
              : t('customers.ui.notAllowed'),
        },
        ...(['active', 'paused'].includes(item.status)
          ? [
              {
                label: t('customers.field.usedCredit'),
                value:
                  auth && allows(auth, 'customers:credit') && allows(auth, 'customers:credit')
                    ? amountWithRatio(item.usedCredit, item.creditLimit, t)
                    : t('customers.ui.notAllowed'),
              },
            ]
          : []),
        ...(String(item.status ?? '').trim() === 'active'
          ? [{ label: t('customers.field.signedAt'), value: item.signedAt }]
          : []),
      ]
    : [];

  /*
   * 上一条 / 下一条：href 带着列表传来的 from，
   * 这样从筛过的列表点进来，看完几条再「返回列表」还是原来那一屏。
   */
  const from = searchParams.get('from') ?? '';
  const siblingIndex = item ? siblings.findIndex((row) => row.id === item.id) : -1;
  const neighborHref = (nextId: string) =>
    `/customers/${nextId}${from ? `?from=${encodeURIComponent(from)}` : ''}`;
  const neighborAt = (offset: number) => {
    const row = siblingIndex < 0 ? undefined : siblings[siblingIndex + offset];
    return row ? { label: row.label, href: neighborHref(row.id), hint: row.id } : undefined;
  };
  const neighbors =
    item && siblingIndex >= 0
      ? {
          prev: neighborAt(-1),
          next: neighborAt(1),
          position: t('customers.ui.positionIn', {
            index: siblingIndex + 1,
            total: siblings.length,
          }),
          // 到头那一侧留个方向词，只画灰箭头会被读成破折号
          labels: {
            prev: t('customers.ui.prevItem'),
            next: t('customers.ui.nextItem'),
          },
        }
      : undefined;

  return (
    <>
      <DetailPage
        title={t('customers.detailTitle')}
        subtitle={t('customers.detailSubtitle')}
        badge={heroBadge}
        meta={heroMeta}
        facts={heroFacts}
        backLabel={t('customers.backLabel')}
        actionLabel={t('customers.editLabel')}
        fields={allFields}
        sections={detailSections}
        neighbors={neighbors}
        status={status}
        error={error}
        onBack={() => navigate(safeBackTarget(searchParams.get('from'), '/customers'))}
        onAction={openEdit}
        onFollow={(href) => navigate(href)}
      />

      <RelatedList
        title={t('customers.ui.reverse.tickets.title')}
        rows={relatedTicketsRows}
        total={relatedTicketsTotal}
        loading={relatedTicketsLoading}
        error={relatedTicketsError}
        emptyText={t('customers.ui.reverse.tickets.empty')}
        moreLabel={t('customers.ui.relatedMore', { count: relatedTicketsTotal })}
        onFollow={navigate}
        onMore={() => navigate('/tickets?customerId=' + encodeURIComponent(relatedTicketsId))}
      />

      <CustomerFormDialog
        visible={dialogVisible}
        item={editBase}
        names={dialogNames}
        submitting={saving}
        error={saveError}
        fieldErrors={saveFieldErrors}
        secondary={
          pendingInput
            ? { label: t('customers.ui.forceSave'), note: t('customers.ui.forceSaveNote') }
            : undefined
        }
        hint={t('customers.ui.reloadHint')}
        onSubmit={save}
        onSecondary={saveAnyway}
        onCancel={closeDialog}
      />

      {/* 详情页保存成功也回一句，和列表页同一个队列 */}
      <Toasts />
    </>
  );
}
