import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DetailPage } from '@tdesignui/ui-kit/react';
import { CustomerFormDialog } from '../components/gen/CustomerFormDialog';
import { useI18n } from '../i18n';
import type { DetailField, DetailStatus } from '@tdesignui/ui-kit/contract';
import {
  DEFAULT_CUSTOMER_FILTER,
  fetchCustomers,
  getCustomer,
  updateCustomer,
  type CustomerInput,
  customerLevelLabel,
  customerStatusLabel,
  customerStatusTheme,
  type CustomerItem,
} from '@tdesignui/demo-domain';
import { allows, isHttpError, readFieldErrors, safeBackTarget } from '@tdesignui/shared';
import { useAuth } from '../useAuth';
/** 详情分段：字段键 → 段标题；编号跟第一段走、更新时间跟最后一段走，免得出现只放编号的空段 */
const DETAIL_SECTION: Readonly<Record<string, string>> = {
  id: '基本信息',
  name: '基本信息',
  owner: '基本信息',
  level: '合作状态',
  status: '合作状态',
  creditLimit: '商业条款',
  signedAt: '商业条款',
  note: '备注',
  updatedAt: '备注',
};

/** 客户详情：字段只读展示，编辑走与列表页同一个弹层；数据来自 getCustomer（后端或样例），404 落到「不存在」 */
export interface CustomerDetailPageProps {
  /** 手写层扩展点：追加到生成字段之后，只读展示 */
  extraFields?: DetailField[];
}

export default function CustomerDetailPage({ extraFields = [] }: CustomerDetailPageProps) {
  // 详情页的标题与按钮文案也走字典，切语言时跟着换
  const { t } = useI18n();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [item, setItem] = useState<CustomerItem | null>(null);
  const [status, setStatus] = useState<DetailStatus>('loading');
  const [error, setError] = useState('');
  // 保存成功后加一，让下面的加载 effect 重新取这一条
  const [reloadToken, setReloadToken] = useState(0);
  const auth = useAuth();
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
        setError(err instanceof Error ? err.message : '加载失败');
        setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [id, reloadToken, permissionSig]);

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
  const saveAnyway = (input: CustomerInput) => {
    void save(pendingInput ?? input, true);
  };

  const fields: DetailField[] = item
    ? [
        { key: 'id', label: '编号', value: item.id },
        { key: 'name', label: '客户名称', value: item.name },
        { key: 'owner', label: '负责人', value: item.owner },
        { key: 'level', label: '客户等级', value: customerLevelLabel(item.level) },
        {
          key: 'status',
          label: '合作状态',
          value: customerStatusLabel(item.status),
          tag: { text: customerStatusLabel(item.status), theme: customerStatusTheme(item.status) },
        },
        {
          key: 'creditLimit',
          label: '授信额度（元）',
          value:
            auth && allows(auth, 'customers:credit')
              ? item.creditLimit.toLocaleString('zh-CN')
              : '无权查看',
        },
        { key: 'signedAt', label: '签约日期', value: item.signedAt },
        { key: 'note', label: '合作备注', value: item.note, wide: true },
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
        title={t('customers.detailTitle')}
        subtitle={t('customers.detailSubtitle')}
        backLabel={t('customers.backLabel')}
        actionLabel={t('customers.editLabel')}
        fields={allFields}
        sections={detailSections}
        status={status}
        error={error}
        onBack={() => navigate(safeBackTarget(searchParams.get('from'), '/customers'))}
        onAction={openEdit}
      />

      <CustomerFormDialog
        visible={dialogVisible}
        item={editBase}
        names={dialogNames}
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
