<script lang="ts" setup>
import { Dialog } from 'tdesign-vue-next';
import { FormSection } from '@tdesignui/ui-kit/vue';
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
  ticketPriorityLabel,
  ticketStatusLabel,
  getCustomer,
  type TicketRelatedFacts,
  type TicketDraft,
  type TicketDraftErrors,
  type TicketInput,
  type TicketItem,
  type TicketPriority,
  type TicketStatus,
} from '@tdesignui/demo-domain';
import { allows } from '@tdesignui/shared';
import { useAuth } from '../../useAuth';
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
};

/*
 * 新建 / 编辑共用这一个弹层：列表页与详情页各挂一次。
 * 字段、校验、文案只有这一份；页面只负责「什么时候打开、保存成功后干什么」。
 * 字段级写权限在这里判：没权限的字段照常显示，但控件禁用。
 */
const auth = useAuth();

const props = withDefaults(
  defineProps<{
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
  }>(),
  {
    item: null,
    names: () => [],
    relationOptions: () => ({}),
    relationSearches: () => ({}),
    relationCascades: () => ({}),
    submitting: false,
    error: '',
    hint: '',
    fieldErrors: () => ({}),
    secondary: undefined,
  },
);

const emit = defineEmits<{
  submit: [input: TicketInput];
  cancel: [];
  secondary: [input: TicketInput];
}>();

const draft = ref<TicketDraft>(createEmptyTicketDraft());
const errors = ref<TicketDraftErrors>({});
// 服务端说「这个字段不合格」的那几条：改哪个字段就把哪个撤掉，不用等下一次保存
const dismissedServerErrors = ref<Set<string>>(new Set());
const serverErrors = computed<Record<string, string>>(() =>
  Object.fromEntries(
    Object.entries(props.fieldErrors ?? {}).filter(
      ([key]) => !dismissedServerErrors.value.has(key),
    ),
  ),
);
// 没点过保存之前不标红：一打开就满屏错误很吓人
const attempted = ref(false);
const shown = computed(() => (attempted.value ? { ...serverErrors.value, ...errors.value } : {}));

// 每次打开（或换成另一条）都重建草稿：上一次输了一半的内容不该带到别的记录上
watch(
  () => [props.visible, props.item] as const,
  () => {
    if (!props.visible) return;
    draft.value = props.item ? toTicketDraft(props.item) : createEmptyTicketDraft();
    errors.value = {};
    dismissedServerErrors.value = new Set();
    attempted.value = false;
  },
  { immediate: true },
);

// 级联候选：主字段变了就重新问一遍；之前选中、但已经不在候选里的编号要清掉，
// 否则会把「这家客户已经不适用」的旧值原样存回去
const cascadeOptions = ref<Record<string, readonly FormSelectOption[]>>({});
const CASCADED_FIELDS = [{ key: 'ccCustomerIds', multiple: true }] as const;
let cascadeSeq = 0;
watch(
  () => [draft.value.customerId] as const,
  async () => {
    const mine = ++cascadeSeq;
    for (const item of CASCADED_FIELDS) {
      const cascade = props.relationCascades[item.key];
      if (!cascade) continue;
      const parent = String(draft.value[cascade.dependsOn as keyof TicketDraft] ?? '');
      try {
        const next = await cascade.load(parent);
        // 慢了半拍的旧请求别覆盖新结果
        if (mine !== cascadeSeq) return;
        cascadeOptions.value = { ...cascadeOptions.value, [item.key]: next };
        const raw = draft.value[item.key];
        const kept = item.multiple
          ? raw
              .split(',')
              .map((id) => id.trim())
              .filter((id) => id !== '' && next.some((option) => option.value === id))
              .join(',')
          : next.some((option) => option.value === raw)
            ? raw
            : '';
        if (kept !== raw) draft.value = { ...draft.value, [item.key]: kept };
      } catch {
        // 取不到就留着上一份候选，别让字段突然空掉
        continue;
      }
    }
  },
  { immediate: true },
);

// 跨实体规则：条件要看关联记录上的那几列。选中记录变了就取回来（按 id 缓存，不重复请求）；
// 取不到（没读权限 / 接口挂了）这条规则本地不判——服务端仍会拦，422 会回填到字段上。
const RULE_RELATIONS = [
  { key: 'customerId', multiple: false, get: getCustomer, fields: ['level'] },
  { key: 'ccCustomerIds', multiple: true, get: getCustomer, fields: ['level'] },
] as const;
const ruleFactsCache = new Map<string, Record<string, string>>();
let ruleFactsSeq = 0;

// 取一条记录上规则要看的那几列；失败就返回 undefined，调用方跳过这条规则（宁可漏报不误报）
async function loadRuleRecord(
  key: string,
  id: string,
  get: (id: string) => Promise<unknown>,
  fields: readonly string[],
): Promise<Record<string, string> | undefined> {
  const cacheKey = key + ':' + id;
  const cached = ruleFactsCache.get(cacheKey);
  if (cached) return cached;
  try {
    const row = await get(id);
    if (!row) return undefined;
    const source = row as unknown as Record<string, unknown>;
    const entry: Record<string, string> = {};
    for (const field of fields) entry[field] = String(source[field] ?? '');
    ruleFactsCache.set(cacheKey, entry);
    return entry;
  } catch {
    return undefined;
  }
}

async function resolveRuleFacts(value: TicketDraft): Promise<TicketRelatedFacts> {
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
}

// 试过保存之后每次改动都重算：先取关联记录，再跑校验
async function revalidate() {
  const mine = ++ruleFactsSeq;
  const facts = await resolveRuleFacts(draft.value);
  if (mine !== ruleFactsSeq) return;
  errors.value = validateTicketDraft(draft.value, props.names, facts);
}

const headerText = computed(() => (props.item ? '编辑工单 · ' + props.item.id : '新建工单'));

const formFields = computed<FormField[]>(
  () =>
    [
      {
        key: 'title',
        type: 'input',

        label: '工单标题',
        value: draft.value.title,
        placeholder: '一句话说清问题，2-30 个字',
        hint: '工单标题必填，2-30 个字，不能与已有工单重名',
        error: shown.value.title,
      },
      {
        key: 'owner',
        type: 'input',

        label: '负责人',
        value: draft.value.owner,
        placeholder: '最多 10 个字',
        hint: '填写实际处理人',
        error: shown.value.owner,
      },
      {
        key: 'priority',
        type: 'tags',
        label: '优先级',
        options: TICKET_PRIORITY_OPTIONS.map((option) => option.value),
        value: draft.value.priority,
        text: (value) => ticketPriorityLabel(value as TicketPriority),
        error: shown.value.priority,
      },
      {
        key: 'status',
        type: 'tags',
        label: '状态',
        options: TICKET_STATUS_OPTIONS.map((option) => option.value),
        value: draft.value.status,
        text: (value) => ticketStatusLabel(value as TicketStatus),
        error: shown.value.status,
      },
      {
        key: 'hours',
        type: 'input',
        inputType: 'number',
        label: '预计工时（小时）',
        value: draft.value.hours,
        placeholder: '0.5-999 之间',
        hint: '按小时估，支持小数',
        error: shown.value.hours,
      },
      {
        key: 'dueAt',
        type: 'input',
        inputType: 'date',
        label: '截止日期',
        value: draft.value.dueAt,
        placeholder: '',
        hint: '日期选择器，存成 2026-12-01',
        error: shown.value.dueAt,
      },
      {
        key: 'customerId',
        type: 'select',
        label: '客户',
        value: draft.value.customerId,
        options: props.relationOptions.customerId ?? [],
        search: props.relationSearches.customerId,
        placeholder: '选择客户档案',
        hint: '下拉来自 customers 业务，可不填',
        error: shown.value.customerId,
      },
      {
        key: 'ccCustomerIds',
        type: 'select',
        label: '抄送客户',
        value: draft.value.ccCustomerIds,
        options: cascadeOptions.value.ccCustomerIds ?? props.relationOptions.ccCustomerIds ?? [],
        search: props.relationSearches.ccCustomerIds,
        multiple: true,
        placeholder: '搜索客户名称，可多选',
        hint: '保存时通知这些客户，可不填',
        error: shown.value.ccCustomerIds,
      },
      {
        key: 'note',
        type: 'input',
        inputType: 'textarea',
        label: '处理备注',
        value: draft.value.note,
        placeholder: '排查过程、影响范围，最多 200 个字',
        hint: '多行文本，可不填',
        readonly: !allows(auth.value, 'tickets:note'),
        error: shown.value.note,
      },
    ] as FormField[],
);

// 分段：给 FormSection 的 sections，标题与顺序都由 spec 定
const formSections = computed(() => {
  // 顺序＝字段第一次出现的顺序；没写 section 的落在无标题那一段
  const groups: { title: string; fields: FormField[] }[] = [];
  for (const field of formFields.value) {
    const title = FORM_SECTION[field.key] ?? '';
    const found = groups.find((group) => group.title === title);
    if (found) found.fields.push(field);
    else groups.push({ title, fields: [field] });
  }
  return groups;
});

function onFieldChange(key: string, value: string) {
  draft.value = { ...draft.value, [key]: value } as TicketDraft;
  // 这个字段改了，服务端上一条针对它的意见就作废
  if (!dismissedServerErrors.value.has(key)) {
    dismissedServerErrors.value = new Set([...dismissedServerErrors.value, key]);
  }
  if (attempted.value) void revalidate();
}

async function submit() {
  attempted.value = true;
  // 新一次保存从头算：上次失败后改过的字段，这次服务端再说什么就照单全收
  dismissedServerErrors.value = new Set();
  const facts = await resolveRuleFacts(draft.value);
  errors.value = validateTicketDraft(draft.value, props.names, facts);
  if (!isTicketDraftValid(errors.value)) return;
  emit('submit', toTicketInput(draft.value));
}

// 备用动作与保存走同一套校验：草稿不合法就别往服务端送
async function submitSecondary() {
  attempted.value = true;
  dismissedServerErrors.value = new Set();
  const facts = await resolveRuleFacts(draft.value);
  errors.value = validateTicketDraft(draft.value, props.names, facts);
  if (!isTicketDraftValid(errors.value)) return;
  emit('secondary', toTicketInput(draft.value));
}
</script>

<template>
  <Dialog
    v-if="props.visible"
    visible
    :header="headerText"
    :footer="false"
    width="520px"
    @close="emit('cancel')"
  >
    <FormSection
      :fields="formFields"
      :sections="formSections"
      :error="props.error"
      :submitting="props.submitting"
      :hint="props.hint"
      :secondary="props.secondary"
      @change="onFieldChange"
      @submit="submit"
      @secondary="submitSecondary"
      @cancel="emit('cancel')"
    />
  </Dialog>
</template>
