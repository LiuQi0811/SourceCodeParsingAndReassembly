import { useEffect, useState } from 'react';
import { Dialog } from 'tdesign-react';
import { FormSection } from '@tdesignui/ui-kit/react';
import type {
  FormField,
  FormSecondaryAction,
  FormSelectOption,
  FormSelectSearch,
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
  type TicketDraft,
  type TicketDraftErrors,
  type TicketInput,
  type TicketItem,
  type TicketPriority,
  type TicketStatus,
} from '@tdesignui/demo-domain';
import { allows } from '@tdesignui/shared';
import { useAuth } from '../../useAuth';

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
  submitting?: boolean;
  error?: string;
  hint?: string;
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
  submitting = false,
  error = '',
  hint = '',
  secondary,
  onSubmit,
  onCancel,
  onSecondary,
}: TicketFormDialogProps) {
  const auth = useAuth();
  const [draft, setDraft] = useState<TicketDraft>(createEmptyTicketDraft);
  const [errors, setErrors] = useState<TicketDraftErrors>({});
  const [attempted, setAttempted] = useState(false);
  // 没点过保存之前不标红：一打开就满屏错误很吓人
  const shown = attempted ? errors : {};

  // 每次打开（或换成另一条）都重建草稿：上一次输了一半的内容不该带到别的记录上
  useEffect(() => {
    if (!visible) return;
    // 打开瞬间对齐到入参：这是「属性 → 表单草稿」的同步，不是渲染派生
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(item ? toTicketDraft(item) : createEmptyTicketDraft());
    setErrors({});
    setAttempted(false);
  }, [visible, item]);

  const formFields: FormField[] = [
    {
      key: 'title',
      type: 'input',

      label: '工单标题',
      value: draft.title,
      placeholder: '一句话说清问题，2-30 个字',
      hint: '工单标题必填，2-30 个字，不能与已有工单重名',
      error: shown.title,
    },
    {
      key: 'owner',
      type: 'input',

      label: '负责人',
      value: draft.owner,
      placeholder: '最多 10 个字',
      hint: '填写实际处理人',
      error: shown.owner,
    },
    {
      key: 'priority',
      type: 'tags',
      label: '优先级',
      options: TICKET_PRIORITY_OPTIONS.map((option) => option.value),
      value: draft.priority,
      text: (value) => ticketPriorityLabel(value as TicketPriority),
      error: shown.priority,
    },
    {
      key: 'status',
      type: 'tags',
      label: '状态',
      options: TICKET_STATUS_OPTIONS.map((option) => option.value),
      value: draft.status,
      text: (value) => ticketStatusLabel(value as TicketStatus),
      error: shown.status,
    },
    {
      key: 'hours',
      type: 'input',
      inputType: 'number',
      label: '预计工时（小时）',
      value: draft.hours,
      placeholder: '0.5-999 之间',
      hint: '按小时估，支持小数',
      error: shown.hours,
    },
    {
      key: 'dueAt',
      type: 'input',
      inputType: 'date',
      label: '截止日期',
      value: draft.dueAt,
      placeholder: '',
      hint: '日期选择器，存成 2026-12-01',
      error: shown.dueAt,
    },
    {
      key: 'customerId',
      type: 'select',
      label: '客户',
      value: draft.customerId,
      options: relationOptions.customerId ?? [],
      search: relationSearches.customerId,
      placeholder: '选择客户档案',
      hint: '下拉来自 customers 业务，可不填',
      error: shown.customerId,
    },
    {
      key: 'ccCustomerIds',
      type: 'select',
      label: '抄送客户',
      value: draft.ccCustomerIds,
      options: relationOptions.ccCustomerIds ?? [],
      search: relationSearches.ccCustomerIds,
      multiple: true,
      placeholder: '搜索客户名称，可多选',
      hint: '保存时通知这些客户，可不填',
      error: shown.ccCustomerIds,
    },
    {
      key: 'note',
      type: 'input',
      inputType: 'textarea',
      label: '处理备注',
      value: draft.note,
      placeholder: '排查过程、影响范围，最多 200 个字',
      hint: '多行文本，可不填',
      readonly: !allows(auth, 'tickets:note'),
      error: shown.note,
    },
  ];

  const onFieldChange = (key: string, value: string) => {
    const next = { ...draft, [key]: value } as TicketDraft;
    setDraft(next);
    if (attempted) setErrors(validateTicketDraft(next, names));
  };

  const submit = () => {
    setAttempted(true);
    const nextErrors = validateTicketDraft(draft, names);
    setErrors(nextErrors);
    if (!isTicketDraftValid(nextErrors)) return;
    onSubmit(toTicketInput(draft));
  };

  // 备用动作与保存走同一套校验：草稿不合法就别往服务端送
  const submitSecondary = () => {
    setAttempted(true);
    const nextErrors = validateTicketDraft(draft, names);
    setErrors(nextErrors);
    if (!isTicketDraftValid(nextErrors)) return;
    onSecondary?.(toTicketInput(draft));
  };

  if (!visible) return null;

  return (
    <Dialog
      visible
      header={item ? '编辑工单 · ' + item.id : '新建工单'}
      footer={false}
      width="520px"
      onClose={onCancel}
    >
      <FormSection
        fields={formFields}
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
