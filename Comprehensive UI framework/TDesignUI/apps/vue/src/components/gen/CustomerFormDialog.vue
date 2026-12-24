<script lang="ts" setup>
import { Dialog } from 'tdesign-vue-next';
import { FormSection } from '@tdesignui/ui-kit/vue';
import type { FormField, FormSecondaryAction, FormSelectOption } from '@tdesignui/ui-kit/contract';
import {
  CUSTOMER_LEVEL_OPTIONS,
  CUSTOMER_STATUS_OPTIONS,
  createEmptyCustomerDraft,
  invisibleCustomerFields,
  isCustomerDraftValid,
  toCustomerDraft,
  toCustomerInput,
  validateCustomerDraft,
  type CustomerDraft,
  type CustomerDraftErrors,
  type CustomerInput,
  type CustomerItem,
} from '@tdesignui/demo-domain';
import { allows, uploadFile } from '@tdesignui/shared';
import { useAuth } from '../../useAuth';
import { useI18n } from '../../i18n';
/** 分段：spec 里每个字段声明的 section；没列在这里的字段落在无标题的那一段 */
const FORM_SECTION: Readonly<Record<string, string>> = {
  name: '基本信息',
  owner: '基本信息',
  level: '合作状态',
  status: '合作状态',
  creditLimit: '商业条款',
  usedCredit: '商业条款',
  signedAt: '商业条款',
  note: '备注',
  contracts: '合同',
};

/*
 * 新建 / 编辑共用这一个弹层：列表页与详情页各挂一次。
 * 字段、校验、文案只有这一份；页面只负责「什么时候打开、保存成功后干什么」。
 * 字段级写权限在这里判：没权限的字段照常显示，但控件禁用。
 * 文案全部走字典：字段名、占位、说明、段标题、枚举标签都在 messages 里。
 */
// 弹层内部的文案也走字典：t 每次现读语言，computed 里用它就跟着换
const { t } = useI18n();
// 控件自带的空占位也走字典：字段没写 placeholder 时，日期框、下拉框用的是这两句
const formTexts = computed(() => ({
  datePlaceholder: t('customers.ui.datePlaceholder'),
  selectPlaceholder: t('customers.ui.selectPlaceholder'),
}));
const auth = useAuth();

const props = withDefaults(
  defineProps<{
    visible: boolean;
    /** 传了就按编辑回填，不传 / null 是新建 */
    item?: CustomerItem | null;
    /** 重名检查已占用的名称：编辑时调用方要排除自己 */
    names?: readonly string[];
    /** 关联字段候选项：由页面按读权限加载后传进来，弹层不自己发请求 */
    relationOptions?: Record<string, readonly FormSelectOption[]>;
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
    submitting: false,
    error: '',
    hint: '',
    fieldErrors: () => ({}),
    secondary: undefined,
  },
);

const emit = defineEmits<{
  submit: [input: CustomerInput];
  cancel: [];
  secondary: [input: CustomerInput];
}>();

const draft = ref<CustomerDraft>(createEmptyCustomerDraft());
const errors = ref<CustomerDraftErrors>({});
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
// 看不见的字段（缺读权限）：值根本没拿到，表单里连空输入框都不该有——必填还会把保存卡死
const invisible = computed(() =>
  invisibleCustomerFields((permission) => allows(auth.value, permission)),
);

// 每次打开（或换成另一条）都重建草稿：上一次输了一半的内容不该带到别的记录上
watch(
  () => [props.visible, props.item] as const,
  () => {
    if (!props.visible) return;
    draft.value = props.item ? toCustomerDraft(props.item) : createEmptyCustomerDraft();
    errors.value = {};
    dismissedServerErrors.value = new Set();
    attempted.value = false;
  },
  { immediate: true },
);

const headerText = computed(() =>
  props.item ? t('customers.ui.editTitle', { id: props.item.id }) : t('customers.ui.create'),
);

const formFields = computed<FormField[]>(() =>
  (
    [
      {
        key: 'name',
        type: 'input',

        label: t('customers.field.name'),
        value: draft.value.name,
        placeholder: t('customers.form.name.placeholder'),
        hint: t('customers.form.name.hint'),
        error: shown.value.name,
      },
      {
        key: 'owner',
        type: 'input',

        label: t('customers.field.owner'),
        value: draft.value.owner,
        placeholder: t('customers.form.owner.placeholder'),
        hint: t('customers.form.owner.hint'),
        error: shown.value.owner,
      },
      {
        key: 'level',
        type: 'tags',
        label: t('customers.field.level'),
        options: CUSTOMER_LEVEL_OPTIONS.map((option) => option.value),
        value: draft.value.level,
        text: (value) => t(`customers.enum.level.${value}`),
        error: shown.value.level,
      },
      {
        key: 'status',
        type: 'tags',
        label: t('customers.field.status'),
        options: CUSTOMER_STATUS_OPTIONS.map((option) => option.value),
        value: draft.value.status,
        text: (value) => t(`customers.enum.status.${value}`),
        error: shown.value.status,
      },
      {
        key: 'creditLimit',
        type: 'input',
        inputType: 'number',
        label: t('customers.field.creditLimit'),
        value: draft.value.creditLimit,
        placeholder: t('customers.form.creditLimit.placeholder'),
        hint: t('customers.form.creditLimit.hint'),
        error: shown.value.creditLimit,
      },
      {
        key: 'usedCredit',
        type: 'input',
        inputType: 'number',
        label: t('customers.field.usedCredit'),
        value: draft.value.usedCredit,
        placeholder: t('customers.form.usedCredit.placeholder'),
        hint: t('customers.form.usedCredit.hint'),
        error: shown.value.usedCredit,
      },
      {
        key: 'signedAt',
        type: 'input',
        inputType: 'date',
        label: t('customers.field.signedAt'),
        value: draft.value.signedAt,
        placeholder: '',
        hint: t('customers.form.signedAt.hint'),
        error: shown.value.signedAt,
      },
      {
        key: 'note',
        type: 'input',
        inputType: 'textarea',
        label: t('customers.field.note'),
        value: draft.value.note,
        placeholder: t('customers.form.note.placeholder'),
        hint: t('customers.form.note.hint'),
        error: shown.value.note,
      },
      {
        key: 'contracts',
        type: 'attachment',
        label: t('customers.field.contracts'),
        value: draft.value.contracts,
        accept: 'image/*,.pdf',
        maxCount: 3,
        maxSize: 10485760,
        upload: (file) =>
          uploadFile(file, { path: '/upload', accept: 'image/*,.pdf', maxSize: 10485760 }),
        hint: t('customers.form.contracts.hint'),
        error: shown.value.contracts,
      },
    ] as FormField[]
  ).filter((field) => !invisible.value.includes(field.key as keyof CustomerDraft)),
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
  // 段标题也走字典：spec 里的段名是键的一部分，切语言时同一段整块换掉。
  // 段标题跟段里第一个字段同名时（如「处理备注」段下的「处理备注」字段），标题只是把同一句话说两遍，省掉
  return groups.map((group) => {
    const title = group.title === '' ? '' : t(`customers.section.${group.title}`);
    const redundant = title !== '' && title === group.fields[0]?.label;
    return { title: redundant ? '' : title, fields: group.fields };
  });
});

function onFieldChange(key: string, value: string) {
  draft.value = { ...draft.value, [key]: value } as CustomerDraft;
  // 这个字段改了，服务端上一条针对它的意见就作废
  if (!dismissedServerErrors.value.has(key)) {
    dismissedServerErrors.value = new Set([...dismissedServerErrors.value, key]);
  }
  if (attempted.value)
    errors.value = validateCustomerDraft(draft.value, props.names, invisible.value, t);
}

function submit() {
  attempted.value = true;
  // 新一次保存从头算：上次失败后改过的字段，这次服务端再说什么就照单全收
  dismissedServerErrors.value = new Set();
  errors.value = validateCustomerDraft(draft.value, props.names, invisible.value, t);
  if (!isCustomerDraftValid(errors.value)) return;
  emit('submit', toCustomerInput(draft.value, invisible.value));
}

// 备用动作与保存走同一套校验：草稿不合法就别往服务端送
function submitSecondary() {
  attempted.value = true;
  dismissedServerErrors.value = new Set();
  errors.value = validateCustomerDraft(draft.value, props.names, invisible.value, t);
  if (!isCustomerDraftValid(errors.value)) return;
  emit('secondary', toCustomerInput(draft.value, invisible.value));
}
</script>

<template>
  <Dialog
    v-if="props.visible"
    visible
    :header="headerText"
    :footer="false"
    width="760px"
    @close="emit('cancel')"
  >
    <FormSection
      :fields="formFields"
      :sections="formSections"
      :columns="2"
      :error="props.error"
      :submitting="props.submitting"
      :hint="props.hint"
      :secondary="props.secondary"
      :texts="formTexts"
      :submit-label="t('customers.ui.save')"
      :cancel-label="t('customers.ui.cancel')"
      @change="onFieldChange"
      @submit="submit"
      @secondary="submitSecondary"
      @cancel="emit('cancel')"
    />
  </Dialog>
</template>
