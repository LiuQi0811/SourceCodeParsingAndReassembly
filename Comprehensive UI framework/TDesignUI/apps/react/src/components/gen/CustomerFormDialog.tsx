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
  customerLevelLabel,
  customerStatusLabel,
  type CustomerDraft,
  type CustomerDraftErrors,
  type CustomerInput,
  type CustomerItem,
  type CustomerLevel,
  type CustomerStatus,
} from '@tdesignui/demo-domain';
import { allows } from '@tdesignui/shared';
import { useAuth } from '../../useAuth';
/** 分段：spec 里每个字段声明的 section；没列在这里的字段落在无标题的那一段 */
const FORM_SECTION: Readonly<Record<string, string>> = {
  name: '基本信息',
  owner: '基本信息',
  level: '合作状态',
  status: '合作状态',
  creditLimit: '商业条款',
  signedAt: '商业条款',
  note: '备注',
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

        label: '客户名称',
        value: draft.name,
        placeholder: '公司全称，2-30 个字',
        hint: '客户名称必填，不能与已有客户重名',
        error: shown.name,
      },
      {
        key: 'owner',
        type: 'input',

        label: '负责人',
        value: draft.owner,
        placeholder: '最多 10 个字',
        hint: '商务对接人，可不填',
        error: shown.owner,
      },
      {
        key: 'level',
        type: 'tags',
        label: '客户等级',
        options: CUSTOMER_LEVEL_OPTIONS.map((option) => option.value),
        value: draft.level,
        text: (value) => customerLevelLabel(value as CustomerLevel),
        error: shown.level,
      },
      {
        key: 'status',
        type: 'tags',
        label: '合作状态',
        options: CUSTOMER_STATUS_OPTIONS.map((option) => option.value),
        value: draft.status,
        text: (value) => customerStatusLabel(value as CustomerStatus),
        error: shown.status,
      },
      {
        key: 'creditLimit',
        type: 'input',
        inputType: 'number',
        label: '授信额度（元）',
        value: draft.creditLimit,
        placeholder: '0-5000000 之间，按元填',
        hint: '含税授信上限，超出需走审批',
        error: shown.creditLimit,
      },
      {
        key: 'signedAt',
        type: 'input',
        inputType: 'date',
        label: '签约日期',
        value: draft.signedAt,
        placeholder: '',
        hint: '合同首次签署日期',
        error: shown.signedAt,
      },
      {
        key: 'note',
        type: 'input',
        inputType: 'textarea',
        label: '合作备注',
        value: draft.note,
        placeholder: '合作背景、付款习惯，最多 200 个字',
        hint: '多行文本，可不填',
        error: shown.note,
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
    return groups;
  })();

  const onFieldChange = (key: string, value: string) => {
    const next = { ...draft, [key]: value } as CustomerDraft;
    setDraft(next);
    // 这个字段改了，服务端上一条针对它的意见就作废
    setDismissed((prev) => (prev.includes(key) ? prev : [...prev, key]));
    if (attempted) setErrors(validateCustomerDraft(next, names, invisible));
  };

  const submit = () => {
    setAttempted(true);
    // 新一次保存从头算：上次失败后改过的字段，这次服务端再说什么就照单全收
    setDismissed([]);

    const nextErrors = validateCustomerDraft(draft, names, invisible);
    setErrors(nextErrors);
    if (!isCustomerDraftValid(nextErrors)) return;
    onSubmit(toCustomerInput(draft, invisible));
  };

  // 备用动作与保存走同一套校验：草稿不合法就别往服务端送
  const submitSecondary = () => {
    setAttempted(true);
    setDismissed([]);

    const nextErrors = validateCustomerDraft(draft, names, invisible);
    setErrors(nextErrors);
    if (!isCustomerDraftValid(nextErrors)) return;
    onSecondary?.(toCustomerInput(draft, invisible));
  };

  if (!visible) return null;

  return (
    <Dialog
      visible
      header={item ? '编辑客户 · ' + item.id : '新建客户'}
      footer={false}
      width="520px"
      onClose={onCancel}
    >
      <FormSection
        fields={formFields}
        sections={formSections}
        error={error}
        submitting={submitting}
        hint={hint}
        secondary={secondary}
        onChange={onFieldChange}
        onSubmit={submit}
        onSecondary={submitSecondary}
        onCancel={onCancel}
      />
    </Dialog>
  );
}
