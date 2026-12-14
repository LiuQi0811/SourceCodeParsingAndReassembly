<script lang="ts" setup>
import { DetailPage } from '@tdesignui/ui-kit/vue';
import CustomerFormDialog from '../components/gen/CustomerFormDialog.vue';
import { useI18n } from '../i18n';
import type { DetailField } from '@tdesignui/ui-kit/contract';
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
import { useRoute, useRouter } from 'vue-router';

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

// 详情按路由参数取一条：配了后端走 GET /customers/:id，没配就从样例里找
const route = useRoute();
const router = useRouter();
// 详情页的标题与按钮文案也走字典，切语言时跟着换
const { t } = useI18n();
const item = ref<CustomerItem | null>(null);
const status = ref<'loading' | 'ready' | 'missing' | 'error'>('loading');
const error = ref('');

async function load() {
  status.value = 'loading';
  error.value = '';
  try {
    item.value = await getCustomer(String(route.params.id ?? ''));
    status.value = item.value ? 'ready' : 'missing';
  } catch (err) {
    error.value = err instanceof Error ? err.message : '加载失败';
    status.value = 'error';
  }
}

onMounted(load);
const auth = useAuth();

// 权限变了（多半是刚点「刷新权限」）：重新取这一条，新字段才会出现在回包里
// 旧的 item 里没有这个键，光把列放开只会显示空白
watch(
  () => auth.value.user?.permissions.join('|') ?? '',
  () => void load(),
);
const fields = computed<DetailField[]>(() => {
  const data = item.value;
  if (!data) return [];
  return [
    { key: 'id', label: '编号', value: data.id },
    { key: 'name', label: '客户名称', value: data.name },
    { key: 'owner', label: '负责人', value: data.owner },
    { key: 'level', label: '客户等级', value: customerLevelLabel(data.level) },
    {
      key: 'status',
      label: '合作状态',
      value: customerStatusLabel(data.status),
      tag: { text: customerStatusLabel(data.status), theme: customerStatusTheme(data.status) },
    },
    {
      key: 'creditLimit',
      label: '授信额度（元）',
      value:
        auth.value && allows(auth.value, 'customers:credit')
          ? data.creditLimit.toLocaleString('zh-CN')
          : '无权查看',
    },
    { key: 'signedAt', label: '签约日期', value: data.signedAt },
    { key: 'note', label: '合作备注', value: data.note, wide: true },
    { key: 'updatedAt', label: '更新时间', value: data.updatedAt },
  ];
});

/*
 * 手写层扩展点：追加字段排在生成字段之后，只读展示。
 */
const props = defineProps<{ extraFields?: DetailField[] }>();
const allFields = computed(() => [...fields.value, ...(props.extraFields ?? [])]);

// 分段：段标题与顺序都由 spec 定；页面追加的字段（没有 section）落在无标题那段
const detailSections = computed(() => {
  const order: string[] = [];
  const buckets = new Map<string, DetailField[]>();
  for (const field of allFields.value) {
    const title = DETAIL_SECTION[field.key] ?? '';
    const bucket = buckets.get(title);
    if (bucket) bucket.push(field);
    else {
      buckets.set(title, [field]);
      order.push(title);
    }
  }
  return order.map((title) => ({ title, fields: buckets.get(title) ?? [] }));
});
// 从筛选后的列表点进来时带着 ?from=<列表地址>，返回就原样回去；手改的怪值回落到列表首页
function back() {
  void router.push(safeBackTarget(route.query.from, '/customers'));
}

/*
 * 编辑：与列表页共用同一个弹层（生成的 CustomerFormDialog），字段和校验都没有第二份。
 * 保存成功就重新拉这一条，页面上看到的是服务端回来的值，不是本地草稿。
 */
const dialogVisible = ref(false);
const saving = ref(false);
const saveError = ref('');
// 服务端 422 的字段级错误：详情页没有列表 store，自己留一份给弹层
const saveFieldErrors = ref<Record<string, string>>({});
// 撞过 409 的那份草稿：弹层刷新成服务端的值之后，覆盖保存仍然用这一份
const pendingInput = ref<CustomerInput | null>(null);
// 弹层回填用的是「打开那一刻」的这条记录：409 之后详情会刷新，但草稿不能被冲掉
const editBase = ref<CustomerItem | null>(null);
const FORCE_ACTION = { label: '仍然保存我的', note: '会覆盖对方先提交的改动' };
const forceAction = computed(() => (pendingInput.value ? FORCE_ACTION : undefined));
// 重名检查要一份排除自己的名单：详情页没有列表 store，就按分页接口拉一页大的
const dialogNames = ref<readonly string[]>([]);

async function openEdit() {
  saveError.value = '';
  saveFieldErrors.value = {};
  pendingInput.value = null;
  editBase.value = item.value;
  dialogVisible.value = true;
  const current = item.value;
  try {
    const page = await fetchCustomers({
      ...DEFAULT_CUSTOMER_FILTER,
      page: 1,
      pageSize: 200,
    });
    dialogNames.value = page.rows.filter((row) => row.id !== current?.id).map((row) => row.name);
  } catch {
    // 拉不到名单就不拦重名：宁可放过，也别让人连编辑都打不开
    dialogNames.value = [];
  }
}

function closeDialog() {
  dialogVisible.value = false;
  saveError.value = '';
  saveFieldErrors.value = {};
  pendingInput.value = null;
}

async function save(input: CustomerInput, force = false) {
  const current = item.value;
  if (!current || saving.value) return;
  saving.value = true;
  saveError.value = '';
  saveFieldErrors.value = {};
  try {
    // force 时不要版本号：这是人已经看过冲突、明确要覆盖对方的改动
    const updated = await updateCustomer(
      current.id,
      input,
      force ? undefined : current.updatedAt,
      force,
    );
    if (!updated) {
      saveError.value = '保存失败，请稍后重试';
      return;
    }
    closeDialog();
    await load();
  } catch (err) {
    // 409：打开这一条之后别人先改了——不拿草稿盖别人，但草稿留着，让人自己决定要不要覆盖
    if (isHttpError(err) && err.status === 409 && !force) {
      pendingInput.value = input;
      saveError.value = '这条已被别人改过；你改的那版还在，要覆盖对方的改动就点「仍然保存我的」';
      await load();
      return;
    }
    // 422：服务端逐字段说哪里不合格，弹层直接标在对应输入框上
    saveFieldErrors.value = isHttpError(err) && err.status === 422 ? readFieldErrors(err.body) : {};
    // 逐字段都写清楚了，就别在顶部再喊一遍方法和地址
    saveError.value =
      Object.keys(saveFieldErrors.value).length > 0
        ? ''
        : err instanceof Error
          ? err.message
          : '保存失败，请稍后重试';
  } finally {
    saving.value = false;
  }
}

// 「仍然保存我的」：用的是撞冲突时的草稿，不是刷新后弹层里看到的那份
function saveAnyway(input: CustomerInput) {
  void save(pendingInput.value ?? input, true);
}
</script>

<template>
  <DetailPage
    :title="t('customers.detailTitle')"
    :subtitle="t('customers.detailSubtitle')"
    :back-label="t('customers.backLabel')"
    :action-label="t('customers.editLabel')"
    :fields="allFields"
    :sections="detailSections"
    :status="status"
    :error="error"
    @back="back"
    @action="openEdit"
  />

  <CustomerFormDialog
    :visible="dialogVisible"
    :item="editBase"
    :names="dialogNames"
    :submitting="saving"
    :error="saveError"
    :field-errors="saveFieldErrors"
    :secondary="forceAction"
    hint="保存后会重新读取这一条"
    @submit="save"
    @secondary="saveAnyway"
    @cancel="closeDialog"
  />
</template>
