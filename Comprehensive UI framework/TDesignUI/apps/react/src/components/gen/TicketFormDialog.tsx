import { useEffect, useState, useRef } from 'react';
import { Dialog } from 'tdesign-react';
import { FormSection } from '@tdesignui/ui-kit/react';
import type {
  FormField,
  FormSecondaryAction,
  FormSelectOption,
  FormSelectSearch,
  FormSelectCascade,
} from '@tdesignui/ui-kit/contract';
import {
  TICKET_PRIORITY_OPTIONS,
  TICKET_STATUS_OPTIONS,
  createEmptyTicketDraft,
  isTicketDraftValid,
  toTicketDraft,
  toTicketInput,
  validateTicketDraft,
  getCustomer,
  type TicketRelatedFacts,
  type TicketDraft,
  type TicketDraftErrors,
  type TicketInput,
  type TicketItem,
} from '@tdesignui/demo-domain';
import { allows, uploadFile } from '@tdesignui/shared';
import { useAuth } from '../../useAuth';
import { useI18n } from '../../i18n';
/** 声明了 dependsOn 的字段：主字段变了按这个清单重算候选 */
const CASCADED_FIELDS = [{ key: 'ccCustomerIds', multiple: true }] as const;

/** 分段：spec 里每个字段声明的 section；没列在这里的字段落在无标题的那一段 */
const FORM_SECTION: Readonly<Record<string, string>> = {
  title: '基本信息',
  owner: '基本信息',
  priority: '处理安排',
  status: '处理安排',
  hours: '处理安排',
  dueAt: '处理安排',
  customerId: '关联客户',
  ccCustomerIds: '关联客户',
  note: '处理备注',
  attachments: '处理备注',
};
export interface TicketFormDialogProps {
  visible: boolean;
  /** 传了就按编辑回填，不传 / null 是新建 */
  item?: TicketItem | null;
  /** 重名检查已占用的名称：编辑时调用方要排除自己 */
  names?: readonly string[];
  /** 关联字段候选项：由页面按读权限加载后传进来，弹层不自己发请求 */
  relationOptions?: Record<string, readonly FormSelectOption[]>;
  /** 关联字段的远程搜索：页面按读权限给，没给就退回静态下拉 */
  relationSearches?: Record<string, FormSelectSearch>;
  /** 级联候选：页面按读权限给，弹层按依赖字段的值重算 */
  relationCascades?: Record<string, FormSelectCascade>;
  submitting?: boolean;
  error?: string;
  hint?: string;
  /** 服务端 422 的字段级错误：标在对应输入框上，改动那个字段就撤掉 */
  fieldErrors?: Record<string, string>;
  /** 备用动作（如 409 后「仍然保存我的」）：页面给不给决定渲不渲染 */
  secondary?: FormSecondaryAction;
  onSubmit: (input: TicketInput) => void;
  onCancel: () => void;
  onSecondary?: (input: TicketInput) => void;
}

/*
 * 新建 / 编辑共用这一个弹层：列表页与详情页各挂一次。
 * 字段、校验、文案只有这一份；页面只负责「什么时候打开、保存成功后干什么」。
 */
export function TicketFormDialog({
  visible,
  item = null,
  names = [],
  relationOptions = {},
  relationSearches = {},
  relationCascades = {},
  submitting = false,
  error = '',
  hint = '',
  fieldErrors = {},
  secondary,
  onSubmit,
  onCancel,
  onSecondary,
}: TicketFormDialogProps) {
  // 弹层内部的文案也走字典：字段名、占位、说明、段标题、枚举标签都在 messages 里
  const { t } = useI18n();
  // 控件自带的空占位也走字典：字段没写 placeholder 时，日期框、下拉框用的是这两句
  const formTexts = {
    datePlaceholder: t('tickets.ui.datePlaceholder'),
    selectPlaceholder: t('tickets.ui.selectPlaceholder'),
  };
  const auth = useAuth();
  const [draft, setDraft] = useState<TicketDraft>(createEmptyTicketDraft);
  const [errors, setErrors] = useState<TicketDraftErrors>({});
  const [attempted, setAttempted] = useState(false);
  // 服务端 422 的字段级错误：改哪个字段就把哪个从「已撤掉」里划掉
  const [dismissed, setDismissed] = useState<readonly string[]>([]);
  const serverErrors = Object.fromEntries(
    Object.entries(fieldErrors).filter(([key]) => !dismissed.includes(key)),
  );
  // 没点过保存之前不标红：一打开就满屏错误很吓人
  const shown = attempted ? { ...serverErrors, ...errors } : {};

  // 每次打开（或换成另一条）都重建草稿：上一次输了一半的内容不该带到别的记录上
  useEffect(() => {
    if (!visible) return;
    // 打开瞬间对齐到入参：这是「属性 → 表单草稿」的同步，不是渲染派生
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(item ? toTicketDraft(item) : createEmptyTicketDraft());
    setErrors({});
    setAttempted(false);
    setDismissed([]);
  }, [visible, item]);
  // 级联候选：主字段变了就重新问一遍；之前选中、但已经不在候选里的编号要清掉
  const cascadeParent = draft.customerId;
  const cascadeSeq = useRef(0);
  const [cascadeOptions, setCascadeOptions] = useState<Record<string, readonly FormSelectOption[]>>(
    {},
  );
  useEffect(() => {
    const mine = ++cascadeSeq.current;
    void (async () => {
      for (const item of CASCADED_FIELDS) {
        const cascade = relationCascades[item.key];
        if (!cascade) continue;
        const parent = String(cascadeParent ?? '');
        try {
          const next = await cascade.load(parent);
          // 慢了半拍的旧请求别覆盖新结果
          if (mine !== cascadeSeq.current) return;
          setCascadeOptions((current) => ({ ...current, [item.key]: next }));
          setDraft((current) => {
            const raw = current[item.key];
            const kept = item.multiple
              ? raw
                  .split(',')
                  .map((id) => id.trim())
                  .filter((id) => id !== '' && next.some((option) => option.value === id))
                  .join(',')
              : next.some((option) => option.value === raw)
                ? raw
                : '';
            return kept === raw ? current : { ...current, [item.key]: kept };
          });
        } catch {
          // 取不到就留着上一份候选，别让字段突然空掉
          continue;
        }
      }
    })();
  }, [relationCascades, cascadeParent]);

  // 跨实体规则：条件要看关联记录上的那几列。选中记录变了就取回来（按 id 缓存，不重复请求）；
  // 取不到（没读权限 / 接口挂了）这条规则本地不判——服务端仍会拦，422 会回填到字段上。
  const RULE_RELATIONS = [
    { key: 'customerId', multiple: false, get: getCustomer, fields: ['level'] },
    { key: 'ccCustomerIds', multiple: true, get: getCustomer, fields: ['level'] },
  ] as const;
  const ruleFactsCache = useRef(new Map<string, Record<string, string>>());
  const ruleFactsSeq = useRef(0);

  // 取一条记录上规则要看的那几列；失败就返回 undefined，调用方跳过这条规则（宁可漏报不误报）
  const loadRuleRecord = async (
    key: string,
    id: string,
    get: (id: string) => Promise<unknown>,
    fields: readonly string[],
  ): Promise<Record<string, string> | undefined> => {
    const cacheKey = key + ':' + id;
    const cached = ruleFactsCache.current.get(cacheKey);
    if (cached) return cached;
    try {
      const row = await get(id);
      if (!row) return undefined;
      const source = row as unknown as Record<string, unknown>;
      const entry: Record<string, string> = {};
      for (const field of fields) entry[field] = String(source[field] ?? '');
      ruleFactsCache.current.set(cacheKey, entry);
      return entry;
    } catch {
      return undefined;
    }
  };

  const resolveRuleFacts = async (value: TicketDraft): Promise<TicketRelatedFacts> => {
    const facts: TicketRelatedFacts = {};
    for (const relation of RULE_RELATIONS) {
      const raw = String(value[relation.key] ?? '').trim();
      if (raw === '') continue;
      // 单选就是那一份；多选是逗号分隔的编号串，逐个取回来拼成「编号 → 那几列」
      const ids = relation.multiple
        ? raw
            .split(',')
            .map((id) => id.trim())
            .filter((id) => id !== '')
        : [raw];
      const selected: Record<string, Record<string, string>> = {};
      for (const id of ids) {
        const entry = await loadRuleRecord(relation.key, id, relation.get, relation.fields);
        if (entry) selected[id] = entry;
      }
      if (Object.keys(selected).length === 0) continue;
      facts[relation.key] = selected;
    }
    return facts;
  };

  // 试过保存之后每次改动都重算：先取关联记录，再跑校验（慢的那次别覆盖新的）
  const revalidate = async (next: TicketDraft) => {
    const mine = ++ruleFactsSeq.current;
    const facts = await resolveRuleFacts(next);
    if (mine !== ruleFactsSeq.current) return;
    setErrors(validateTicketDraft(next, names, facts, t));
  };

  const formFields: FormField[] = [
    {
      key: 'title',
      type: 'input',

      label: t('tickets.field.title'),
      value: draft.title,
      placeholder: t('tickets.form.title.placeholder'),
      hint: t('tickets.form.title.hint'),
      error: shown.title,
    },
    {
      key: 'owner',
      type: 'input',

      label: t('tickets.field.owner'),
      value: draft.owner,
      placeholder: t('tickets.form.owner.placeholder'),
      hint: t('tickets.form.owner.hint'),
      error: shown.owner,
    },
    {
      key: 'priority',
      type: 'tags',
      label: t('tickets.field.priority'),
      options: TICKET_PRIORITY_OPTIONS.map((option) => option.value),
      value: draft.priority,
      text: (value) => t(`tickets.enum.priority.${value}`),
      error: shown.priority,
    },
    {
      key: 'status',
      type: 'tags',
      label: t('tickets.field.status'),
      options: TICKET_STATUS_OPTIONS.map((option) => option.value),
      value: draft.status,
      text: (value) => t(`tickets.enum.status.${value}`),
      error: shown.status,
    },
    {
      key: 'hours',
      type: 'input',
      inputType: 'number',
      label: t('tickets.field.hours'),
      value: draft.hours,
      placeholder: t('tickets.form.hours.placeholder'),
      hint: t('tickets.form.hours.hint'),
      error: shown.hours,
    },
    {
      key: 'dueAt',
      type: 'input',
      inputType: 'date',
      label: t('tickets.field.dueAt'),
      value: draft.dueAt,
      placeholder: '',
      hint: t('tickets.form.dueAt.hint'),
      error: shown.dueAt,
    },
    {
      key: 'customerId',
      type: 'select',
      label: t('tickets.field.customerId'),
      value: draft.customerId,
      options: relationOptions.customerId ?? [],
      search: relationSearches.customerId,
      placeholder: t('tickets.form.customerId.placeholder'),
      hint: t('tickets.form.customerId.hint'),
      error: shown.customerId,
    },
    {
      key: 'ccCustomerIds',
      type: 'select',
      label: t('tickets.field.ccCustomerIds'),
      value: draft.ccCustomerIds,
      options: cascadeOptions.ccCustomerIds ?? relationOptions.ccCustomerIds ?? [],
      search: relationSearches.ccCustomerIds,
      multiple: true,
      placeholder: t('tickets.form.ccCustomerIds.placeholder'),
      hint: t('tickets.form.ccCustomerIds.hint'),
      error: shown.ccCustomerIds,
    },
    {
      key: 'note',
      type: 'input',
      inputType: 'textarea',
      label: t('tickets.field.note'),
      value: draft.note,
      placeholder: t('tickets.form.note.placeholder'),
      hint: t('tickets.form.note.hint'),
      readonly: !allows(auth, 'tickets:note'),
      error: shown.note,
    },
    {
      key: 'attachments',
      type: 'attachment',
      label: t('tickets.field.attachments'),
      value: draft.attachments,
      accept: 'image/*,.pdf,.docx,.xlsx,.zip',
      maxCount: 3,
      maxSize: 5242880,
      upload: (file) =>
        uploadFile(file, {
          path: '/upload',
          accept: 'image/*,.pdf,.docx,.xlsx,.zip',
          maxSize: 5242880,
        }),
      hint: t('tickets.form.attachments.hint'),
      error: shown.attachments,
    },
  ] as FormField[];

  // 分段：给 FormSection 的 sections，标题与顺序都由 spec 定
  const formSections = (() => {
    // 顺序＝字段第一次出现的顺序；没写 section 的落在无标题那一段
    const groups: { title: string; fields: FormField[] }[] = [];
    for (const field of formFields) {
      const title = FORM_SECTION[field.key] ?? '';
      const found = groups.find((group) => group.title === title);
      if (found) found.fields.push(field);
      else groups.push({ title, fields: [field] });
    }
    // 段标题也走字典：spec 里的段名是键的一部分，切语言时同一段整块换掉。
    // 段标题跟段里第一个字段同名时（如「处理备注」段下的「处理备注」字段），标题只是把同一句话说两遍，省掉
    return groups.map((group) => {
      const title = group.title === '' ? '' : t(`tickets.section.${group.title}`);
      const redundant = title !== '' && title === group.fields[0]?.label;
      return { title: redundant ? '' : title, fields: group.fields };
    });
  })();

  const onFieldChange = (key: string, value: string) => {
    const next = { ...draft, [key]: value } as TicketDraft;
    setDraft(next);
    // 这个字段改了，服务端上一条针对它的意见就作废
    setDismissed((prev) => (prev.includes(key) ? prev : [...prev, key]));
    if (attempted) void revalidate(next);
  };

  const submit = async () => {
    setAttempted(true);
    // 新一次保存从头算：上次失败后改过的字段，这次服务端再说什么就照单全收
    setDismissed([]);
    const facts = await resolveRuleFacts(draft);
    const nextErrors = validateTicketDraft(draft, names, facts, t);
    setErrors(nextErrors);
    if (!isTicketDraftValid(nextErrors)) return;
    onSubmit(toTicketInput(draft));
  };

  // 备用动作与保存走同一套校验：草稿不合法就别往服务端送
  const submitSecondary = async () => {
    setAttempted(true);
    setDismissed([]);
    const facts = await resolveRuleFacts(draft);
    const nextErrors = validateTicketDraft(draft, names, facts, t);
    setErrors(nextErrors);
    if (!isTicketDraftValid(nextErrors)) return;
    onSecondary?.(toTicketInput(draft));
  };

  if (!visible) return null;

  return (
    <Dialog
      visible
      header={item ? t('tickets.ui.editTitle', { id: item.id }) : t('tickets.ui.create')}
      footer={false}
      width="760px"
      onClose={onCancel}
    >
      <FormSection
        fields={formFields}
        sections={formSections}
        columns={2}
        error={error}
        submitting={submitting}
        hint={hint}
        secondary={secondary}
        texts={formTexts}
        submitLabel={t('tickets.ui.save')}
        cancelLabel={t('tickets.ui.cancel')}
        onChange={onFieldChange}
        onSubmit={submit}
        onSecondary={submitSecondary}
        onCancel={onCancel}
      />
    </Dialog>
  );
}
