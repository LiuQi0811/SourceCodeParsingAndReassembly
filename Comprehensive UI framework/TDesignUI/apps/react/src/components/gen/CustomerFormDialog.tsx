import { useEffect, useState } from 'react';
import { Dialog } from 'tdesign-react';
import { FormSection } from '@tdesignui/ui-kit/react';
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
export interface CustomerFormDialogProps {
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
  onSubmit: (input: CustomerInput) => void;
  onCancel: () => void;
  onSecondary?: (input: CustomerInput) => void;
}

/*
 * 新建 / 编辑共用这一个弹层：列表页与详情页各挂一次。
 * 字段、校验、文案只有这一份；页面只负责「什么时候打开、保存成功后干什么」。
 */
export function CustomerFormDialog({
  visible,
  item = null,
  names = [],
  submitting = false,
  error = '',
  hint = '',
  fieldErrors = {},
  secondary,
  onSubmit,
  onCancel,
  onSecondary,
}: CustomerFormDialogProps) {
  // 弹层内部的文案也走字典：字段名、占位、说明、段标题、枚举标签都在 messages 里
  const { t } = useI18n();
  // 控件自带的空占位也走字典：字段没写 placeholder 时，日期框、下拉框用的是这两句
  const formTexts = {
    datePlaceholder: t('customers.ui.datePlaceholder'),
    selectPlaceholder: t('customers.ui.selectPlaceholder'),
  };
  const auth = useAuth();
  const [draft, setDraft] = useState<CustomerDraft>(createEmptyCustomerDraft);
  const [errors, setErrors] = useState<CustomerDraftErrors>({});
  const [attempted, setAttempted] = useState(false);
  // 服务端 422 的字段级错误：改哪个字段就把哪个从「已撤掉」里划掉
  const [dismissed, setDismissed] = useState<readonly string[]>([]);
  const serverErrors = Object.fromEntries(
    Object.entries(fieldErrors).filter(([key]) => !dismissed.includes(key)),
  );
  // 没点过保存之前不标红：一打开就满屏错误很吓人
  const shown = attempted ? { ...serverErrors, ...errors } : {};
  // 看不见的字段（缺读权限）：值根本没拿到，表单里连空输入框都不该有——必填还会把保存卡死
  const invisible = invisibleCustomerFields((permission) => allows(auth, permission));

  // 每次打开（或换成另一条）都重建草稿：上一次输了一半的内容不该带到别的记录上
  useEffect(() => {
    if (!visible) return;
    // 打开瞬间对齐到入参：这是「属性 → 表单草稿」的同步，不是渲染派生
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(item ? toCustomerDraft(item) : createEmptyCustomerDraft());
    setErrors({});
    setAttempted(false);
    setDismissed([]);
  }, [visible, item]);

  const formFields: FormField[] = (
    [
      {
        key: 'name',
        type: 'input',

        label: t('customers.field.name'),
        value: draft.name,
        placeholder: t('customers.form.name.placeholder'),
        hint: t('customers.form.name.hint'),
        error: shown.name,
      },
      {
        key: 'owner',
        type: 'input',

        label: t('customers.field.owner'),
        value: draft.owner,
        placeholder: t('customers.form.owner.placeholder'),
        hint: t('customers.form.owner.hint'),
        error: shown.owner,
      },
      {
        key: 'level',
        type: 'tags',
        label: t('customers.field.level'),
        options: CUSTOMER_LEVEL_OPTIONS.map((option) => option.value),
        value: draft.level,
        text: (value) => t(`customers.enum.level.${value}`),
        error: shown.level,
      },
      {
        key: 'status',
        type: 'tags',
        label: t('customers.field.status'),
        options: CUSTOMER_STATUS_OPTIONS.map((option) => option.value),
        value: draft.status,
        text: (value) => t(`customers.enum.status.${value}`),
        error: shown.status,
      },
      {
        key: 'creditLimit',
        type: 'input',
        inputType: 'number',
        label: t('customers.field.creditLimit'),
        value: draft.creditLimit,
        placeholder: t('customers.form.creditLimit.placeholder'),
        hint: t('customers.form.creditLimit.hint'),
        error: shown.creditLimit,
      },
      {
        key: 'usedCredit',
        type: 'input',
        inputType: 'number',
        label: t('customers.field.usedCredit'),
        value: draft.usedCredit,
        placeholder: t('customers.form.usedCredit.placeholder'),
        hint: t('customers.form.usedCredit.hint'),
        error: shown.usedCredit,
      },
      {
        key: 'signedAt',
        type: 'input',
        inputType: 'date',
        label: t('customers.field.signedAt'),
        value: draft.signedAt,
        placeholder: '',
        hint: t('customers.form.signedAt.hint'),
        error: shown.signedAt,
      },
      {
        key: 'note',
        type: 'input',
        inputType: 'textarea',
        label: t('customers.field.note'),
        value: draft.note,
        placeholder: t('customers.form.note.placeholder'),
        hint: t('customers.form.note.hint'),
        error: shown.note,
      },
      {
        key: 'contracts',
        type: 'attachment',
        label: t('customers.field.contracts'),
        value: draft.contracts,
        accept: 'image/*,.pdf',
        maxCount: 3,
        maxSize: 10485760,
        upload: (file) =>
          uploadFile(file, { path: '/upload', accept: 'image/*,.pdf', maxSize: 10485760 }),
        hint: t('customers.form.contracts.hint'),
        error: shown.contracts,
      },
    ] as FormField[]
  ).filter((field) => !invisible.includes(field.key as keyof CustomerDraft));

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
      const title = group.title === '' ? '' : t(`customers.section.${group.title}`);
      const redundant = title !== '' && title === group.fields[0]?.label;
      return { title: redundant ? '' : title, fields: group.fields };
    });
  })();

  const onFieldChange = (key: string, value: string) => {
    const next = { ...draft, [key]: value } as CustomerDraft;
    setDraft(next);
    // 这个字段改了，服务端上一条针对它的意见就作废
    setDismissed((prev) => (prev.includes(key) ? prev : [...prev, key]));
    if (attempted) setErrors(validateCustomerDraft(next, names, invisible, t));
  };

  const submit = () => {
    setAttempted(true);
    // 新一次保存从头算：上次失败后改过的字段，这次服务端再说什么就照单全收
    setDismissed([]);

    const nextErrors = validateCustomerDraft(draft, names, invisible, t);
    setErrors(nextErrors);
    if (!isCustomerDraftValid(nextErrors)) return;
    onSubmit(toCustomerInput(draft, invisible));
  };

  // 备用动作与保存走同一套校验：草稿不合法就别往服务端送
  const submitSecondary = () => {
    setAttempted(true);
    setDismissed([]);

    const nextErrors = validateCustomerDraft(draft, names, invisible, t);
    setErrors(nextErrors);
    if (!isCustomerDraftValid(nextErrors)) return;
    onSecondary?.(toCustomerInput(draft, invisible));
  };

  if (!visible) return null;

  return (
    <Dialog
      visible
      header={item ? t('customers.ui.editTitle', { id: item.id }) : t('customers.ui.create')}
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
        submitLabel={t('customers.ui.save')}
        cancelLabel={t('customers.ui.cancel')}
        onChange={onFieldChange}
        onSubmit={submit}
        onSecondary={submitSecondary}
        onCancel={onCancel}
      />
    </Dialog>
  );
}
