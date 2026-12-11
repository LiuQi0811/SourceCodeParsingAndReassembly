// 示例 spec：工单列表。改这份数据再跑 gen:feature，就能得到另一套双端页面。
// 字段说明见 scripts/gen-feature.mjs 顶部注释。
export default {
  key: 'tickets',
  entity: 'Ticket',
  title: '工单中心',
  navLabel: '工单',
  subtitle: '由 gen:feature 从同一份 spec 生成，Vue 与 React 两端共用这套领域规则',
  entityLabel: '工单',
  unit: '个工单',
  idPrefix: 'T-',
  idStart: 3001,
  pageSize: 5,
  keywordHint: '搜索工单标题 / 编号 / 负责人',
  nameField: 'title',
  ownerField: 'owner',
  fields: [
    {
      key: 'title',
      label: '工单标题',
      type: 'text',
      required: true,
      min: 2,
      max: 30,
      placeholder: '一句话说清问题，2-30 个字',
      hint: '工单标题必填，2-30 个字，不能与已有工单重名',
    },
    {
      key: 'owner',
      label: '负责人',
      type: 'text',
      required: true,
      max: 10,
      placeholder: '最多 10 个字',
      hint: '填写实际处理人',
    },
    {
      key: 'priority',
      label: '优先级',
      type: 'enum',
      options: [
        { value: 'p0', label: 'P0 紧急', theme: 'danger' },
        { value: 'p1', label: 'P1 高', theme: 'warning' },
        { value: 'p2', label: 'P2 普通', theme: 'default' },
      ],
    },
    {
      key: 'status',
      label: '状态',
      type: 'enum',
      status: true,
      options: [
        { value: 'open', label: '待处理', theme: 'warning' },
        { value: 'doing', label: '处理中', theme: 'primary' },
        { value: 'done', label: '已完成', theme: 'success' },
      ],
    },
    {
      key: 'hours',
      label: '预计工时（小时）',
      type: 'number',
      required: true,
      min: 0.5,
      max: 999,
      placeholder: '0.5-999 之间',
      hint: '按小时估，支持小数',
    },
    {
      key: 'dueAt',
      label: '截止日期',
      type: 'date',
      required: true,
      hint: '日期选择器，存成 2026-12-01',
    },
    {
      key: 'customerId',
      label: '客户',
      type: 'relation',
      to: 'customers',
      placeholder: '选择客户档案',
      hint: '下拉来自 customers 业务，可不填',
      // 客户一多下拉就翻不动：敲字走远程搜索，空关键字仍用前 100 条兜底
      search: { placeholder: '输入客户名称搜索，如「苏州」', emptyHint: '没搜到这个客户' },
    },
    {
      key: 'ccCustomerIds',
      label: '抄送客户',
      type: 'relation',
      to: 'customers',
      // 一个工单可能牵涉好几家客户：multiple 一句，值就变成逗号分隔的编号串
      multiple: true,
      // 级联：主客户选的是哪家，抄送候选就只剩同等级的（主客户为空时不限等级）
      // match 是同一个字段上的第二个条件：已暂停 / 待签约的客户不该出现在抄送名单里
      dependsOn: { field: 'customerId', filter: 'level', match: { status: 'active' } },
      placeholder: '搜索客户名称，可多选',
      hint: '保存时通知这些客户，可不填',
      search: { placeholder: '输入客户名称搜索，可多选', emptyHint: '没搜到这个客户' },
    },
    {
      key: 'note',
      label: '处理备注',
      type: 'textarea',
      max: 200,
      placeholder: '排查过程、影响范围，最多 200 个字',
      hint: '多行文本，可不填',
      // 写权限单独收紧：有 tickets:write 的账号也未必能改处理备注
      access: { write: 'tickets:note' },
    },
  ],
  seed: [
    {
      id: 'T-3001',
      title: '订单导出按钮点了没反应',
      owner: '张立',
      priority: 'p0',
      status: 'open',
      hours: 6,
      dueAt: '2026-12-03',
      customerId: 'C-1001',
      ccCustomerIds: 'C-1004',
      note: '线上复现，导出接口 502',
      updatedAt: '2026-11-28',
    },
    {
      id: 'T-3002',
      title: '优惠券列表分页跳错页',
      owner: '李雯',
      priority: 'p1',
      status: 'doing',
      hours: 3.5,
      dueAt: '2026-12-05',
      customerId: 'C-1002',
      ccCustomerIds: '',
      note: '',
      updatedAt: '2026-11-27',
    },
    {
      id: 'T-3003',
      title: '商品详情页图片加载慢',
      owner: '王卓',
      priority: 'p2',
      status: 'doing',
      hours: 8,
      dueAt: '2026-12-10',
      customerId: 'C-1003',
      ccCustomerIds: 'C-1006',
      note: '首屏图片没走 CDN',
      updatedAt: '2026-11-26',
    },
    {
      id: 'T-3004',
      title: '会员等级文案错误',
      owner: '赵敏',
      priority: 'p1',
      status: 'done',
      hours: 1,
      dueAt: '2026-11-30',
      customerId: 'C-1004',
      ccCustomerIds: 'C-1001',
      note: '已改为「黄金会员」',
      updatedAt: '2026-11-22',
    },
    {
      id: 'T-3005',
      title: '库存同步偶发失败',
      owner: '陈屿',
      priority: 'p0',
      status: 'open',
      hours: 12,
      dueAt: '2026-12-02',
      customerId: 'C-1005',
      ccCustomerIds: '',
      note: 'MQ 重试三次后丢弃',
      updatedAt: '2026-11-25',
    },
    {
      id: 'T-3006',
      title: '权限变更后菜单未刷新',
      owner: '孙可',
      priority: 'p2',
      status: 'done',
      hours: 2,
      dueAt: '2026-11-29',
      customerId: 'C-1006',
      ccCustomerIds: 'C-1003',
      note: '',
      updatedAt: '2026-11-18',
    },
  ],
  // 跨字段规则：when + require + message，两端的校验、弹层提示、生成物单测都由它来
  // when 可以是单条件，也可以 all / any 把几个条件拼起来（数字字段先挡空串再比较）
  rules: [
    {
      when: { field: 'hours', gt: 8 },
      require: 'note',
      message: '超过 8 小时的工单要写清楚处理备注',
    },
    {
      when: {
        any: [
          { field: 'priority', eq: 'p0' },
          { field: 'hours', gte: 12 },
        ],
      },
      require: 'note',
      message: 'P0 工单或工时超过 12 小时，要写清楚处理备注',
    },
    // 跨实体：条件落在关联记录上——via 是关联字段，field 是那条记录上的列
    {
      when: { via: 'customerId', field: 'level', eq: 'strategic' },
      require: 'note',
      message: '战略客户的工单要写清楚交付风险',
    },
    // 多选关联：抄送好几位客户时，match 说清是「任一」还是「全部」命中
    {
      when: { via: 'ccCustomerIds', field: 'level', eq: 'strategic', match: 'any' },
      require: 'note',
      message: '抄送了战略客户，要写清楚对客户的交代',
    },
    {
      when: { via: 'ccCustomerIds', field: 'level', eq: 'strategic', match: 'all' },
      require: 'dueAt',
      max: '2026-12-15',
      message: '抄送的客户全是战略客户，截止日期不能晚于 2026-12-15',
    },
    // 数字字段也能当 require：条件成立时它必须落在区间里
    {
      when: { field: 'priority', eq: 'p0' },
      require: 'hours',
      min: 3,
      message: 'P0 工单至少排 3 小时',
    },
    // 日期同理：ISO 字符串比大小，max 就是「不能晚于这一天」
    {
      when: { field: 'status', eq: 'done' },
      require: 'dueAt',
      max: '2026-12-20',
      message: '已完成的工单截止日期不能晚于 2026-12-20',
    },
    // 组里还能再套组：any 的每一项都可以是 all，就是「这几档里任意一档成立」
    {
      when: {
        any: [
          {
            all: [
              { field: 'status', eq: 'done' },
              { field: 'priority', eq: 'p1' },
            ],
          },
          {
            all: [
              { field: 'status', eq: 'done' },
              { field: 'hours', lte: 2 },
            ],
          },
        ],
      },
      require: 'note',
      message: '已完成的工单如果是 P1、或者排期不到 2 小时，要写清楚处理备注',
    },
  ],
};
