import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DetailPage, TagPicker, Toasts, pushToast } from '@tdesignui/ui-kit/react';
import { TicketFormDialog } from '../components/gen/TicketFormDialog';
import { useI18n } from '../i18n';
import type {
  DetailField,
  FormSelectOption,
  FormSelectSearch,
  FormSelectCascade,
  DetailStatus,
  HeroBadge,
  HeroFact,
  HeroMeta,
} from '@tdesignui/ui-kit/contract';
import {
  DEFAULT_TICKET_FILTER,
  ticketQueryFromSearch,
  fetchTickets,
  getTicket,
  fetchTicketActivity,
  patchTicket,
  updateTicket,
  type TicketInput,
  type TicketActivity,
  type TicketPatch,
  TICKET_ACTIVITY_LIMIT,
  ticketStatusTheme,
  type TicketPriority,
  type TicketStatus,
  CUSTOMER_PERMISSION_READ,
  DEFAULT_CUSTOMER_FILTER,
  fetchCustomers,
  getCustomer,
  ccCustomerIdsCascadeQuery,
  type CustomerItem,
  type TicketItem,
} from '@tdesignui/demo-domain';
import {
  allows,
  csvStamp,
  dateWithDelta,
  downloadCsv,
  isHttpError,
  parseAttachments,
  readFieldErrors,
  safeBackTarget,
  toCsv,
} from '@tdesignui/shared';
import { useAuth } from '../useAuth';
/** 详情分段：字段键 → 段标题（编号 / 状态 / 更新时间归页头，不在这里） */
const DETAIL_SECTION: Readonly<Record<string, string>> = {
  title: '基本信息',
  owner: '基本信息',
  priority: '处理安排',
  dueAt: '处理安排',
  customerId: '关联客户',
  ccCustomerIds: '关联客户',
  note: '处理备注',
  attachments: '处理备注',
};

/** 工单详情：字段只读展示，编辑走与列表页同一个弹层；数据来自 getTicket（后端或样例），404 落到「不存在」 */
export interface TicketDetailPageProps {
  /** 手写层扩展点：追加到生成字段之后，只读展示 */
  extraFields?: DetailField[];
}

export default function TicketDetailPage({ extraFields = [] }: TicketDetailPageProps) {
  // 详情页的标题与按钮文案也走字典，切语言时跟着换
  const { t } = useI18n();
  // 详情页的枚举展示也走字典：键与列表页的枚举单元格是同一批
  const priorityText = (value: TicketPriority) => t(`tickets.enum.priority.${value}`);
  const statusText = (value: TicketStatus) => t(`tickets.enum.status.${value}`);
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [item, setItem] = useState<TicketItem | null>(null);
  const [status, setStatus] = useState<DetailStatus>('loading');
  const [error, setError] = useState('');
  // 上下条要用的相邻记录（编号 + 名字）：详情页没有列表 store，取一次放这儿
  const [siblings, setSiblings] = useState<readonly { id: string; label: string }[]>([]);
  // 保存成功后加一，让下面的加载 effect 重新取这一条
  const [reloadToken, setReloadToken] = useState(0);

  // 关联字段的名称：与列表页同一套降级策略，没有读权限就显示编号
  const auth = useAuth();
  const [customerIdOptions, setCustomerIdOptions] = useState<FormSelectOption[]>([]);
  const customerIdLabel = (id: string) =>
    customerIdOptions.find((option) => option.value === id)?.label ??
    (id || t('tickets.ui.emptyCell'));
  const [ccCustomerIdsOptions, setCcCustomerIdsOptions] = useState<FormSelectOption[]>([]);
  const ccCustomerIdsLabel = (ids: string) =>
    ids === ''
      ? t('tickets.ui.emptyCell')
      : ids
          .split(',')
          .map((id) => ccCustomerIdsOptions.find((option) => option.value === id)?.label ?? id)
          .join(t('tickets.ui.listSeparator'));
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
      placeholder: t('tickets.form.customerId.searchPlaceholder'),
      emptyHint: t('tickets.form.customerId.searchEmpty'),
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
      placeholder: t('tickets.form.ccCustomerIds.searchPlaceholder'),
      emptyHint: t('tickets.form.ccCustomerIds.searchEmpty'),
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
        setError(err instanceof Error ? err.message : t('tickets.ui.loadFailed'));
        setStatus('error');
      });
    return () => {
      alive = false;
    };
    // t 是随语言换的 useCallback：放进依赖会在切语言时重取一遍，只为一句错误文案不值当
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, reloadToken]);
  /*
   * 相邻记录：与主体并行取，拿到就用；拿不到只是少一条上下条，详情照常看。
   * 顺序跟着「进来前那一屏」的筛选与排序走 —— 列表按状态筛过、按截止日期排过，这里就按同一套编号；
   * 一律用默认筛选的话，从「处理中」那屏点进来点「下一条」会跳到别屏的单子。没带 from 就退回默认筛选。
   */
  // 查询串取成字符串进依赖：直接放 searchParams 每次渲染都是新对象，会一直重取
  const fromSearch = searchParams.get('from') ?? '';
  useEffect(() => {
    let alive = true;
    void fetchTickets(ticketQueryFromSearch(fromSearch))
      .then((page) => {
        if (!alive) return;
        setSiblings(page.rows.map((row) => ({ id: row.id, label: String(row.title ?? '') })));
      })
      .catch(() => {
        if (alive) setSiblings([]);
      });
    return () => {
      alive = false;
    };
  }, [id, reloadToken, fromSearch]);
  // 页头事实里有 when.via：要判的是关联记录上的字段，那条记录得单独取一趟
  const [factCustomer, setFactCustomer] = useState<CustomerItem | null>(null);
  const [factCcCustomer, setFactCcCustomer] = useState<CustomerItem[]>([]);

  const factCustomerKey = item?.customerId ?? '';
  const canReadFactCustomer = allows(auth, CUSTOMER_PERMISSION_READ);
  const factCcCustomerKey = item?.ccCustomerIds ?? '';
  const canReadFactCcCustomer = allows(auth, CUSTOMER_PERMISSION_READ);
  // 取页头事实要判的那几条关联记录。取不到（没读权限 / 已被删）就当条件不成立：
  // 页头说的是「要不要现在处理」，判不准的时候不如不出现。
  // 没有 id / 没权限时什么都不做：条件表达式自己会拿 id 比对，旧记录对不上就是 null
  useEffect(() => {
    let alive = true;
    if (factCustomerKey !== '' && canReadFactCustomer) {
      void getCustomer(factCustomerKey)
        .then((next) => {
          if (alive) setFactCustomer(next);
        })
        .catch(() => {
          if (alive) setFactCustomer(null);
        });
    }
    if (factCcCustomerKey !== '' && canReadFactCcCustomer) {
      // 多选关联：点到的几家一起取，一家都没成功也只是一只空数组
      void Promise.all(factCcCustomerKey.split(',').map((id) => getCustomer(id).catch(() => null)))
        .then((rows) => {
          if (alive) setFactCcCustomer(rows.filter((row): row is CustomerItem => row !== null));
        })
        .catch(() => {
          if (alive) setFactCcCustomer([]);
        });
    }
    return () => {
      alive = false;
    };
  }, [factCustomerKey, canReadFactCustomer, factCcCustomerKey, canReadFactCcCustomer]);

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
        setSaveError(t('tickets.ui.saveFailed'));
        return;
      }
      closeDialog();
      setReloadToken((token) => token + 1);
      // 详情页改完也要回一句：弹层关上就什么都没说，人不敢确定已经落库
      pushToast(t('tickets.ui.saved', { name: String(input.title ?? '') }));
    } catch (err) {
      // 409：打开这一条之后别人先改了——不拿草稿盖别人，但草稿留着，让人自己决定要不要覆盖
      if (isHttpError(err) && err.status === 409 && !force) {
        setPendingInput(input);
        setSaveError(t('tickets.ui.conflictHint'));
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
            : t('tickets.ui.saveFailed'),
      );
    } finally {
      setSaving(false);
    }
  };

  // 「仍然保存我的」：用的是撞冲突时的草稿，不是刷新后弹层里看到的那份
  const saveAnyway = (input: TicketInput) => {
    void save(pendingInput ?? input, true);
  };

  /*
   * 处理记录：谁在什么时候把哪个字段从什么改成了什么。
   * 平时只读；每条流水能撤回一条（改回它之前的取值），撤回本身也会变成一条新流水。
   */
  const [activityRows, setActivityRows] = useState<TicketActivity[]>([]);
  const [activityStatus, setActivityStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  // 正在撤回的那条：按钮置灰用，也顺手挡住连点发出的第二个请求
  const [revertingId, setRevertingId] = useState('');
  const [activityError, setActivityError] = useState('');

  useEffect(() => {
    let alive = true;
    // 换记录时要先回到「取着呢」。effect 里同步 setState 会被 lint 拦，挪进微任务
    queueMicrotask(() => {
      if (alive) setActivityStatus('loading');
    });
    void fetchTicketActivity(id)
      .then((rows) => {
        if (!alive) return;
        // 只留最近几条：这块讲「最近发生了什么」，再往前翻是审计日志的事
        setActivityRows(rows.slice(0, TICKET_ACTIVITY_LIMIT));
        setActivityStatus('ready');
      })
      .catch(() => {
        if (!alive) return;
        setActivityRows([]);
        setActivityStatus('error');
      });
    return () => {
      alive = false;
    };
    // 保存过（reloadToken 变了）和换记录都要重取；这条流水不跟语言走，所以不依赖 t
  }, [id, reloadToken]);

  // 处理记录里的值：枚举查字典、长文本（备注这类）截一下，空值统一说「—」。
  // 服务端记的是原始值，怎么念给用户听是前端的事，两端同一份口径
  function activityValueLabel(field: string, value: string): string {
    if (value === '') return t('tickets.ui.emptyCell');
    const text = value.length > 40 ? `${value.slice(0, 40)}…` : value;
    switch (field) {
      case 'priority':
        return priorityText(text as TicketPriority);
      case 'status':
        return statusText(text as TicketStatus);
      default:
        return text;
    }
  }

  // 字段名走列名字典；万一服务端新加了字段、前端字典还没跟上，就显示 key 本身，别把这条流水藏掉
  function activityFieldLabel(field: string): string {
    const key = `tickets.field.${field}`;
    const label = t(key);
    return label === key ? field : label;
  }
  // 这条流水说的是哪个字段，现在等于什么：只在「值没再被人动过」时才允许撤回
  function currentValueOf(field: string): string {
    const data = item as unknown as Record<string, unknown> | null;
    return String(data?.[field] ?? '');
  }

  // 撤回的前提：这条之前有值（新建那条 from 是空串，没得回）、现在仍是它改成的那个值。
  // 中间被人再改过就不给撤 —— 撤回去等于把别人后来的改动一起抹掉
  function canRevert(row: TicketActivity): boolean {
    return row.from !== '' && row.to !== row.from && currentValueOf(row.field) === row.to;
  }

  // 流水里的值一律是字符串，写回时按字段本来的类型还原
  function activityPatchValue(field: string, value: string): string | number {
    switch (field) {
      case 'hours':
        // 流水里记的是字符串，落库要还原成数字，否则 12 会被当成 `'12'` 写回去
        return Number(value);
      default:
        return value;
    }
  }

  // 撤回：把这条改回它之前的取值。写回本身也是一次改动 —— 服务端会再记一条流水，
  // 所以「撤回过」也看得见，历史里不留一个无声的空洞
  const revertEntry = async (entry: { id: string; field: string; from: string }) => {
    if (!item || revertingId !== '') return;
    setRevertingId(entry.id);
    setActivityError('');
    try {
      // 带上打开这条时的版本号：中途别人又改过，后端 409 拦下来，而不是把我这份盖上去
      await patchTicket(
        item.id,
        { [entry.field]: activityPatchValue(entry.field, entry.from) } as TicketPatch,
        item.updatedAt,
      );
      pushToast(t('tickets.ui.reverted', { field: activityFieldLabel(entry.field) }));
      // 重新拉这一条：值回来了，流水里也多出「改回去」那一条
      setReloadToken((token) => token + 1);
    } catch (err) {
      setActivityError(err instanceof Error ? err.message : t('tickets.ui.revertFailed'));
    } finally {
      setRevertingId('');
    }
  };

  // 一条流水拼成一句话：字段名与取值都查字典，切语言时跟着重算
  const activityItems = activityRows.map((row) => ({
    id: row.id,
    // 原始时间，给 <time datetime> 用
    raw: row.at,
    // 列表上只显示 MM-DD HH:mm：年份在这种「最近发生」的流水里没信息量
    at: row.at.slice(5, 16),
    // 撤回要改回的是「这条之前的那个值」：字段名与旧值原样交给撤回函数
    field: row.field,
    from: row.from,
    // 导出要分开的三样：谁改的、改前、改后（句子里是拼好的，文件里要各占一列）
    actor: row.actor || t('tickets.ui.activityAnonymous'),
    fromText: activityValueLabel(row.field, row.from),
    toText: activityValueLabel(row.field, row.to),
    revertable: canRevert(row),
    text: t('tickets.ui.activityLine', {
      actor: row.actor || t('tickets.ui.activityAnonymous'),
      field: activityFieldLabel(row.field),
      from: activityValueLabel(row.field, row.from),
      to: activityValueLabel(row.field, row.to),
    }),
  }));

  /*
   * 按字段筛流水：一条单子被改过十来次之后，「工时到底被谁动过」在时间线里根本捞不出来。
   * 选项只列真的出现过记录的字段 —— 从没被改过的字段摆在筛选项里只是噪音。
   */
  const [activityFieldFilter, setActivityFieldFilter] = useState<string>('all');
  const activityFieldOptions = ['all', ...new Set(activityRows.map((row) => row.field))];
  const activityFieldText = (value: string) =>
    value === 'all' ? t('tickets.ui.activityAllFields') : activityFieldLabel(value);
  // 筛出来的那几条：按钮与时间不变，只是换了一种看法
  const activityVisible =
    activityFieldFilter === 'all'
      ? activityItems
      : activityItems.filter((entry) => entry.field === activityFieldFilter);

  /*
   * 导出一份处理记录：要复盘「这单被谁来回拨过」的时候，屏幕上只能看，带不走。
   * 导的是「现在筛出来的那几条」—— 屏幕上看到什么，文件里就是什么；
   * 时间用原始值，导出不该丢年份与秒。
   */
  const exportActivity = () => {
    if (activityVisible.length === 0) return;
    const header = [
      t('tickets.activity.colAt'),
      t('tickets.activity.colActor'),
      t('tickets.activity.colField'),
      t('tickets.activity.colFrom'),
      t('tickets.activity.colTo'),
    ];
    const body = activityVisible.map((entry) => [
      entry.raw,
      entry.actor,
      activityFieldLabel(entry.field),
      entry.fromText,
      entry.toText,
    ]);
    downloadCsv(
      `tickets-activity-${item?.id ?? 'unknown'}-${csvStamp()}.csv`,
      toCsv([header, ...body]),
    );
  };

  const fields: DetailField[] = item
    ? [
        { key: 'title', label: t('tickets.field.title'), value: item.title },
        { key: 'owner', label: t('tickets.field.owner'), value: item.owner },
        { key: 'priority', label: t('tickets.field.priority'), value: priorityText(item.priority) },
        ...(['open', 'doing'].includes(item.status) &&
        ['active', 'paused'].includes(
          (factCustomer?.id === item?.customerId ? factCustomer : null)?.['status'] ?? '',
        )
          ? []
          : [{ key: 'dueAt', label: t('tickets.field.dueAt'), value: item.dueAt }]),
        {
          key: 'customerId',
          label: t('tickets.field.customerId'),
          value: customerIdLabel(item.customerId),
          href: item.customerId
            ? '/customers/' + encodeURIComponent(String(item.customerId))
            : undefined,
        },
        ...((factCcCustomer ?? [])
          .filter((one) => (item?.ccCustomerIds ?? '').split(',').includes(one.id))
          .some((one) => ['pending'].includes(one?.['status'] ?? ''))
          ? []
          : [
              {
                key: 'ccCustomerIds',
                label: t('tickets.field.ccCustomerIds'),
                value: ccCustomerIdsLabel(item.ccCustomerIds),
              },
            ]),
        { key: 'note', label: t('tickets.field.note'), value: item.note, wide: true },
        {
          key: 'attachments',
          label: t('tickets.field.attachments'),
          value: '',
          attachments: parseAttachments(item.attachments),
          attachmentsEmpty: t('tickets.ui.noAttachment'),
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
      const label = title === '' ? '' : t(`tickets.section.${title}`);
      const redundant = label !== '' && label === fields[0]?.label;
      return { title: redundant ? '' : label, fields };
    });
  })();
  // 页头：状态胶囊 + 元信息（编号 · 更新时间）。数据还没回来就不传，别先闪一个空胶囊
  const heroBadge: HeroBadge | undefined = item
    ? { label: statusText(item.status), theme: ticketStatusTheme(item.status) }
    : undefined;
  const heroMeta: HeroMeta[] = item
    ? [
        { label: t('tickets.ui.id'), value: item.id },
        { label: t('tickets.ui.updatedAtFull'), value: item.updatedAt },
      ]
    : [];
  // 页头关键事实：hours / dueAt（有条件） / ccCustomerIds（有条件） 这些决定「要不要现在处理」的数字，从字段区提到标题下面
  const heroFacts: HeroFact[] = item
    ? [
        { label: t('tickets.field.hours'), value: item.hours.toLocaleString('zh-CN') },
        ...(['open', 'doing'].includes(item.status) &&
        ['active', 'paused'].includes(
          (factCustomer?.id === item?.customerId ? factCustomer : null)?.['status'] ?? '',
        )
          ? [{ label: t('tickets.field.dueAt'), value: dateWithDelta(item.dueAt, t) }]
          : []),
        ...((factCcCustomer ?? [])
          .filter((one) => (item?.ccCustomerIds ?? '').split(',').includes(one.id))
          .some((one) => ['pending'].includes(one?.['status'] ?? ''))
          ? [
              {
                label: t('tickets.field.ccCustomerIds'),
                value: ccCustomerIdsLabel(item.ccCustomerIds),
              },
            ]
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
    `/tickets/${nextId}${from ? `?from=${encodeURIComponent(from)}` : ''}`;
  const neighborAt = (offset: number) => {
    const row = siblingIndex < 0 ? undefined : siblings[siblingIndex + offset];
    return row ? { label: row.label, href: neighborHref(row.id), hint: row.id } : undefined;
  };
  const neighbors =
    item && siblingIndex >= 0
      ? {
          prev: neighborAt(-1),
          next: neighborAt(1),
          position: t('tickets.ui.positionIn', {
            index: siblingIndex + 1,
            total: siblings.length,
          }),
          // 到头那一侧留个方向词，只画灰箭头会被读成破折号
          labels: {
            prev: t('tickets.ui.prevItem'),
            next: t('tickets.ui.nextItem'),
          },
        }
      : undefined;

  return (
    <>
      <DetailPage
        title={t('tickets.detailTitle')}
        subtitle={t('tickets.detailSubtitle')}
        badge={heroBadge}
        meta={heroMeta}
        facts={heroFacts}
        backLabel={t('tickets.backLabel')}
        actionLabel={t('tickets.editLabel')}
        fields={allFields}
        sections={detailSections}
        neighbors={neighbors}
        status={status}
        error={error}
        onBack={() => navigate(safeBackTarget(searchParams.get('from'), '/tickets'))}
        onAction={openEdit}
        onFollow={(href) => navigate(href)}
      />
      {/* 处理记录：一行一条，最近的在最上；能撤回的那条右侧挂按钮，其余只有一句话 */}
      <section className="tds-activity" aria-labelledby="tds-activity-title">
        <header className="tds-activity-head">
          <h2 id="tds-activity-title" className="tds-activity-title">
            {t('tickets.activity.title')}
          </h2>
          {activityStatus === 'ready' ? (
            <span className="tds-activity-count">
              {t('tickets.ui.activityCount', { count: activityVisible.length })}
            </span>
          ) : null}
          {/* 导出这一屏：复盘要带走一份，屏幕上只能看 */}
          {activityStatus === 'ready' && activityVisible.length > 0 ? (
            <button type="button" className="tds-activity-export" onClick={exportActivity}>
              {t('tickets.ui.activityExport')}
            </button>
          ) : null}
        </header>
        {/* 只有一个字段被改过时没有可筛的东西：那一行不出现，省得摆一排只有一个选项 */}
        {activityFieldOptions.length > 2 ? (
          <TagPicker
            label=""
            options={activityFieldOptions}
            selected={activityFieldFilter}
            text={activityFieldText}
            inline
            onPick={(value) => setActivityFieldFilter(value)}
          />
        ) : null}
        {activityStatus === 'loading' ? (
          <p className="tds-activity-note">{t('tickets.ui.loading')}</p>
        ) : activityStatus === 'error' ? (
          <p className="tds-activity-note">{t('tickets.ui.activityFailed')}</p>
        ) : activityVisible.length === 0 ? (
          <p className="tds-activity-note">
            {activityFieldFilter === 'all'
              ? t('tickets.ui.activityEmpty')
              : t('tickets.ui.activityFilterEmpty')}
          </p>
        ) : (
          <ol className="tds-activity-list">
            {activityVisible.map((entry) => (
              <li key={entry.id} className="tds-activity-item">
                <span className="tds-activity-dot" aria-hidden="true" />
                <p className="tds-activity-line">{entry.text}</p>
                {entry.revertable ? (
                  <button
                    type="button"
                    className="tds-activity-revert"
                    title={t('tickets.ui.revertHint')}
                    disabled={revertingId === entry.id}
                    onClick={() => void revertEntry(entry)}
                  >
                    {revertingId === entry.id ? t('tickets.ui.reverting') : t('tickets.ui.revert')}
                  </button>
                ) : null}
                <time className="tds-activity-time" dateTime={entry.raw}>
                  {entry.at}
                </time>
              </li>
            ))}
          </ol>
        )}
        {activityError !== '' ? (
          <p className="tds-activity-note is-error" role="alert">
            {activityError}
          </p>
        ) : null}
      </section>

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
          pendingInput
            ? { label: t('tickets.ui.forceSave'), note: t('tickets.ui.forceSaveNote') }
            : undefined
        }
        hint={t('tickets.ui.reloadHint')}
        onSubmit={save}
        onSecondary={saveAnyway}
        onCancel={closeDialog}
      />

      {/* 详情页保存成功也回一句，和列表页同一个队列 */}
      <Toasts />
    </>
  );
}
