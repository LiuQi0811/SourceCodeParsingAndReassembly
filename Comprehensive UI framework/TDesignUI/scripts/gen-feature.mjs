#!/usr/bin/env node
/*
 * 一份 spec → 领域模块 + 单测 + 两端页面 + 两端路由登记
 *
 * 用法：
 *   npm run gen:feature -- scripts/features/tickets.spec.mjs [--stack both|vue|react]
 *
 * spec 是「一个列表页需要什么」的纯数据描述：
 *   key            路由片段 / 文件名 / store 名（小写复数）
 *   entity         类型前缀（大驼峰，如 Ticket）
 *   title          页面标题；navLabel 导航文案（默认取 title 去掉「中心/列表」）
 *   subtitle       页面副标题
 *   entityLabel    实体中文名（工单），用于「新建工单」「删除后不可恢复…」
 *   unit           统计单位（个工单）
 *   idPrefix/idStart  编号规则，如 T- / 3001
 *   pageSize       每页条数
 *   keywordHint    搜索框 placeholder
 *   i18n           { enUS: { nav?, title?, subtitle?, listTitle?, emptyText?, keywordHint?,
 *                            detailTitle?, detailSubtitle?, backLabel?, editLabel? } }
 *                  英文文案；中文永远取上面那些字段。缺哪条就在英文界面退回中文
 *                  nav 是导航栏那一格，产成全局共用的 nav.<key> 键
 *   nameField      作为「名称」的文本字段（重名校验、删除确认、统计都用它）
 *   ownerField     负责人字段（可省略）
 *   fields         [{ key, label, type: 'text'|'textarea'|'number'|'date'|'enum',
 *                     required?, min?, max?, default?, placeholder?, hint?, options?, status? }]
 *                  text / textarea 的 min / max 是字数；number 的 min / max 是数值范围
 *   seed           初始数据（id / 各字段 / updatedAt）
 *
 * 生成物都带「gen:feature」标记，重复执行会拒绝覆盖；路由与导出靠标记行注入，幂等。
 */
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const domainDir = path.join(rootDir, 'packages/demo-domain/src');

function usage() {
  console.log(`用法:
  npm run gen:feature -- <spec.mjs|spec.json> [--stack both|vue|react]

示例:
  npm run gen:feature -- scripts/features/tickets.spec.mjs
  npm run gen:feature -- scripts/features/tickets.spec.mjs --stack vue`);
}

/* ------------------------------- 参数与 spec ------------------------------- */

function parseArgs(argv) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`参数 --${key} 缺少取值`);
      flags[key] = value;
      i += 1;
    } else {
      rest.push(arg);
    }
  }
  return { specPath: rest[0], flags };
}

async function loadSpec(specPath) {
  if (!specPath || specPath === 'help') {
    usage();
    process.exit(0);
  }
  const absolute = path.resolve(rootDir, specPath);
  if (absolute.endsWith('.json')) {
    return JSON.parse(await readFile(absolute, 'utf8'));
  }
  const module = await import(pathToFileURL(absolute).href);
  return module.default ?? module.spec;
}

const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);
const q = (text) => `'${String(text).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/**
 * 表头自己有多宽：汉字一个字宽等于字号（13），拉丁字母与标点按 7 估，
 * 再加上排序箭头 14 与单元格左右内边距 32。列宽不能小于它，否则表头会被裁成
 * 「预计工时（小」—— 数字本身只要一百来像素，但表头说的是业务，不该被数字的宽度决定。
 */
function headerWidthOf(label) {
  let text = 0;
  for (const ch of String(label ?? ''))
    text += /[\u4e00-\u9fa5\u3000-\u303f\uff00-\uffef]/.test(ch) ? 13 : 7;
  return Math.ceil((text + 14 + 32 + 4) / 2) * 2;
}

/**
 * 列表列的默认宽度：只有「谁知道该多宽」的列才给死宽，长文本列（名称、备注）留空，
 * 去吃剩下的宽度 —— 表格是 table-layout: fixed，给多少占多少，超了就截断成一行。
 * 这些值只是起点：用户可以拖，拖过的宽度按列 key 存进偏好。
 */
function columnWidthOf(field, nameField) {
  if (field.key === nameField) return '';
  // 数字列要装得下「4,850,000」这种带千分位的九位串（104 是实测下限），
  // 但表头「授信额度（元）」这类带单位的说法更长，取两者的大头
  if (field.type === 'number') return `${Math.max(104, headerWidthOf(field.label))}px`;
  if (field.type === 'date') return '118px';
  if (field.type === 'relation') return '172px';
  if (field.type === 'textarea') return '';
  // 附件列只显示「2 个附件」这种摘要，比表头略宽一点就够
  if (field.type === 'attachment') return '118px';
  // 枚举 / 状态的取值只有几个字（「P0 紧急」「处理中」「战略客户」），按表头兜底就够
  if (field.type === 'enum') return `${Math.max(96, headerWidthOf(field.label))}px`;
  return '130px';
}

/** 把 spec 里的简写补全，同时做一遍结构校验 —— 生成器宁可早报错，也不要产出半成品 */
const FIELD_TYPES = ['text', 'textarea', 'number', 'date', 'enum', 'relation', 'attachment'];

/** 把字段按类型分组：领域模块、api、页面、单测都从这几组派生，避免各处重复判断 */
function groupFields(fields) {
  const enumFields = fields.filter((field) => field.type === 'enum');
  return {
    enumFields,
    textFields: fields.filter((field) => field.type === 'text'),
    textareaFields: fields.filter((field) => field.type === 'textarea'),
    // 参与关键字搜索与字数校验的那一类（多行文本也算文本）
    textLikeFields: fields.filter((field) => field.type === 'text' || field.type === 'textarea'),
    numberFields: fields.filter((field) => field.type === 'number'),
    dateFields: fields.filter((field) => field.type === 'date'),
    // 关联字段：值存的是另一张表的编号，页面上是下拉框
    relationFields: fields.filter((field) => field.type === 'relation'),
    // 附件：值是一段 JSON 串，列表里只出摘要、详情里出文件行、CSV 里也进不去
    attachmentFields: fields.filter((field) => field.type === 'attachment'),
    // 区间筛选：spec 里写了 filterRange 的数字 / 日期字段，界面上是一对起止框
    rangeFields: fields.filter((field) => field.filterRange),
    // 隐藏筛选：只认链接里带过来的值（「看这个客户的工单」），查询条上没有控件
    hiddenFilterFields: fields.filter((field) => field.filterHidden),
    // 逾期筛选：spec 里在日期字段上写了 overdue，查询条上多一格「全部 / 只看逾期」。
    // 它不是字段等值筛选 —— 判据是「日期早于今天，且状态不在免判的那几档」，
    // 只能在领域层算，所以单列一组
    overdueFields: fields.filter((field) => field.overdue),
    // 最终在领域里都是 string 的字段（枚举与数字之外的全部）
    stringFields: fields.filter((field) =>
      ['text', 'textarea', 'date', 'relation'].includes(field.type),
    ),
    // 需要用户填写的字段（枚举靠点选，其余都是输入框 / 下拉框）
    inputFields: fields.filter((field) => field.type !== 'enum'),
  };
}

/**
 * 逾期筛选只能有一个：链接上只有 `?overdue=1` 这一格，若两个日期都能算逾期，
 * 筛选就没法表达「按哪一个」。所以这里既取那唯一一个，也顺手把「写了两个」挡在生成期。
 */
function resolveOverdue(fields) {
  const overdueFields = fields.filter((field) => field.overdue);
  if (overdueFields.length > 1) {
    throw new Error(
      `一张表只能有一个字段声明 overdue，现在有：${overdueFields.map((field) => field.key).join(' / ')}`,
    );
  }
  return overdueFields[0] ?? null;
}

/* ----------------------- 关联字段的远程搜索（spec 里声明 search 才有） ----------------------- */
/** 声明了 search 的关联字段：只有它们才生成「先搜再选」 */
function searchableRelations(fields) {
  return fields.filter((field) => field.type === 'relation' && field.search);
}

/** 一次取多少条候选：spec 可调，默认 20，够填一屏下拉 */
const searchPageSize = (field) =>
  Number.isFinite(field.search?.pageSize) ? field.search.pageSize : 20;

/** 一条搜索实现：关键字交给目标列表接口的 keyword，回来的行映射成 { value, label } */
function relationSearchRun(field, indent) {
  return `${indent}run: async (keyword: string) => {
${indent}  const page = await ${field.related.apiFn}({ ...${field.related.defaultFilter}, page: 1, pageSize: ${searchPageSize(field)}, keyword });
${indent}  return page.rows.map((row) => ({ value: row.id, label: row.${field.related.nameField} }));
${indent}},`;
}

/** 搜索框与空结果两句话：spec 写了就按字段进字典，没写就用通用两句（也带字段名占位） */
function relationSearchCopy(field, indent, n) {
  const labelExpr = `t(${q(`${n.fileBase}.field.${field.key}`)})`;
  const placeholderExpr = field.search.placeholder
    ? `t(${q(`${n.fileBase}.form.${field.key}.searchPlaceholder`)})`
    : `t(${q(`${n.fileBase}.ui.relationSearch`)}, { label: ${labelExpr} })`;
  const emptyExpr = field.search.emptyHint
    ? `t(${q(`${n.fileBase}.form.${field.key}.searchEmpty`)})`
    : `t(${q(`${n.fileBase}.ui.relationSearchEmpty`)}, { label: ${labelExpr} })`;
  return `${indent}placeholder: ${placeholderExpr},\n${indent}emptyHint: ${emptyExpr},`;
}

/**
 * 同一个目标业务只请求一次：两个关联字段都指向 customers 时共用一批候选，
 * 否则每多一列就多一次同样的请求，import 也会重复。
 */
function relationGroups(relations) {
  const groups = new Map();
  for (const field of relations) {
    const key = field.related.key;
    const group = groups.get(key) ?? { related: field.related, fields: [] };
    group.fields.push(field);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** 一个业务包的 import 去重：同一个目标只留一份权限码 / 默认筛选 / 取列表函数 */
function relationImportLines(relations, fields = [], factRelations = []) {
  const lines = new Set();
  for (const field of relations) {
    lines.add(`  ${field.related.readPermission},`);
    lines.add(`  ${field.related.defaultFilter},`);
    lines.add(`  ${field.related.apiFn},`);
  }
  // 级联要按主字段选中的记录取筛选值，得把目标的「取一条」也引进来
  for (const field of cascadeRelations(fields)) {
    const parent = cascadeParent(field, fields);
    if (parent?.related) lines.add(`  ${parent.related.getFn},`);
    // 候选查询形状放在领域层（可单测），页面只调它
    lines.add(`  ${field.key}CascadeQuery,`);
  }
  // 页头事实要判关联记录：要「取一条」、目标的读权限码，还有那条记录的类型名
  for (const relation of factRelations) {
    lines.add(`  ${relation.readPermission},`);
    lines.add(`  ${relation.getFn},`);
    lines.add(`  type ${relation.entity}Item,`);
  }
  return [...lines].join('\n');
}

/**
 * 关联字段把编号换成名称：单选查一次；多选是逗号分隔的一串，逐个换再拼回「、」。
 * optionsExpr 是两端各自的写法（Vue 的 ref 要带 .value），格式交给 prettier。
 */
function relationLabelLines(field, optionsExpr, indent = '', n) {
  const lookup = (idVar) => `${optionsExpr}.find((option) => option.value === ${idVar})?.label`;
  const sep = `t(${q(`${n.fileBase}.ui.listSeparator`)})`;
  if (!field.multiple) {
    return `const ${field.key}Label = (id: string) =>
${indent}  ${lookup('id')} ?? (id || t(${q(`${n.fileBase}.ui.emptyCell`)}));`;
  }
  return `const ${field.key}Label = (ids: string) =>
${indent}  ids === ''
${indent}    ? t(${q(`${n.fileBase}.ui.emptyCell`)})
${indent}    : ids
${indent}        .split(',')
${indent}        .map((id) => ${lookup('id')} ?? id)
${indent}        .join(${sep});`;
}

/** Vue 页 / 详情：权限刷新后表要跟着变，所以装成 computed */
function vueRelationSearchBlock(n) {
  const list = searchableRelations(n.fields);
  if (list.length === 0) return '';
  const body = list
    .map(
      (field) => `  if (allows(auth.value, ${field.related.readPermission})) {
    searches.${field.key} = {
${relationSearchRun(field, '      ')}
${relationSearchCopy(field, '      ', n)}
    };
  }`,
    )
    .join('\n');
  return `
// 关联字段的远程搜索：敲字后才请求（一次最多 ${Math.max(...list.map(searchPageSize))} 条），没有目标表的读权限就不给搜
const relationSearches = computed<Record<string, FormSelectSearch>>(() => {
  const searches: Record<string, FormSelectSearch> = {};
${body}
  return searches;
});
`;
}

/** React 页 / 详情：每次渲染重算，普通对象就够 */
function reactRelationSearchBlock(n) {
  const list = searchableRelations(n.fields);
  if (list.length === 0) return '';
  const body = list
    .map(
      (field) => `  if (allows(auth, ${field.related.readPermission})) {
    relationSearches.${field.key} = {
${relationSearchRun(field, '      ')}
${relationSearchCopy(field, '      ', n)}
    };
  }`,
    )
    .join('\n');
  return `
  // 关联字段的远程搜索：敲字后才请求（一次最多 ${Math.max(...list.map(searchPageSize))} 条），没有目标表的读权限就不给搜
  const relationSearches: Record<string, FormSelectSearch> = {};
${body}
`;
}

/** 级联：声明了 dependsOn 的关联字段，候选随「依赖字段选中的那条记录」的某个枚举字段收窄 */
function cascadeRelations(fields) {
  return fields.filter((field) => field.type === 'relation' && field.dependsOn);
}

/** 依赖字段（必须是关联字段），级联时按它的目标记录取筛选值 */
function cascadeParent(field, fields) {
  return fields.find((item) => item.key === field.dependsOn.field);
}

/**
 * 级联一条查询：父记录给了就把它的枚举值叠上去，没给就只带 match 的固定条件。
 * 形状写成领域函数而不是页面里拼对象——「候选长什么样」是业务，能单测。
 */
function cascadeQuerySource(field, fields) {
  const parent = cascadeParent(field, fields);
  const related = parent.related;
  const rule = field.dependsOn;
  const target = (key) => (related.targetFields ?? []).find((item) => item.key === key);
  const filterMeta = target(rule.filter);
  const matches = Object.entries(rule.match ?? {});
  const literal = ([key, value]) => {
    if (Array.isArray(value)) return `[${value.map((item) => q(item)).join(', ')}]`;
    return target(key)?.multiple ? `[${q(value)}]` : q(value);
  };
  const init =
    matches.length === 0
      ? `  const filter: ${related.entity}Filter = { ...${related.defaultFilter} };`
      : `  const filter: ${related.entity}Filter = {
    ...${related.defaultFilter},
${matches.map((entry) => `    ${entry[0]}: ${literal(entry)},`).join('\n')}
  };`;
  const assign = filterMeta?.multiple
    ? `    filter.${rule.filter} = [parent.${rule.filter}];`
    : `    filter.${rule.filter} = parent.${rule.filter};`;
  const matchLabels = matches
    .map(([key, value]) => {
      const meta = target(key);
      const values = Array.isArray(value) ? value : [value];
      const labels = values.map((item) => meta?.optionLabels?.[meta.options.indexOf(item)] ?? item);
      return `${meta?.label ?? key}「${labels.join('、')}」`;
    })
    .join('');
  const why = matches.length
    ? `跟主${parent.label}的${filterMeta?.label ?? rule.filter}一致，并且只列${matchLabels}`
    : `跟主${parent.label}的${filterMeta?.label ?? rule.filter}一致，主${parent.label}没选就不限`;
  return `/** ${field.label}的候选查询：${why} */
export function ${field.key}CascadeQuery(
  parent: Pick<${related.entity}Item, ${q(rule.filter)}> | null,
): ${related.entity}Query {
${init}
  if (parent) {
${assign}
  }
  return { ...filter, page: 1, pageSize: 100 };
}`;
}

/** 级联的单测：查询形状钉在领域层，父记录给没给都验一遍 */
function cascadeTestBlock(n, field, fields) {
  const parent = cascadeParent(field, fields);
  const rule = field.dependsOn;
  const target = (key) => (parent.related.targetFields ?? []).find((item) => item.key === key);
  const filterMeta = target(rule.filter);
  const filterValue = filterMeta.options[1] ?? filterMeta.options[0];
  const filterLiteral = filterMeta.multiple ? `[${q(filterValue)}]` : q(filterValue);
  const matchEntries = Object.entries(rule.match ?? {});
  const matchLines = matchEntries
    .map(([key, value]) => {
      const meta = target(key);
      const literal = Array.isArray(value)
        ? `[${value.map((item) => q(item)).join(', ')}]`
        : meta?.multiple
          ? `[${q(value)}]`
          : q(value);
      return `      ${key}: ${literal},`;
    })
    .join('\n');
  return `
describe('${n.title}领域：级联候选查询', () => {
  it('主${parent.label}没选：不限${filterMeta.label}，固定条件照样带上', () => {
    expect(${field.key}CascadeQuery(null)).toEqual({
      ...DEFAULT_${parent.related.entity.toUpperCase()}_FILTER,
${matchLines}${matchLines ? '\n' : ''}      page: 1,
      pageSize: 100,
    });
  });

  it('主${parent.label}选了：把它的${filterMeta.label}叠上去', () => {
    expect(${field.key}CascadeQuery({ ${rule.filter}: ${filterLiteral} })).toMatchObject({
      ${rule.filter}: ${filterLiteral},
${matchLines}${matchLines ? '\n' : ''}      page: 1,
      pageSize: 100,
    });
  });
});
`;
}

/** 级联要 import 目标领域的默认筛选：一张目标表一行 */
function cascadeDomainImports(fields) {
  const targets = new Map();
  for (const field of cascadeRelations(fields)) {
    const parent = cascadeParent(field, fields);
    if (parent?.related) targets.set(parent.related.key, parent.related);
  }
  return [...targets.values()].map((related) => {
    const upper = related.entity.toUpperCase();
    return `import { DEFAULT_${upper}_FILTER, type ${related.entity}Filter, type ${related.entity}Item, type ${related.entity}Query } from './${related.key}.gen';`;
  });
}

/** 一条 load：主字段为空时只带固定条件，否则先取主记录再按它的枚举值收窄 */
function cascadeRun(field, fields, indent) {
  const parent = cascadeParent(field, fields);
  const name = field.related.nameField;
  return `${indent}dependsOn: ${q(field.dependsOn.field)},
${indent}load: async (parentId: string) => {
${indent}  const parent = parentId === '' ? null : await ${parent.related.getFn}(parentId);
${indent}  if (parentId !== '' && !parent) return [];
${indent}  const page = await ${field.related.apiFn}(${field.key}CascadeQuery(parent));
${indent}  // 主客户自己不算「抄送对象」
${indent}  return page.rows
${indent}    .filter((row) => row.id !== parentId)
${indent}    .map((row) => ({ value: row.id, label: row.${name} }));
${indent}},`;
}

/** Vue 页 / 详情：权限刷新后跟着变，装成 computed */
function vueRelationCascadeBlock(fields) {
  const list = cascadeRelations(fields);
  if (list.length === 0) return '';
  const body = list
    .map(
      (field) => `  if (allows(auth.value, ${field.related.readPermission})) {
    cascades.${field.key} = {
${cascadeRun(field, fields, '      ')}
    };
  }`,
    )
    .join('\n');
  return `
// 级联候选：主字段变了才重新取；收窄条件由 <字段>CascadeQuery 在领域层拼好
const relationCascades = computed<Record<string, FormSelectCascade>>(() => {
  const cascades: Record<string, FormSelectCascade> = {};
${body}
  return cascades;
});
`;
}

/** React 页 / 详情：每次渲染重算 */
function reactRelationCascadeBlock(fields) {
  const list = cascadeRelations(fields);
  if (list.length === 0) return '';
  const body = list
    .map(
      (field) => `  if (allows(auth, ${field.related.readPermission})) {
    relationCascades.${field.key} = {
${cascadeRun(field, fields, '      ')}
    };
  }`,
    )
    .join('\n');
  return `
  // 级联候选：主字段变了才重新取；收窄条件由 <字段>CascadeQuery 在领域层拼好
  const relationCascades: Record<string, FormSelectCascade> = {};
${body}
`;
}

/** 关联字段的外键目标：按约定读 scripts/features/<key>.spec.mjs，拿到实体名与名称字段 */ async function resolveRelations(
  spec,
) {
  for (const field of spec.fields ?? []) {
    if (field.type !== 'relation') continue;
    if (!field.to) throw new Error(`关联字段 ${field.key} 缺少 to（目标业务 key）`);
    if (field.options)
      throw new Error(`关联字段 ${field.key} 不该有 options，候选项由目标业务提供`);
    const target = await loadSpec(`scripts/features/${field.to}.spec.mjs`).catch(() => null);
    if (!target) throw new Error(`关联字段 ${field.key} 找不到目标 spec：${field.to}.spec.mjs`);
    const entity = target.entity ?? cap(field.to.replace(/s$/, ''));
    const nameField = target.nameField ?? target.fields.find((item) => item.type === 'text')?.key;
    if (!nameField) throw new Error(`关联目标 ${field.to} 没有可展示的名称字段`);
    field.related = {
      key: field.to,
      entity,
      label: target.entityLabel ?? target.title,
      nameField,
      apiFn: `fetch${entity}s`,
      getFn: `get${entity}`,
      defaultFilter: `DEFAULT_${entity.toUpperCase()}_FILTER`,
      readPermission: `${entity.toUpperCase()}_PERMISSION_READ`,
      idPrefix: target.idPrefix ?? `${entity.charAt(0)}-`,
      // 级联要校验「按目标实体的哪个字段筛」，跨实体规则要对着目标字段比较，
      // 所以每个字段的 key / type / 枚举取值都留一份（只认这三种）
      targetFields: (target.fields ?? []).map((item) => ({
        key: item.key,
        type: item.type,
        label: item.label,
        // 级联的固定条件要跟着筛选类型走：多选筛选在查询里是数组
        multiple: Boolean(item.filterMultiple),
        options: (item.options ?? []).map((option) => option.value ?? option),
        optionLabels: (item.options ?? []).map((option) => option.label ?? option),
      })),
    };
  }
}

/**
 * 反向区：详情页下面「跟这条有关的其它业务」。
 * spec 只写「哪张表、用哪个字段反查我」，这里按约定读那边的 spec 再校验一遍：
 * 那个字段必须是指回本表的单选关联，并且声明了 filterHidden ——
 * 只有这样它才认链接上的 ?x=，「看全部」跳过去才筛得出来。
 */
async function resolveReverses(spec) {
  const list = spec.reverses ?? [];
  if (!Array.isArray(list)) throw new Error('reverses 必须是数组');
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item))
      throw new Error('reverses 每项都要写成 { to, field }');
    if (typeof item.to !== 'string' || item.to === '')
      throw new Error('reverses 每项都要写 to（目标业务 key）');
    const target = await loadSpec(`scripts/features/${item.to}.spec.mjs`).catch(() => null);
    if (!target) throw new Error(`反向区找不到目标 spec：${item.to}.spec.mjs`);
    const targetFields = target.fields ?? [];
    const field = targetFields.find((one) => one.key === item.field);
    if (!field) throw new Error(`反向区 ${item.to}.${item.field} 在这张表里不存在`);
    if (field.type !== 'relation' || field.to !== spec.key)
      throw new Error(`反向区 ${item.to}.${item.field} 必须是指回 ${spec.key} 的关联字段`);
    if (field.multiple)
      throw new Error(
        `反向区 ${item.to}.${item.field} 是多选，一条记录没法反查（一个格子里塞着好几条）`,
      );
    if (!field.filterHidden)
      throw new Error(
        `反向区 ${item.to}.${item.field} 要声明 filterHidden：否则「看全部」跳过去没有可筛的上下文`,
      );
    const entity = target.entity ?? cap(item.to.replace(/s$/, ''));
    const nameField = target.nameField ?? targetFields.find((one) => one.type === 'text')?.key;
    if (!nameField) throw new Error(`反向区 ${item.to} 没有可展示的名称字段`);
    const statusField = targetFields.find((one) => one.key === 'status' && one.type === 'enum');
    const metaField = item.meta ? targetFields.find((one) => one.key === item.meta) : null;
    if (item.meta && !metaField) throw new Error(`反向区 ${item.to}.${item.meta} 在这张表里不存在`);
    const limit = item.limit ?? 5;
    if (!Number.isInteger(limit) || limit < 1 || limit > 20)
      throw new Error(`反向区 ${item.to} 的 limit 只能是 1 到 20 的整数`);
    out.push({
      key: item.to,
      // 反查用的就是目标表上那个指回本表的字段（链接里也带这个键）
      field: field.key,
      entity,
      entityLabel: target.entityLabel ?? target.title,
      // 目标表那一侧：列表接口、默认筛选常量、读权限码 —— 命名与 resolveRelations 同一套
      apiFn: `fetch${entity}s`,
      defaultFilter: `DEFAULT_${entity.toUpperCase()}_FILTER`,
      readPermission: `${entity.toUpperCase()}_PERMISSION_READ`,
      fileBase: target.key ?? item.to,
      nameField,
      statusField: statusField?.key ?? '',
      metaField: metaField?.key ?? '',
      metaLabel: metaField?.label ?? '',
      limit,
      title: item.title ?? `相关的${target.entityLabel ?? target.title}`,
      emptyText: item.emptyText ?? '暂时没有相关记录',
    });
  }
  // 同一个业务反查两次（比如「我的工单」「我提的工单」）会让页面上出现两块一样的区
  const keys = out.map((one) => one.key);
  if (new Set(keys).size !== keys.length)
    throw new Error(`reverses 里重复声明了同一个业务：${keys.join(' / ')}`);
  return out;
}

function normalize(spec) {
  if (!spec || typeof spec !== 'object') throw new Error('spec 不是对象');
  const required = ['key', 'title', 'fields', 'seed'];
  for (const key of required) {
    if (!spec[key]) throw new Error(`spec 缺字段：${key}`);
  }
  if (!/^[a-z][a-z0-9]*$/.test(spec.key)) {
    throw new Error(`key 只能是小写字母/数字，且以字母开头：${spec.key}`);
  }
  const entity = spec.entity ?? cap(spec.key.replace(/s$/, ''));
  if (!/^[A-Z][A-Za-z0-9]*$/.test(entity)) throw new Error(`entity 必须是大驼峰：${entity}`);

  const fields = spec.fields.map((field) => {
    if (!field.key || !field.label) throw new Error('fields 每项都要有 key / label');
    if (!FIELD_TYPES.includes(field.type)) {
      throw new Error(`字段 ${field.key} 的 type 只能是 ${FIELD_TYPES.join(' / ')}`);
    }
    if (field.type === 'enum' && !Array.isArray(field.options)) {
      throw new Error(`枚举字段 ${field.key} 缺少 options`);
    }
    if (field.type !== 'enum' && field.options) {
      throw new Error(`字段 ${field.key} 不是枚举，不该有 options`);
    }
    // 筛选多选：枚举字段才能一次选好几个值（URL 与后端都用逗号串）
    if (field.filterMultiple !== undefined) {
      if (field.type !== 'enum')
        throw new Error(`字段 ${field.key} 不是枚举，不能声明 filterMultiple`);
      if (typeof field.filterMultiple !== 'boolean')
        throw new Error(`枚举字段 ${field.key} 的 filterMultiple 只能是 true / false`);
    }
    // 区间筛选：只有数字 / 日期能给「起止」，枚举已经有多选那一档
    if (field.filterRange !== undefined) {
      if (field.type !== 'number' && field.type !== 'date')
        throw new Error(`字段 ${field.key} 不是数字或日期，不能声明 filterRange`);
      if (typeof field.filterRange !== 'boolean')
        throw new Error(`字段 ${field.key} 的 filterRange 只能是 true / false`);
    }
    // 隐藏筛选：链接里带过来的一个值，查询条上没有控件 —— 目前只给单选关联用
    if (field.filterHidden !== undefined) {
      if (field.type !== 'relation')
        throw new Error(`字段 ${field.key} 不是关联字段，不能声明 filterHidden`);
      if (field.multiple)
        throw new Error(
          `关联字段 ${field.key} 是多选，不能声明 filterHidden（一列编号没法精确匹配）`,
        );
      if (typeof field.filterHidden !== 'boolean')
        throw new Error(`关联字段 ${field.key} 的 filterHidden 只能是 true / false`);
    }
    // 逾期筛选：只有日期字段能声明；判据里的「免判状态」必须是本表的枚举取值。
    // 一个业务只留一个：URL 上只有 `?overdue=1` 这一个参数，两个日期都算逾期就没法表达
    if (field.overdue !== undefined) {
      if (field.type !== 'date') throw new Error(`字段 ${field.key} 不是日期，不能声明 overdue`);
      if (typeof field.overdue !== 'object' || field.overdue === null)
        throw new Error(`字段 ${field.key} 的 overdue 必须是对象（label / ignoreStatus）`);
      if (typeof field.overdue.label !== 'string' || field.overdue.label.trim() === '')
        throw new Error(`字段 ${field.key} 的 overdue.label 必须是非空字符串`);
      // 此刻 fields 还在初始化中，只能查原始 spec：拿 statusField 对应的那个枚举字段
      const statusMeta = spec.fields.find((item) => item.key === field.overdue.statusField);
      if (!statusMeta || statusMeta.type !== 'enum')
        throw new Error(
          `字段 ${field.key} 的 overdue.statusField 必须是本表的一个枚举字段：${field.overdue.statusField}`,
        );
      const known = statusMeta.options.map((option) => option.value);
      const ignore = field.overdue.ignoreStatus ?? [];
      if (!Array.isArray(ignore))
        throw new Error(`字段 ${field.key} 的 overdue.ignoreStatus 必须是数组`);
      for (const value of ignore) {
        if (!known.includes(value))
          throw new Error(
            `字段 ${field.key} 的 overdue.ignoreStatus 里 ${value} 不在 ${statusMeta.key} 的取值里`,
          );
      }
    }
    // 分段：只是弹层里的一个小标题，一个词就够，太长会把表单挤窄
    if (field.section !== undefined) {
      if (typeof field.section !== 'string' || field.section.trim() === '')
        throw new Error(`字段 ${field.key} 的 section 必须是非空字符串`);
      if (field.section.length > 12)
        throw new Error(`字段 ${field.key} 的 section 最多 12 个字：${field.section}`);
    }
    if (field.type === 'relation') {
      if (!field.related) throw new Error(`关联字段 ${field.key} 没有解析到目标业务`);
      if (field.min !== undefined || field.max !== undefined)
        throw new Error(`关联字段 ${field.key} 不支持 min / max`);
      // 多选：值仍是一列文本（逗号分隔的编号），组件负责拆分与合并
      if (field.multiple !== undefined && typeof field.multiple !== 'boolean')
        throw new Error(`关联字段 ${field.key} 的 multiple 只能是 true / false`);
      // 级联：只能依赖另一个关联字段，并指定按目标实体的哪个枚举字段收窄
      if (field.dependsOn !== undefined) {
        const rule = field.dependsOn;
        if (typeof rule !== 'object' || rule === null || Array.isArray(rule))
          throw new Error(`关联字段 ${field.key} 的 dependsOn 必须是 { field, filter }`);
        if (typeof rule.field !== 'string' || rule.field === '')
          throw new Error(`关联字段 ${field.key} 的 dependsOn.field 必须是字段 key`);
        if (typeof rule.filter !== 'string' || rule.filter === '')
          throw new Error(`关联字段 ${field.key} 的 dependsOn.filter 必须是目标实体的字段 key`);
        const parent = spec.fields.find((item) => item.key === rule.field);
        if (!parent) throw new Error(`关联字段 ${field.key} 依赖的字段不存在：${rule.field}`);
        if (parent.type !== 'relation')
          throw new Error(`关联字段 ${field.key} 只能依赖另一个关联字段（要取它的目标记录）`);
        if (parent.key === field.key) throw new Error(`关联字段 ${field.key} 不能依赖自己`);
        const filterMeta = (parent.related?.targetFields ?? []).find(
          (item) => item.key === rule.filter,
        );
        if (!filterMeta)
          throw new Error(
            `关联字段 ${field.key} 的 dependsOn.filter 在 ${parent.related?.key} 里不存在：${rule.filter}`,
          );
        if (filterMeta.type !== 'enum')
          throw new Error(
            `关联字段 ${field.key} 的 dependsOn.filter 只支持枚举字段：${rule.filter}`,
          );
        // match：目标表上再钉死几个枚举取值（例如「只列合作中的客户」），与 filter 一起收窄
        if (rule.match !== undefined) {
          if (typeof rule.match !== 'object' || rule.match === null || Array.isArray(rule.match))
            throw new Error(`关联字段 ${field.key} 的 dependsOn.match 必须是 { 字段: 取值 }`);
          const targetFields = parent.related?.targetFields ?? [];
          for (const [key, value] of Object.entries(rule.match)) {
            const meta = targetFields.find((item) => item.key === key);
            if (!meta)
              throw new Error(
                `关联字段 ${field.key} 的 dependsOn.match 在 ${parent.related?.key} 里不存在：${key}`,
              );
            if (meta.type !== 'enum')
              throw new Error(`关联字段 ${field.key} 的 dependsOn.match 只支持枚举字段：${key}`);
            if (key === rule.filter)
              throw new Error(
                `关联字段 ${field.key} 的 dependsOn.match 不能和 dependsOn.filter 同一个字段：${key}`,
              );
            const values = Array.isArray(value) ? value : [value];
            if (values.length === 0)
              throw new Error(`关联字段 ${field.key} 的 dependsOn.match.${key} 不能是空数组`);
            if (Array.isArray(value) && !meta.multiple)
              throw new Error(
                `关联字段 ${field.key} 的 dependsOn.match.${key} 不是多选筛选字段，只能给一个取值`,
              );
            for (const item of values) {
              if (!meta.options.includes(item))
                throw new Error(
                  `关联字段 ${field.key} 的 dependsOn.match.${key} 不是合法取值：${item}`,
                );
            }
          }
        }
      }
      // search 只对关联字段有意义：写了就补成对象，后面按字段取 placeholder / emptyHint / pageSize
      if (field.search !== undefined) {
        if (field.search !== true && (typeof field.search !== 'object' || field.search === null))
          throw new Error(
            `关联字段 ${field.key} 的 search 只能是 true 或 { placeholder, emptyHint, pageSize }`,
          );
        field.search = field.search === true ? {} : field.search;
        if (field.search.pageSize !== undefined && !(field.search.pageSize > 0))
          throw new Error(`关联字段 ${field.key} 的 search.pageSize 必须是正数`);
      }
    } else if (field.search !== undefined) {
      throw new Error(`字段 ${field.key} 不是关联字段，不该声明 search`);
    } else if (field.multiple !== undefined) {
      throw new Error(`字段 ${field.key} 不是关联字段，不该声明 multiple`);
    }
    for (const bound of ['min', 'max']) {
      if (field[bound] !== undefined && !Number.isFinite(field[bound])) {
        throw new Error(`字段 ${field.key} 的 ${bound} 必须是数字`);
      }
    }
    if (field.min !== undefined && field.max !== undefined && field.min > field.max) {
      throw new Error(`字段 ${field.key} 的 min 不能大于 max`);
    }
    // 字段级权限只认「权限码」：写成布尔或别的形状，生成物里会静默失效，不如在这里拦住
    if (field.access !== undefined) {
      if (
        typeof field.access !== 'object' ||
        field.access === null ||
        Array.isArray(field.access)
      ) {
        throw new Error(`字段 ${field.key} 的 access 必须是对象，例如 { write: 'tickets:note' }`);
      }
      for (const mode of ['read', 'write']) {
        if (field.access[mode] !== undefined && typeof field.access[mode] !== 'string') {
          throw new Error(`字段 ${field.key} 的 access.${mode} 必须是权限码字符串`);
        }
      }
    }
    return field;
  });

  const statusFields = fields.filter((field) => field.status);
  if (statusFields.length !== 1) {
    throw new Error(`必须且只能有一个字段标 status: true（现在是 ${statusFields.length} 个）`);
  }
  const nameField = spec.nameField ?? fields.find((field) => field.type === 'text')?.key;
  if (!nameField) throw new Error('spec 至少要有一个 text 字段作为名称');
  if (!fields.some((field) => field.key === nameField))
    throw new Error(`nameField 不存在：${nameField}`);

  // 跨字段规则：条件成立时另一个字段变成必填（「工时超过 8 小时就得写备注」这类）
  const ruleOps = ['eq', 'in', 'gt', 'gte', 'lt', 'lte', 'notEmpty', 'empty'];
  const ruleLeaves = (node) =>
    node.kind === 'leaf' ? [node] : node.items.flatMap((item) => ruleLeaves(item));
  /** 同一组里判重：跨实体的叶子用「关联字段.目标字段」，和本表的同名字段区分开 */
  const ruleLeafKey = (leaf) => (leaf.via ? `${leaf.via}.${leaf.field}` : leaf.field);
  /** when 可以是单条件，也可以 { all: [...] } / { any: [...] }；条件本身不嵌套组 */
  const readRuleCondition = (when, where) => {
    if (!when || typeof when !== 'object' || Array.isArray(when))
      throw new Error(`${where} 的 when 必须是 { field, 算子 } 或 { all: [...] } / { any: [...] }`);
    const groupKeys = ['all', 'any'].filter((key) => when[key] !== undefined);
    if (groupKeys.length > 0) {
      if (groupKeys.length > 1) throw new Error(`${where} 的 when 不能同时带 all 和 any`);
      const key = groupKeys[0];
      if (when.field !== undefined) throw new Error(`${where} 的 when 不能同时写 field 和 ${key}`);
      const list = when[key];
      if (!Array.isArray(list) || list.length < 2)
        throw new Error(`${where} 的 when.${key} 至少要有两个条件`);
      const items = list.map((item, index) => readRuleCondition(item, `${where}.${key}[${index}]`));
      // 判重只看同一层的叶子：组里套组时，不同分支用同一个字段（比如 priority 两种取值）是合法的，
      // 那是互斥的两条路，不该被当成写重了
      const seen = new Set();
      for (const item of items) {
        if (item.kind !== 'leaf') continue;
        const leafKey = ruleLeafKey(item);
        if (seen.has(leafKey))
          throw new Error(`${where} 的 when.${key} 里同一字段最多出现一次：${leafKey}`);
        seen.add(leafKey);
      }
      return { kind: key, items };
    }
    // 跨实体：{ via: 'customerId', field: 'level', eq: 'strategic' } —— 看关联记录上的字段
    if (when.via !== undefined) {
      const relation = fields.find((field) => field.key === when.via);
      if (!relation) throw new Error(`${where} 的 when.via 不存在：${when.via}`);
      if (relation.type !== 'relation')
        throw new Error(`${where} 的 when.via 只能是关联字段：${when.via}`);
      // 多选关联：抄送好几位客户时得说清「任一命中」还是「全部命中」，单选字段写 match 没意义
      if (relation.multiple) {
        if (when.match !== undefined && !['any', 'all'].includes(when.match))
          throw new Error(`${where} 的 when.match 只能是 any 或 all：${when.match}`);
        when.match = when.match ?? 'any';
      } else if (when.match !== undefined) {
        throw new Error(`${where} 的 when.match 只能写在多选关联上：${when.via}`);
      }
      if (typeof when.field !== 'string' || when.field === '')
        throw new Error(`${where} 的 when.via 要配 field（关联记录上的字段 key）`);
      const target = relation.related.targetFields.find((item) => item.key === when.field);
      if (!target) throw new Error(`${where} 的 ${when.via} 目标业务里没有字段：${when.field}`);
      if (typeof target.label !== 'string' || target.label === '')
        throw new Error(`${where} 的 ${when.via}.${when.field} 没有标签，没法写报错文案`);
      const ops = ruleOps.filter((op) => when[op] !== undefined);
      if (ops.length !== 1)
        throw new Error(`${where} 的 when 必须且只能带一个条件：${ruleOps.join(' / ')}`);
      const op = ops[0];
      const value = when[op];
      if (['gt', 'gte', 'lt', 'lte'].includes(op)) {
        if (target.type !== 'number')
          throw new Error(`${where} 的 when.${op} 只能用在数字字段上：${when.via}.${when.field}`);
        if (!Number.isFinite(value)) throw new Error(`${where} 的 when.${op} 必须是数字`);
      }
      if (op === 'eq') {
        if (target.type === 'enum' && !target.options.includes(value))
          throw new Error(`${where} 的 when.eq 不在 ${when.via}.${when.field} 的枚举里：${value}`);
        if (target.type === 'number' && !Number.isFinite(value))
          throw new Error(`${where} 的 when.eq 在数字字段上必须是数字`);
      }
      if (op === 'in') {
        if (target.type !== 'enum')
          throw new Error(`${where} 的 when.in 只能用在枚举字段上：${when.via}.${when.field}`);
        if (!Array.isArray(value) || value.length === 0)
          throw new Error(`${where} 的 when.in 必须是非空数组`);
        for (const item of value) {
          if (!target.options.includes(item))
            throw new Error(`${where} 的 when.in 里有枚举外的值：${item}`);
        }
      }
      if ((op === 'notEmpty' || op === 'empty') && target.type === 'enum')
        throw new Error(`${where} 的 when.${op} 不适合枚举字段（枚举永远有值）`);
      return {
        kind: 'leaf',
        via: relation.key,
        field: target.key,
        op,
        value,
        targetType: target.type,
        targetOptions: target.options,
        multiple: Boolean(relation.multiple),
        match: relation.multiple ? when.match : undefined,
      };
    }
    const source = fields.find((field) => field.key === when.field);
    if (!source) throw new Error(`${where} 的 when.field 不存在：${when.field}`);
    const ops = ruleOps.filter((op) => when[op] !== undefined);
    if (ops.length !== 1)
      throw new Error(`${where} 的 when 必须且只能带一个条件：${ruleOps.join(' / ')}`);
    const op = ops[0];
    const value = when[op];
    if (['gt', 'gte', 'lt', 'lte'].includes(op)) {
      if (source.type !== 'number')
        throw new Error(`${where} 的 when.${op} 只能用在数字字段上：${source.key}`);
      if (!Number.isFinite(value)) throw new Error(`${where} 的 when.${op} 必须是数字`);
    }
    const enumValues = (field) => field.options.map((option) => option.value ?? option);
    if (op === 'eq' && source.type === 'enum' && !enumValues(source).includes(value))
      throw new Error(`${where} 的 when.eq 不在枚举里：${value}`);
    if (op === 'in') {
      if (source.type !== 'enum') throw new Error(`${where} 的 when.in 只能用在枚举字段上`);
      if (!Array.isArray(value) || value.length === 0)
        throw new Error(`${where} 的 when.in 必须是非空数组`);
      for (const item of value) {
        if (!enumValues(source).includes(item))
          throw new Error(`${where} 的 when.in 里有枚举外的值：${item}`);
      }
    }
    if ((op === 'notEmpty' || op === 'empty') && source.type === 'enum')
      throw new Error(`${where} 的 when.${op} 不适合枚举字段（枚举永远有值）`);
    return { kind: 'leaf', field: source.key, op, value };
  };
  const rules = (spec.rules ?? []).map((rule, index) => {
    const where = `第 ${index + 1} 条 rules`;
    if (typeof rule !== 'object' || rule === null || Array.isArray(rule))
      throw new Error(`${where} 必须是 { when, require, message }`);
    const when = readRuleCondition(rule.when, where);
    const target = fields.find((field) => field.key === rule.require);
    if (!target) throw new Error(`${where} 的 require 不存在：${rule.require}`);
    if (!['text', 'textarea', 'number', 'date'].includes(target.type))
      throw new Error(`${where} 的 require 只能是文本 / 数字 / 日期字段（现在是 ${target.type}）`);
    const typed = target.type === 'number' || target.type === 'date';
    const hasMin = rule.min !== undefined;
    const hasMax = rule.max !== undefined;
    if (typed && !hasMin && !hasMax)
      throw new Error(
        `${where} 的 require 是${target.type === 'number' ? '数字' : '日期'}字段，要配 min / max 才有意义`,
      );
    if (!typed && (hasMin || hasMax))
      throw new Error(`${where} 的 min / max 只能用在数字 / 日期字段上：${target.key}`);
    if (typed) {
      if (target.type === 'number') {
        if (hasMin && !Number.isFinite(rule.min))
          throw new Error(`${where} 的 min 在数字字段上必须是数字`);
        if (hasMax && !Number.isFinite(rule.max))
          throw new Error(`${where} 的 max 在数字字段上必须是数字`);
      } else {
        const isoDate = /^\d{4}-\d{2}-\d{2}$/;
        if (hasMin && !isoDate.test(rule.min ?? ''))
          throw new Error(`${where} 的 min 在日期字段上要写成 2026-12-01`);
        if (hasMax && !isoDate.test(rule.max ?? ''))
          throw new Error(`${where} 的 max 在日期字段上要写成 2026-12-01`);
      }
      if (hasMin && hasMax && rule.min > rule.max) throw new Error(`${where} 的 min 不能大于 max`);
    }
    if (ruleLeaves(when).some((leaf) => leaf.via === undefined && leaf.field === target.key))
      throw new Error(`${where} 的 require 不能是 when 里出现过的字段：${target.key}`);
    if (typeof rule.message !== 'string' || rule.message.trim() === '')
      throw new Error(`${where} 缺少 message（弹层直接显示这句话）`);
    return {
      when,
      require: target.key,
      requireType: target.type,
      min: hasMin ? rule.min : undefined,
      max: hasMax ? rule.max : undefined,
      message: rule.message,
    };
  });
  // 跨实体规则要用的关联记录字段：弹层按这张表决定「取哪几列」
  const ruleRelations = [];
  for (const rule of rules) {
    for (const leaf of ruleLeaves(rule.when)) {
      if (!leaf.via) continue;
      const relation = fields.find((field) => field.key === leaf.via);
      let entry = ruleRelations.find((item) => item.key === leaf.via);
      if (!entry) {
        entry = {
          key: leaf.via,
          getFn: relation.related.getFn,
          multiple: Boolean(relation.multiple),
          fields: [],
        };
        ruleRelations.push(entry);
      }
      if (!entry.fields.includes(leaf.field)) entry.fields.push(leaf.field);
    }
  }

  const pageComponent = `${cap(spec.key)}Page`;
  // 页头「关键事实」：spec 里点名的字段提到标题下面一排小胶囊，字段区就不再列它们。
  // 元素可以是字段名，也可以写成 { field, when } —— 后者只在条件成立时才出现在页头
  // （「未完成的工单才值得看截止日期」这类），字段本身仍会从字段区里摘掉，避免同一屏说两遍。
  const detailFacts = (spec.detailFacts ?? []).map((entry, index) => {
    const where = `detailFacts[${index}]`;
    const raw = typeof entry === 'string' ? { field: entry } : entry;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.field !== 'string')
      throw new Error(`${where} 要写成字段名，或 { field, when }`);
    const field = fields.find((item) => item.key === raw.field);
    if (!field) throw new Error(`${where} 里的字段不存在：${raw.field}`);
    if (field.key === statusFields[0].key)
      throw new Error(`${where} 不该包含状态字段（页头胶囊已经表达）：${raw.field}`);
    const when = raw.when === undefined ? null : readRuleCondition(raw.when, `${where}.when`);
    // 摘要也能判关联记录（when.via）：详情页会把那条记录单独取回来，见 vueDetailSource 的 factLoadBlock。
    // 多选关联同样可以判：readRuleCondition 已经把「任一 / 全部」落在 leaf.match 上，
    // 详情页会把点名的那几家一起取回来，条件里按 match 取舍（见 factConditionTs）
    // as 有两种写法：'daysFromToday'（日期说人话）、{ percentOf: '<另一个数字字段>' }（占比 / 超额）
    const rawAs = raw.as ?? null;
    let as = null;
    if (rawAs !== null) {
      if (rawAs === 'daysFromToday') {
        if (field.type !== 'date')
          throw new Error(`${where}.as 只能用在日期字段上：${raw.field} 是 ${field.type}`);
        as = { kind: 'daysFromToday' };
      } else if (rawAs && typeof rawAs === 'object' && typeof rawAs.percentOf === 'string') {
        if (field.type !== 'number')
          throw new Error(
            `${where}.as 的分母用法只能用在数字字段上：${raw.field} 是 ${field.type}`,
          );
        const whole = fields.find((item) => item.key === rawAs.percentOf);
        if (!whole) throw new Error(`${where}.as.percentOf 里的字段不存在：${rawAs.percentOf}`);
        if (whole.type !== 'number')
          throw new Error(
            `${where}.as.percentOf 必须是数字字段：${rawAs.percentOf} 是 ${whole.type}`,
          );
        if (whole.key === field.key) throw new Error(`${where}.as.percentOf 不能指向自己`);
        as = { kind: 'percentOf', of: whole.key };
      } else {
        throw new Error(`${where}.as 只支持 'daysFromToday' 或 { percentOf }`);
      }
    }
    return { key: field.key, when, as };
  });
  const factKeys = detailFacts.map((item) => item.key);
  if (new Set(factKeys).size !== factKeys.length)
    throw new Error(`detailFacts 里有重复字段：${factKeys.join(' / ')}`);

  // 摘要条件里判到的关联记录：详情页按这张表决定要多取哪几条记录、要哪几个权限码。
  // 和 ruleRelations 是两件事：那张表给弹层的校验用，这张给页头的事实用
  const factRelations = [];
  for (const fact of detailFacts) {
    for (const leaf of fact.when ? ruleLeaves(fact.when) : []) {
      if (leaf.via === undefined) continue;
      const relation = fields.find((item) => item.key === leaf.via);
      let entry = factRelations.find((item) => item.key === leaf.via);
      if (!entry) {
        entry = {
          key: leaf.via,
          entity: relation.related.entity,
          getFn: relation.related.getFn,
          readPermission: relation.related.readPermission,
          // 多选关联要一次取回好几家：状态是数组，条件里按 match 判任一 / 全部
          multiple: Boolean(relation.multiple),
          fields: [],
        };
        factRelations.push(entry);
      }
      if (!entry.fields.includes(leaf.field)) entry.fields.push(leaf.field);
    }
  }

  // 处理记录：详情页底部一条时间线，说「谁把哪个字段从什么改成什么」。
  // 它只是一块展示，不进列表筛选，所以不碰 groups；配错在生成期就报，别等页面空白
  const activity = spec.activity ?? null;
  if (activity !== null) {
    if (typeof activity !== 'object' || Array.isArray(activity))
      throw new Error('activity 必须是对象（title / emptyText / limit）');
    if (typeof activity.title !== 'string' || activity.title.trim() === '')
      throw new Error('activity.title 必须是非空字符串');
    if (typeof activity.emptyText !== 'string' || activity.emptyText.trim() === '')
      throw new Error('activity.emptyText 必须是非空字符串');
    if (activity.limit !== undefined && (!Number.isInteger(activity.limit) || activity.limit <= 0))
      throw new Error('activity.limit 必须是正整数');
  }

  return {
    ...spec,
    entity,
    entityLabel: spec.entityLabel ?? spec.title,
    unit: spec.unit ?? `个${spec.entityLabel ?? spec.title}`,
    navLabel: spec.navLabel ?? spec.title,
    subtitle: spec.subtitle ?? '',
    idPrefix: spec.idPrefix ?? `${entity.charAt(0)}-`,
    idStart: spec.idStart ?? 1001,
    pageSize: spec.pageSize ?? 5,
    keywordHint: spec.keywordHint ?? '搜索名称 / 编号',
    apiPath: spec.apiPath ?? `/${spec.key}`,
    nameField,
    ownerField: spec.ownerField ?? '',
    statusField: statusFields[0].key,
    detailFacts,
    factRelations,
    fields,
    rules,
    ruleRelations,
    groups: groupFields(fields),
    overdue: resolveOverdue(fields),
    // 处理记录：上限给个默认值，spec 不写就是 6 条 —— 这块是「最近发生了什么」，不是审计系统
    activity: activity === null ? null : { ...activity, limit: activity.limit ?? 6 },
    // 反向区：这张表的详情页下面要列哪些「别处的记录」（解析结果由 resolveReverses 挂上来）
    reverses: spec.reverses ?? [],
    pageComponent,
    fileBase: spec.key,
    storeName: `${lowerFirst(entity)}ListStore`,
    draftName: `${entity}Draft`,
  };
}

/* --------------------------------- 领域模块 -------------------------------- */

const THEME_UNION = `'default' | 'primary' | 'success' | 'warning' | 'danger'`;

/** 跨实体叶子：`expr` 是「这条关联记录的字段表」表达式（单选直接取，多选在 some/every 里取） */
function viaLeafTs(leaf, expr) {
  const access = `${expr}?.[${q(leaf.field)}]`;
  const text = `(${access} ?? '')`;
  const { op, value } = leaf;
  if (op === 'in') return `${JSON.stringify(value)}.includes(${access} ?? '')`;
  if (op === 'eq') {
    if (leaf.targetType === 'number') return `${text} !== '' && Number(${access}) === ${value}`;
    if (leaf.targetType === 'enum') return `${access} === ${q(value)}`;
    return `${text}.trim() === ${q(value)}`;
  }
  if (['gt', 'gte', 'lt', 'lte'].includes(op)) {
    const symbol = { gt: '>', gte: '>=', lt: '<', lte: '<=' }[op];
    return `${text} !== '' && Number(${access}) ${symbol} ${value}`;
  }
  if (op === 'notEmpty') return `${text}.trim() !== ''`;
  return `${text}.trim() === ''`;
}

/** 跨字段规则：把 spec 的 when 翻成一句 TS 条件（数字字段先挡空串，别把 '' 当 0） */
function ruleConditionTs(when, fields) {
  if (when.kind === 'all' || when.kind === 'any') {
    const joiner = when.kind === 'all' ? ' && ' : ' || ';
    return `(${when.items.map((item) => ruleConditionTs(item, fields)).join(joiner)})`;
  }
  // 跨实体：条件看的是关联记录上的那一列，值由弹层取回来放在 related 里
  if (when.via) {
    if (when.multiple) {
      // 多选关联：facts 里是「记录编号 → 那几列」；一个都没取回来时 any 不成立、all 也不成立
      const values = `Object.values(related.${when.via} ?? {})`;
      const inner = viaLeafTs(when, 'item');
      return when.match === 'all'
        ? `${values}.length > 0 && ${values}.every((item) => ${inner})`
        : `${values}.some((item) => ${inner})`;
    }
    return viaLeafTs(when, `related.${when.via}?.[draft.${when.via}]`);
  }
  const field = fields.find((item) => item.key === when.field);
  const key = `draft.${when.field}`;
  const { op, value } = when;
  if (op === 'in') return `${JSON.stringify(value)}.includes(${key})`;
  if (op === 'eq') {
    if (field.type === 'number') return `${key}.trim() !== '' && Number(${key}) === ${value}`;
    if (field.type === 'enum') return `${key} === ${q(value)}`;
    return `${key}.trim() === ${q(value)}`;
  }
  if (['gt', 'gte', 'lt', 'lte'].includes(op)) {
    const symbol = { gt: '>', gte: '>=', lt: '<', lte: '<=' }[op];
    return `${key}.trim() !== '' && Number(${key}) ${symbol} ${value}`;
  }
  if (op === 'notEmpty')
    return field.type === 'relation' ? `${key} !== ''` : `${key}.trim() !== ''`;
  return field.type === 'relation' ? `${key} === ''` : `${key}.trim() === ''`;
}

/** 生成单测时用：给一片条件造一个「刚好触发」的取值 */
function ruleViolationValue(when) {
  const { op, value } = when;
  if (op === 'in') return value[0];
  if (op === 'eq') return value;
  if (op === 'gt') return value + 1;
  if (op === 'gte') return value;
  if (op === 'lt') return value - 1;
  if (op === 'lte') return value;
  if (op === 'notEmpty') return '有值';
  return '';
}

/** 生成单测时用：造一组最小取值，让整棵条件成立（hit）或不成立（miss）
 * 本表字段进 draft，跨实体字段进 facts —— 两者一起交给 validate 才算「条件成立」 */
function rulePatch(when, fields, mode) {
  if (when.kind === 'all' || when.kind === 'any') {
    // any 命中时只要一条分支成立，挑第一条就够——把每条分支的取值合到一起会互相覆盖，
    // 反而可能把刚触发的那条改回不触发（组里套组时尤其明显）
    if (when.kind === 'any' && mode === 'hit') return rulePatch(when.items[0], fields, 'hit');
    const hitAll = mode === 'hit' ? when.kind === 'all' : when.kind === 'any';
    const items = hitAll
      ? when.items.map((item) => rulePatch(item, fields, mode))
      : when.items.map((item, index) =>
          rulePatch(item, fields, index === 0 ? mode : mode === 'hit' ? 'miss' : 'hit'),
        );
    return mergeRulePatches(items);
  }
  if (when.via) {
    // 关联记录编号随便挑几个：facts 是本次测试给的，不需要库里真有这些记录
    const relation = fields.find((item) => item.key === when.via);
    const prefix = relation.related.idPrefix;
    const ids = when.multiple ? [`${prefix}9001`, `${prefix}9002`] : [`${prefix}9001`];
    const hit = ruleViolationValue(when);
    const safe = ruleSafeValue(when, fields);
    if (safe === null) return null;
    // 单选一份记录就够；多选里 any 只让第一条命中、all 要每一份都命中，
    // 所以「条件不成立」那组反而得留一条命中，才证明 all 真的在逐条判
    const perRecord = ids.map((id, index) => {
      let fact = mode === 'hit' ? hit : safe;
      if (when.multiple) {
        if (when.match === 'all') fact = mode === 'miss' && index > 0 ? safe : hit;
        else fact = mode === 'hit' && index === 0 ? hit : safe;
      }
      return [id, { [when.field]: String(fact) }];
    });
    return {
      draft: { [when.via]: ids.join(',') },
      facts: { [when.via]: Object.fromEntries(perRecord) },
    };
  }
  const value = mode === 'hit' ? ruleViolationValue(when) : ruleSafeValue(when, fields);
  if (value === null) return null;
  return { draft: { [when.field]: value }, facts: {} };
}

function mergeRulePatches(patches) {
  const merged = { draft: {}, facts: {} };
  for (const patch of patches) {
    if (!patch) return null;
    for (const [key, value] of Object.entries(patch.draft)) {
      if (value === null || value === undefined) return null;
      merged.draft[key] = value;
    }
    for (const [key, value] of Object.entries(patch.facts)) {
      merged.facts[key] = { ...(merged.facts[key] ?? {}), ...value };
    }
  }
  return merged;
}

/** 生成单测时用：给一条 rules 造三个草稿——刚好触发、刚好不触发、补上文字后通过
 * 同一条 require 上可能挂着几条规则：只有唯一一条时才断言精确文案，否则只断言「有没有报」
 * （否则前一条规则的文案会盖住这一条，或边界值被别的规则顺手报了） */
function ruleTestBlock(rule, n, { solo = true, first = true } = {}) {
  const hit = rulePatch(rule.when, n.fields, 'hit');
  const miss = rulePatch(rule.when, n.fields, 'miss');
  const cat = `${n.entity.toUpperCase()}_CATALOG[0]`;
  // 被要求的字段给什么值：文本写一句话，数字 / 日期要刚好踩到区间里 / 掉出区间
  const violate = ruleRequireValue(rule, 'violate');
  const satisfy = ruleRequireValue(rule, 'satisfy');
  const make = (patch, value) => {
    const draftEntries = Object.entries(patch?.draft ?? {})
      .map(([key, val]) => `${key}: ${q(String(val))}`)
      .join(', ');
    const facts = Object.keys(patch?.facts ?? {}).length
      ? `, undefined, ${JSON.stringify(patch.facts)}`
      : '';
    return `validate${n.entity}Draft({ ...base, ${draftEntries}, ${rule.require}: ${q(value)} }${facts})`;
  };
  const message = q(rule.message);
  const firedCheck =
    solo || first
      ? `expect(fired.${rule.require}).toBe(${message});`
      : `expect(fired.${rule.require}).toBeDefined(); // 同字段还挂着别的规则，不断言具体文案`;
  const boundaryCheck =
    miss === null
      ? ''
      : solo
        ? `    expect(boundary.${rule.require}).toBeUndefined();`
        : `    expect(boundary.${rule.require}).not.toBe(${message});`;
  const filledCheck = solo
    ? `    expect(filled.${rule.require}).toBeUndefined();`
    : `    expect(filled.${rule.require}).not.toBe(${message});`;
  return `
  it(${q(`跨字段规则：${rule.message}`)}, () => {
    const base = to${n.entity}Draft(${cat});
    const fired = ${make(hit, violate)};
    ${firedCheck}
${
  miss === null
    ? ''
    : `    // 边界值本身不该触发这条
    const boundary = ${make(miss, violate)};
${boundaryCheck}
`
}    const filled = ${make(hit, satisfy)};
${filledCheck}
  });
`;
}

/** 生成单测时用：require 是数字 / 日期时要给「刚好违规」和「刚好合规」两个值 */
function ruleRequireValue(rule, mode) {
  if (rule.requireType === 'text' || rule.requireType === 'textarea')
    return mode === 'violate' ? '' : '补一句说明';
  if (rule.requireType === 'number') {
    if (mode === 'violate') {
      return rule.min !== undefined ? String(rule.min - 1) : String(rule.max + 1);
    }
    return String(rule.min ?? rule.max);
  }
  // 日期：ISO 字符串比大小，给一个一定早于 min / 晚于 max 的日子
  if (mode === 'violate') return rule.min !== undefined ? '1999-01-01' : '2999-12-31';
  return rule.min ?? rule.max;
}

function ruleSafeValue(when, fields) {
  const local = when.via ? null : fields.find((item) => item.key === when.field);
  const type = when.via ? when.targetType : local.type;
  const options = when.via
    ? when.targetOptions
    : (local.options ?? []).map((option) => option.value ?? option);
  const { op, value } = when;
  if (op === 'in' || op === 'eq') {
    const avoid = op === 'in' ? value : [value];
    if (type === 'enum') return options.find((option) => !avoid.includes(option)) ?? null;
    return typeof value === 'number' ? String(value + 1) : `${value}-别的`;
  }
  if (op === 'gt') return String(value);
  if (op === 'gte') return String(value - 1);
  if (op === 'lt') return String(value);
  if (op === 'lte') return String(value + 1);
  return '';
}

/** 行 → 提交体的字段行：数字列把新值转成 Number，其余原样（枚举与文本都是字符串） */
function cellInputEntries(fields, indent = 4) {
  const pad = ' '.repeat(indent);
  return fields
    .map((field) => {
      if (field.type === 'number')
        return `${pad}${field.key}: key === ${q(field.key)} ? Number(value) : row.${field.key},`;
      return `${pad}${field.key}: key === ${q(field.key)} ? value : row.${field.key},`;
    })
    .join('\n');
}

function enumConstName(n, field) {
  return `${n.entity.toUpperCase()}_${field.key.toUpperCase()}_OPTIONS`;
}
/**
 * 就地改一格：控件类型、候选与边界都从字段定义推出来，页面不必为每一列手写。
 * 只给单值字段（enum / number）—— 关联、附件、日期要一层选择与校验，得进详情页。
 */
function inlineEditOf(n, field, indent = 4) {
  if (!field.inlineEdit) return '';
  const pad = ' '.repeat(indent);
  if (field.type === 'enum') {
    return `${pad}inlineEdit: {
${pad}  type: 'select',
${pad}  // 候选标签与列里那套同一个 ${field.key}Text()，切语言时一起变
${pad}  options: ${enumConstName(n, field)}.map((option) => ({ value: option.value, label: ${field.key}Text(option.value) })),
${pad}  valueOf: (row) => row.${field.key},
${pad}},`;
  }
  if (field.type === 'number') {
    const min = Number.isFinite(field.min) ? field.min : 0;
    const max = Number.isFinite(field.max) ? field.max : 999999;
    // 允许小数（工时 0.5）就照最小粒度走，否则整步 1
    const step = Number.isFinite(field.min) && !Number.isInteger(field.min) ? field.min : 1;
    return `${pad}inlineEdit: {
${pad}  type: 'number',
${pad}  min: ${min},
${pad}  max: ${max},
${pad}  step: ${step},
${pad}  // 给的是没格式化的数：千分位塞进 number 框会被浏览器判成空
${pad}  valueOf: (row) => String(row.${field.key}),
${pad}},`;
  }
  return '';
}
function enumTypeName(n, field) {
  return `${n.entity}${cap(field.key)}`;
}
function enumFilterTypeName(n, field) {
  return `${n.entity}${cap(field.key)}Filter`;
}
function enumLabelFn(n, field) {
  return `${lowerFirst(n.entity)}${cap(field.key)}Label`;
}

function domainSource(n) {
  const { entity, fields, statusField, nameField, pageSize } = n;
  const ENTITY = n.entity.toUpperCase();
  const EXPORT_LIMIT = 2000;
  const statusFieldMeta = fields.find((field) => field.key === statusField);
  const { enumFields, textLikeFields, rangeFields, hiddenFilterFields, overdueFields } = n.groups;
  const statusValues = statusFieldMeta.options.map((option) => option.value);
  const idPrefixPattern = n.idPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** 字段在 TS 里的类型：数字字段是真 number，其余都是字符串 */
  const fieldType = (field) =>
    field.type === 'enum' ? enumTypeName(n, field) : field.type === 'number' ? 'number' : 'string';
  // 读权限门后的字段：列表列、排序、导出早就按同一把尺子藏了，表单和保存也要跟上
  const readGated = fields.filter((field) => field.access?.read);

  const optionLiteral = (field) =>
    field.options
      .map(
        (option) =>
          `  { value: ${q(option.value)}, label: ${q(option.label)}, theme: ${q(option.theme ?? 'default')} },`,
      )
      .join('\n');

  const lines = [];
  // 合计字段：spec 里声明了 total 的数字字段（'sum' / 'avg'）
  const totalFields = fields.filter((field) => field.total);
  lines.push(`// ${n.title}领域：由 npm run gen:feature 生成，重新生成会覆盖同名文件`);
  lines.push(`// 数据、筛选、分页、统计、校验都在这里；两端页面只负责声明，不重复业务规则`);
  lines.push(
    `import { HttpError, formatDate, ${overdueFields.length > 0 ? 'dayDelta, ' : ''}paginate, parseCsv, readFieldErrors, toCsv${totalFields.length > 0 ? ', computeTotals, type TotalField' : ''}, type PageResult, type Translate, type Unsubscribe } from '@tdesignui/shared';`,
  );
  // 级联的候选查询要目标领域的默认筛选与类型：spec 里写了一句 dependsOn，领域层就多一行 import
  for (const line of cascadeDomainImports(fields)) lines.push(line);
  lines.push('');
  lines.push(`export const ${n.entity.toUpperCase()}_ALL = '全部' as const;`);

  for (const field of enumFields) {
    const constName = enumConstName(n, field);
    lines.push('');
    lines.push(`/** ${field.label}的合法取值：类型、选项、筛选、校验都从这一份派生 */`);
    lines.push(`export const ${constName} = [`);
    lines.push(optionLiteral(field));
    lines.push(`] as const;`);
    lines.push('');
    lines.push(`export type ${enumTypeName(n, field)} = (typeof ${constName})[number]['value'];`);
  }

  lines.push('');
  lines.push(`export interface ${entity}Item {`);
  lines.push('  id: string;');
  for (const field of fields) {
    lines.push(`  ${field.key}: ${fieldType(field)};`);
  }
  lines.push('  updatedAt: string;');
  lines.push('}');

  lines.push('');
  if (readGated.length === 0) {
    lines.push(`/** 新建 / 修改时需要用户填写的那部分 */`);
    lines.push(
      `export type ${entity}Input = Pick<${entity}Item, ${fields.map((field) => q(field.key)).join(' | ')}>;`,
    );
  } else {
    lines.push(
      `/** 新建 / 修改时需要用户填写的那部分；读权限门后的字段可以不传——不归这个账号填，服务端保持原值 */`,
    );
    const visible = fields.filter((field) => !field.access?.read);
    lines.push(
      `export type ${entity}Input = Pick<${entity}Item, ${visible.map((field) => q(field.key)).join(' | ')}> &`,
    );
    lines.push(
      `  Partial<Pick<${entity}Item, ${readGated.map((field) => q(field.key)).join(' | ')}>>;`,
    );
  }

  // 处理记录：一条流水只讲一个字段的变化。一次保存改了几个字段就落几条，
  // 时间与操作人共用同一份 —— 界面上排列起来才是「一次操作、几处改动」
  if (n.activity) {
    lines.push('');
    lines.push('/** 一条处理流水：谁、在什么时候、把哪个字段从什么改成了什么 */');
    lines.push(`export interface ${entity}Activity {`);
    lines.push('  id: string;');
    lines.push('  /** 服务端记下的时间，形如 2026-12-22 15:04:33 */');
    lines.push('  at: string;');
    lines.push('  /** 操作人姓名；服务端认不出账号时可能为空串 */');
    lines.push('  actor: string;');
    lines.push('  /** 变了哪个字段（字段 key，展示时查字典换成中文） */');
    lines.push('  field: string;');
    lines.push('  /** 改之前的值；新建时为空串 */');
    lines.push('  from: string;');
    lines.push('  /** 改之后的值 */');
    lines.push('  to: string;');
    lines.push('}');
    lines.push('');
    lines.push('/** 详情页最多显示几条：再多就该去翻审计日志了，这块只讲「最近」 */');
    lines.push(`export const ${n.entity.toUpperCase()}_ACTIVITY_LIMIT = ${n.activity.limit};`);
  }

  lines.push('');
  lines.push(`export const ${n.entity.toUpperCase()}_CATALOG: readonly ${entity}Item[] = [`);
  for (const row of n.seed) {
    lines.push('  {');
    lines.push(`    id: ${q(row.id ?? `${n.idPrefix}${n.idStart}`)},`);
    for (const field of fields) {
      const value = field.type === 'number' ? `${row[field.key] ?? 0}` : q(row[field.key] ?? '');
      lines.push(`    ${field.key}: ${value},`);
    }
    lines.push(`    updatedAt: ${q(row.updatedAt ?? '2026-01-01')},`);
    lines.push('  },');
  }
  lines.push('];');

  for (const field of enumFields) {
    const constName = enumConstName(n, field);
    const filterType = enumFilterTypeName(n, field);
    const values = field.options.map((option) => option.value);
    const filterOptions = constName.replace('_OPTIONS', '_FILTER_OPTIONS');
    lines.push('');
    if (field.filterMultiple) {
      // 多选：值是一个数组，空数组就代表「全部」（组件里点第一枚「全部」标签就是清空）
      lines.push(`export type ${filterType} = readonly ${enumTypeName(n, field)}[];`);
      lines.push(`/** 多选的选项目录：第一个是「全部」占位词，点它等于清空 */`);
      lines.push(
        `export const ${filterOptions}: readonly string[] = [${[n.entity.toUpperCase() + '_ALL', ...values.map((value) => q(value))].join(', ')}];`,
      );
    } else {
      lines.push(
        `export type ${filterType} = ${enumTypeName(n, field)} | typeof ${n.entity.toUpperCase()}_ALL;`,
      );
      lines.push(
        `export const ${filterOptions}: readonly ${filterType}[] = [${[n.entity.toUpperCase() + '_ALL', ...values.map((value) => q(value))].join(', ')}];`,
      );
    }
  }

  lines.push('');
  lines.push(`export interface ${entity}Filter {`);
  lines.push('  keyword: string;');
  for (const field of enumFields) {
    lines.push(`  ${field.key}: ${enumFilterTypeName(n, field)};`);
  }
  // 隐藏筛选：值从链接里来（「看这个客户的工单」），查询条上不给控件
  for (const field of hiddenFilterFields) {
    lines.push(`  /** ${field.label}：只在链接里出现，空串不限 */`);
    lines.push(`  ${field.key}: string;`);
  }
  // 区间：两端都是原样的字符串（空串 = 不限），转数字与日期格式校验在 match 里做
  for (const field of rangeFields) {
    lines.push(`  /** ${field.label}的下限，空串不限 */`);
    lines.push(`  ${field.key}From: string;`);
    lines.push(`  /** ${field.label}的上限，空串不限 */`);
    lines.push(`  ${field.key}To: string;`);
  }
  // 逾期：'' 不限，'1' 只看逾期。它不是等值筛选，判据在 is<Entity>Overdue 里算
  if (overdueFields.length > 0) {
    lines.push(`  /** 逾期：'' 不限，'1' 只看已过截止日还没做完的 */`);
    lines.push('  overdue: string;');
  }
  lines.push('}');

  lines.push('');
  lines.push(`export const DEFAULT_${n.entity.toUpperCase()}_FILTER: ${entity}Filter = {`);
  lines.push(`  keyword: '',`);
  for (const field of enumFields) {
    lines.push(`  ${field.key}: ${field.filterMultiple ? '[]' : `${n.entity.toUpperCase()}_ALL`},`);
  }
  for (const field of rangeFields) {
    lines.push(`  ${field.key}From: '',`);
    lines.push(`  ${field.key}To: '',`);
  }
  for (const field of hiddenFilterFields) {
    lines.push(`  ${field.key}: '',`);
  }
  if (overdueFields.length > 0) {
    lines.push(`  overdue: '',`);
  }
  lines.push('};');

  // 级联候选查询：spec 里 dependsOn（+ match）一句话，落成一个可单测的纯函数
  for (const field of cascadeRelations(fields)) {
    lines.push('');
    lines.push(cascadeQuerySource(field, fields));
  }

  lines.push('');
  lines.push(`/** 可排序的列：编号与每个字段都能排，表头点一下循环 升序 → 降序 → 取消 */`);
  // 附件列不参与排序：值是一段 JSON，按字符串排出来的顺序对人没有意义
  const sortableFields = fields.filter((field) => field.type !== 'attachment');
  lines.push(
    `export type ${entity}SortKey = ${['id', ...sortableFields.map((field) => field.key)].map((key) => q(key)).join(' | ')};`,
  );
  lines.push(
    `export const ${n.entity.toUpperCase()}_SORT_KEYS: readonly ${entity}SortKey[] = [${['id', ...sortableFields.map((field) => field.key)].map((key) => q(key)).join(', ')}];`,
  );

  // 列合计：spec 里一个字段声明 total: 'sum' | 'avg'，落成一张表。
  // 远端按同一张表算好带回来，样例模式在前端用 shared 的 computeTotals 算，两边口径一致
  for (const field of totalFields) {
    if (field.type !== 'number') {
      throw new Error(
        `字段 ${field.key} 声明了 total，但合计只能给数字字段（现在是 ${field.type}）`,
      );
    }
    if (!['sum', 'avg'].includes(field.total)) {
      throw new Error(`字段 ${field.key} 的 total 只支持 'sum' / 'avg'，收到 ${field.total}`);
    }
  }
  lines.push('');
  lines.push(`/** 底部合计要算的字段：spec 里的 total 声明；空数组表示这个业务不出合计行 */`);
  lines.push(
    `export const ${n.entity.toUpperCase()}_TOTAL_FIELDS: readonly TotalField[] = [${totalFields
      .map((field) => `{ key: ${q(field.key)}, kind: ${q(field.total)} }`)
      .join(', ')}];`,
  );
  lines.push('');
  lines.push(`export type ${entity}SortOrder = 'asc' | 'desc';`);
  lines.push('');
  lines.push(`/** 排序的一项：列 + 方向。空数组表示按数据源原序（新增的排最后） */`);
  lines.push(`export interface ${entity}Sort {`);
  lines.push(`  key: ${entity}SortKey;`);
  lines.push(`  order: ${entity}SortOrder;`);
  lines.push('}');
  lines.push('');
  lines.push(`/** 多列排序：数组顺序就是比较顺序，前一项相同才看下一项 */`);
  lines.push(`export type ${entity}SortList = readonly ${entity}Sort[];`);
  lines.push('');
  lines.push(`/** 一项比较：数字按大小，其余按中文本地化；空串永远沉底，与升降序无关 */`);
  lines.push(
    `function compare${entity}By(entry: ${entity}Sort): (a: ${entity}Item, b: ${entity}Item) => number {`,
  );
  lines.push("  const direction = entry.order === 'asc' ? 1 : -1;");
  lines.push(`  return (left: ${entity}Item, right: ${entity}Item): number => {`);
  lines.push('    const a = left[entry.key];');
  lines.push('    const b = right[entry.key];');
  lines.push("    if (typeof a === 'number' && typeof b === 'number') {");
  lines.push('      return (a - b) * direction;');
  lines.push('    }');
  lines.push("    const textA = String(a ?? '');");
  lines.push("    const textB = String(b ?? '');");
  lines.push('    // 空值不分升降序，一律沉到最后：没填的字段不该占住第一屏');
  lines.push("    if (textA === '' || textB === '') {");
  lines.push("      return textA === textB ? 0 : textA === '' ? 1 : -1;");
  lines.push('    }');
  lines.push("    return textA.localeCompare(textB, 'zh-Hans-CN') * direction;");
  lines.push('  };');
  lines.push('}');
  lines.push('');
  lines.push(`/**`);
  lines.push(' * 排序：按 sort 数组从左到右逐项比较，全部相同才用编号兜底保证稳定。');
  lines.push(' * 单列也走这里（传一个对象或只含一项的数组）；本地模式在分页前排，');
  lines.push(' * 远端模式把 `sorts`（`列:方向` 逗号串）交给后端，语义与这里一致。');
  lines.push(' */');
  lines.push(
    `export function sort${entity}s(items: readonly ${entity}Item[], sort: ${entity}Sort | ${entity}SortList | null): ${entity}Item[] {`,
  );
  lines.push(
    `  const entries: readonly ${entity}Sort[] = !sort ? [] : Array.isArray(sort) ? sort : [sort];`,
  );
  lines.push('  if (entries.length === 0) return [...items];');
  lines.push(`  const comparators = entries.map((entry) => compare${entity}By(entry));`);
  lines.push('  return [...items].sort((left, right) => {');
  lines.push('    for (const compare of comparators) {');
  lines.push('      const delta = compare(left, right);');
  lines.push('      if (delta !== 0) return delta;');
  lines.push('    }');
  lines.push('    return left.id.localeCompare(right.id);');
  lines.push('  });');
  lines.push('}');
  lines.push('');
  lines.push('/** URL 里的列表状态：筛选 + 页码 + 排序，刷新/分享/前进后退都靠它还原 */');
  lines.push(`export interface ${entity}UrlState extends ${entity}Filter {`);
  lines.push('  page: number;');
  lines.push('  /** 每页条数；老链接没有这个参数，缺省就是默认档 */');
  lines.push('  pageSize?: number;');
  lines.push(`  sorts: ${entity}Sort[];`);
  lines.push('}');
  lines.push('');
  lines.push(
    `/** 排序串：\`列:方向\` 逗号分隔，例 \`hours:desc,title:asc\`；非法列、重复列直接丢掉 */`,
  );
  lines.push(
    `export function parse${entity}Sorts(raw: string, legacyOrder = ''): ${entity}Sort[] {`,
  );
  lines.push('  if (!raw) return [];');
  lines.push('  const seen = new Set<string>();');
  lines.push('  const sorts: ' + entity + 'Sort[] = [];');
  lines.push("  for (const part of raw.split(',')) {");
  lines.push("    const [key, order] = part.split(':');");
  lines.push(
    `    if (!(${n.entity.toUpperCase()}_SORT_KEYS as readonly string[]).includes(key) || seen.has(key)) continue;`,
  );
  lines.push('    seen.add(key);');
  lines.push(
    `    sorts.push({ key: key as ${entity}SortKey, order: (order || legacyOrder) === 'desc' ? 'desc' : 'asc' });`,
  );
  lines.push('  }');
  lines.push('  return sorts;');
  lines.push('}');
  lines.push('');
  lines.push(`/** 写回排序串：与 parse 对称，单列也照样输出 \`hours:asc\` */`);
  lines.push(`export function to${entity}SortsParam(sorts: ${entity}SortList): string {`);
  lines.push("  return sorts.map((entry) => `${entry.key}:${entry.order}`).join(',');");
  lines.push('}');
  lines.push('');
  lines.push('function urlText(value: unknown): string {');
  lines.push('  const raw = Array.isArray(value) ? value[0] : value;');
  lines.push("  return typeof raw === 'string' ? raw : '';");
  lines.push('}');
  for (const field of enumFields.filter((item) => item.filterMultiple)) {
    const valuesLiteral = `[${field.options.map((option) => q(option.value)).join(', ')}] as readonly string[]`;
    lines.push('');
    lines.push(
      `/** 多选还原：\`active,paused\` 这样的逗号串 → 数组；带 all 或空串就是「全部」，非法值与重复丢掉 */`,
    );
    lines.push(
      `function parse${entity}${cap(field.key)}Filter(raw: string): ${enumFilterTypeName(n, field)} {`,
    );
    lines.push(
      "  const parts = raw.split(',').map((item) => item.trim()).filter((item) => item !== '');",
    );
    lines.push(
      `  if (parts.length === 0 || parts.includes(${n.entity.toUpperCase()}_ALL)) return [];`,
    );
    lines.push(`  const kept = parts.filter((item) => (${valuesLiteral}).includes(item));`);
    lines.push(`  return [...new Set(kept)] as readonly ${enumTypeName(n, field)}[];`);
    lines.push('}');
  }
  // 没有区间字段的实体不生成这个规范化函数：生成了没人调，lint 会报未使用
  if (rangeFields.length > 0) {
    lines.push('');
    lines.push('/**');
    lines.push(' * 区间的一端读回：数字只留有限数（`1e3` 这类也认），日期只留 `YYYY-MM-DD`，');
    lines.push(' * 其余一律当没填——手改链接塞进来的脏值不该让整张表空掉。');
    lines.push(' */');
    lines.push(`function read${entity}Range(raw: string, kind: 'number' | 'date'): string {`);
    lines.push('  const text = raw.trim();');
    lines.push("  if (text === '') return '';");
    lines.push(
      "  if (kind === 'number') return Number.isFinite(Number(text)) ? String(Number(text)) : '';",
    );
    lines.push("  return /^\\d{4}-\\d{2}-\\d{2}$/.test(text) ? text : '';");
    lines.push('}');
  }
  lines.push('');
  lines.push('/** 从路由 query 还原：非法枚举、非正整数页码一律回默认，坏链接不进坏状态 */');
  lines.push(
    `export function read${entity}UrlState(query: Record<string, unknown>): ${entity}UrlState {`,
  );
  lines.push('  const page = Number(urlText(query.page));');
  lines.push('  return {');
  lines.push('    keyword: urlText(query.keyword).trim(),');
  for (const field of enumFields) {
    const filterOptions = enumConstName(n, field).replace('_OPTIONS', '_FILTER_OPTIONS');
    if (field.filterMultiple) {
      lines.push(
        `    ${field.key}: parse${entity}${cap(field.key)}Filter(urlText(query.${field.key})),`,
      );
    } else {
      lines.push(
        `    ${field.key}: (${filterOptions} as readonly string[]).includes(urlText(query.${field.key}))`,
      );
      lines.push(`      ? (urlText(query.${field.key}) as ${enumFilterTypeName(n, field)})`);
      lines.push(`      : ${n.entity.toUpperCase()}_ALL,`);
    }
  }
  for (const field of rangeFields) {
    const kind = q(field.type === 'number' ? 'number' : 'date');
    lines.push(
      `    ${field.key}From: read${entity}Range(urlText(query.${field.key}From), ${kind}),`,
    );
    lines.push(`    ${field.key}To: read${entity}Range(urlText(query.${field.key}To), ${kind}),`);
  }
  for (const field of hiddenFilterFields) {
    lines.push(`    ${field.key}: urlText(query.${field.key}).trim(),`);
  }
  // 只认 '1' 这一个值：手改链接写了 overdue=2 就当没写，坏链接不该进坏状态
  if (overdueFields.length > 0) {
    lines.push(`    overdue: urlText(query.overdue).trim() === '1' ? '1' : '',`);
  }
  lines.push('    page: Number.isInteger(page) && page > 0 ? page : 1,');
  lines.push(`    pageSize: normalize${entity}PageSize(Number(urlText(query.pageSize))),`);
  lines.push(`    sorts: parse${entity}Sorts(urlText(query.sort), urlText(query.order)),`);
  lines.push('  };');
  lines.push('}');
  lines.push('');
  lines.push('/** 写回 URL：只带非默认值，链接短，默认视图不带脏参数 */');
  lines.push(
    `export function to${entity}UrlQuery(state: ${entity}UrlState): Record<string, string> {`,
  );
  lines.push('  const query: Record<string, string> = {};');
  lines.push('  if (state.keyword) query.keyword = state.keyword;');
  for (const field of enumFields) {
    if (field.filterMultiple) {
      lines.push(
        `  if (state.${field.key}.length > 0) query.${field.key} = state.${field.key}.join(',');`,
      );
    } else {
      lines.push(
        `  if (state.${field.key} !== ${n.entity.toUpperCase()}_ALL) query.${field.key} = state.${field.key};`,
      );
    }
  }
  for (const field of rangeFields) {
    lines.push(`  if (state.${field.key}From) query.${field.key}From = state.${field.key}From;`);
    lines.push(`  if (state.${field.key}To) query.${field.key}To = state.${field.key}To;`);
  }
  for (const field of hiddenFilterFields) {
    lines.push(`  if (state.${field.key}) query.${field.key} = state.${field.key};`);
  }
  if (overdueFields.length > 0) {
    lines.push(`  if (state.overdue) query.overdue = state.overdue;`);
  }
  lines.push(`  if (state.sorts.length > 0) query.sort = to${entity}SortsParam(state.sorts);`);
  lines.push('  if (state.page > 1) query.page = String(state.page);');
  lines.push(`  if (state.pageSize && state.pageSize !== ${n.entity.toUpperCase()}_PAGE_SIZE) {`);
  lines.push('    query.pageSize = String(state.pageSize);');
  lines.push('  }');
  lines.push('  return query;');
  lines.push('}');
  lines.push('');
  lines.push('/** 规范化查询串（键排序）：两端都用它判断「URL 与 store 是否一致」 */');
  lines.push(`export function to${entity}UrlSearch(state: ${entity}UrlState): string {`);
  lines.push(`  const query = to${entity}UrlQuery(state);`);
  lines.push('  return Object.keys(query)');
  lines.push('    .sort()');
  lines.push('    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(query[key])}`)');
  lines.push("    .join('&');");
  lines.push('}');

  // 详情页算「上一条 / 下一条」要跟列表同一串人：把列表那一屏的查询串还原成一份查询。
  // 一律用默认筛选编号的话，从「处理中」那屏点进去，点「下一条」就跳到别屏的单子上了
  lines.push('');
  lines.push('/**');
  lines.push(' * 把列表那一屏的查询串还原成一份查询（详情页算相邻记录用）。');
  lines.push(
    ' * 筛选与排序都照抄，页码固定 1、条数给足：这里要的是「那一屏的整个顺序」，不是分页。',
  );
  lines.push(' * 查询串坏了不该让详情页打不开 —— 认不出的参数按默认值处理，等于没筛。');
  lines.push(' */');
  lines.push(
    `export function ${lowerFirst(entity)}QueryFromSearch(search: string, pageSize = 200): ${entity}Query {`,
  );
  lines.push('  const query: Record<string, unknown> = {};');
  lines.push('  // 传进来的可能是完整路径（列表给的 `route.fullPath`：/tickets?status=open），');
  lines.push('  // 也可能只是查询串（?status=open 或 status=open）—— 只认问号后面那一段');
  lines.push("  const mark = search.indexOf('?');");
  lines.push("  const raw = mark >= 0 ? search.slice(mark + 1) : search.replace(/^\\?/, '');");
  lines.push('  for (const [key, value] of new URLSearchParams(raw)) {');
  lines.push('    query[key] = value;');
  lines.push('  }');
  lines.push(`  const state = read${entity}UrlState(query);`);
  lines.push(`  const sorts = to${entity}SortsParam(state.sorts);`);
  // 从默认筛选起手，把这一屏真正带着的筛选键盖上去：筛选有哪些键由 spec 决定，
  // 这里不点名具体字段 —— 换一张业务表（客户没有 priority）也照样跑
  lines.push(
    `  const filter: Record<string, unknown> = { ...DEFAULT_${n.entity.toUpperCase()}_FILTER };`,
  );
  lines.push('  for (const key of Object.keys(filter)) {');
  lines.push('    const value = (state as unknown as Record<string, unknown>)[key];');
  lines.push('    if (value !== undefined) filter[key] = value;');
  lines.push('  }');
  lines.push('  return {');
  lines.push(`    ...(filter as unknown as ${entity}Filter),`);
  lines.push('    ...(sorts ? { sorts } : {}),');
  lines.push('    page: 1,');
  lines.push('    pageSize,');
  lines.push('  };');
  lines.push('}');

  // 视图 = 存下来的一段查询串（筛选 / 排序 / 列设置都在里面）。存哪儿由页面决定，
  // 领域层只管结构校验与「同名替换」：一份坏偏好不能让页面打不开
  lines.push('');
  lines.push('');
  lines.push(`/** 一个账号最多存这么多视图，超了丢最老的 */`);
  lines.push(`export const ${n.entity.toUpperCase()}_VIEW_LIMIT = 20;`);
  lines.push(`/** 视图偏好的键与版本：跟着登录账号走，结构变了靠版本号丢弃旧值 */`);
  lines.push(`export const ${n.entity.toUpperCase()}_VIEW_PREF_KEY = ${q(`views:${n.key}`)};`);
  lines.push(`export const ${n.entity.toUpperCase()}_VIEW_PREF_VERSION = 1;`);
  lines.push('');
  lines.push('export interface ' + entity + 'View {');
  lines.push('  id: string;');
  lines.push('  name: string;');
  lines.push('  /** 查询串，不带问号；应用视图就是把它塞回路由 */');
  lines.push('  search: string;');
  lines.push('  /** 置顶：排在最前面、上移下移不跨这条线；旧数据里没有这个键就是未置顶 */');
  lines.push('  pinned: boolean;');
  lines.push('}');
  lines.push('');
  lines.push('/** 读账号上的视图：不是数组、条目不成形、名字为空或太长的一律丢掉 */');
  lines.push(`export function parse${entity}Views(raw: unknown): ${entity}View[] {`);
  lines.push('  if (!Array.isArray(raw)) return [];');
  lines.push(`  const views: ${entity}View[] = [];`);
  lines.push('  const seen = new Set<string>();');
  lines.push('  for (const item of raw) {');
  lines.push(`    if (views.length >= ${n.entity.toUpperCase()}_VIEW_LIMIT) break;`);
  lines.push("    if (typeof item !== 'object' || item === null) continue;");
  lines.push('    const record = item as Record<string, unknown>;');
  lines.push("    const name = typeof record.name === 'string' ? record.name.trim() : '';");
  lines.push("    if (name === '' || name.length > 30) continue;");
  lines.push(
    "    const id = typeof record.id === 'string' && record.id.trim() !== '' ? record.id.trim() : name;",
  );
  lines.push('    if (seen.has(id)) continue;');
  lines.push('    seen.add(id);');
  lines.push(
    "    const search = typeof record.search === 'string' ? record.search.replace(/^\\?/, '') : '';",
  );
  lines.push('    views.push({ id, name, search, pinned: record.pinned === true });');
  lines.push('  }');
  lines.push('  return views;');
  lines.push('}');
  lines.push('');
  lines.push('/** 别人共享出来的一条：结构同一份视图，多了共享者，以及「是不是我发的」 */');
  lines.push('export interface ' + entity + 'SharedView extends ' + entity + 'View {');
  lines.push('  /** 发布者的账号 id；旧数据或真后端没给就是空串 */');
  lines.push('  owner: string;');
  lines.push('  /** 发布者的显示名，没给就空串（页面回落到一句「同事共享的视图」） */');
  lines.push('  ownerName: string;');
  lines.push('  /** 这条是我发布的：只有这种情况才给「取消共享」 */');
  lines.push('  mine: boolean;');
  lines.push('  /**');
  lines.push('   * 这条在共享区里的版本号：发布 / 再发布一次各加一，取消共享就把这条带走。');
  lines.push('   * 共享区是整份写的一张表，有了它才能判断「我要动的这条，还是我读到的那一版吗」');
  lines.push('   */');
  lines.push('  rev: number;');
  lines.push('}');
  lines.push('');
  lines.push('/**');
  lines.push(' * 读共享区：结构校验交给视图那一套（坏条目照样丢），再按 id 回查 owner。');
  lines.push(' * 为什么按 id 回查而不是按下标：校验会丢掉坏条目，两边的下标对不上。');
  lines.push(' */');
  lines.push(
    `export function parse${entity}SharedViews(raw: unknown, viewerId: string): ${entity}SharedView[] {`,
  );
  lines.push('  const sources = new Map<string, Record<string, unknown>>();');
  lines.push('  if (Array.isArray(raw)) {');
  lines.push('    for (const item of raw) {');
  lines.push("      if (typeof item !== 'object' || item === null) continue;");
  lines.push('      const record = item as Record<string, unknown>;');
  lines.push("      if (typeof record.id === 'string') sources.set(record.id, record);");
  lines.push('    }');
  lines.push('  }');
  lines.push(`  return parse${entity}Views(raw).map((view) => {`);
  lines.push('    const source = sources.get(view.id) ?? {};');
  lines.push("    const owner = typeof source.owner === 'string' ? source.owner : '';");
  lines.push("    const ownerName = typeof source.ownerName === 'string' ? source.ownerName : '';");
  lines.push('    // 旧数据里没有 rev（都是 0），版本校验对它们只会更宽松，不会把人挡在门外');
  lines.push(
    "    const rev = typeof source.rev === 'number' && Number.isFinite(source.rev) ? source.rev : 0;",
  );
  lines.push(
    "    return { ...view, owner, ownerName, mine: owner !== '' && owner === viewerId, rev };",
  );
  lines.push('  });');
  lines.push('}');
  lines.push('');
  lines.push('/** 存一个视图：同一个 id 覆盖旧的，并把刚存的挪到最前面（置顶状态沿用旧的） */');
  lines.push(
    `export function upsert${entity}View(views: readonly ${entity}View[], view: ${entity}View): ${entity}View[] {`,
  );
  lines.push('  const existing = views.find((item) => item.id === view.id);');
  lines.push('  const others = views.filter((item) => item.id !== view.id);');
  lines.push('  const saved = { ...view, pinned: existing?.pinned ?? view.pinned };');
  lines.push(`  return [saved, ...others].slice(0, ${n.entity.toUpperCase()}_VIEW_LIMIT);`);
  lines.push('}');
  lines.push('');
  lines.push(
    '/** 置顶 / 取消置顶：置顶的排前面，组内保持原顺序；本来就是这个状态、id 不存在时原样返回 */',
  );
  lines.push(
    `export function pin${entity}View(views: readonly ${entity}View[], id: string, pinned: boolean): ${entity}View[] {`,
  );
  lines.push('  const found = views.find((item) => item.id === id);');
  lines.push('  if (!found || found.pinned === pinned) return [...views];');
  lines.push('  const next = views.map((item) => (item.id === id ? { ...item, pinned } : item));');
  lines.push(
    '  return [...next.filter((item) => item.pinned), ...next.filter((item) => !item.pinned)];',
  );
  lines.push('}');
  lines.push('');
  lines.push(
    `export function remove${entity}View(views: readonly ${entity}View[], id: string): ${entity}View[] {`,
  );
  lines.push('  return views.filter((item) => item.id !== id);');
  lines.push('}');
  lines.push('');
  lines.push('/** 改名：只换名字、不动顺序；空名、超长或撞上别人名字时原样返回 */');
  lines.push(
    `export function rename${entity}View(views: readonly ${entity}View[], id: string, name: string): ${entity}View[] {`,
  );
  lines.push('  const trimmed = name.trim();');
  lines.push("  if (trimmed === '' || trimmed.length > 30) return [...views];");
  lines.push('  if (!views.some((item) => item.id === id)) return [...views];');
  lines.push(
    '  if (views.some((item) => item.id !== id && item.name === trimmed)) return [...views];',
  );
  lines.push('  return views.map((item) => (item.id === id ? { ...item, name: trimmed } : item));');
  lines.push('}');
  lines.push('');
  lines.push('/** 挪一位：-1 上移、+1 下移；到边界、跨置顶线或找不到 id 就原样返回 */');
  lines.push(
    `export function move${entity}View(views: readonly ${entity}View[], id: string, offset: number): ${entity}View[] {`,
  );
  lines.push('  const from = views.findIndex((item) => item.id === id);');
  lines.push('  const to = from + Math.sign(offset);');
  lines.push('  if (from < 0 || to < 0 || to >= views.length || offset === 0) return [...views];');
  lines.push('  // 不跨「置顶 / 未置顶」这条线：跨过去等于顺序跟分组打架，看着像丢了置顶');
  lines.push('  if (views[from].pinned !== views[to].pinned) return [...views];');
  lines.push('  const next = [...views];');
  lines.push('  [next[from], next[to]] = [next[to], next[from]];');
  lines.push('  return next;');
  lines.push('}');
  lines.push('');
  lines.push(
    '/** 拿当前筛选拼一个视图名：「合作中、已暂停」这种，一眼能认出存的是什么。传 t 就出当前语言，不传按中文兜底 */',
  );
  lines.push(`export function describe${entity}Filter(`);
  lines.push(`  filter: ${entity}Filter,`);
  lines.push('  t?: Translate,');
  lines.push('): string {');
  lines.push('  const parts: string[] = [];');
  lines.push('  const keyword = filter.keyword.trim();');
  lines.push(
    `  if (keyword !== '') parts.push(t ? t(${q(`${n.fileBase}.ui.viewNameKeyword`)}, { keyword }) : \`搜索“\${keyword}”\`);`,
  );
  for (const field of enumFields) {
    const labelFn = enumLabelFn(n, field);
    if (field.filterMultiple) {
      lines.push(`  if (filter.${field.key}.length > 0) {`);
      lines.push(`    const sep = t ? t(${q(`${n.fileBase}.ui.listSeparator`)}) : '、';`);
      lines.push(
        `    parts.push(filter.${field.key}.map((value) => (t ? t(${q(`${n.fileBase}.enum.${field.key}.`)} + value) : ${labelFn}(value))).join(sep));`,
      );
      lines.push('  }');
    } else {
      lines.push(
        `  if (filter.${field.key} !== ${n.entity.toUpperCase()}_ALL) parts.push(t ? t(${q(`${n.fileBase}.enum.${field.key}.`)} + filter.${field.key}) : ${labelFn}(filter.${field.key}));`,
      );
    }
  }
  for (const field of rangeFields) {
    // 视图名里怎么念：两头都有就是「起–止」，只有一头就是「≥ / ≤」；标签也跟着语言走
    lines.push(
      `  const ${field.key}Name = t ? t(${q(`${n.fileBase}.field.${field.key}`)}) : ${q(field.label)};`,
    );
    lines.push(
      `  if (filter.${field.key}From && filter.${field.key}To) parts.push(\`\${${field.key}Name} \${filter.${field.key}From}–\${filter.${field.key}To}\`);`,
    );
    lines.push(
      `  else if (filter.${field.key}From) parts.push(\`\${${field.key}Name} ≥ \${filter.${field.key}From}\`);`,
    );
    lines.push(
      `  else if (filter.${field.key}To) parts.push(\`\${${field.key}Name} ≤ \${filter.${field.key}To}\`);`,
    );
  }
  lines.push(
    `  return parts.length > 0 ? parts.join(' · ') : t ? t(${q(`${n.fileBase}.ui.viewNameAll`)}) : ${q(`全部${n.entityLabel}`)};`,
  );
  lines.push('}');

  for (const field of enumFields) {
    const constName = enumConstName(n, field);
    const metaName = `${field.key.toUpperCase()}_META`;
    const labelFn = enumLabelFn(n, field);
    lines.push('');
    lines.push(
      `const ${metaName} = new Map(${constName}.map((option) => [option.value, option] as const));`,
    );
    lines.push('');
    lines.push(`export function ${labelFn}(value: ${enumTypeName(n, field)}): string {`);
    lines.push(`  return ${metaName}.get(value)?.label ?? value;`);
    lines.push('}');
    if (field.key === statusField) {
      lines.push('');
      lines.push(`/** 供 TDesign Tag 的 theme 用：取值集合与 ui-kit 的 TagTheme 一致 */`);
      lines.push(
        `export function ${lowerFirst(entity)}${cap(field.key)}Theme(value: ${enumTypeName(n, field)}): ${THEME_UNION} {`,
      );
      lines.push(`  return ${metaName}.get(value)?.theme ?? 'default';`);
      lines.push('}');
    }
  }

  const keywordBits = [
    'item.id.toLowerCase().includes(keyword)',
    ...textLikeFields.map((field) => `item.${field.key}.toLowerCase().includes(keyword)`),
  ];
  // 逾期判据：一个纯函数，列表筛选 / 导出 / 单测都调它，别在页面里再写一遍
  for (const field of overdueFields) {
    const ignore = field.overdue.ignoreStatus ?? [];
    const statusFieldKey = field.overdue.statusField;
    lines.push('');
    lines.push('/**');
    lines.push(
      ` * ${field.key} 是否已逾期：早于今天（按日历天，不看时分秒）${ignore.length > 0 ? `，且 ${statusFieldKey} 不在 ${ignore.join(' / ')}` : ''}。`,
    );
    lines.push(' * 没填日期、或日期不成形一律不算逾期 —— 宁可漏报，也别把一片空值标成红的。');
    lines.push(' * `today` 可注入，单测与截图才不会隔一天变一个结果。');
    lines.push(' */');
    lines.push(
      `export function is${entity}Overdue(item: ${entity}Item, today: Date = new Date()): boolean {`,
    );
    if (ignore.length > 0) {
      lines.push(
        `  if (([${ignore.map((value) => q(value)).join(', ')}] as readonly string[]).includes(item.${statusFieldKey})) return false;`,
      );
    }
    lines.push(`  return dayDelta(item.${field.key}, today).kind === 'overdue';`);
    lines.push('}');
  }
  lines.push('');
  lines.push(
    `export function match${entity}(item: ${entity}Item, filter: ${entity}Filter): boolean {`,
  );
  lines.push(`  const keyword = filter.keyword.trim().toLowerCase();`);
  lines.push('  const hitKeyword =');
  lines.push(`    keyword === '' ||`);
  keywordBits.forEach((bit, index) => {
    lines.push(`    ${bit}${index === keywordBits.length - 1 ? ';' : ' ||'}`);
  });
  for (const field of enumFields) {
    const allConst = `${n.entity.toUpperCase()}_ALL`;
    if (field.filterMultiple) {
      lines.push(
        `  const hit${cap(field.key)} = filter.${field.key}.length === 0 || (filter.${field.key} as readonly string[]).includes(item.${field.key});`,
      );
    } else {
      lines.push(
        `  const hit${cap(field.key)} = filter.${field.key} === ${allConst} || item.${field.key} === filter.${field.key};`,
      );
    }
  }
  // 区间：闭区间；只给一头就单边比，两头都给反了就换过来（不让人因为写反而查不到东西）
  for (const field of rangeFields) {
    const numeric = field.type === 'number';
    lines.push(
      `  let ${field.key}From = filter.${field.key}From === ${q('')} ? null : ${numeric ? `Number(filter.${field.key}From)` : `filter.${field.key}From`};`,
    );
    lines.push(
      `  let ${field.key}To = filter.${field.key}To === ${q('')} ? null : ${numeric ? `Number(filter.${field.key}To)` : `filter.${field.key}To`};`,
    );
    lines.push(
      `  if (${field.key}From !== null && ${field.key}To !== null && ${field.key}From > ${field.key}To) {`,
    );
    lines.push(`    [${field.key}From, ${field.key}To] = [${field.key}To, ${field.key}From];`);
    lines.push('  }');
    lines.push(
      `  const hit${cap(field.key)} = (${field.key}From === null || item.${field.key} >= ${field.key}From) && (${field.key}To === null || item.${field.key} <= ${field.key}To);`,
    );
  }
  // 隐藏筛选：一个编号，精确比；空串就是不限
  for (const field of hiddenFilterFields) {
    lines.push(
      `  const hit${cap(field.key)} = filter.${field.key} === '' || item.${field.key} === filter.${field.key};`,
    );
  }
  // 逾期：非空就要真的逾期 —— 只有一档，没有「不逾期」这种筛法
  if (overdueFields.length > 0) {
    lines.push(`  const hitOverdue = filter.overdue === '' || is${entity}Overdue(item);`);
  }
  lines.push(
    `  return hitKeyword${enumFields.map((field) => ` && hit${cap(field.key)}`).join('')}${rangeFields.map((field) => ` && hit${cap(field.key)}`).join('')}${hiddenFilterFields.map((field) => ` && hit${cap(field.key)}`).join('')}${overdueFields.length > 0 ? ' && hitOverdue' : ''};`,
  );
  lines.push('}');

  lines.push('');
  lines.push(
    `export function filter${entity}s(items: readonly ${entity}Item[], filter: ${entity}Filter): ${entity}Item[] {`,
  );
  lines.push(`  return items.filter((item) => match${entity}(item, filter));`);
  lines.push('}');

  lines.push('');
  lines.push(
    `export function summarize${entity}s(items: readonly ${entity}Item[]): Record<${enumTypeName(n, statusFieldMeta)}, number> {`,
  );
  lines.push(
    `  const summary = { ${statusValues.map((value) => `${q(value)}: 0`).join(', ')} } as Record<${enumTypeName(n, statusFieldMeta)}, number>;`,
  );
  lines.push('  items.forEach((item) => {');
  lines.push('    summary[item.status] += 1;');
  lines.push('  });');
  lines.push('  return summary;');
  lines.push('}');

  lines.push('');
  lines.push(`function highest${entity}Seq(items: readonly ${entity}Item[]): number {`);
  lines.push('  return items.reduce((acc, item) => {');
  lines.push(`    const num = Number.parseInt(item.id.replace(/^${idPrefixPattern}/, ''), 10);`);
  lines.push('    return Number.isNaN(num) ? acc : Math.max(acc, num);');
  lines.push(`  }, ${n.idStart - 1});`);
  lines.push('}');
  lines.push('');
  lines.push(`export function next${entity}Id(items: readonly ${entity}Item[]): string {`);
  lines.push(`  return \`${n.idPrefix}\${highest${entity}Seq(items) + 1}\`;`);
  lines.push('}');

  lines.push('');
  lines.push(`export type ${entity}ListStatus = 'loading' | 'ready' | 'error';`);
  lines.push(
    `/** 查询参数：筛选项 + 分页 + 排序串（\`列:方向\` 逗号分隔），服务端分页时原样带给后端 */`,
  );
  lines.push(
    `export type ${entity}Query = ${entity}Filter & { page: number; pageSize: number; sorts?: string };`,
  );
  lines.push(`/** 一页结果：total 是筛选后的总条数；summary 可选，给了就把顶部统计当真 */`);
  lines.push(`export type ${entity}Page = {`);
  lines.push(`  rows: readonly ${entity}Item[];`);
  lines.push('  total: number;');
  lines.push(`  summary?: Record<${enumTypeName(n, statusFieldMeta)}, number>;`);
  // 合计由服务端按同一套筛选算好带回来：列合计与「共几条」必须是同一时刻的口径，
  // 前端自己拿当前页加总会在分页时给出一个错的数
  lines.push('  /** 列合计：按合计字段算的值，键是字段名；没给就是后端还没支持，前端显示不出来 */');
  lines.push('  totals?: Record<string, number | null>;');
  lines.push('};');
  lines.push(`/** 数据源：整页由它给。数据量小的时候自己 slice 一下传进来，语义与后端一致 */`);
  lines.push(`export type ${entity}Source = (query: ${entity}Query) => Promise<${entity}Page>;`);
  lines.push(`/** 服务端导出：同样的筛选与排序，但不分页，一次给全量 */`);
  lines.push(`/** 导出查询：和列表同一套筛选与排序，但不带分页 */`);
  lines.push(`export type ${entity}ExportQuery = Omit<${entity}Query, 'page' | 'pageSize'>;`);
  lines.push(
    `export type ${entity}ExportSource = (query: ${entity}ExportQuery) => Promise<${entity}Item[]>;`,
  );
  lines.push(`/** 一列：key 是字段名，label 是屏幕上的中文表头 */`);
  lines.push(`export type ${entity}CsvColumn = { key: string; label: string };`);
  lines.push(
    `/** 后台导出的进度：总行数与已经处理到第几条，页面拿它显示「正在导出 320 / 1400」 */`,
  );
  lines.push(`export type ${entity}ExportProgress = { processed: number; total: number };`);
  lines.push(
    `/** 页面在导出这段时间里能听能停：进度回报、以及「取消」只在这一个任务的生命周期里有效 */`,
  );
  lines.push(`export interface ${entity}ExportJobHooks {`);
  lines.push(`  onProgress?: (progress: ${entity}ExportProgress) => void;`);
  lines.push(`  shouldCancel?: () => boolean;`);
  lines.push(`}`);
  lines.push(
    `/** 服务端出 CSV：列与顺序由页面给，跟屏幕一致；返回文件正文，出不了文件就回 null（取消也是 null） */`,
  );
  lines.push(`export type ${entity}CsvSource = (`);
  lines.push(`  query: ${entity}ExportQuery,`);
  lines.push(`  columns: readonly ${entity}CsvColumn[],`);
  lines.push(`  ids: readonly string[],`);
  lines.push(`  hooks?: ${entity}ExportJobHooks,`);
  lines.push(`) => Promise<string | null>;`);
  lines.push(`/** 批量改字段：只开放枚举（状态/优先级这类），避免一次批量把人名、工时也改掉 */`);
  lines.push(
    `export type ${entity}BatchPatch = Partial<Pick<${entity}Input, ${enumFields.map((field) => q(field.key)).join(' | ')}>>;`,
  );
  lines.push(
    `/** 单条改字段：比批量宽——每一个可写字段都能改。「撤回某条处理记录」改的可能是标题、工时、日期，不是只有枚举 */`,
  );
  lines.push(`export type ${entity}Patch = Partial<${entity}Input>;`);
  lines.push(`/** 写一条的选项：force = 人已经看过 409，明确要用自己这版覆盖对方的改动 */`);
  lines.push(`export interface ${entity}WriteOptions {`);
  lines.push('  force?: boolean;');
  lines.push('}');
  lines.push(
    `/** 写操作：真实项目里是 POST / PUT / DELETE，测试里是断言函数；不传就是纯本地演示 */`,
  );
  lines.push(`export type ${entity}Writer = {`);
  lines.push(
    `  /** 返回后端落库后的那条（编号以服务端为准）；后端不回 body 就返回 null，用本地编号兜底 */`,
  );
  lines.push(`  create: (input: ${entity}Input) => Promise<${entity}Item | null>;`);
  lines.push(
    `  update: (id: string, input: ${entity}Input, expectedUpdatedAt?: string, force?: boolean) => Promise<${entity}Item | null>;`,
  );
  lines.push(`  remove: (id: string) => Promise<unknown>;`);
  lines.push(`  /** 批量删除：后端有批量接口才给；不传就逐条调 remove，语义与单条一致 */`);
  lines.push('  removeMany?: (ids: string[]) => Promise<unknown>;');
  lines.push(`  /** 批量改字段：后端有 PATCH /<集合> 才给；不传就逐条 patchOne */`);
  lines.push(
    `  patchMany?: (ids: string[], patch: ${entity}BatchPatch, expected?: Record<string, string>) => Promise<unknown>;`,
  );
  lines.push(
    `  patchOne?: (id: string, patch: ${entity}Patch, expectedUpdatedAt?: string) => Promise<unknown>;`,
  );
  lines.push('  /** 批量导入：后端有 POST /<集合>/import 才给；不传就在本地逐条落地 */');
  lines.push(`  importMany?: (rows: ${entity}ImportRow[]) => Promise<${entity}ImportReceipt>;`);
  lines.push('};');
  lines.push('');
  lines.push(`export interface ${entity}Snapshot {`);
  lines.push(`  filter: ${entity}Filter;`);
  lines.push('  page: number;');
  lines.push('  pageSize: number;');
  lines.push(`  /** 当前排序；null 是按数据源原序 */`);
  lines.push(`  sort: ${entity}Sort[];`);
  lines.push(`  result: PageResult<${entity}Item>;`);
  lines.push(`  summary: Record<${enumTypeName(n, statusFieldMeta)}, number>;`);
  lines.push(
    '  /** summary 是不是完整统计：远端只回当前页时为 false，页面据此显示「—」而不是 0 */',
  );
  lines.push('  summaryKnown: boolean;');
  lines.push('  /** 列合计：跟着筛选走的全部命中行，不是当前页；键是字段名 */');
  lines.push('  totals: Record<string, number | null>;');
  lines.push(
    '  /** totals 是否有真数：样例模式自己算，远端没回就是 false（页面据此不出合计行） */',
  );
  lines.push('  totalsKnown: boolean;');
  lines.push('  totalItems: number;');
  lines.push(`  status: ${entity}ListStatus;`);
  lines.push("  /** 仅 status === 'error' 时有值，直接可展示 */");
  lines.push('  error: string;');
  lines.push(
    '  /** 错误旁边给去处：被谁引用着就列出那几条（「工单 T-1」→ 对面列表按编号筛），空数组就不显示 */',
  );
  lines.push('  errorLinks: { label: string; href: string }[];');
  lines.push(
    '  /** 单条编辑撞上 409 时记下是哪条、服务端怎么说；页面据此自动重读，成功写一次就清掉 */',
  );
  lines.push('  conflict: { id: string; message: string } | null;');
  lines.push(
    '  /** 冲突行：单条 409 是这一条，批量里被服务端拒掉的可能有几条；列表拿它给行加标记 */',
  );
  lines.push('  conflictIds: string[];');
  lines.push('  /** 正在保存的行：乐观更新已经上屏、请求还没回来；列表让这些行看起来在忙 */');
  lines.push('  savingIds: string[];');
  lines.push('  /** 服务端 422 的字段级错误：弹层按字段标红，改动哪个字段就把哪个清掉 */');
  lines.push('  fieldErrors: Record<string, string>;');
  lines.push('}');

  lines.push('');
  lines.push('/**');
  lines.push(
    ' * 删不掉的 409：服务端带着 `code: "record_referenced"` 和一句「谁还在用」，这句话要原样给人看；',
  );
  lines.push(' * 不是这种 409（版本撞车、别的冲突）就当没有，交给上层按「可以覆盖」处理。');
  lines.push(' */');
  lines.push('function readReferencedMessage(cause: unknown): string {');
  lines.push("  if (!(cause instanceof HttpError) || cause.status !== 409) return '';");
  lines.push('  const body = cause.body as { code?: unknown; message?: unknown } | null;');
  lines.push("  if (!body || body.code !== 'record_referenced') return '';");
  lines.push("  return typeof body.message === 'string' ? body.message : '';");
  lines.push('}');
  lines.push('');
  lines.push('/**');
  lines.push(' * 版本撞车时后端把原因写在 body.message 里（「这条已被别人改过（服务端 …）」），');
  lines.push(' * 这句比 HTTP 层那句「PUT … 失败：HTTP 409」值得给人看，没说就退回后者的短说法。');
  lines.push(' */');
  lines.push('function readConflictMessage(cause: unknown): string {');
  lines.push("  if (!(cause instanceof HttpError)) return '';");
  lines.push('  const body = cause.body as { message?: unknown } | null;');
  lines.push("  return body && typeof body.message === 'string' ? body.message : '';");
  lines.push('}');
  lines.push('');
  lines.push('/**');
  lines.push(' * 同一个 409 里的 `references`：谁在用、各自哪几条。这里把它翻成「可点的去处」——');
  lines.push(
    ' * 文案只告诉你「3 个工单在用」，点进去才知道是哪 3 个；链接按编号走对面列表的搜索参数。',
  );
  lines.push(' * 只认结构完整的段（有 resource 与 ids），最多列 8 条，再多就靠那句总述。');
  lines.push(' */');
  lines.push('function readReferencedLinks(cause: unknown): { label: string; href: string }[] {');
  lines.push('  if (!(cause instanceof HttpError) || cause.status !== 409) return [];');
  lines.push('  const body = cause.body as {');
  lines.push('    code?: unknown;');
  lines.push('    references?: { resource?: unknown; resourceTitle?: unknown; ids?: unknown }[];');
  lines.push('  } | null;');
  lines.push("  if (!body || body.code !== 'record_referenced') return [];");
  lines.push('  if (!Array.isArray(body.references)) return [];');
  lines.push('  const links: { label: string; href: string }[] = [];');
  lines.push('  for (const part of body.references) {');
  lines.push(
    "    if (!part || typeof part.resource !== 'string' || !Array.isArray(part.ids)) continue;",
  );
  lines.push(
    "    const title = typeof part.resourceTitle === 'string' ? part.resourceTitle : part.resource;",
  );
  lines.push('    for (const raw of part.ids) {');
  lines.push("      if (typeof raw !== 'string' && typeof raw !== 'number') continue;");
  lines.push('      const id = String(raw);');
  lines.push('      links.push({');
  lines.push('        label: `${title} ${id}`,');
  lines.push('        // 直接进对面那条记录的详情：引用通常就写在这个页面的关联字段上，改完就能删');
  lines.push('        href: `/${part.resource}/${encodeURIComponent(id)}`,');
  lines.push('      });');
  lines.push('      if (links.length >= 8) return links;');
  lines.push('    }');
  lines.push('  }');
  lines.push('  return links;');
  lines.push('}');
  lines.push('');
  lines.push(`export interface ${entity}ListStore {`);
  lines.push(`  get: () => ${entity}Snapshot;`);
  lines.push(`  subscribe: (listener: (snapshot: ${entity}Snapshot) => void) => Unsubscribe;`);
  lines.push('  names: (excludeId?: string) => string[];');
  lines.push('  setKeyword: (keyword: string) => void;');
  for (const field of enumFields) {
    // 多选的入参仍是界面上的逗号串（`active,paused`），由领域层拆成数组，页面不用关心
    const setterType = field.filterMultiple ? 'string' : enumFilterTypeName(n, field);
    lines.push(`  set${cap(field.key)}: (value: ${setterType}) => void;`);
  }
  for (const field of rangeFields) {
    lines.push(
      `  /** ${field.label}区间：两端一起给，空串等于不限；只改一端时调用方把另一端原样带上 */`,
    );
    lines.push(`  set${cap(field.key)}Range: (from: string, to: string) => void;`);
  }
  if (overdueFields.length > 0) {
    lines.push(`  /** 逾期：'' 不限，'1' 只看已过截止日还没做完的 */`);
    lines.push(`  setOverdue: (value: string) => void;`);
  }
  lines.push('  setPage: (page: number) => void;');
  lines.push('  /** 换每页条数：只认 5 / 10 / 20 / 50，换档回到第 1 页 */');
  lines.push('  setPageSize: (pageSize: number) => void;');
  lines.push(`  /** 点表头：同一列 升序 → 降序 → 取消；换一列从升序开始。排序变化回到第 1 页 */`);
  lines.push(`  /** additive=true 是 Shift 点表头：追加 / 改向 / 去掉这一列，其余列顺序不动 */`);
  lines.push(`  setSort: (key: ${entity}SortKey, additive?: boolean) => void;`);
  lines.push('  reset: () => void;');
  lines.push(`  /** 从 URL 状态还原：筛选 + 页码 + 排序一次到位，只拉一次，不经过三次 setter */`);
  lines.push(`  restore: (state: ${entity}UrlState) => void;`);
  lines.push(
    `  add${entity}: (input: ${entity}Input, today?: Date) => Promise<${entity}Item | null>;`,
  );
  lines.push(
    `  /** 改一条已有记录：编号与位置不变，updatedAt 刷新为今天；失败或找不到返回 null */`,
  );
  lines.push(
    `  update${entity}: (id: string, input: ${entity}Input, options?: ${entity}WriteOptions) => Promise<${entity}Item | null>;`,
  );
  lines.push(`  /** 删一条：远端写失败返回 false，本地数据保持原样 */`);
  lines.push(`  remove${entity}: (id: string) => Promise<boolean>;`);
  lines.push('  /**');
  lines.push('   * 批量删除：有批量接口就一次请求，没有或后端 404 时逐条退回；');
  lines.push('   * 全部成功才返回 true，任何一条失败都整理成 false（错误文案在 snapshot.error）。');
  lines.push('   */');
  lines.push(`  remove${entity}s: (ids: string[]) => Promise<boolean>;`);
  lines.push('  /**');
  lines.push('   * 批量改枚举字段：有批量接口就一次 PATCH，后端 404 时逐条退回；');
  lines.push('   * 本地模式直接改内存并刷新「更新」日期；任何一条失败返回 false，本地不动。');
  lines.push('   */');
  lines.push(`  patch${entity}s: (ids: string[], patch: ${entity}BatchPatch) => Promise<boolean>;`);
  lines.push(`  /** 有数据源时可用：重新拉取；成功返回 true。并发调用时后发起的胜出 */`);
  lines.push('  refresh: () => Promise<boolean>;');
  lines.push('  /**');
  lines.push('   * 导出用：当前筛选下的全部记录。');
  lines.push('   * 有 exportSource 就一次请求拿全量（不受前端上限约束）；');
  lines.push(`   * 否则本地直接筛，或按 100 条分页拉全（兜底上限 ${EXPORT_LIMIT} 条）。`);
  lines.push('   */');
  lines.push(`  exportRows: () => Promise<${entity}Item[]>;`);
  lines.push('  /**');
  lines.push('   * 服务端出 CSV：把「列与顺序」一起发给后端，拿回文件正文。');
  lines.push(
    '   * 没配后端、后端不给文本、请求失败、或者人按了取消都返回 null —— 页面退回自己拼。',
  );
  lines.push('   */');
  lines.push(
    `  exportCsv: (columns: readonly ${entity}CsvColumn[], ids?: readonly string[], hooks?: ${entity}ExportJobHooks) => Promise<string | null>;`,
  );
  lines.push('  /**');
  lines.push('   * 批量导入：一批草稿一次交过去，回执说清收了几条、哪几行被拒。');
  lines.push('   * 有 importMany 就一次请求（服务端逐行收，部分成功也算成功）；');
  lines.push('   * 没有就本地逐条落地、编号自己排，纯演示也能把整个流程走完。');
  lines.push('   */');
  lines.push(
    `  import${entity}s: (rows: ${entity}ImportRow[]) => Promise<${entity}ImportReceipt>;`,
  );
  lines.push('}');

  lines.push('');
  lines.push(`/** 每页条数的可选档位：URL 校验与下拉框共用一份 */`);
  lines.push(
    `export const ${n.entity.toUpperCase()}_PAGE_SIZE_OPTIONS = [5, 10, 20, 50] as const;`,
  );
  lines.push('');
  lines.push(`/** 每页条数默认值：页面、store、单测都用这一份 */`);
  lines.push(`export const ${n.entity.toUpperCase()}_PAGE_SIZE = ${pageSize};`);
  lines.push('');
  lines.push('/** 只认档位里的值：链接里手改成 7 当没写，回落到默认 */');
  lines.push(`export function normalize${entity}PageSize(value: number): number {`);
  lines.push(
    `  return (${n.entity.toUpperCase()}_PAGE_SIZE_OPTIONS as readonly number[]).includes(value)`,
  );
  lines.push('    ? value');
  lines.push(`    : ${n.entity.toUpperCase()}_PAGE_SIZE;`);
  lines.push('}');
  lines.push('');
  lines.push('/** 导出上限：超过就只给前这么多条，界面据此提示收窄筛选 */');
  lines.push(`export const ${n.entity.toUpperCase()}_EXPORT_LIMIT = ${EXPORT_LIMIT};`);
  lines.push('');
  lines.push('/** 写权限名：页面据此决定新建 / 编辑 / 删除按钮是否出现 */');
  lines.push(
    `export const ${n.entity.toUpperCase()}_PERMISSION_WRITE = ${q(`${n.fileBase}:write`)};`,
  );
  lines.push('');
  lines.push('/** 读权限名：别的业务把这张表当关联字段时，先看有没有权限再拉候选项 */');
  lines.push(
    `export const ${n.entity.toUpperCase()}_PERMISSION_READ = ${q(`${n.fileBase}:read`)};`,
  );
  lines.push('');
  const gatedFields = n.fields.filter((field) => field.access?.write);
  lines.push('/** 字段级写权限：表里的字段只有拥有对应权限的账号能改，没列出的字段谁都能改 */');
  if (gatedFields.length === 0) {
    lines.push(
      `export const ${n.entity.toUpperCase()}_FIELD_WRITE_PERMISSIONS: Readonly<Record<string, string>> = {};`,
    );
  } else {
    lines.push(
      `export const ${n.entity.toUpperCase()}_FIELD_WRITE_PERMISSIONS: Readonly<Record<string, string>> = {`,
    );
    for (const field of gatedFields) {
      lines.push(`  ${field.key}: ${q(field.access.write)},`);
    }
    lines.push('};');
  }
  lines.push('');
  const gatedReads = n.fields.filter((field) => field.access?.read);
  lines.push(
    '/** 字段级读权限：表里的字段只有拥有对应权限的账号能看到（列表、详情、导出都不给） */',
  );
  if (gatedReads.length === 0) {
    lines.push(
      `export const ${n.entity.toUpperCase()}_FIELD_READ_PERMISSIONS: Readonly<Record<string, string>> = {};`,
    );
  } else {
    lines.push(
      `export const ${n.entity.toUpperCase()}_FIELD_READ_PERMISSIONS: Readonly<Record<string, string>> = {`,
    );
    for (const field of gatedReads) {
      lines.push(`  ${field.key}: ${q(field.access.read)},`);
    }
    lines.push('};');
    lines.push('');
    lines.push('/**');
    lines.push(' * 看不见的字段（缺对应读权限）：草稿里留空、表单不渲染、保存时整个键不发。');
    lines.push(' * 列表列、排序、导出早就按这条处理了；弹层与校验都调这一个判定，别再各写一份。');
    lines.push(' */');
    lines.push(`export function invisible${entity}Fields(`);
    lines.push('  canRead: (permission: string) => boolean,');
    lines.push(`): readonly (keyof ${entity}Draft)[] {`);
    lines.push(
      `  const gates: Readonly<Record<string, string>> = ${n.entity.toUpperCase()}_FIELD_READ_PERMISSIONS;`,
    );
    lines.push(
      `  return (Object.keys(gates) as (keyof ${entity}Draft)[]).filter((key) => !canRead(gates[key]));`,
    );
    lines.push('}');
  }
  lines.push('');
  lines.push('/**');
  lines.push(' * 列表状态机：筛选条件、页码、派生结果都在这里算。');
  lines.push(' * 两端只订阅快照，不重复实现筛选/分页/统计逻辑。');
  lines.push(' * 传了 source 就是「远端模式」：筛选/翻页直接查服务端，本地不再过滤；');
  lines.push(' * 不传就是「本地模式」：全量数据在内存里筛，适合演示与小数据量。');
  lines.push(' * 传了 writer 就是「先写远端、成功再改本地」：界面不会出现写一半的状态。');
  lines.push(' */');
  lines.push(`export function create${entity}ListStore(`);
  lines.push(`  initialItems: readonly ${entity}Item[] = ${n.entity.toUpperCase()}_CATALOG,`);
  lines.push(`  pageSize = ${n.entity.toUpperCase()}_PAGE_SIZE,`);
  lines.push(`  source?: ${entity}Source,`);
  lines.push(`  writer?: ${entity}Writer,`);
  lines.push(`  /** 服务端导出：给了就一次请求拿全量，没给就退回分页拉全（受前端上限保护） */`);
  lines.push(`  exportSource?: ${entity}ExportSource,`);
  lines.push(`  /** 服务端出 CSV：给了就把列与顺序交给后端，拿不回文本时页面自己拼 */`);
  lines.push(`  csvSource?: ${entity}CsvSource,`);
  lines.push(`): ${entity}ListStore {`);
  lines.push(`  let list: ${entity}Item[] = [...initialItems];`);
  lines.push(`  // 远端模式下的「当前页」：rows 只放这一页，total 是筛选后的总数`);
  lines.push(`  let remoteRows: ${entity}Item[] = [];`);
  lines.push('  let remoteTotal = 0;');
  lines.push(
    `  let remoteSummary: Record<${enumTypeName(n, statusFieldMeta)}, number> | null = null;`,
    `  // 服务端带来的列合计：与 remoteTotal 同一时刻的口径，不要在前端拿当前页重算`,
    `  let remoteTotals: Record<string, number | null> | null = null;`,
  );
  lines.push(`  let filter: ${entity}Filter = { ...DEFAULT_${n.entity.toUpperCase()}_FILTER };`);
  lines.push('  let page = 1;');
  lines.push(`  let size = normalize${entity}PageSize(pageSize);`);
  lines.push(`  let sort: ${entity}Sort[] = [];`);
  lines.push('  // 排序串只在非空时才带给后端：`sort=` 空值会让某些后端报错');
  lines.push(
    `  const sortQuery = () => (sort.length > 0 ? { sorts: to${entity}SortsParam(sort) } : {});`,
  );
  lines.push(`  let status: ${entity}ListStatus = source ? 'loading' : 'ready';`);
  lines.push(`  let error = '';`);
  lines.push('  // 错误旁边的去处：被引用的那几条记录的链接，只在「删不掉」时才有内容');
  lines.push('  let errorLinks: { label: string; href: string }[] = [];');
  lines.push('  // 最近一次单条编辑的 409：页面拿它决定「刷新到最新」还是只报一句错');
  lines.push('  let conflict: { id: string; message: string } | null = null;');
  lines.push('  // 冲突行：单条 409 是这一条，批量可能几条一起；列表据此给行加标记');
  lines.push('  let conflictIds: string[] = [];');
  lines.push('  // 正在保存的行：请求挂起时才有内容，成功或失败都清空');
  lines.push('  let savingIds: string[] = [];');
  lines.push('  // 服务端 422 的字段级错误：只对最近一次写失败有效，改字段或写成功就清');
  lines.push('  let fieldErrors: Record<string, string> = {};');
  lines.push('  // 见过的版本号：跨页选中时没打开过的页也知道「我手上是哪一版」，批量不至于盲写');
  lines.push('  const seenVersions = new Map<string, string>();');
  lines.push('  // 并发 refresh 时只认最后一次：旧响应回来直接丢弃');
  lines.push('  let ticket = 0;');
  lines.push('  // 编号计数器只增不减：删掉最大编号后再新建，也不会复活旧编号');
  lines.push(`  let seq = highest${entity}Seq(initialItems) + 1;`);
  lines.push(`  const listeners = new Set<(snapshot: ${entity}Snapshot) => void>();`);
  lines.push('');
  lines.push(`  const build = (): ${entity}Snapshot => {`);
  lines.push('    if (source) {');
  lines.push('      // 远端模式：rows / total 由服务端给，本地再筛一遍就只剩当前页了');
  lines.push('      const total = remoteTotal;');
  lines.push('      const totalPages = Math.max(1, Math.ceil(total / size));');
  lines.push(
    '      // 加载中不夹页：restore 指定的页码要原样发给服务端，等回包再按真实 total 校正',
  );
  lines.push("      if (status !== 'loading') {");
  lines.push('        page = Math.min(Math.max(page, 1), totalPages);');
  lines.push('      }');
  lines.push('      return {');
  lines.push('        filter: { ...filter },');
  lines.push('        page,');
  lines.push('        pageSize: size,');
  lines.push('        sort: sort.map((entry) => ({ ...entry })),');
  lines.push(`        result: { rows: [...remoteRows], page, pageSize: size, total, totalPages },`);
  lines.push(`        summary: remoteSummary ?? summarize${entity}s([]),`);
  lines.push('        summaryKnown: remoteSummary !== null,');
  lines.push('        totals: remoteTotals ?? {},');
  lines.push('        totalsKnown: remoteTotals !== null,');
  lines.push('        totalItems: total,');
  lines.push('        status,');
  lines.push('        error,');
  lines.push('        conflict,');
  lines.push('        conflictIds: [...conflictIds],');
  lines.push('        savingIds: [...savingIds],');
  lines.push('        fieldErrors: { ...fieldErrors },');
  lines.push('        errorLinks: errorLinks.map((link) => ({ ...link })),');
  lines.push('      };');
  lines.push('    }');
  lines.push(`    const filtered = filter${entity}s(list, filter);`);
  lines.push(`    const result = paginate(sort${entity}s(filtered, sort), page, size);`);
  lines.push('    page = result.page;');
  lines.push('    return {');
  lines.push('      filter: { ...filter },');
  lines.push('      page: result.page,');
  lines.push('      pageSize: size,');
  lines.push('      sort: sort.map((entry) => ({ ...entry })),');
  lines.push('      result,');
  lines.push(`      summary: summarize${entity}s(filtered),`);
  lines.push('      summaryKnown: true,');
  lines.push(`      totals: computeTotals(filtered, ${n.entity.toUpperCase()}_TOTAL_FIELDS),`);
  lines.push('      totalsKnown: true,');
  lines.push('      totalItems: list.length,');
  lines.push('      status,');
  lines.push('      error,');
  lines.push('      conflict,');
  lines.push('      conflictIds: [...conflictIds],');
  lines.push('      savingIds: [...savingIds],');
  lines.push('      fieldErrors: { ...fieldErrors },');
  lines.push('      errorLinks: errorLinks.map((link) => ({ ...link })),');
  lines.push('    };');
  lines.push('  };');
  lines.push('');
  lines.push('  let snapshot = build();');
  lines.push('  const emit = () => {');
  lines.push('    snapshot = build();');
  lines.push('    listeners.forEach((listener) => listener(snapshot));');
  lines.push('  };');
  lines.push('');
  lines.push('  const resetPage = () => {');
  lines.push('    page = 1;');
  lines.push('  };');
  lines.push('');
  lines.push('  // 拉一页：成功替换当前页，失败保留旧数据，只更新错误文案');
  lines.push('  const load = async (): Promise<boolean> => {');
  lines.push('    if (!source) return true;');
  lines.push('    ticket += 1;');
  lines.push('    const current = ticket;');
  lines.push(`    status = 'loading';`);
  lines.push(`    error = '';`);
  lines.push('    errorLinks = [];');
  lines.push('    emit();');
  lines.push('    try {');
  lines.push(`      const next = await source({`);
  lines.push('        ...filter,');
  lines.push('        page,');
  lines.push('        pageSize: size,');
  lines.push('        ...sortQuery(),');
  lines.push('      });');
  lines.push('      if (current !== ticket) return false;');
  lines.push('      remoteRows = [...next.rows];');
  lines.push('      remoteTotal = next.total;');
  lines.push('      remoteSummary = next.summary ?? null;');
  lines.push('      remoteTotals = next.totals ?? null;');
  lines.push('      // 顺手记住这一版：批量改的时候拿它当「我手上是哪一版」，跨页选中也不至于盲写');
  lines.push('      for (const row of next.rows) seenVersions.set(row.id, row.updatedAt);');
  lines.push('      // 服务端可能给了更大的编号，计数器跟着抬上去，避免新增时撞号');
  lines.push(`      seq = Math.max(seq, highest${entity}Seq(next.rows) + 1);`);
  lines.push(`      status = 'ready';`);
  lines.push('      emit();');
  lines.push('      return true;');
  lines.push('    } catch (cause) {');
  lines.push('      if (current !== ticket) return false;');
  lines.push(`      status = 'error';`);
  lines.push('      error = cause instanceof Error ? cause.message : String(cause);');
  lines.push('      errorLinks = [];');
  lines.push('      emit();');
  lines.push('      return false;');
  lines.push('    }');
  lines.push('  };');
  lines.push('');
  lines.push('  // 筛选项变了先刷新列表；关键字是逐字输入的，压一下再发请求');
  lines.push('  let keywordTimer: ReturnType<typeof setTimeout> | null = null;');
  lines.push('  const reloadSoon = () => {');
  lines.push('    if (!source) return;');
  lines.push('    if (keywordTimer) clearTimeout(keywordTimer);');
  lines.push('    keywordTimer = setTimeout(() => {');
  lines.push('      keywordTimer = null;');
  lines.push('      void load();');
  lines.push('    }, 250);');
  lines.push('  };');
  lines.push('  const reloadNow = () => {');
  lines.push('    if (!source) return;');
  lines.push('    if (keywordTimer) {');
  lines.push('      clearTimeout(keywordTimer);');
  lines.push('      keywordTimer = null;');
  lines.push('    }');
  lines.push('    void load();');
  lines.push('  };');
  lines.push('');
  lines.push('  // 远端写成功：清掉上一次的失败提示与冲突标记，界面回到可用状态');
  lines.push('  const okWrite = () => {');
  lines.push("    error = '';");
  lines.push('    errorLinks = [];');
  lines.push('    conflict = null;');
  lines.push('    conflictIds = [];');
  lines.push('    savingIds = [];');
  lines.push('    fieldErrors = {};');
  lines.push("    if (status === 'error') status = 'ready';");
  lines.push('  };');
  lines.push('  // 远端写失败：本地数据一行不动，把原因交给页面（列表 Alert + 弹层内提示）');
  lines.push(`  const failWrite = (cause: unknown): null => {`);
  lines.push(
    '    // 422：服务端逐字段说哪里不合格，弹层直接标在对应输入框上（改哪个字段就清哪个）',
  );
  lines.push(
    '    fieldErrors = cause instanceof HttpError && cause.status === 422 ? readFieldErrors(cause.body) : {};',
  );
  lines.push(
    '    // 409 有两种：版本撞车（可以覆盖），和「这条还被别的记录引用」（覆盖不了，得先改引用方）',
  );
  lines.push('    const referenced = readReferencedMessage(cause);');
  lines.push('    errorLinks = referenced ? readReferencedLinks(cause) : [];');
  lines.push('    if (referenced) {');
  lines.push('      // 服务端已经说清是谁在用，原样交给用户；这时候弹「仍然保存我的」只会帮倒忙');
  lines.push('      error = referenced;');
  lines.push('    } else if (cause instanceof HttpError && cause.status === 409) {');
  lines.push("      error = '这条已被别人改过；可以点「仍然保存我的」覆盖，或刷新后再改';");
  lines.push('    } else if (Object.keys(fieldErrors).length > 0) {');
  lines.push('      // 逐字段都写清楚了，就别在顶部再喊一遍方法和地址');
  lines.push("      error = '';");
  lines.push('    } else {');
  lines.push('      error = cause instanceof Error ? cause.message : String(cause);');
  lines.push('    }');
  lines.push("    status = 'error';");
  lines.push('    savingIds = [];');
  lines.push('    emit();');
  lines.push('    return null;');
  lines.push('  };');
  lines.push('');
  lines.push('  // 单条删除：批量删除在没有批量接口时也走它，语义与返回值与以前一致');
  lines.push(`  const removeOne = async (id: string): Promise<boolean> => {`);
  lines.push('    const rows = source ? remoteRows : list;');
  lines.push('    const index = rows.findIndex((item) => item.id === id);');
  lines.push('    if (index === -1) {');
  lines.push('      return false;');
  lines.push('    }');
  lines.push('    if (writer) {');
  lines.push('      try {');
  lines.push('        await writer.remove(id);');
  lines.push('      } catch (cause) {');
  lines.push('        failWrite(cause);');
  lines.push('        return false;');
  lines.push('      }');
  lines.push('    }');
  lines.push('    okWrite();');
  lines.push('    if (source) {');
  lines.push('      // 远端模式：删完重新取这一页（总数、页码回夹都交给服务端结果）');
  lines.push('      await load();');
  lines.push('      return true;');
  lines.push('    }');
  lines.push('    list = [...list.slice(0, index), ...list.slice(index + 1)];');
  lines.push('    // 不重置页码：删除后 build() 会把超出总页数的页码自动回夹');
  lines.push('    emit();');
  lines.push('    return true;');
  lines.push('  };');
  lines.push('');
  lines.push('  // 没有批量接口时的退路：逐条删，任何一条失败就把整体标成失败');
  lines.push('  const runEach = async (ids: string[]): Promise<boolean> => {');
  lines.push('    let ok = true;');
  lines.push('    for (const id of ids) ok = (await removeOne(id)) && ok;');
  lines.push('    return ok;');
  lines.push('  };');
  lines.push('');
  lines.push('  // 批量改字段的本地落法：枚举值替换 + 刷新「更新」日期，编号与位置不动');
  lines.push(
    '  const applyPatchLocal = (ids: string[], patch: ' +
      entity +
      'BatchPatch, today = new Date()) => {',
  );
  lines.push('    const wanted = new Set(ids);');
  lines.push('    const stamp = formatDate(today);');
  lines.push(
    '    list = list.map((item) => (wanted.has(item.id) ? { ...item, ...patch, updatedAt: stamp } : item));',
  );
  lines.push('  };');
  lines.push('');
  lines.push('  // 批量回包里的冲突清单：字段不认识就当没有，别让一次成功的批量变成报错');
  lines.push('  const readConflicts = (receipt: unknown): string[] => {');
  lines.push("    if (!receipt || typeof receipt !== 'object') return [];");
  lines.push('    const { conflicts } = receipt as { conflicts?: unknown };');
  lines.push('    if (!Array.isArray(conflicts)) return [];');
  lines.push('    return conflicts');
  lines.push(
    "      .map((item) => (item && typeof item === 'object' ? (item as { id?: unknown }).id : null))",
  );
  lines.push("      .filter((id): id is string => typeof id === 'string');");
  lines.push('  };');
  lines.push('');
  lines.push(
    '  // 没有批量接口时的退路：一条一条 PATCH；纯本地演示（writer 各方法都空转）也走这里落地',
  );
  lines.push(
    '  const runPatchEach = async (ids: string[], patch: ' +
      entity +
      'BatchPatch): Promise<boolean> => {',
  );
  lines.push('    if (writer?.patchOne) {');
  lines.push('      for (const id of ids) {');
  lines.push('        try {');
  lines.push('          // 有版本号就带上：这条被别人改过时后端会拦下来，而不是闷头覆盖');
  lines.push('          await writer.patchOne(id, patch, seenVersions.get(id));');
  lines.push('        } catch (cause) {');
  lines.push('          failWrite(cause);');
  lines.push('          return false;');
  lines.push('        }');
  lines.push('      }');
  lines.push('      okWrite();');
  lines.push('    }');
  lines.push('    if (source) {');
  lines.push('      await load();');
  lines.push('      return true;');
  lines.push('    }');
  lines.push('    applyPatchLocal(ids, patch);');
  lines.push('    emit();');
  lines.push('    return true;');
  lines.push('  };');
  lines.push('');
  lines.push('  return {');
  lines.push('    get: () => snapshot,');
  lines.push('    subscribe: (listener) => {');
  lines.push('      listeners.add(listener);');
  lines.push('      return () => {');
  lines.push('        listeners.delete(listener);');
  lines.push('      };');
  lines.push('    },');
  lines.push(
    `    names: (excludeId) => (source ? remoteRows : list).filter((item) => item.id !== excludeId).map((item) => item.${nameField}),`,
  );
  lines.push('    setKeyword: (keyword) => {');
  lines.push('      filter = { ...filter, keyword };');
  lines.push('      resetPage();');
  lines.push('      emit();');
  lines.push('      reloadSoon();');
  lines.push('    },');
  for (const field of enumFields) {
    lines.push(`    set${cap(field.key)}: (value) => {`);
    lines.push(
      field.filterMultiple
        ? `      filter = { ...filter, ${field.key}: parse${entity}${cap(field.key)}Filter(value) };`
        : `      filter = { ...filter, ${field.key}: value };`,
    );
    lines.push('      resetPage();');
    lines.push('      emit();');
    lines.push('      reloadNow();');
    lines.push('    },');
  }
  for (const field of rangeFields) {
    lines.push(`    set${cap(field.key)}Range: (from, to) => {`);
    lines.push(
      `      filter = { ...filter, ${field.key}From: from.trim(), ${field.key}To: to.trim() };`,
    );
    lines.push('      resetPage();');
    lines.push('      emit();');
    lines.push('      reloadSoon();');
    lines.push('    },');
  }
  if (overdueFields.length > 0) {
    lines.push(`    setOverdue: (value) => {`);
    lines.push(`      // 只认 '1'：'2' 之类的脏值当没选，免得链接里手改一个数就把列表筛空`);
    lines.push(`      filter = { ...filter, overdue: value === '1' ? '1' : '' };`);
    lines.push('      resetPage();');
    lines.push('      emit();');
    lines.push('      reloadNow();');
    lines.push('    },');
  }
  lines.push('    setPage: (next) => {');
  lines.push('      page = next;');
  lines.push('      emit();');
  lines.push('      reloadNow();');
  lines.push('    },');
  lines.push('    setPageSize: (next) => {');
  lines.push(
    `      if (!(${n.entity.toUpperCase()}_PAGE_SIZE_OPTIONS as readonly number[]).includes(next)) return;`,
  );
  lines.push('      if (next === size) return;');
  lines.push(`      size = normalize${entity}PageSize(next);`);
  lines.push('      resetPage();');
  lines.push('      emit();');
  lines.push('      reloadNow();');
  lines.push('    },');
  lines.push('    setSort: (key, additive = false) => {');
  lines.push('      const index = sort.findIndex((entry) => entry.key === key);');
  lines.push('      if (additive) {');
  lines.push('        // Shift 点表头：加一列；已有列升 → 降 → 去掉，其余列顺序不动');
  lines.push("        if (index === -1) sort = [...sort, { key, order: 'asc' }];");
  lines.push(
    "        else if (sort[index].order === 'asc') sort = sort.map((entry, i) => (i === index ? { key, order: 'desc' as const } : entry));",
  );
  lines.push('        else sort = sort.filter((_, i) => i !== index);');
  lines.push('      } else {');
  lines.push('        // 普通点击：只留这一列，升 → 降 → 取消');
  lines.push('        const only = sort.length === 1 && sort[0].key === key ? sort[0] : null;');
  lines.push(
    "        sort = !only ? [{ key, order: 'asc' }] : only.order === 'asc' ? [{ key, order: 'desc' }] : [];",
  );
  lines.push('      }');
  lines.push('      resetPage();');
  lines.push('      emit();');
  lines.push('      reloadNow();');
  lines.push('    },');
  lines.push('    reset: () => {');
  if (hiddenFilterFields.length > 0) {
    lines.push('      // 隐藏筛选是「你正在看哪家的工单」这层上下文，重置筛选不该把它一起抹掉');
    lines.push(
      `      filter = { ...DEFAULT_${n.entity.toUpperCase()}_FILTER, ${hiddenFilterFields
        .map((field) => `${field.key}: filter.${field.key}`)
        .join(', ')} };`,
    );
  } else {
    lines.push(`      filter = { ...DEFAULT_${n.entity.toUpperCase()}_FILTER };`);
  }
  lines.push('      sort = [];');
  lines.push('      resetPage();');
  lines.push('      emit();');
  lines.push('      reloadNow();');
  lines.push('    },');
  lines.push('    restore: (state) => {');
  lines.push('      filter = {');
  lines.push('        keyword: state.keyword,');
  for (const field of enumFields) {
    lines.push(`        ${field.key}: state.${field.key},`);
  }
  for (const field of rangeFields) {
    lines.push(`        ${field.key}From: state.${field.key}From,`);
    lines.push(`        ${field.key}To: state.${field.key}To,`);
  }
  for (const field of hiddenFilterFields) {
    lines.push(`        ${field.key}: state.${field.key},`);
  }
  if (overdueFields.length > 0) {
    lines.push(`        overdue: state.overdue,`);
  }
  lines.push('      };');
  lines.push('      page = Math.max(1, state.page);');
  lines.push(`      if (state.pageSize) size = normalize${entity}PageSize(state.pageSize);`);
  lines.push('      sort = state.sorts.map((entry) => ({ ...entry }));');
  lines.push(
    '      // 远端模式直接走 load：它先把 status 置 loading，build 才不会拿旧 total 把页码夹回去',
  );
  lines.push('      if (source) {');
  lines.push('        void load();');
  lines.push('      } else {');
  lines.push('        emit();');
  lines.push('      }');
  lines.push('    },');
  lines.push(`    add${entity}: async (input, today = new Date()) => {`);
  lines.push(`      let remote: ${entity}Item | null = null;`);
  lines.push('      if (writer) {');
  lines.push('        try {');
  lines.push('          remote = await writer.create(input);');
  lines.push('        } catch (cause) {');
  lines.push('          return failWrite(cause);');
  lines.push('        }');
  lines.push('      }');
  lines.push('      okWrite();');
  lines.push(`      const local: ${entity}Item = {`);
  lines.push(`        id: \`${n.idPrefix}\${seq}\`,`);
  for (const field of fields) {
    // 看不见的字段（读权限门后）传不进来：新建时给类型的默认值，别把 undefined 写进本地行
    const gated = Boolean(field.access?.read);
    const value =
      field.type === 'text' || field.type === 'textarea'
        ? gated
          ? `(input.${field.key} ?? '').trim()`
          : `input.${field.key}.trim()`
        : gated
          ? `input.${field.key} ?? ${field.type === 'number' ? '0' : "''"}`
          : `input.${field.key}`;
    lines.push(`        ${field.key}: ${value},`);
  }
  lines.push('        updatedAt: formatDate(today),');
  lines.push('      };');
  lines.push('      // 后端给了就以后端那条为准（编号、日期以服务端为准），没给就用本地编号');
  lines.push(`      const item: ${entity}Item = remote ? { ...local, ...remote } : local;`);
  lines.push(`      seq = Math.max(seq + 1, highest${entity}Seq([item]) + 1);`);
  lines.push('      resetPage();');
  lines.push('      if (source) {');
  lines.push('        // 远端模式：列表以服务端为准，回第一页重新取');
  lines.push('        await load();');
  lines.push('        return item;');
  lines.push('      }');
  lines.push('      list = [item, ...list];');
  lines.push('      emit();');
  lines.push('      return item;');
  lines.push('    },');
  lines.push(`    update${entity}: async (id, input, options: ${entity}WriteOptions = {}) => {`);
  lines.push('      // force：人已经看过 409，明确要用自己这版覆盖对方先提交的改动');
  lines.push('      const force = options?.force === true;');
  lines.push('      const rows = source ? remoteRows : list;');
  lines.push('      const index = rows.findIndex((item) => item.id === id);');
  lines.push('      if (index === -1) {');
  lines.push('        return null;');
  lines.push('      }');
  lines.push('      // 乐观更新：先把这一行改给用户看，请求回来再以服务端那条为准；失败整行回滚');
  lines.push('      const base = rows[index];');
  lines.push(`      const optimistic: ${entity}Item = {`);
  lines.push('        ...base,');
  for (const field of fields) {
    // 看不见的字段（读权限门后）没传上来：保持这一行原来的值，别当成「清空」
    const gated = Boolean(field.access?.read);
    const value =
      field.type === 'text' || field.type === 'textarea'
        ? gated
          ? `(input.${field.key} ?? base.${field.key} ?? '').trim()`
          : `input.${field.key}.trim()`
        : gated
          ? `input.${field.key} ?? base.${field.key}`
          : `input.${field.key}`;
    lines.push(`        ${field.key}: ${value},`);
  }
  lines.push('        updatedAt: formatDate(new Date()),');
  lines.push('      };');
  lines.push('      if (source) {');
  lines.push('        remoteRows = [');
  lines.push('          ...remoteRows.slice(0, index),');
  lines.push('          optimistic,');
  lines.push('          ...remoteRows.slice(index + 1),');
  lines.push('        ];');
  lines.push('        // 请求还在路上：这一行标成「保存中」，慢网下别让人以为已经存好了');
  lines.push('        savingIds = [id];');
  lines.push('        emit();');
  lines.push('      }');
  lines.push(`      let remote: ${entity}Item | null = null;`);
  lines.push('      if (writer) {');
  lines.push('        try {');
  lines.push(
    '          // 带上打开这一行时的版本号：服务端发现被改过回 409，而不是悄悄覆盖别人的改动',
  );
  lines.push('          // force 就不要版本号：人已经看过冲突，明确要用自己这版覆盖对方');
  lines.push(
    '          remote = await writer.update(id, input, force ? undefined : base.updatedAt, force);',
  );
  lines.push('        } catch (cause) {');
  lines.push('          // 409 单独记一笔：页面拿到它就知道该刷新这一条，而不是只弹一句错');
  lines.push('          if (cause instanceof HttpError && cause.status === 409) {');
  lines.push(
    '            conflict = { id, message: readConflictMessage(cause) || cause.message };',
  );
  lines.push('            conflictIds = [id];');
  lines.push('          }');
  lines.push('          // 回滚到请求前那行，再把原因交给页面（列表 Alert + 弹层内提示）');
  lines.push('          if (source) {');
  lines.push('            const undone = remoteRows.findIndex((item) => item.id === id);');
  lines.push('            if (undone !== -1) {');
  lines.push('              remoteRows = [');
  lines.push('                ...remoteRows.slice(0, undone),');
  lines.push('                base,');
  lines.push('                ...remoteRows.slice(undone + 1),');
  lines.push('              ];');
  lines.push('            }');
  lines.push('            // 撞过版本再看一眼：这条现在该显示服务端那份，而不是停在请求前');
  lines.push('            if (conflict && conflict.id === id) {');
  lines.push('              await load();');
  lines.push('            }');
  lines.push('          }');
  lines.push('          return failWrite(cause);');
  lines.push('        }');
  lines.push('      }');
  lines.push('      okWrite();');
  lines.push('      // 编号、位置都不动；后端给了就以后端那条为准，没给就用乐观那份');
  lines.push(
    `      const item: ${entity}Item = remote ? { ...optimistic, ...remote } : optimistic;`,
  );
  lines.push('      if (source) {');
  lines.push('        await load();');
  lines.push('        return item;');
  lines.push('      }');
  lines.push('      list = [...list.slice(0, index), item, ...list.slice(index + 1)];');
  lines.push('      emit();');
  lines.push('      return item;');
  lines.push('    },');
  lines.push(`    remove${entity}: removeOne,`);
  lines.push(`    remove${entity}s: async (ids) => {`);
  lines.push('      if (ids.length === 0) return true;');
  lines.push('      // 有批量接口就一次请求；后端没实现（404）或没配 writer 就逐条退回去');
  lines.push('      if (writer?.removeMany) {');
  lines.push('        try {');
  lines.push('          await writer.removeMany(ids);');
  lines.push('        } catch (cause) {');
  lines.push('          const missing = cause instanceof HttpError && cause.status === 404;');
  lines.push('          if (!missing) {');
  lines.push('            failWrite(cause);');
  lines.push('            return false;');
  lines.push('          }');
  lines.push('          return runEach(ids);');
  lines.push('        }');
  lines.push('        okWrite();');
  lines.push('        if (source) {');
  lines.push('          await load();');
  lines.push('          return true;');
  lines.push('        }');
  lines.push('        const drop = new Set(ids);');
  lines.push('        list = list.filter((item) => !drop.has(item.id));');
  lines.push('        emit();');
  lines.push('        return true;');
  lines.push('      }');
  lines.push('      return runEach(ids);');
  lines.push('    },');
  lines.push(`    patch${entity}s: async (ids, patch) => {`);
  lines.push('      if (ids.length === 0) return true;');
  lines.push('      // 一批在飞：先标成「保存中」，回包（成功或被拒）再一起清');
  lines.push('      savingIds = [...ids];');
  lines.push('      emit();');
  lines.push('      // 有批量接口就一次 PATCH；后端没实现（404）或没给 writer 就逐条退回去');
  lines.push('      if (writer?.patchMany) {');
  lines.push('        // 逐条带上我手上的版本号：别人先改过的那几条服务端可以拒，不用整批一刀切');
  lines.push('        const expected: Record<string, string> = {};');
  lines.push('        for (const id of ids) {');
  lines.push('          const seen = seenVersions.get(id);');
  lines.push('          if (seen) expected[id] = seen;');
  lines.push('        }');
  lines.push('        let receipt: unknown;');
  lines.push('        try {');
  lines.push('          receipt = await writer.patchMany(ids, patch, expected);');
  lines.push('        } catch (cause) {');
  lines.push('          const missing = cause instanceof HttpError && cause.status === 404;');
  lines.push('          if (!missing) {');
  lines.push('            failWrite(cause);');
  lines.push('            return false;');
  lines.push('          }');
  lines.push('          return runPatchEach(ids, patch);');
  lines.push('        }');
  lines.push('        // 回包里挑出被拒的编号：写成功的照旧，被拒的标出来并说清改了几条');
  lines.push('        const rejected = readConflicts(receipt);');
  lines.push('        if (rejected.length > 0) {');
  lines.push('          okWrite();');
  lines.push('          if (source) {');
  lines.push('            await load();');
  lines.push('          } else {');
  lines.push('            applyPatchLocal(ids, patch);');
  lines.push('            emit();');
  lines.push('          }');
  lines.push('          conflictIds = rejected;');
  lines.push(
    `          error = \`改了 \${ids.length - rejected.length} 条；\${rejected.length} 条被别人改过，先没动它们，列表已刷新成最新\`;`,
  );
  lines.push(`          status = 'error';`);
  lines.push('          emit();');
  lines.push('          return true;');
  lines.push('        }');
  lines.push('        okWrite();');
  lines.push('        if (source) {');
  lines.push('          await load();');
  lines.push('          return true;');
  lines.push('        }');
  lines.push('        applyPatchLocal(ids, patch);');
  lines.push('        emit();');
  lines.push('        return true;');
  lines.push('      }');
  lines.push('      return runPatchEach(ids, patch);');
  lines.push('    },');
  lines.push('    refresh: async () => {');
  lines.push('      if (!source) return true;');
  lines.push('      return load();');
  lines.push('    },');
  lines.push('    exportRows: async () => {');
  lines.push('      // 服务端导出：筛选、排序都由后端算，一次拿全量，不占前端内存');
  lines.push('      if (exportSource) {');
  lines.push('        return exportSource({');
  lines.push('          ...filter,');
  lines.push('          ...sortQuery(),');
  lines.push('        });');
  lines.push('      }');
  lines.push('      // 本地模式：全量在内存里，按当前筛选与排序算一遍就好');
  lines.push(`      if (!source) return sort${entity}s(filter${entity}s(list, filter), sort);`);
  lines.push('      // 远端模式：按 100 条翻页拉全，拉够 total 或碰上限就停');
  lines.push(`      const picked: ${entity}Item[] = [];`);
  lines.push(`      const step = 100;`);
  lines.push(
    `      for (let next = 1; picked.length < ${n.entity.toUpperCase()}_EXPORT_LIMIT; next += 1) {`,
  );
  lines.push('        const result = await source({');
  lines.push('          ...filter,');
  lines.push('          page: next,');
  lines.push('          pageSize: step,');
  lines.push('          ...sortQuery(),');
  lines.push('        });');
  lines.push('        picked.push(...result.rows);');
  lines.push('        if (result.rows.length === 0 || picked.length >= result.total) break;');
  lines.push('      }');
  lines.push(`      return picked.slice(0, ${n.entity.toUpperCase()}_EXPORT_LIMIT);`);
  lines.push('    },');
  lines.push('    exportCsv: async (columns, ids = [], hooks) => {');
  lines.push('      if (!csvSource) return null;');
  lines.push('      try {');
  lines.push('        return await csvSource({ ...filter, ...sortQuery() }, columns, ids, hooks);');
  lines.push('      } catch {');
  lines.push('        // 后端不给文件（404 / 旧版仍回 JSON / 网络抖动）都不算失败：页面会自己拼');
  lines.push('        return null;');
  lines.push('      }');
  lines.push('    },');
  // 导入：一次交一批。远端以服务端回执为准（部分成功也要把拒掉的那几行说清楚），
  // 本地没有 writer.importMany 就自己编号落地 —— 两条路的返回值同形，页面只写一份。
  lines.push('    import' + n.entity + 's: async (rows) => {');
  lines.push('      if (writer?.importMany) {');
  lines.push('        let receipt;');
  lines.push('        try {');
  lines.push('          receipt = await writer.importMany(rows);');
  lines.push('        } catch (cause) {');
  lines.push('          // 整批没发出去：把所有行都标成失败，界面才知道该重试而不是当成了');
  lines.push('          failWrite(cause);');
  lines.push('          const message = cause instanceof Error ? cause.message : String(cause);');
  lines.push(
    "          return { created: [], errors: rows.map((row) => ({ line: row.line, field: '', message })) };",
  );
  lines.push('        }');
  lines.push('        okWrite();');
  lines.push('        if (source) {');
  lines.push('          await load();');
  lines.push('        } else if (receipt.created.length > 0) {');
  lines.push('          // 本地模式但写了远端：服务端收下的那几条照样进内存，别只刷新一个空的列表');
  lines.push('          list = [...receipt.created, ...list];');
  lines.push('          resetPage();');
  lines.push('          emit();');
  lines.push('        }');
  lines.push('        return receipt;');
  lines.push('      }');
  lines.push('      // 纯本地演示：编号自己排、更新日期给今天，与一条条新建的结果一致');
  lines.push('      const stamp = formatDate(new Date());');
  lines.push('      const created = rows.map((row) => {');
  lines.push(
    '        const item = { id: `' + n.idPrefix + '${seq++}`, ...row.input, updatedAt: stamp };',
  );
  lines.push(`        return item as ${entity}Item;`);
  lines.push('      });');
  lines.push('      if (created.length > 0) {');
  lines.push('        list = [...created, ...list];');
  lines.push('        resetPage();');
  lines.push('        emit();');
  lines.push('      }');
  lines.push('      return { created, errors: [] };');
  lines.push('    },');
  lines.push('  };');
  lines.push('}');

  // ------------------------------- 表单 -------------------------------
  lines.push('');
  lines.push(`export interface ${entity}Draft {`);
  for (const field of fields) {
    // 草稿统一用字符串承载（输入框里本来就是字符串），提交时由 toInput 转成领域类型
    const type = field.type === 'enum' ? enumTypeName(n, field) : 'string';
    lines.push(`  ${field.key}: ${type};`);
  }
  lines.push('}');
  lines.push('');
  lines.push(`export type ${entity}DraftErrors = Partial<Record<keyof ${entity}Draft, string>>;`);

  const minMaxLines = [];
  for (const field of [...n.groups.textLikeFields, ...n.groups.numberFields]) {
    const constPrefix = `${n.entity.toUpperCase()}_${field.key.toUpperCase()}`;
    if (field.min !== undefined) {
      minMaxLines.push(`export const ${constPrefix}_MIN = ${field.min};`);
    }
    if (field.max !== undefined) {
      minMaxLines.push(`export const ${constPrefix}_MAX = ${field.max};`);
    }
  }
  if (minMaxLines.length > 0) {
    lines.push('');
    lines.push(...minMaxLines);
  }

  lines.push('');
  lines.push(`export function createEmpty${entity}Draft(): ${entity}Draft {`);
  lines.push('  return {');
  for (const field of fields) {
    let value = `''`;
    if (field.type === 'enum') value = q(field.options[0].value);
    // 附件存的是 JSON 数组串：空值必须是 `[]` 而不是空串，否则「一个附件都没有」
    // 与「这个字段不存在」在读的时候分不开
    else if (field.type === 'attachment') value = `'[]'`;
    else if (field.default !== undefined) value = q(String(field.default));
    lines.push(`    ${field.key}: ${value},`);
  }
  lines.push('  };');
  lines.push('}');

  lines.push('');
  lines.push('/**');
  lines.push(
    ' * 校验规则：required / min / max、「名称不重复」以及 spec.rules 的跨字段条件都在这里，页面只负责什么时候显示。',
  );
  lines.push(' * existingNames 要排除正在编辑的那条，否则不改名也会被判重名。');
  if (n.ruleRelations?.length)
    lines.push(
      ' * related 是跨实体规则要看的关联记录字段：弹层保存前取回来，取不到这条规则就不判。',
    );
  lines.push(' */');
  const relatedType = n.ruleRelations?.length
    ? `
/**
 * 跨实体规则要看的关联记录字段：key 是关联字段名，value 是「记录编号 → 那条记录上的那几列」。
 * 单选关联里只会有选中的那一份；多选关联里是选中的每一份（取不到的那条不在里面）。
 * 由弹层在保存前取回来（一条都取不回来这条规则本地不判，服务端仍会拦）。
 */
export type ${entity}RelatedFacts = Partial<
  Record<${n.ruleRelations.map((item) => q(item.key)).join(' | ')}, Record<string, Record<string, string>>>
>;
`
    : '';
  const relatedParam = n.ruleRelations?.length ? `related: ${entity}RelatedFacts = {}` : '';
  if (relatedType) lines.push(relatedType);
  // 校验消息：句子归字典，领域层只说「哪一句、带什么参数」。
  // 不传 translator 就走下面这份中文模版 —— 纯 TS 调用与单元测试都走这条，输出逐字不变，
  // 所以 150 来条「断言某句话」的老用例不用改一行。
  lines.push(`/** 校验消息的中文兜底模版：{label} / {min} / {max} / {value} 由参数填 */`);
  lines.push('const VALIDATION_FALLBACK = {');
  lines.push(`  required: '{label}不能为空',`);
  lines.push(`  lengthRange: '{label}需要 {min}-{max} 个字',`);
  lines.push(`  tooLong: '{label}最多 {max} 个字',`);
  lines.push(`  tooShort: '{label}至少 {min} 个字',`);
  lines.push(`  notNumber: '{label}得填数字',`);
  lines.push(`  numberRange: '{label}需要在 {min}-{max} 之间',`);
  lines.push(`  numberTooBig: '{label}不能大于 {max}',`);
  lines.push(`  numberTooSmall: '{label}不能小于 {min}',`);
  lines.push(`  dateFormat: '{label}要写成 2026-12-01 这种格式',`);
  lines.push(`  duplicate: '{label}「{value}」已存在',`);
  lines.push('} as const;');
  lines.push('');
  lines.push(`export type ${entity}ValidationKey = keyof typeof VALIDATION_FALLBACK;`);
  lines.push(
    '/** 只要「键 + 参数 → 句子」这一种翻译函数；shared 的 Translator 天然兼容，不引它免得循环依赖 */',
  );
  lines.push(
    `export type ${entity}ValidationTranslator = (key: string, params?: Record<string, string | number>) => string;`,
  );
  lines.push('');
  lines.push('const VALIDATION_LABELS: Record<string, string> = {');
  for (const field of fields) lines.push(`  ${field.key}: ${q(field.label)},`);
  lines.push('};');
  lines.push('');
  lines.push(
    'function fillTemplate(template: string, params: Record<string, string | number>): string {',
  );
  lines.push('  // 只替换 {name} 这样的占位；参数里没有的原样留着，漏了参数一眼看得出来');
  lines.push('  return template.replace(/\\{(\\w+)\\}/g, (whole, name: string) =>');
  lines.push('    name in params ? String(params[name]) : whole,');
  lines.push('  );');
  lines.push('}');
  lines.push('');
  lines.push('/**');
  lines.push(
    ' * 一条校验消息：句子在字典里（<key>.validation.<键>），字段名也在字典里（<key>.field.<字段>），',
  );
  lines.push(' * 领域层只负责说「哪一句、带什么参数」。没给 translator 就用中文兜底模版。');
  lines.push(' */');
  lines.push('function validationMessage(');
  lines.push(`  t: ${entity}ValidationTranslator | undefined,`);
  lines.push(`  key: ${entity}ValidationKey,`);
  lines.push('  labelKey: string,');
  lines.push('  params: Record<string, string | number> = {},');
  lines.push('): string {');
  lines.push(
    `  const data = { label: t ? t(\`${n.fileBase}.field.\${labelKey}\`) : VALIDATION_LABELS[labelKey], ...params };`,
  );
  lines.push(
    `  return t ? t(\`${n.fileBase}.validation.\${key}\`, data) : fillTemplate(VALIDATION_FALLBACK[key], data);`,
  );
  lines.push('}');
  lines.push('');
  lines.push(
    '/** 跨字段规则的那句话：spec 写什么就说什么，传了 t 按原句（<key>.rule.<原句>）查译文 */',
  );
  lines.push(
    `function ruleMessage(t: ${entity}ValidationTranslator | undefined, zh: string): string {`,
  );
  lines.push(`  return t ? t(\`${n.fileBase}.rule.\${zh}\`) : zh;`);
  lines.push('}');
  lines.push('');
  lines.push(
    `export function validate${entity}Draft(draft: ${entity}Draft, existingNames: readonly string[] = []${relatedParam ? `, ${relatedParam}` : ''}${readGated.length > 0 ? ', hidden: readonly string[] = []' : ''}, t?: ${entity}ValidationTranslator): ${entity}DraftErrors {`,
  );
  lines.push(`  const errors: ${entity}DraftErrors = {};`);
  if (readGated.length > 0) {
    lines.push(
      '  // 看不见的字段不归这个账号填：必填、区间、跨字段一律不判（保存时这个键也不会发出去）',
    );
    lines.push('  const invisible = new Set(hidden);');
  }
  // 文本 / 多行文本：必填 + 字数区间 + 名称查重
  for (const field of n.groups.textLikeFields) {
    const constPrefix = `${n.entity.toUpperCase()}_${field.key.toUpperCase()}`;
    lines.push(`  const ${field.key} = draft.${field.key}.trim();`);
    const clauses = [];
    if (field.required)
      clauses.push({
        cond: `${field.key} === ''`,
        assign: `errors.${field.key} = validationMessage(t, 'required', ${q(field.key)});`,
      });
    const range = [];
    if (field.min !== undefined) range.push(`${field.key}.length < ${constPrefix}_MIN`);
    if (field.max !== undefined) range.push(`${field.key}.length > ${constPrefix}_MAX`);
    if (range.length > 0) {
      // 三种字数消息共用一个键位表：上下限都有用 lengthRange，只有一边用 tooLong / tooShort
      const [rangeKey, rangeParams] =
        field.min !== undefined && field.max !== undefined
          ? ['lengthRange', `{ min: ${field.min}, max: ${field.max} }`]
          : field.max !== undefined
            ? ['tooLong', `{ max: ${field.max} }`]
            : ['tooShort', `{ min: ${field.min} }`];
      clauses.push({
        cond: range.join(' || '),
        assign: `errors.${field.key} = validationMessage(t, '${rangeKey}', ${q(field.key)}, ${rangeParams});`,
      });
    }
    if (field.key === n.nameField) {
      clauses.push({
        cond: `existingNames.includes(${field.key})`,
        assign: `errors.${field.key} = validationMessage(t, 'duplicate', ${q(field.key)}, { value: ${field.key} });`,
      });
    }
    // 可选字段没有「必填」这一支，整条链要从 if 起头，不能凭空写 else if
    clauses.forEach((clause, index) => {
      // 读权限门后的字段：整条链的第一支先问「这个字段归不归我填」，不归就一支都不成立
      const cond =
        index === 0 && field.access?.read
          ? `!invisible.has(${q(field.key)}) && (${clause.cond})`
          : clause.cond;
      lines.push(`  ${index === 0 ? 'if' : 'else if'} (${cond}) {`);
      lines.push(`    ${clause.assign}`);
      lines.push('  }');
    });
  }
  // 数字：必填 + 是不是数 + 区间
  for (const field of n.groups.numberFields) {
    const constPrefix = `${n.entity.toUpperCase()}_${field.key.toUpperCase()}`;
    const numericRange = [];
    if (field.min !== undefined) numericRange.push(`Number(${field.key}) < ${constPrefix}_MIN`);
    if (field.max !== undefined) numericRange.push(`Number(${field.key}) > ${constPrefix}_MAX`);
    // 数字区间同样拆成「哪个键 + 哪两个参数」，句子不进领域层
    const [numericKey, numericParams] =
      field.min !== undefined && field.max !== undefined
        ? ['numberRange', `{ min: ${field.min}, max: ${field.max} }`]
        : field.max !== undefined
          ? ['numberTooBig', `{ max: ${field.max} }`]
          : ['numberTooSmall', `{ min: ${field.min} }`];
    lines.push(`  const ${field.key} = draft.${field.key}.trim();`);
    // 读权限门后的字段：整条链的第一支先问「这个字段归不归我填」，不归就一支都不成立
    let firstClause = true;
    const gate = (cond) => {
      const gated = firstClause && field.access?.read;
      firstClause = false;
      return gated ? `!invisible.has(${q(field.key)}) && (${cond})` : cond;
    };
    if (field.required) {
      lines.push(`  if (${gate(`${field.key} === ''`)}) {`);
      lines.push(`    errors.${field.key} = validationMessage(t, 'required', ${q(field.key)});`);
      lines.push('  }');
    }
    const condition = field.required ? `else if` : `if`;
    lines.push(
      `  ${condition} (${gate(`${field.key} !== '' && !Number.isFinite(Number(${field.key}))`)}) {`,
    );
    lines.push(`    errors.${field.key} = validationMessage(t, 'notNumber', ${q(field.key)});`);
    lines.push('  }');
    if (numericRange.length > 0) {
      const keyword = field.required ? 'else if' : 'if';
      lines.push(
        `  ${keyword} (${field.key} !== '' && (${numericRange.join(' || ')})) {\n    errors.${field.key} = validationMessage(t, '${numericKey}', ${q(field.key)}, ${numericParams});\n  }`,
      );
    }
  }
  // 日期：必填 + YYYY-MM-DD
  for (const field of n.groups.dateFields) {
    lines.push(`  const ${field.key} = draft.${field.key}.trim();`);
    // 同上：看不见的字段不判必填，也不判格式
    const gatedCond = field.access?.read ? `!invisible.has(${q(field.key)}) && ` : '';
    if (field.required) {
      lines.push(`  if (${gatedCond}${field.key} === '') {`);
      lines.push(`    errors.${field.key} = validationMessage(t, 'required', ${q(field.key)});`);
      lines.push('  }');
    }
    const condition = field.required ? `else if` : 'if';
    lines.push(
      `  ${condition} (${gatedCond}${field.key} !== '' && !/^\\d{4}-\\d{2}-\\d{2}$/.test(${field.key})) {`,
    );
    lines.push(`    errors.${field.key} = validationMessage(t, 'dateFormat', ${q(field.key)});`);
    lines.push('  }');
  }
  // 关联字段：只校验「必填」，编号是否真实存在由后端兜（前端加载失败时也不该误报）
  for (const field of n.groups.relationFields) {
    if (!field.required) continue;
    const gatedCond = field.access?.read ? `!invisible.has(${q(field.key)}) && ` : '';
    lines.push(`  if (${gatedCond}draft.${field.key}.trim() === '') {`);
    lines.push(`    errors.${field.key} = validationMessage(t, 'required', ${q(field.key)});`);
    lines.push('  }');
  }
  // 跨字段规则：spec.rules 一条一句；错误挂到「被要求填」的字段上，弹层直接显示在它下面
  for (const rule of n.rules ?? []) {
    lines.push(`  // ${rule.message}`);
    const condition = ruleConditionTs(rule.when, fields);
    // 被要求的字段本身看不见（读权限门后）：这条规则对这个账号不成立
    const ruleGated = fields.find((field) => field.key === rule.require)?.access?.read
      ? `!invisible.has(${q(rule.require)}) && `
      : '';
    if (rule.requireType === 'text' || rule.requireType === 'textarea') {
      lines.push(
        `  if (${ruleGated}!errors.${rule.require} && draft.${rule.require}.trim() === '' && ${condition}) {`,
      );
      lines.push(`    errors.${rule.require} = ruleMessage(t, ${q(rule.message)});`);
      lines.push('  }');
      continue;
    }
    // 数字 / 日期：条件成立时不能为空，也不能掉出区间（日期按字符串比，ISO 写法天然有序）
    const checks = [];
    if (rule.min !== undefined)
      checks.push(
        rule.requireType === 'number'
          ? `Number(${rule.require}) < ${rule.min}`
          : `${rule.require} < ${q(rule.min)}`,
      );
    if (rule.max !== undefined)
      checks.push(
        rule.requireType === 'number'
          ? `Number(${rule.require}) > ${rule.max}`
          : `${rule.require} > ${q(rule.max)}`,
      );
    lines.push(`  if (${ruleGated}!errors.${rule.require} && (${condition})) {`);
    lines.push(
      `    if (${rule.require} === '' || ${checks.join(' || ')}) errors.${rule.require} = ruleMessage(t, ${q(rule.message)});`,
    );
    lines.push('  }');
  }
  lines.push('  return errors;');
  lines.push('}');

  lines.push('');
  lines.push(`export function is${entity}DraftValid(errors: ${entity}DraftErrors): boolean {`);
  lines.push('  return Object.keys(errors).length === 0;');
  lines.push('}');

  lines.push('');
  lines.push(
    `/** 草稿（全是字符串）→ 领域输入；数字字段在这里转成 number，别把 \`'3'\` 写进数据 */`,
  );
  lines.push(
    `export function to${entity}Input(draft: ${entity}Draft${readGated.length > 0 ? ', hidden: readonly string[] = []' : ''}): ${entity}Input {`,
  );
  lines.push(readGated.length > 0 ? `  const input: ${entity}Input = {` : '  return {');
  for (const field of fields) {
    let value = `draft.${field.key}.trim()`;
    if (field.type === 'enum') value = `draft.${field.key}`;
    else if (field.type === 'number')
      value = `draft.${field.key}.trim() === '' ? 0 : Number(draft.${field.key}.trim())`;
    lines.push(`    ${field.key}: ${value},`);
  }
  lines.push('  };');
  if (readGated.length > 0) {
    lines.push(
      '  // 看不见的字段整个不发：服务端按「没带这个键 = 不动」处理，别拿空值把人家的数覆盖掉',
    );
    lines.push('  for (const key of hidden) delete (input as Record<string, unknown>)[key];');
    lines.push('  return input;');
  }
  lines.push('}');

  lines.push('');
  lines.push(`export function to${entity}Draft(item: ${entity}Item): ${entity}Draft {`);
  lines.push('  return {');
  for (const field of fields) {
    // 缺字段（读权限门后就是缺的）当空串处理：别让表单里出现字符串 "undefined"
    const value =
      field.type === 'enum'
        ? `item.${field.key}`
        : field.type === 'number'
          ? `String(item.${field.key} ?? '')`
          : `item.${field.key} ?? ''`;
    lines.push(`    ${field.key}: ${value},`);
  }
  lines.push('  };');
  lines.push('}');

  /* -------------------------------- CSV 导入 -------------------------------- */
  // 导出是页面拼的（列跟着屏幕走），导入必须回领域层：界面上拦得住的，文件里也得拦住，
  // 否则同一份规则要写两遍、还会越走越偏。读权限门后的字段不入列 —— 从纸上也不该能填进看不见的字段。
  // 附件同样不入列：文件里只能放一段文字，放不进文件本身；要传附件得进表单一条条选。
  const importFields = fields.filter((field) => !field.access?.read && field.type !== 'attachment');
  const importEnumFields = importFields.filter((field) => field.type === 'enum');
  const importRelationFields = importFields.filter((field) => field.type === 'relation');
  const importNameField = n.nameField;
  const importVar = `${lowerFirst(entity)}Import`;

  lines.push('');
  lines.push('/** 可导入的列：表单能填的字段都能从文件进来，顺序就是模板里的列序 */');
  lines.push(
    `export const ${ENTITY}_IMPORT_COLUMNS: readonly string[] = [${importFields.map((field) => q(field.key)).join(', ')}];`,
  );
  lines.push('');
  lines.push('/** 一次最多收这么多行：再多该走后台任务，同步导入只会让人干等 */');
  lines.push(`export const ${ENTITY}_IMPORT_LIMIT = 500;`);
  lines.push('');
  lines.push(
    '/** 一行的问题：行号从 2 起（第 1 行是表头），field 是字段 key，message 可以直接展示 */',
  );
  lines.push(`export interface ${entity}CsvIssue {`);
  lines.push('  line: number;');
  lines.push('  field: string;');
  lines.push('  message: string;');
  lines.push('}');
  lines.push('');
  lines.push('/** 一批要导入的行：line 是文件里的行号，回错误时带着它，用户才知道去改第几行 */');
  lines.push(`export type ${entity}ImportRow = { line: number; input: ${entity}Input };`);
  lines.push('');
  lines.push('/** 导入回执：收下的按输入顺序给，被拒的带行号与原因 */');
  lines.push(`export interface ${entity}ImportReceipt {`);
  lines.push(`  created: ${entity}Item[];`);
  lines.push(`  errors: ${entity}CsvIssue[];`);
  lines.push('}');
  lines.push('');
  lines.push('/** 解析结果：能用的草稿按文件顺序排，问题按行号排，ignored 是表头里没认出来的列 */');
  lines.push(`export interface ${entity}CsvParseResult {`);
  lines.push(`  rows: { line: number; draft: ${entity}Draft }[];`);
  lines.push(`  issues: ${entity}CsvIssue[];`);
  lines.push('  ignored: string[];');
  lines.push('}');
  lines.push('');
  lines.push('/** 解析选项：t 决定表头与句子用哪种语言；关系列给了候选表才能把名字换回编号 */');
  lines.push(`export interface ${entity}CsvParseOptions {`);
  lines.push('  t?: Translate;');
  lines.push('  /** 已有记录的显示名：判重名用，传进来才能在第一行就拦住，而不是等服务端 422 */');
  lines.push('  existingNames?: readonly string[];');
  lines.push('  /** 关系列的候选：编号直接认，名字按这张表反查；没给的列只认编号 */');
  lines.push('  relations?: Partial<Record<string, readonly { value: string; label: string }[]>>;');
  lines.push('  limit?: number;');
  lines.push('}');
  lines.push('');
  lines.push(
    '/** 表头 → 字段：认字段名、当前语言的列名、spec 里的中文列名三种写法，中英文件都能读 */',
  );
  lines.push(
    `/*** 列名里常带单位或注释（「预计工时（小时）」），人手写表头时基本会省掉——去掉括号那段也算一个别名 */`,
  );
  const aliasOf = (label) => {
    const bare = label.replace(/[（(][^）)]*[）)]/g, '').trim();
    return bare !== '' && bare !== label ? bare : '';
  };
  lines.push(
    `const ${ENTITY}_IMPORT_ALIASES: readonly { key: string; names: readonly string[] }[] = [`,
  );
  for (const field of importFields) {
    const bare = aliasOf(field.label);
    const names = [q(field.key), q(field.label), ...(bare ? [q(bare)] : [])].join(', ');
    lines.push(`  { key: ${q(field.key)}, names: [${names}] },`);
  }
  lines.push('];');
  lines.push('');
  lines.push('/** 枚举列的可选值：导入时中文标签与取值本身都认，导出的文件能原样转回来 */');
  lines.push(
    `const ${ENTITY}_IMPORT_ENUMS: Record<string, readonly { value: string; label: string }[]> = {`,
  );
  for (const field of importEnumFields) {
    lines.push(`  ${field.key}: ${enumConstName(n, field)},`);
  }
  lines.push('};');
  lines.push('');
  lines.push('/** 表头 → 字段 key；认不出返回空串（那一列跳过，列名记进 ignored 给一句提示） */');
  lines.push(`function ${importVar}KeyOf(header: string, t?: Translate): string {`);
  lines.push('  const text = header.trim();');
  lines.push("  if (text === '') return '';");
  lines.push(`  for (const entry of ${ENTITY}_IMPORT_ALIASES) {`);
  lines.push('    if (entry.key === text || entry.names.includes(text)) return entry.key;');
  lines.push(
    `    if (t && t(${q(`${n.fileBase}.field.`)} + entry.key) === text) return entry.key;`,
  );
  lines.push('  }');
  lines.push("  return '';");
  lines.push('}');
  lines.push('');
  lines.push(
    '/** 枚举格：标签、取值、当前语言的标签都认；null 与空串不同——一个要报错，一个是不填 */',
  );
  lines.push(
    `function ${importVar}EnumOf(field: string, raw: string, t?: Translate): string | null {`,
  );
  lines.push('  const text = raw.trim();');
  lines.push("  if (text === '') return '';");
  lines.push(`  for (const option of ${ENTITY}_IMPORT_ENUMS[field] ?? []) {`);
  lines.push('    if (option.value === text || option.label === text) return option.value;');
  lines.push(
    `    if (t && t(${q(`${n.fileBase}.enum.`)} + field + '.' + option.value) === text) return option.value;`,
  );
  lines.push('  }');
  lines.push('  return null;');
  lines.push('}');
  lines.push('');
  // 没有关联列的实体（比如客户）不生成这段：生成了也没人调用，门禁会报未使用
  if (importRelationFields.length > 0) {
    lines.push(
      '/** 关系格：编号直接认，名字按候选表反查；多选用逗号 / 顿号分开，任何一项换不出来就整格算错 */',
    );
    lines.push(
      `function ${importVar}Relation(raw: string, options: readonly { value: string; label: string }[]): string | null {`,
    );
    lines.push('  const parts = raw');
    lines.push('    .split(/[,，、]/)');
    lines.push('    .map((item) => item.trim())');
    lines.push("    .filter((item) => item !== '');");
    lines.push("  if (parts.length === 0) return '';");
    lines.push('  const picked: string[] = [];');
    lines.push('  for (const part of parts) {');
    lines.push(
      '    const hit = options.find((option) => option.value === part || option.label === part);',
    );
    lines.push('    if (hit) {');
    lines.push('      if (!picked.includes(hit.value)) picked.push(hit.value);');
    lines.push('      continue;');
    lines.push('    }');
    lines.push('    // 候选表里没有：看着像编号就先收下（服务端还会再校验一次），否则这一格算错');
    lines.push('    const looksLikeId = /^[A-Z]{1,4}-[0-9]+$/.test(part);');
    lines.push('    if (looksLikeId) {');
    lines.push('      if (!picked.includes(part)) picked.push(part);');
    lines.push('      continue;');
    lines.push('    }');
    lines.push('    return null;');
    lines.push('  }');
    lines.push("  return picked.join(',');");
    lines.push('}');
    lines.push('');
  }
  lines.push('/** 模板的列名：当前语言一行，与识别表头同一套写法 */');
  lines.push(`export function ${importVar}Headers(t?: Translate): string[] {`);
  lines.push(`  return ${ENTITY}_IMPORT_COLUMNS.map((key) => {`);
  lines.push(`    const found = ${ENTITY}_IMPORT_ALIASES.find((entry) => entry.key === key);`);
  lines.push('    if (t) {');
  lines.push(`      const label = t(${q(`${n.fileBase}.field.`)} + key);`);
  lines.push('      if (label !== key) return label;');
  lines.push('    }');
  lines.push('    return found ? found.names[1] : key;');
  lines.push('  });');
  lines.push('}');
  lines.push('');
  lines.push('/** 模板正文：表头 + 一行示例；示例按字段类型给最朴素的值，导入前改掉或删掉 */');
  lines.push(`export function ${importVar}Template(t?: Translate): string {`);
  lines.push('  const sample = ' + ENTITY + '_IMPORT_COLUMNS.map((key) => {');
  for (const field of importFields) {
    const sampleValue =
      field.type === 'enum'
        ? q(field.options[0].value)
        : field.type === 'number'
          ? q('1')
          : field.type === 'date'
            ? q('2026-12-31')
            : field.type === 'relation'
              ? q('')
              : q('示例');
    lines.push(`    if (key === ${q(field.key)}) return ${sampleValue};`);
  }
  lines.push("  return '';");
  lines.push('  });');
  lines.push(`  return toCsv([${importVar}Headers(t), sample]);`);
  lines.push('}');
  lines.push('');
  lines.push('/**');
  lines.push(' * 解析一份 CSV：表头认列，逐行拼草稿、跑与弹层同一套校验。');
  lines.push(' * 有问题的行不进 rows —— 界面上「能导入的 N 行」与「有问题的 M 行」是两份清单，');
  lines.push(
    ' * 不是让人自己猜哪几行能过。批内重名也在这一层拦：前一行占了名字，后一行现在就该报。',
  );
  lines.push(' */');
  lines.push(
    `export function parse${entity}Csv(text: string, options: ${entity}CsvParseOptions = {}): ${entity}CsvParseResult {`,
  );
  lines.push(
    `  const { t, existingNames = [], ${importRelationFields.length > 0 ? 'relations = {}, ' : ''}limit = ${ENTITY}_IMPORT_LIMIT } = options;`,
  );
  lines.push('  const table = parseCsv(text);');
  lines.push(`  const issues: ${entity}CsvIssue[] = [];`);
  lines.push('  const ignored: string[] = [];');
  lines.push(`  const rows: { line: number; draft: ${entity}Draft }[] = [];`);
  lines.push('  if (table.length === 0) return { rows, issues, ignored };');
  lines.push(`  const header = table[0].map((cell) => ${importVar}KeyOf(cell, t));`);
  lines.push(
    '  // 一格都没认出来：不是按我们的列名做的表。说清要哪些列，别让下面每一行都报一遍必填',
  );
  lines.push("  if (header.every((key) => key === '')) {");
  lines.push('    issues.push({');
  lines.push('      line: 1,');
  lines.push("      field: '',");
  lines.push('      message: t');
  lines.push(
    `        ? t(${q(`${n.fileBase}.ui.importNoHeader`)}, { columns: ${importVar}Headers(t).join(t(${q(`${n.fileBase}.ui.listSeparator`)})) })`,
  );
  lines.push(`        : '第一行得是表头，需要的列：' + ${importVar}Headers().join('、'),`);
  lines.push('    });');
  lines.push('    return { rows, issues, ignored };');
  lines.push('  }');
  lines.push('  table[0].forEach((cell, index) => {');
  lines.push('    const name = cell.trim();');
  lines.push(
    "    if (name !== '' && header[index] === '' && !ignored.includes(name)) ignored.push(name);",
  );
  lines.push('  });');
  lines.push('  const names = new Set(existingNames.map((item) => item.trim()));');
  lines.push('  for (let index = 1; index < table.length; index += 1) {');
  lines.push('    const line = index + 1;');
  lines.push('    if (rows.length >= limit) {');
  lines.push('      issues.push({');
  lines.push('        line,');
  lines.push("        field: '',");
  lines.push(
    `        message: t ? t(${q(`${n.fileBase}.ui.importLimit`)}, { limit }) : '一次最多 ' + limit + ' 行，后面的没读',`,
  );
  lines.push('      });');
  lines.push('      break;');
  lines.push('    }');
  lines.push(`    const draft = createEmpty${entity}Draft();`);
  lines.push('    const cells = table[index];');
  lines.push(`    const rowIssues: ${entity}CsvIssue[] = [];`);
  lines.push('    for (let column = 0; column < header.length; column += 1) {');
  lines.push('      const key = header[column];');
  lines.push("      const raw = (cells[column] ?? '').trim();");
  lines.push("      if (key === '' || raw === '') continue;");
  for (const field of importFields) {
    lines.push(`      if (key === ${q(field.key)}) {`);
    if (field.type === 'enum') {
      lines.push(`        const value = ${importVar}EnumOf(${q(field.key)}, raw, t);`);
      lines.push('        if (value === null) {');
      lines.push('          rowIssues.push({');
      lines.push('            line,');
      lines.push('            field: key,');
      lines.push(
        `            message: t\n              ? t(${q(`${n.fileBase}.ui.importBadEnum`)}, { value: raw, field: t(${q(`${n.fileBase}.field.${field.key}`)}) })\n              : raw + ' 不是「' + ${q(field.label)} + '」的取值',`,
      );
      lines.push('          });');
      lines.push(`        } else draft.${field.key} = value as ${enumTypeName(n, field)};`);
    } else if (field.type === 'relation') {
      lines.push(`        const value = ${importVar}Relation(raw, relations.${field.key} ?? []);`);
      lines.push('        if (value === null) {');
      lines.push('          rowIssues.push({');
      lines.push('            line,');
      lines.push('            field: key,');
      lines.push(
        `            message: t\n              ? t(${q(`${n.fileBase}.ui.importBadRelation`)}, { value: raw, field: t(${q(`${n.fileBase}.field.${field.key}`)}) })\n              : raw + ' 找不到对应的「' + ${q(field.label)} + '」',`,
      );
      lines.push('          });');
      lines.push(`        } else draft.${field.key} = value;`);
    } else {
      lines.push(`        draft.${field.key} = raw;`);
    }
    lines.push('        continue;');
    lines.push('      }');
  }
  lines.push('    }');
  lines.push(
    '    // 格子里已经有错（枚举写错、客户找不到）就不跑整行校验：必填的报错会盖掉更要紧的那一句',
  );
  lines.push('    if (rowIssues.length > 0) {');
  lines.push('      issues.push(...rowIssues);');
  lines.push('      continue;');
  lines.push('    }');
  // validate 的形参位置随实体而变：related 只有跨实体规则才占位，hidden 只有读权限门才有。
  // 少传一个就会把 t 顶到 hidden 的位置上，所以按实体实际有的那几位拼
  const validateExtraArgs =
    (n.ruleRelations?.length ? ', {}' : '') +
    (readGated.length > 0 ? `, [${readGated.map((field) => q(field.key)).join(', ')}]` : '') +
    ', t';
  lines.push(
    '    const errors = ' + `validate${entity}Draft(draft, [...names]${validateExtraArgs});`,
  );
  lines.push('    const fieldIssues = Object.entries(errors).map(([field, message]) => ({');
  lines.push('      line,');
  lines.push('      field,');
  lines.push('      message: String(message),');
  lines.push('    }));');
  lines.push('    if (fieldIssues.length > 0) {');
  lines.push('      issues.push(...fieldIssues);');
  lines.push('      continue;');
  lines.push('    }');
  lines.push(`    names.add(draft.${importNameField}.trim());`);
  lines.push('    rows.push({ line, draft });');
  lines.push('  }');
  lines.push('  return { rows, issues, ignored };');
  lines.push('}');

  return lines.join('\n');
}

/* ---------------------------------- 数据源 --------------------------------- */

function apiSource(n) {
  const { entity, fields } = n;
  const ENTITY = n.entity.toUpperCase();
  const {
    enumFields,
    textLikeFields,
    numberFields,
    dateFields,
    relationFields,
    rangeFields,
    hiddenFilterFields,
    overdueFields,
    attachmentFields,
  } = n.groups;
  const textAndDateFields = [...textLikeFields, ...dateFields, ...relationFields];
  const statusValues = fields
    .find((field) => field.key === n.statusField)
    .options.map((option) => option.value);
  const domainImports = [
    `${ENTITY}_ALL`,
    `${ENTITY}_CATALOG`,
    ...enumFields.map((field) => enumConstName(n, field)),
    `type ${entity}Input`,
    `type ${entity}Item`,
    `type ${entity}BatchPatch`,
    `type ${entity}Patch`,
    `type ${entity}Page`,
    `type ${entity}Query`,
    `type ${entity}ExportQuery`,
    `type ${entity}CsvColumn`,
    `type ${entity}ExportJobHooks`,
    `type ${entity}ImportRow`,
    `type ${entity}ImportReceipt`,
    ...(n.activity ? [`type ${entity}Activity`] : []),
  ];
  // 导入：与服务端同一条约定 —— 一次交一批，回执里说清「收下哪些、哪几行被拒、为什么」。
  // 部分成功是刻意的：一份 200 行的表里第 37 行重名，不该让另外 199 行白填。
  const importBlock = `
/**
 * 批量导入：POST /<path>/import + { rows }，一次交一批。
 * 服务端逐行校验唯一键与字段级权限：能收的收下、拒掉的连同行号回来。
 * 回包里 created 缺失或不是一个数组时当「一条都没收」，但错误照常读 —— 别让人以为成功。
 */
export async function import${entity}s(rows: ${entity}ImportRow[]): Promise<${entity}ImportReceipt> {
  const payload = await api.post<unknown>(\`\${${ENTITY}_API_PATH}/import\`, { rows });
  const record = (payload ?? {}) as { created?: unknown; errors?: unknown };
  const created = readRows(record.created).map(to${entity}Item);
  const errors = Array.isArray(record.errors)
    ? record.errors.map((item) => {
        const row = (item ?? {}) as Record<string, unknown>;
        return {
          line: Number.isFinite(Number(row.line)) ? Number(row.line) : 0,
          field: asText(row.field),
          message: asText(row.message),
        };
      })
    : [];
  return { created, errors };
}
`;

  return `// 数据源：配了后端地址才会被 store 用上（见 ${n.fileBase}-store.ts），没配就是纯样例演示
import { api, HttpError, hasApiBackend, readRows, readTotal, type QueryParams } from '@tdesignui/shared';
import { ${domainImports.join(', ')} } from './${n.fileBase}.gen';

/** 后端路径：按自己的接口改这一行，页面不用动 */
export const ${ENTITY}_API_PATH = ${q(n.apiPath)};

function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  return value === null || value === undefined ? '' : String(value);
}

/** 后端可能把数字给成字符串（表单提交、DECIMAL 序列化都常见），这里统一兜成 number */
function asNumber(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function asEnum<T extends string>(
  value: unknown,
  options: readonly { value: T }[],
  fallback: T,
): T {
  return options.some((option) => option.value === value) ? (value as T) : fallback;
}
${
  attachmentFields.length > 0
    ? `
/** 附件在库里是一段 JSON 串；后端直接给数组也认，统一兜成串，别让页面拿到 [object Object] */
function asAttachments(value: unknown): string {
  if (typeof value === 'string') return value;
  return Array.isArray(value) ? JSON.stringify(value) : '[]';
}
`
    : ''
}

/** 后端字段名 / 类型对不上时按默认值兜住，别让页面拿到 undefined */
export function to${entity}Item(raw: unknown): ${entity}Item {
  const record = (raw ?? {}) as Record<string, unknown>;
  return {
    id: asText(record.id),
${textAndDateFields.map((field) => `    ${field.key}: asText(record.${field.key}),`).join('\n')}
${attachmentFields.map((field) => `    ${field.key}: asAttachments(record.${field.key}),`).join('\n')}
${numberFields.map((field) => `    ${field.key}: asNumber(record.${field.key}),`).join('\n')}
${enumFields
  .map(
    (field) =>
      `    ${field.key}: asEnum(record.${field.key}, ${enumConstName(n, field)}, ${q(field.options[0].value)}),`,
  )
  .join('\n')}
    updatedAt: asText(record.updatedAt),
  };
}

/** 列表筛选 → 查询串：「全部」是界面占位词，不属于后端语义，发请求时直接省掉 */
function to${entity}Query(query: ${entity}Query): QueryParams {
  const params: QueryParams = { page: query.page, pageSize: query.pageSize, keyword: query.keyword };
${enumFields
  .map((field) =>
    field.filterMultiple
      ? `  if (query.${field.key}.length > 0) params.${field.key} = query.${field.key}.join(',');`
      : `  if (query.${field.key} !== ${ENTITY}_ALL) params.${field.key} = query.${field.key};`,
  )
  .join('\n')}
${rangeFields
  .map(
    (field) =>
      `  // 区间：空串等于不限，只把有值的那一头发出去（后端按 <key>From / <key>To 认）\n  if (query.${field.key}From) params.${field.key}From = query.${field.key}From;\n  if (query.${field.key}To) params.${field.key}To = query.${field.key}To;`,
  )
  .join('\n')}
${hiddenFilterFields.map((field) => `  if (query.${field.key}) params.${field.key} = query.${field.key};`).join('\n')}
${overdueFields.length > 0 ? `  // 逾期：后端按同一口径算（早于今天且没做完），只发 overdue=1 这一种\n  if (query.overdue) params.overdue = query.overdue;` : ''}
  // 排序交给后端：本地模式在分页前排，远端模式必须由服务端按同一规则排好再切页
  // 多列排序用一个参数：sorts=hours:desc,title:asc（与 URL 同一套写法）
  if (query.sorts) params.sorts = query.sorts;
  return params;
}

/**
 * 拉一页：query 原样进查询串，回包用 readRows / readTotal 容错。
 * 后端额外给 summary（各状态计数）就用它，这样服务端分页时顶部统计才是全量口径。
 */
export async function fetch${entity}s(query?: ${entity}Query): Promise<${entity}Page> {
  const payload = await api.get<unknown>(
    ${ENTITY}_API_PATH,
    query ? { query: to${entity}Query(query) } : undefined,
  );
  const rows = readRows(payload).map(to${entity}Item);
  return {
    rows,
    total: readTotal(payload, rows.length),
    summary: read${entity}Summary(payload),
    // 后端没回 totals 时给 undefined：页面据此不出合计行，而不是显示一列 0
    totals: read${entity}Totals(payload),
  };
}

/**
 * 服务端导出：同一套筛选与排序，但不分页——一次拿回全部命中行。
 * 列定义仍留在页面，表头与屏幕一致；后端没有 /export 时 store 会退回分页拉全。
 */
export async function export${entity}s(query: ${entity}ExportQuery): Promise<${entity}Item[]> {
  const params = to${entity}Query({ ...query, page: 1, pageSize: 1 });
  delete params.page;
  delete params.pageSize;
  const payload = await api.get<unknown>(\`\${${ENTITY}_API_PATH}/export\`, { query: params });
  return readRows(payload).map(to${entity}Item);
}

/**
 * 服务端出 CSV：列与顺序跟着页面走（\`key:中文表头\` 逗号串，两段各自 URL 编码），筛选与排序照旧。
 * 同步出口嫌数据太大（413）时自动转后台任务：轮询到完成再取文件，页面拿到的仍是同一份文本。
 * 返回文件正文（不含 BOM，由下载那一层加）；后端还是回 JSON / 任务超时 / 人按了取消都返回 null，页面自己拼。
 */
export async function export${entity}sCsv(
  query: ${entity}ExportQuery,
  columns: readonly ${entity}CsvColumn[],
  ids: readonly string[] = [],
  hooks: ${entity}ExportJobHooks = {},
): Promise<string | null> {
  const params: QueryParams = { ...to${entity}Query({ ...query, page: 1, pageSize: 1 }) };
  delete params.page;
  delete params.pageSize;
  if (columns.length > 0) {
    // 表头是用户看得见的字，可能带逗号、冒号：每一格各自编码，分隔符才不会被当成内容
    params.columns = columns
      .map((column) => \`\${encodeURIComponent(column.key)}:\${encodeURIComponent(column.label)}\`)
      .join(',');
  }
  // 只导勾选的那几条：id 也交给后端筛，页面不用先把全量拉下来
  if (ids.length > 0) params.ids = ids.join(',');
  let payload: unknown;
  try {
    payload = await api.get<unknown>(\`\${${ENTITY}_API_PATH}/export\`, {
      query: params,
      headers: { Accept: 'text/csv' },
    });
  } catch (cause) {
    // 413 是「这份文件太大，同步出不来」，不是失败：换成任务再等一次
    if (cause instanceof HttpError && cause.status === 413) {
      return export${entity}sCsvJob(params, hooks);
    }
    throw cause;
  }
  return typeof payload === 'string' ? payload : null;
}

/** 后台导出的轮询节奏：400ms 一问，最多等 15 秒；超时就当服务端没出文件，页面退回本地拼 */
const ${ENTITY}_EXPORT_JOB_POLL_MS = 400;
const ${ENTITY}_EXPORT_JOB_WAIT_MS = 15000;

function waitExportJobTick(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 后台任务协议：\`POST /<集合>/export-jobs\` 建任务（查询串与同步出口同一套）→
 * \`GET /export-jobs/<id>\` 轮 status（顺带回总行数与已处理行数）→ \`GET /export-jobs/<id>/file\` 取文本。
 * 页面按了取消就走 \`DELETE /export-jobs/<id>\`，不等文件了；取消失败只当任务还在后台跑完，不报错。
 */
async function export${entity}sCsvJob(
  params: QueryParams,
  hooks: ${entity}ExportJobHooks,
): Promise<string | null> {
  const created = await api.post<unknown>(\`\${${ENTITY}_API_PATH}/export-jobs\`, undefined, {
    query: params,
  });
  const id = String((created as { id?: unknown } | null)?.id ?? '');
  if (!id) return null;
  const jobPath = \`/export-jobs/\${encodeURIComponent(id)}\`;
  const deadline = Date.now() + ${ENTITY}_EXPORT_JOB_WAIT_MS;
  while (Date.now() < deadline) {
    await waitExportJobTick(${ENTITY}_EXPORT_JOB_POLL_MS);
    // 先看人是不是按了取消：这一轮就不再问状态，也不去取文件
    if (hooks.shouldCancel?.()) {
      await cancelExportJob(jobPath);
      return null;
    }
    const job = await api.get<unknown>(jobPath);
    const status = String((job as { status?: unknown } | null)?.status ?? '');
    if (status === 'failed' || status === 'cancelled') return null;
    readExportJobProgress(job, hooks);
    if (status !== 'done') continue;
    const file = await api.get<unknown>(\`\${jobPath}/file\`, {
      headers: { Accept: 'text/csv' },
    });
    return typeof file === 'string' ? file : null;
  }
  return null;
}

/** 进度只是给人看的：服务端没给或者给得不整（老版本后端）就当这一步没有，不影响取文件 */
function readExportJobProgress(job: unknown, hooks: ${entity}ExportJobHooks): void {
  if (!hooks.onProgress) return;
  const record = job as { processed?: unknown; total?: unknown } | null;
  const processed = Number(record?.processed);
  const total = Number(record?.total);
  if (!Number.isFinite(processed) || !Number.isFinite(total) || total <= 0) return;
  hooks.onProgress({ processed: Math.max(0, Math.min(processed, total)), total });
}

/** 取消是尽力而为：服务端不认这个动词或者任务已经清掉，页面也不该因此多出一行报错 */
async function cancelExportJob(jobPath: string): Promise<void> {
  try {
    await api.del<unknown>(jobPath);
  } catch {
    // 失败等同「任务还在后台跑完」，页面上已经不再等它了
  }
}

function read${entity}Summary(payload: unknown): ${entity}Page['summary'] {  const raw = (payload as { summary?: unknown } | null)?.summary;
  if (!raw || typeof raw !== 'object') return undefined;
  const record = raw as Record<string, unknown>;
  const pick = (key: string): number => {
    const value = Number(record[key]);
    return Number.isFinite(value) ? value : 0;
  };
  return { ${statusValues.map((value) => `${q(value)}: pick(${q(value)})`).join(', ')} };
}

/** 列合计：后端回的是「键 → 数字」的表；一个能用的都没读到就当它没给（页面不出合计行） */
function read${entity}Totals(payload: unknown): ${entity}Page['totals'] {
  const raw = (payload as { totals?: unknown } | null)?.totals;
  if (!raw || typeof raw !== 'object') return undefined;
  const record = raw as Record<string, unknown>;
  const totals: Record<string, number | null> = {};
  let seen = 0;
  for (const [key, value] of Object.entries(record)) {
    if (value === null) {
      totals[key] = null;
      seen += 1;
      continue;
    }
    const num = Number(value);
    if (!Number.isFinite(num)) continue;
    totals[key] = num;
    seen += 1;
  }
  return seen === 0 ? undefined : totals;
}

/** 新增：body 用领域包的 Input（页面已经 trim 过）；后端回 body 就用它，不回就返回 null */
export async function create${entity}(input: ${entity}Input): Promise<${entity}Item | null> {
  const payload = await api.post<unknown>(${ENTITY}_API_PATH, input);
  return payload ? to${entity}Item(payload) : null;
}

export async function update${entity}(
  id: string,
  input: ${entity}Input,
  expectedUpdatedAt?: string,
  force = false,
): Promise<${entity}Item | null> {
  // 带上打开这行时的 updatedAt：后端发现被别人改过会回 409，前端据此回滚
  // force 是「我用我的版本覆盖」：显式要求不看版本号，409 之后由人再点一次
  const payload = await api.put<unknown>(
    \`\${${ENTITY}_API_PATH}/\${encodeURIComponent(id)}\`,
    force ? { ...input, force: true } : expectedUpdatedAt ? { ...input, expectedUpdatedAt } : input,
  );
  return payload ? to${entity}Item(payload) : null;
}

export async function remove${entity}(id: string): Promise<void> {
  await api.del<unknown>(\`\${${ENTITY}_API_PATH}/\${encodeURIComponent(id)}\`);
}

/**
 * 批量删除：DELETE <path> + body { ids }，一次请求删一批。
 * 后端没实现（404）由 store 决定退回逐条，这里不兜。
 */
export async function remove${entity}s(ids: string[]): Promise<number> {
  const payload = await api.del<{ deleted?: number } | undefined>(\`\${${ENTITY}_API_PATH}\`, { ids });
  return payload?.deleted ?? ids.length;
}

/**
 * 批量改字段：PATCH <path> + body { ids, patch }，只带要改的枚举字段。
 * 与批量删除同一条约定：后端 404 时由 store 退回逐条，这里不兜。
 * 带上 expected（编号 → 客户端手上的 updatedAt）时后端逐条校验，对不上的回在 conflicts 里。
 */
/**
 * 批量改的服务端回执：一张可撤的操作单。
 * 撤回不再靠前端手里抄的旧值 —— 关掉标签页、换台电脑，只要单子还在（服务端按人存 24 小时）就能退。
 */
export type ${entity}BatchReceipt = {
  id: string;
  createdAt: string;
  changes: Array<{ key: string; value: string }>;
  rows: Array<{ id: string; updatedAt: string; before: Record<string, string> }>;
};

/** 服务端回的操作单只信结构、不信内容：字段不对就整张不认，退回本地抄旧值的老路 */
function to${entity}BatchReceipt(value: unknown): ${entity}BatchReceipt | null {
  if (!value || typeof value !== 'object') return null;
  const one = value as Record<string, unknown>;
  if (typeof one.id !== 'string' || !Array.isArray(one.changes) || !Array.isArray(one.rows)) {
    return null;
  }
  const changes = one.changes.flatMap((item) => {
    const change = item as Record<string, unknown> | null;
    return typeof change?.key === 'string' && typeof change?.value === 'string'
      ? [{ key: change.key, value: change.value }]
      : [];
  });
  if (changes.length === 0) return null;
  const rows = one.rows.flatMap((item) => {
    const row = item as Record<string, unknown> | null;
    if (typeof row?.id !== 'string' || !row.before || typeof row.before !== 'object') return [];
    return [
      {
        id: row.id,
        updatedAt: String(row.updatedAt ?? ''),
        before: row.before as Record<string, string>,
      },
    ];
  });
  if (rows.length === 0) return null;
  return { id: one.id, createdAt: String(one.createdAt ?? ''), changes, rows };
}

export type ${entity}BatchResult = {
  updated: number;
  missing: number;
  conflicts: Array<{ id: string; updatedAt: string }>;
  /** 有它就优先用服务端的操作单撤回；老后端不回这个字段，退回本地抄旧值 */
  batch?: ${entity}BatchReceipt;
};

/**
 * 最近一次批量改拿回来的操作单。
 * 放在模块里而不是 store 状态里：页面改完马上取一次，取完就清 ——
 * 它不是要长期订阅的数据，混进 snapshot 只会让所有列表页多渲染一次。
 */
let lastBatchReceipt: ${entity}BatchReceipt | null = null;

/** 取走刚那张操作单（取一次就清）：没有就返回 null，页面退回本地抄旧值的老路 */
export function take${entity}Batch(): ${entity}BatchReceipt | null {
  const one = lastBatchReceipt;
  lastBatchReceipt = null;
  return one;
}

export async function patch${entity}s(
  ids: string[],
  patch: ${entity}BatchPatch,
  expected?: Record<string, string>,
): Promise<${entity}BatchResult> {
  const payload = await api.patch<Partial<${entity}BatchResult> | undefined>(
    \`\${${ENTITY}_API_PATH}\`,
    expected ? { ids, patch, expected, receipt: true } : { ids, patch, receipt: true },
  );
  const batch = to${entity}BatchReceipt(payload?.batch);
  lastBatchReceipt = batch;
  return {
    updated: payload?.updated ?? ids.length,
    missing: payload?.missing ?? 0,
    conflicts: payload?.conflicts ?? [],
    ...(batch ? { batch } : {}),
  };
}

/**
 * 最近一张还能撤的操作单：本地 sessionStorage 里没有回执时（换了设备、关过标签页）从这里找回。
 * 没有后端、或后端没实现（404）都返回 null —— 撤回入口就不出现，不拿一个会失败的按钮吊人。
 */
export async function latest${entity}Batch(): Promise<${entity}BatchReceipt | null> {
  if (!hasApiBackend()) return null;
  try {
    const payload = await api.get<{ batch?: unknown }>(\`\${${ENTITY}_API_PATH}/batches/latest\`);
    return to${entity}BatchReceipt(payload?.batch);
  } catch {
    return null;
  }
}

/** 撤一张操作单：服务端逐行比对「还等于当时改成的值」才退回，别人动过的跳过 */
export async function undo${entity}Batch(
  batchId: string,
): Promise<{ reverted: number; skipped: number }> {
  const payload = await api.post<{ reverted?: number; skipped?: number } | undefined>(
    \`\${${ENTITY}_API_PATH}/batches/\${encodeURIComponent(batchId)}/undo\`,
    {},
  );
  return { reverted: payload?.reverted ?? 0, skipped: payload?.skipped ?? 0 };
}

/**
 * 一张操作单的概览：历史抽屉里的一行。
 * 与回执的区别是它不带 before / after 的全量值 —— 抽屉只回答
 * 「哪一批、改了几条、把哪几列改成了什么、还能不能退」。
 */
export type ${entity}BatchSummary = {
  id: string;
  createdAt: string;
  count: number;
  changes: Array<{ key: string; value: string }>;
  rowIds: string[];
  reverted: boolean;
  expired: boolean;
};

/** 服务端回的单子概览只信结构：id 不对就整张不认，缺的字段给安全默认值 */
function to${entity}BatchSummary(value: unknown): ${entity}BatchSummary | null {
  if (!value || typeof value !== 'object') return null;
  const one = value as Record<string, unknown>;
  if (typeof one.id !== 'string' || one.id === '') return null;
  const changes = Array.isArray(one.changes)
    ? one.changes.flatMap((item) => {
        const change = item as Record<string, unknown> | null;
        return typeof change?.key === 'string' && typeof change?.value === 'string'
          ? [{ key: change.key, value: change.value }]
          : [];
      })
    : [];
  const rowIds = Array.isArray(one.rowIds)
    ? one.rowIds.flatMap((id) => (typeof id === 'string' ? [id] : []))
    : [];
  const count = Number(one.count);
  return {
    id: one.id,
    createdAt: String(one.createdAt ?? ''),
    count: Number.isFinite(count) ? count : rowIds.length,
    changes,
    rowIds,
    reverted: one.reverted === true,
    expired: one.expired === true,
  };
}

/**
 * 操作单历史：自己名下最近几批（含已撤回、已过期），最近的在前。
 * 没有后端、或后端没实现（404）都给空表 —— 抽屉照样打得开，写一句「还没有批量改过」就够，
 * 不拿一个注定空的列表唬人。
 */
export async function fetch${entity}Batches(): Promise<${entity}BatchSummary[]> {
  if (!hasApiBackend()) return [];
  try {
    const payload = await api.get<unknown>(\`\${${ENTITY}_API_PATH}/batches\`);
    return readRows(payload)
      .map(to${entity}BatchSummary)
      .filter((one): one is ${entity}BatchSummary => one !== null);
  } catch {
    return [];
  }
}

/** 逐条改一条：批量接口不存在时 store 用它退回，详情页撤回一条流水也走这里；带版本号时后端照样会拦 */
export async function patch${entity}(
  id: string,
  patch: ${entity}Patch,
  expectedUpdatedAt?: string,
): Promise<unknown> {
  return api.patch<unknown>(
    \`\${${ENTITY}_API_PATH}/\${encodeURIComponent(id)}\`,
    expectedUpdatedAt ? { ...patch, expectedUpdatedAt } : patch,
  );
}

/**
 * 按编号取一条：详情页用。
 * 没配后端就从样例里找，配了就 GET /<path>/:id；404 当成「不存在」而不是错误。
 */
export async function get${entity}(id: string): Promise<${entity}Item | null> {
  if (!hasApiBackend()) return ${ENTITY}_CATALOG.find((item) => item.id === id) ?? null;
  try {
    const payload = await api.get<unknown>(\`\${${ENTITY}_API_PATH}/\${encodeURIComponent(id)}\`);
    return payload ? to${entity}Item(payload) : null;
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}
${
  n.activity
    ? `
/**
 * 处理记录：GET /<path>/:id/activity，回包按时间倒序（最近一条在最上）。
 * 没配后端就没有历史可查 —— 诚实回空数组，界面上显示空态，别编几条出来看着热闹。
 */
export async function fetch${entity}Activity(id: string): Promise<${entity}Activity[]> {
  if (!hasApiBackend()) return [];
  const payload = await api.get<unknown>(\`\${${ENTITY}_API_PATH}/\${encodeURIComponent(id)}/activity\`);
  const rows = readRows(payload) as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    id: asText(row.id),
    at: asText(row.at),
    actor: asText(row.actor),
    field: asText(row.field),
    from: asText(row.from),
    to: asText(row.to),
  }));
}
`
    : ''
}${importBlock}`;
}

function storeSource(n) {
  const ENTITY = n.entity.toUpperCase();
  return `// 列表单例：有后端就走接口，没后端就走样例 —— 页面只订阅这一份状态
import { hasApiBackend } from '@tdesignui/shared';
import {
  ${ENTITY}_CATALOG,
  ${ENTITY}_PAGE_SIZE,
  create${n.entity}ListStore,
  type ${n.entity}Writer,
} from './${n.fileBase}.gen';
import {
  create${n.entity},
  export${n.entity}s,
  export${n.entity}sCsv,
  fetch${n.entity}s,
  import${n.entity}s,
  patch${n.entity},
  patch${n.entity}s,
  remove${n.entity},
  remove${n.entity}s,
  update${n.entity},
} from './${n.fileBase}-api.gen';

// 有后端就把筛选/分页交给接口；没后端留在本地全量筛（演示不用起服务）
// source 在模块求值时确定，所以 src/api.ts 必须是 main 的第一个 import（README「接真后端」）
const source = hasApiBackend() ? fetch${n.entity}s : undefined;

// 写操作每次调用重新判断：退出登录后不用重建 store 也能回到本地演示
const writer: ${n.entity}Writer = {
  create: (input) => (hasApiBackend() ? create${n.entity}(input) : Promise.resolve(null)),
  update: (id, input, expectedUpdatedAt, force) =>
    hasApiBackend()
      ? update${n.entity}(id, input, expectedUpdatedAt, force)
      : Promise.resolve(null),
  remove: (id) => (hasApiBackend() ? remove${n.entity}(id) : Promise.resolve()),
  removeMany: (ids) => (hasApiBackend() ? remove${n.entity}s(ids) : Promise.resolve()),
  patchMany: (ids, patch, expected) =>
    hasApiBackend() ? patch${n.entity}s(ids, patch, expected) : Promise.resolve(),
  patchOne: (id, patch, expectedUpdatedAt) =>
    hasApiBackend() ? patch${n.entity}(id, patch, expectedUpdatedAt) : Promise.resolve(),
  // 导入一批：没后端时不发请求，store 自己在内存里落地（演示也能走完整个流程）
  importMany: (rows) =>
    hasApiBackend() ? import${n.entity}s(rows) : Promise.resolve({ created: [], errors: [] }),
};

export const ${n.storeName} = create${n.entity}ListStore(
  ${ENTITY}_CATALOG,
  ${ENTITY}_PAGE_SIZE,
  source,
  writer,
  // 导出走服务端：不分页、不收前端上限，筛选与排序都由后端算
  hasApiBackend() ? export${n.entity}s : undefined,
  // CSV 也交给服务端出：列与顺序一起发过去，页面只管下载
  hasApiBackend() ? export${n.entity}sCsv : undefined,
);
`;
}

/* --------------------------------- 领域单测 -------------------------------- */
/**
 * 读权限门后的字段：一组用例守住三条口径——判定命中、校验跳过、保存不发。
 * 只给声明了 access.read 的实体生成。
 */
function invisibleFieldTestBlock(n, readGated) {
  const { entity } = n;
  const CATALOG = `${n.entity.toUpperCase()}_CATALOG`;
  const keys = readGated.map((field) => q(field.key)).join(', ');
  const first = readGated[0];
  const firstValue =
    first.type === 'number' ? `String(${CATALOG}[0].${first.key})` : `${CATALOG}[0].${first.key}`;
  const requiredKey = (readGated.find((field) => field.required) ?? first).key;
  // related 只有跨实体规则才占位，这里按签名把 hidden 放到最后一个参数
  const withHidden = n.ruleRelations?.length ? `[], {}, hidden` : `[], hidden`;
  // 空草稿：跨实体规则实体的 related 也要占位，否则第四个参数会被当 related
  const emptyDraftArgs = n.ruleRelations?.length ? '[], {}' : '[]';
  return `
describe('${n.title}领域：看不见的字段', () => {
  it('缺读权限的字段：判定命中，保存时整个键都不发', () => {
    expect(invisible${entity}Fields(() => true)).toEqual([]);
    expect(invisible${entity}Fields(() => false)).toEqual([${keys}]);
    const draft = to${entity}Draft(${CATALOG}[0]);
    expect(draft.${first.key}).toBe(${firstValue});
    const input = to${entity}Input(draft, invisible${entity}Fields(() => false));
    for (const key of [${keys}]) expect(key in (input as Record<string, unknown>)).toBe(false);
  });

  it('缺权限时不判必填，看得见的必填照旧拦', () => {
    const hidden = invisible${entity}Fields(() => false);
    const draft = { ...to${entity}Draft(${CATALOG}[0]), ${requiredKey}: '' };
    expect(validate${entity}Draft(draft, ${withHidden}).${requiredKey}).toBeUndefined();
    expect(validate${entity}Draft(draft).${requiredKey}).toBeTruthy();
    expect(validate${entity}Draft(createEmpty${entity}Draft(), ${emptyDraftArgs}).${n.nameField}).toBeTruthy();
  });

  it('后端没给这个字段时，草稿是空串，不是字面量 undefined', () => {
    const rest = { ...${CATALOG}[0] } as Partial<${entity}Item>;
    delete rest.${first.key};
    expect(to${entity}Draft(rest as ${entity}Item).${first.key}).toBe('');
  });
});
`;
}

function domainTestSource(n) {
  const { entity, fields, statusField, nameField } = n;
  const statusFieldMeta = fields.find((field) => field.key === statusField);
  const { enumFields, textLikeFields, numberFields, dateFields, relationFields, inputFields } =
    n.groups;
  const rangeFields = n.groups.rangeFields;
  // 逾期筛选：spec 在日期字段上声明了 overdue 才有这一格
  const overdueField = n.overdue;
  // 隐藏筛选：链接带过来的值只认精确匹配，测试也要覆盖
  const hiddenFilterFields = n.groups.hiddenFilterFields ?? [];
  // 字符串兜底断言覆盖文本、多行文本、日期与关联字段（缺失时都是 ''）
  const stringFields = [...textLikeFields, ...dateFields, ...relationFields];
  const firstStatus = statusFieldMeta.options[0].value;
  const secondStatus = statusFieldMeta.options[1]?.value ?? firstStatus;
  const firstEnum = enumFields[0];
  const secondEnum = enumFields[1] ?? firstEnum;
  const secondEnumPick = secondEnum.options[0].value;
  // 「按取值过滤」这条固定挑一个单选枚举（多选字段走下面单独的用例）
  const plainEnum = enumFields.find((field) => !field.filterMultiple) ?? firstEnum;
  const plainEnumValue = plainEnum.options[1]?.value ?? plainEnum.options[0].value;
  const sortSample = numberFields[0]?.key ?? nameField;
  const statusValues = statusFieldMeta.options.map((option) => option.value);
  // 读权限门后的字段：多一组「看不见的字段」用例
  const readGated = fields.filter((field) => field.access?.read);
  // 声明了 filterMultiple 的枚举：值从单个变成数组，URL / 查询串用逗号串
  const multiFilterFields = enumFields.filter((field) => field.filterMultiple);
  // 权限表是纯数据，直接用字面量比对：多收或漏收字段都会当场挂掉
  const gated = fields.filter((field) => field.access?.write);
  const fieldPermissionLiteral =
    gated.length === 0
      ? '{}'
      : `{ ${gated.map((field) => `${field.key}: ${q(field.access.write)}`).join(', ')} }`;
  const gatedRead = fields.filter((field) => field.access?.read);
  const fieldReadPermissionLiteral =
    gatedRead.length === 0
      ? '{}'
      : `{ ${gatedRead.map((field) => `${field.key}: ${q(field.access.read)}`).join(', ')} }`;
  // 视图：描述多选字段那句只在真有 filterMultiple 时生成
  const viewMultiField = multiFilterFields[0];
  const viewPlainLabel = plainEnum.options[1]?.label ?? plainEnum.options[0].label;
  const viewMultiBlock = viewMultiField
    ? `
  it('筛选描述：多选枚举按顿号串起来', () => {
    expect(
      describe${entity}Filter({
        ...DEFAULT_${n.entity.toUpperCase()}_FILTER,
        ${viewMultiField.key}: [${q(viewMultiField.options[0].value)}, ${q(viewMultiField.options[1]?.value ?? viewMultiField.options[0].value)}],
      }),
    ).toBe('${viewMultiField.options[0].label}、${viewMultiField.options[1]?.label ?? viewMultiField.options[0].label}');
  });
`
    : '';

  // 区间：生成物里最容易写错的三处都钉一遍——闭区间比较、写反了自动对调、视图名怎么念
  const rangeMatchField = rangeFields[0];
  const rangeTestBlock =
    rangeFields.length === 0
      ? ''
      : `
  it('区间筛选：闭区间两端都算，写反了自动对调（不让人因为写反而查不到东西）', () => {
    const base = DEFAULT_${n.entity.toUpperCase()}_FILTER;
    const value = first.${rangeMatchField.key};
${
  rangeMatchField.type === 'number'
    ? `    expect(match${entity}(first, { ...base, ${rangeMatchField.key}From: String(value), ${rangeMatchField.key}To: String(value) })).toBe(true);
    expect(match${entity}(first, { ...base, ${rangeMatchField.key}From: String(value + 1), ${rangeMatchField.key}To: String(value - 1) })).toBe(true);
    expect(match${entity}(first, { ...base, ${rangeMatchField.key}From: String(value + 1) })).toBe(false);
    expect(match${entity}(first, { ...base, ${rangeMatchField.key}To: String(value - 1) })).toBe(false);`
    : `    expect(match${entity}(first, { ...base, ${rangeMatchField.key}From: value, ${rangeMatchField.key}To: value })).toBe(true);
    expect(match${entity}(first, { ...base, ${rangeMatchField.key}From: '9999-12-31', ${rangeMatchField.key}To: value })).toBe(true);
    expect(match${entity}(first, { ...base, ${rangeMatchField.key}From: '9999-12-31' })).toBe(false);
    expect(match${entity}(first, { ...base, ${rangeMatchField.key}To: '0000-01-01' })).toBe(false);`
}
  });

  it('区间链接：数字只认有限数，日期只认 YYYY-MM-DD，其余当没填', () => {
    const state = read${entity}UrlState({
${rangeFields
  .map((field) =>
    field.type === 'number'
      ? `      ${field.key}From: ' 1e3 ',\n      ${field.key}To: 'abc',`
      : `      ${field.key}From: '2026-1-1',\n      ${field.key}To: '2026-12-31',`,
  )
  .join('\n')}
    });
${rangeFields
  .map((field) =>
    field.type === 'number'
      ? `    expect(state.${field.key}From).toBe('1000');\n    expect(state.${field.key}To).toBe('');`
      : `    expect(state.${field.key}From).toBe('');\n    expect(state.${field.key}To).toBe('2026-12-31');`,
  )
  .join('\n')}
  });

  it('区间视图名：两头都有写起–止，只有一头写 ≥ / ≤', () => {
    const base = DEFAULT_${n.entity.toUpperCase()}_FILTER;
    expect(
      describe${entity}Filter({ ...base, ${rangeMatchField.key}From: 'a', ${rangeMatchField.key}To: 'b' }),
    ).toBe('${rangeMatchField.label} a–b');
    expect(describe${entity}Filter({ ...base, ${rangeMatchField.key}From: 'a' })).toBe(
      '${rangeMatchField.label} ≥ a',
    );
    expect(describe${entity}Filter({ ...base, ${rangeMatchField.key}To: 'b' })).toBe(
      '${rangeMatchField.label} ≤ b',
    );
  });
`;

  // 隐藏筛选：只认链接带来的一串、按编号精确比；写回链接只带非默认值
  const hiddenFilterField = hiddenFilterFields[0];
  const hiddenTestBlock = hiddenFilterField
    ? `
  it('隐藏筛选：按编号精确匹配，空串等于不限，还能原样进出链接', () => {
    const base = DEFAULT_${n.entity.toUpperCase()}_FILTER;
    const clue = { ...first, ${hiddenFilterField.key}: 'C-9' };
    expect(match${entity}(clue, { ...base, ${hiddenFilterField.key}: 'C-9' })).toBe(true);
    expect(match${entity}(clue, { ...base, ${hiddenFilterField.key}: 'C-10' })).toBe(false);
    expect(match${entity}(clue, { ...base, ${hiddenFilterField.key}: '' })).toBe(true);

    // 链接既可能来自手输也可能来自「查看全部」，两端都留白要能容错
    expect(read${entity}UrlState({ ${hiddenFilterField.key}: '  C-9  ' }).${hiddenFilterField.key}).toBe('C-9');
    expect(read${entity}UrlState({}).${hiddenFilterField.key}).toBe('');
    expect(
      to${entity}UrlQuery({ ...base, ${hiddenFilterField.key}: 'C-9', page: 1, sorts: [] }),
    ).toEqual({ ${hiddenFilterField.key}: 'C-9' });
  });
`
    : '';

  // 逾期：判据能注入 today（否则单测隔一天就换答案）、免判状态不算、链接只认 '1'
  const overdueIgnore = overdueField?.overdue.ignoreStatus ?? [];
  const overdueStatusMeta = overdueField
    ? fields.find((field) => field.key === overdueField.overdue.statusField)
    : null;
  // 单测里要两个状态样本：一个「还在办」（该被判逾期）、一个「免判」（不该被判）
  const runningValue =
    overdueStatusMeta?.options.find((option) => !overdueIgnore.includes(option.value))?.value ??
    overdueStatusMeta?.options[0]?.value ??
    '';
  const skipValue = overdueIgnore[0] ?? '';
  const overdueTestBlock = overdueField
    ? `
  it('逾期判据：早于今天才算，免判状态不算，没填日期也不算', () => {
    const base = { ...first, ${overdueField.key}: '2026-12-10' };
    const today = new Date('2026-12-20T09:30:00');
    expect(is${n.entity}Overdue(base, today)).toBe(true);
    // 当天不算逾期：按日历天比，晚上 23:59 提交的也不该被判红
    expect(is${n.entity}Overdue({ ...base, ${overdueField.key}: '2026-12-20' }, today)).toBe(false);
    expect(is${n.entity}Overdue({ ...base, ${overdueField.key}: '2026-12-31' }, today)).toBe(false);
    expect(is${n.entity}Overdue({ ...base, ${overdueField.key}: '' }, today)).toBe(false);
${
  (overdueField.overdue.ignoreStatus ?? []).length > 0
    ? `    // 免判的那几档：已经做完的事，日子过没过都不算逾期
    for (const safe of ${JSON.stringify(overdueField.overdue.ignoreStatus)} as const) {
      expect(is${n.entity}Overdue({ ...base, ${overdueField.overdue.statusField}: safe }, today)).toBe(false);
    }\n`
    : ''
}  });

  it('逾期筛选：空格子等于不限，给了 1 只留逾期，链接只认 1 这一个值', () => {
    const base = DEFAULT_${n.entity.toUpperCase()}_FILTER;
    // 一条「日子已过、状态还在办」的记录：无论如何都该算逾期
    const late = {
      ...first,
      ${overdueField.key}: '2026-12-10',
      ${overdueField.overdue.statusField}: ${q(runningValue)},
    };
    expect(match${entity}(late, { ...base, overdue: '' })).toBe(true);
    expect(match${entity}(late, { ...base, overdue: '1' })).toBe(true);
    // 同一条记录把日期推到以后：不逾期，就筛不出来
    expect(match${entity}({ ...late, ${overdueField.key}: '2099-01-01' }, { ...base, overdue: '1' })).toBe(false);
${
  skipValue
    ? `    // 状态拨到免判那一档：日子照样过了，也不该被筛出来\n    expect(match${entity}({ ...late, ${overdueField.overdue.statusField}: ${q(skipValue)} }, { ...base, overdue: '1' })).toBe(false);\n`
    : ''
}
    expect(read${entity}UrlState({ overdue: '1' }).overdue).toBe('1');
    // 坏链接：写了别的值就当没写，别让手改链接把列表带进坏状态
    expect(read${entity}UrlState({ overdue: '2' }).overdue).toBe('');
    expect(read${entity}UrlState({}).overdue).toBe('');
    expect(to${entity}UrlQuery({ ...base, overdue: '1', page: 1, sorts: [] })).toEqual({
      overdue: '1',
    });
  });
`
    : '';

  // CSV 导入：认列、逐行校验、批内重名全在领域层，界面只把结果摆出来。
  // 用例守四件事：导出格式能原样读回、坏行带行号与字段、重名当场拦下、表头认不出只说一句
  const csvTestFields = fields.filter((field) => !field.access?.read);
  const csvTestEnum = csvTestFields.find((field) => field.type === 'enum');
  const csvTestImportVar = `${lowerFirst(entity)}Import`;
  const csvTestCells = csvTestFields
    .map((field) =>
      field.type === 'number' ? `String(sample.${field.key})` : `sample.${field.key}`,
    )
    .join(', ');
  const csvTestNameIndex = csvTestFields.findIndex((field) => field.key === n.nameField);
  const csvTestBlankIndex = csvTestNameIndex >= 0 ? csvTestNameIndex : 0;
  const csvTestBlankField = csvTestFields[csvTestBlankIndex]?.key ?? n.nameField;
  const csvImportTestBlock = `
  it('CSV 导入：表头按列名认，一行合法数据读成草稿，导出再导入转一圈不变', () => {
    const sample = ${n.entity.toUpperCase()}_CATALOG[0];
    const parsed = parse${entity}Csv(toCsv([${csvTestImportVar}Headers(), [${csvTestCells}]]));
    expect(parsed.ignored).toEqual([]);
    expect(parsed.issues).toEqual([]);
    expect(parsed.rows).toHaveLength(1);
    // 第 1 行是表头，数据从第 2 行起 —— 行号对人报错时要对得上表格软件里的行
    expect(parsed.rows[0].line).toBe(2);
    expect(parsed.rows[0].draft.${n.nameField}).toBe(String(sample.${n.nameField}));
    expect(parsed.rows[0].draft.${csvTestEnum.key}).toBe(sample.${csvTestEnum.key});
    // 模板就是「表头 + 一行示例」，下下来能直接改
    expect(${csvTestImportVar}Template().trim().split(/\\r?\\n/)).toHaveLength(2);
  });

  it('CSV 导入：坏的行带行号与字段回来，好的行照样能用', () => {
    const sample = ${n.entity.toUpperCase()}_CATALOG[0];
    const cells = [${csvTestCells}];
    const broken = [...cells];
    // 清掉一个必填格：该拦的只有第 3 行，第 2 行不该被连坐
    broken[${csvTestBlankIndex}] = '';
    const parsed = parse${entity}Csv(toCsv([${csvTestImportVar}Headers(), cells, broken]));
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.issues.length).toBeGreaterThan(0);
    expect(parsed.issues.every((issue) => issue.line === 3)).toBe(true);
    expect(parsed.issues.some((issue) => issue.field === ${q(csvTestBlankField)})).toBe(true);
  });

  it('CSV 导入：批内重名当场拦下，不用等服务端 422', () => {
    const sample = ${n.entity.toUpperCase()}_CATALOG[0];
    const cells = [${csvTestCells}];
    const parsed = parse${entity}Csv(toCsv([${csvTestImportVar}Headers(), cells, cells]));
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.issues.map((issue) => issue.line)).toEqual([3]);
  });

  it('CSV 导入：表头一格都认不出，只在第 1 行说一句要哪些列', () => {
    const parsed = parse${entity}Csv('甲,乙\\n1,2');
    expect(parsed.rows).toEqual([]);
    expect(parsed.ignored).toEqual([]);
    expect(parsed.issues).toHaveLength(1);
    expect(parsed.issues[0].line).toBe(1);
    expect(parsed.issues[0].message).toContain('表头');
  });
`;

  /** 草稿里每个字段放一个合法值：枚举取第一项、数字取区间中值、日期取固定日 */
  const draftValue = (field) => {
    if (field.type === 'enum') return q(field.options[0].value);
    if (field.type === 'number') {
      if (field.min !== undefined && field.max !== undefined)
        return q(String((field.min + field.max) / 2));
      return q(String(field.min ?? field.max ?? 1));
    }
    if (field.type === 'date') return q('2026-12-01');
    return q(`${field.label}样例`);
  };

  const draftOk = ['{'];
  for (const field of fields) {
    draftOk.push(`    ${field.key}: ${draftValue(field)},`);
  }
  draftOk.push('  }');

  // 级联：候选查询的用例 + 目标领域默认筛选的 import（没有级联就都不生成）
  const cascades = cascadeRelations(fields);
  const cascadeTestImports = cascades.map((field) => `  ${field.key}CascadeQuery,\n`).join('');
  const cascadeTestImportLine = [
    ...new Set(
      cascades.map(
        (field) =>
          `import { DEFAULT_${cascadeParent(field, fields).related.entity.toUpperCase()}_FILTER } from './${cascadeParent(field, fields).related.key}.gen';`,
      ),
    ),
  ];
  const cascadeTests = cascades.map((field) => cascadeTestBlock(n, field, fields)).join('');

  return `import { describe, expect, it, vi } from 'vitest';
import { HttpError, configureApi, toCsv } from '@tdesignui/shared';
import { fetch${entity}s, get${entity}, export${entity}sCsv } from './${n.fileBase}-api.gen';
import {
  DEFAULT_${n.entity.toUpperCase()}_FILTER,
  ${n.entity.toUpperCase()}_ALL,
  ${n.entity.toUpperCase()}_CATALOG,
  ${n.entity.toUpperCase()}_FIELD_READ_PERMISSIONS,
  ${n.entity.toUpperCase()}_FIELD_WRITE_PERMISSIONS,
  ${n.entity.toUpperCase()}_PAGE_SIZE,
  ${n.entity.toUpperCase()}_PAGE_SIZE_OPTIONS,
  ${n.entity.toUpperCase()}_TOTAL_FIELDS,
  create${entity}ListStore,
  createEmpty${entity}Draft,
${cascadeTestImports}  describe${entity}Filter,
  is${entity}DraftValid,
${overdueField ? `  is${entity}Overdue,\n` : ''}  match${entity},
  move${entity}View,
  next${entity}Id,
  parse${entity}Csv,
  parse${entity}SharedViews,
  parse${entity}Views,
  pin${entity}View,
  read${entity}UrlState,
  remove${entity}View,
  rename${entity}View,
  sort${entity}s,
  summarize${entity}s,
  to${entity}Draft,
  to${entity}Input,
  to${entity}UrlQuery,
  to${entity}UrlSearch,
  upsert${entity}View,
  validate${entity}Draft,
  ${lowerFirst(entity)}ImportHeaders,
  ${lowerFirst(entity)}ImportTemplate,
  type ${entity}Filter,
  type ${entity}Page,
  type ${entity}Query,
  type ${entity}ExportQuery,
  type ${entity}CsvColumn,
${readGated.length > 0 ? `  invisible${entity}Fields,\n` : ''}} from './${n.fileBase}.gen';
${cascadeTestImportLine.map((line) => `${line}\n`).join('')}

const first = ${n.entity.toUpperCase()}_CATALOG[0];
const later = ${n.entity.toUpperCase()}_CATALOG[1] ?? first;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('${n.title}领域：字段级权限表', () => {
  it('写表只含 access.write 的字段', () => {
    expect(${n.entity.toUpperCase()}_FIELD_WRITE_PERMISSIONS).toEqual(${fieldPermissionLiteral});
  });

  it('读表只含 access.read 的字段', () => {
    expect(${n.entity.toUpperCase()}_FIELD_READ_PERMISSIONS).toEqual(${fieldReadPermissionLiteral});
  });
});

describe('${n.title}领域：列合计口径', () => {
  it('口径只认 sum / avg，字段都出自记录本身', () => {
    for (const field of ${n.entity.toUpperCase()}_TOTAL_FIELDS) {
      expect(['sum', 'avg']).toContain(field.kind);
      // 拼错的键在页面上只会安静地少一行数字，这里让它当场红
      expect(field.key in first, field.key).toBe(true);
    }
  });
});

describe('${n.title}领域：筛选', () => {
  it('默认筛选命中全部', () => {
    expect(match${entity}(first, DEFAULT_${n.entity.toUpperCase()}_FILTER)).toBe(true);
  });

  it('关键字匹配编号与文本字段', () => {
    const byId = { ...DEFAULT_${n.entity.toUpperCase()}_FILTER, keyword: first.id };
    expect(match${entity}(first, byId)).toBe(true);
  });

  it('枚举筛选按取值过滤', () => {
    const filter: ${entity}Filter = { ...DEFAULT_${n.entity.toUpperCase()}_FILTER, ${plainEnum.key}: ${q(plainEnumValue)} };
    expect(match${entity}(first, filter)).toBe(first.${plainEnum.key} === ${q(plainEnumValue)});
  });

  it('全部取值不过滤', () => {
    const filter: ${entity}Filter = { ...DEFAULT_${n.entity.toUpperCase()}_FILTER, ${statusField}: ${
      statusFieldMeta.filterMultiple ? '[]' : `${n.entity.toUpperCase()}_ALL`
    } };
    expect(match${entity}(first, filter)).toBe(true);
  });
${multiFilterFields
  .map((field) => {
    const firstValue = field.options[0].value;
    const secondValue = field.options[1]?.value ?? firstValue;
    return `
  it('多选筛选：逗号串还原成数组，重复与非法值丢掉', () => {
    expect(read${entity}UrlState({ ${field.key}: ${q(`${firstValue},${firstValue},bogus,${secondValue}`)} }).${field.key}).toEqual([${q(firstValue)}, ${q(secondValue)}]);
  });

  it('多选筛选：带 all 或压根没带都是「全部」', () => {
    expect(read${entity}UrlState({ ${field.key}: ${n.entity.toUpperCase()}_ALL }).${field.key}).toEqual([]);
    expect(read${entity}UrlState({}).${field.key}).toEqual([]);
  });

  it('多选筛选：URL 只写选中的值，空了就不写', () => {
    const picked = { ...read${entity}UrlState({}), ${field.key}: [${q(secondValue)}, ${q(firstValue)}] };
    expect(to${entity}UrlQuery(picked).${field.key}).toBe(${q(`${secondValue},${firstValue}`)});
    expect(to${entity}UrlQuery(read${entity}UrlState({ ${field.key}: ${n.entity.toUpperCase()}_ALL })).${field.key}).toBeUndefined();
  });

  it('多选筛选：命中其中任一取值，空数组不过滤', () => {
    expect(match${entity}(first, { ...DEFAULT_${n.entity.toUpperCase()}_FILTER, ${field.key}: [${q(secondValue)}] })).toBe(
      first.${field.key} === ${q(secondValue)},
    );
    expect(match${entity}(first, { ...DEFAULT_${n.entity.toUpperCase()}_FILTER, ${field.key}: [] })).toBe(true);
  });`;
  })
  .join('')}
});

describe('${n.title}领域：统计与编号', () => {
  it('按状态汇总数量', () => {
    const summary = summarize${entity}s(${n.entity.toUpperCase()}_CATALOG);
    const total = ${statusFieldMeta.options.map((option) => `summary[${q(option.value)}]`).join(' + ')};
    expect(total).toBe(${n.entity.toUpperCase()}_CATALOG.length);
  });

  it('编号在最大序号上递增', () => {
    const id = next${entity}Id(${n.entity.toUpperCase()}_CATALOG);
    expect(id.startsWith(${q(n.idPrefix)})).toBe(true);
    expect(${n.entity.toUpperCase()}_CATALOG.some((item) => item.id === id)).toBe(false);
  });
});

describe('${n.title}领域：列表状态机', () => {
  it('筛选后页码回到 1，结果只含命中的行', () => {
    const store = create${entity}ListStore();
    store.set${cap(statusField)}(${q(secondStatus)});
    const snapshot = store.get();
    expect(snapshot.page).toBe(1);
    expect(snapshot.result.rows.every((row) => row.${statusField} === ${q(secondStatus)})).toBe(true);
  });

  it('新增排在最前，编号不重复', async () => {
    const store = create${entity}ListStore();
    const before = store.get().totalItems;
    const created = await store.add${entity}(to${entity}Input(${draftOk.join('\n  ')}), new Date(2026, 0, 2));
    expect(created).not.toBeNull();
    expect(store.get().totalItems).toBe(before + 1);
    expect(store.get().result.rows[0].id).toBe(created?.id);
    expect(created?.updatedAt).toBe('2026-01-02');
  });

  it('修改不换编号、刷新日期', async () => {
    const store = create${entity}ListStore();
    const target = ${n.entity.toUpperCase()}_CATALOG[0];
    const updated = await store.update${entity}(target.id, ${entity === '' ? '' : `to${entity}Input(${draftOk.join('\n    ')})`});
    expect(updated?.id).toBe(target.id);
    // 本地演示没后端：改完就把「更新」刷成今天（用到秒的接口时以服务端返回为准）
    expect(updated?.updatedAt).toMatch(/^\\d{4}-\\d{2}-\\d{2}$/);
  });

  it('删除后总数减一，找不到返回 false', async () => {
    const store = create${entity}ListStore();
    const target = ${n.entity.toUpperCase()}_CATALOG[0];
    expect(await store.remove${entity}(target.id)).toBe(true);
    expect(await store.remove${entity}(target.id)).toBe(false);
  });

  it('导出本地全量：不受分页限制，按当前筛选给', async () => {
    const store = create${entity}ListStore();
    const all = await store.exportRows();
    expect(all).toHaveLength(${n.entity.toUpperCase()}_CATALOG.length);

    // 换一个筛选条件，导出的就是筛选后的那批，而不是当前页
    store.set${cap(enumFields[0].key)}(${q(firstEnum.options[0].value)});
    const filtered = await store.exportRows();
    const expected = ${n.entity.toUpperCase()}_CATALOG.filter(
      (item) => item.${firstEnum.key} === ${q(firstEnum.options[0].value)},
    );
    expect(filtered.map((item) => item.id)).toEqual(expected.map((item) => item.id));
  });

  it('批量删除走一次批量接口，成功后本地一起消失', async () => {
    const calls: string[][] = [];
    const store = create${entity}ListStore(undefined, undefined, undefined, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
      removeMany: (ids) => {
        calls.push(ids);
        return Promise.resolve(ids.length);
      },
    });
    const ids = ${n.entity.toUpperCase()}_CATALOG.slice(0, 2).map((item) => item.id);
    const before = store.get().totalItems;

    expect(await store.remove${entity}s(ids)).toBe(true);
    expect(calls).toEqual([ids]);
    expect(store.get().totalItems).toBe(before - 2);
    expect(store.get().result.rows.some((row) => ids.includes(row.id))).toBe(false);
  });

  it('批量接口 404 时逐条退回，单条接口仍然被调用', async () => {
    const removed: string[] = [];
    const store = create${entity}ListStore(undefined, undefined, undefined, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: (id) => {
        removed.push(id);
        return Promise.resolve();
      },
      removeMany: () =>
        Promise.reject(new HttpError({ kind: 'http', status: 404, url: '/x', message: '404' })),
    });
    const ids = ${n.entity.toUpperCase()}_CATALOG.slice(0, 2).map((item) => item.id);

    expect(await store.remove${entity}s(ids)).toBe(true);
    expect(removed).toEqual(ids);
    expect(store.get().status).toBe('ready');
  });

  it('批量改状态：一次 PATCH 带上 ids 与 patch，本地行跟着变', async () => {
    const calls: Array<{ ids: string[]; patch: Record<string, string> }> = [];
    const store = create${entity}ListStore(undefined, undefined, undefined, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
      patchMany: (ids, patch) => {
        calls.push({ ids, patch: { ...patch } });
        return Promise.resolve(ids.length);
      },
    });
    const ids = ${n.entity.toUpperCase()}_CATALOG.slice(0, 2).map((item) => item.id);

    expect(await store.patch${entity}s(ids, { ${statusField}: ${q(secondStatus)} })).toBe(true);
    expect(calls).toEqual([{ ids, patch: { ${statusField}: ${q(secondStatus)} } }]);
    const touched = store
      .get()
      .result.rows.filter((row) => ids.includes(row.id))
      .map((row) => row.${statusField});
    expect(touched).toEqual([${q(secondStatus)}, ${q(secondStatus)}]);
    expect(store.get().status).toBe('ready');
  });

  it('批量改状态带回冲突清单：带出去的版本号是我手上那一版，被拒的那条标出来、整页刷新', async () => {
    // 第一次取两行；批量 PATCH 只认第一条，第二条被别人改过、回在 conflicts 里
    const first: ${entity}Item = { ...${n.entity.toUpperCase()}_CATALOG[0] };
    const second: ${entity}Item = { ...${n.entity.toUpperCase()}_CATALOG[1] };
    let reads = 0;
    const source: (query: ${entity}Query) => Promise<${entity}Page> = () => {
      reads += 1;
      return Promise.resolve({
        rows: reads === 1 ? [first, second] : [first, { ...second, ${n.nameField}: '别人改完的' }],
        total: 2,
      });
    };
    const seen: Array<Record<string, string> | undefined> = [];
    const store = create${entity}ListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
      patchMany: (_ids, _patch, expected) => {
        seen.push(expected);
        return Promise.resolve({
          updated: 1,
          missing: 0,
          conflicts: [{ id: second.id, updatedAt: second.updatedAt }],
        });
      },
    });
    await store.refresh();

    expect(
      await store.patch${entity}s([first.id, second.id], { ${statusField}: ${q(secondStatus)} }),
    ).toBe(true);
    // 每条都带上「我手上那一版」，后端据此逐条比对而不是整批放过
    expect(seen[0]).toEqual({ [first.id]: first.updatedAt, [second.id]: second.updatedAt });
    // 被拒的那条挂上冲突标记、说清改了几条；列表重取成服务端那份
    expect(store.get().conflictIds).toEqual([second.id]);
    expect(store.get().error).toContain('被别人改过');
    expect(reads).toBe(2);
    expect(store.get().result.rows[1]?.${n.nameField}).toBe('别人改完的');
  });

  it('批量改状态 404 时逐条退回，单条 PATCH 照样落库', async () => {
    const single: string[] = [];
    const store = create${entity}ListStore(undefined, undefined, undefined, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
      patchMany: () =>
        Promise.reject(new HttpError({ kind: 'http', status: 404, url: '/x', message: '404' })),
      patchOne: (id) => {
        single.push(id);
        return Promise.resolve();
      },
    });
    const ids = ${n.entity.toUpperCase()}_CATALOG.slice(0, 2).map((item) => item.id);

    expect(await store.patch${entity}s(ids, { ${statusField}: ${q(secondStatus)} })).toBe(true);
    expect(single).toEqual(ids);
  });

  it('批量改状态失败时本地一行不动，错误交给页面', async () => {
    const store = create${entity}ListStore(undefined, undefined, undefined, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
      patchMany: () => Promise.reject(new Error('后端 500')),
    });
    const ids = ${n.entity.toUpperCase()}_CATALOG.slice(0, 2).map((item) => item.id);
    const before = store
      .get()
      .result.rows.filter((row) => ids.includes(row.id))
      .map((row) => row.${statusField});

    expect(await store.patch${entity}s(ids, { ${statusField}: ${q(secondStatus)} })).toBe(false);
    expect(store.get().status).toBe('error');
    const after = store
      .get()
      .result.rows.filter((row) => ids.includes(row.id))
      .map((row) => row.${statusField});
    expect(after).toEqual(before);
  });

  it('写远端失败时本地不动，错误交给页面', async () => {
    const store = create${entity}ListStore(undefined, undefined, undefined, {
      create: () => Promise.reject(new Error('后端 500')),
      update: () => Promise.reject(new Error('后端 500')),
      remove: () => Promise.reject(new Error('后端 500')),
    });
    const before = store.get().totalItems;

    expect(await store.add${entity}(to${entity}Input(${draftOk.join('\n    ')}))).toBeNull();
    expect(store.get().totalItems).toBe(before);
    expect(store.get().status).toBe('error');
    expect(store.get().error).toBe('后端 500');

    // 成功的写入会把错误状态清掉
    const store2 = create${entity}ListStore(undefined, undefined, undefined, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
    });
    expect(await store2.add${entity}(to${entity}Input(${draftOk.join('\n    ')}))).not.toBeNull();
    expect(store2.get().error).toBe('');
  });

  it('乐观更新：请求挂起时屏幕已是新值，成功以服务端那条对齐', async () => {
    const source: (query: ${entity}Query) => Promise<${entity}Page> = () =>
      Promise.resolve({ rows: [first], total: 1 });
    let release: (value: ${entity}Item | null) => void = () => {};
    const gate = new Promise<${entity}Item | null>((resolve) => {
      release = resolve;
    });
    const versions: Array<string | undefined> = [];
    const store = create${entity}ListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: (_id, _input, expectedUpdatedAt) => {
        versions.push(expectedUpdatedAt);
        return gate;
      },
      remove: () => Promise.resolve(),
    });
    await store.refresh();
    const draft = to${entity}Input(${draftOk.join('\n      ')});
    const saving = store.update${entity}(first.id, draft);

    // 还没等后端回来，这一行已经把草稿摆上屏幕；带上的版本号就是打开这行时的 updatedAt
    expect(store.get().result.rows[0].${n.nameField}).toBe(draft.${n.nameField});
    expect(versions[0]).toBe(first.updatedAt);

    // 请求落地：以服务端那条为准（它可能刷新了日期与文案）
    release({ ...first, ${n.nameField}: '服务端改过的名字', updatedAt: '2026-02-10' });
    const saved = await saving;
    expect(saved?.${n.nameField}).toBe('服务端改过的名字');
  });

  it('409 冲突：整行回滚，服务端提示原样交给页面', async () => {
    const source: (query: ${entity}Query) => Promise<${entity}Page> = () =>
      Promise.resolve({ rows: [first, later], total: 2 });
    const store = create${entity}ListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: () =>
        Promise.reject(
          new HttpError({ kind: 'http', status: 409, url: '/x', message: '这条已被别人改过' }),
        ),
      remove: () => Promise.resolve(),
    });
    await store.refresh();
    const draft = to${entity}Input(${draftOk.join('\n    ')});

    expect(await store.update${entity}(first.id, draft)).toBeNull();
    expect(store.get().result.rows[0].${n.nameField}).toBe(first.${n.nameField});
    expect(store.get().status).toBe('error');
    expect(store.get().error).toContain('别人改过');
    // 冲突单独记一笔，页面据此刷新这一条；成功写一次就清掉
    expect(store.get().conflict).toEqual({ id: first.id, message: '这条已被别人改过' });
    const fine = create${entity}ListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () => Promise.resolve(),
    });
    await fine.refresh();
    expect(await fine.update${entity}(first.id, draft)).not.toBeNull();
    expect(fine.get().conflict).toBeNull();
  });

  it('删被引用的记录：服务端说清「谁还在用」，这句话原样上屏、行不消失', async () => {
    const source: (query: ${entity}Query) => Promise<${entity}Page> = () =>
      Promise.resolve({ rows: [first, later], total: 2 });
    const store = create${entity}ListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: () =>
        Promise.reject(
          new HttpError({
            kind: 'http',
            status: 409,
            url: '/x',
            message: 'HTTP 409',
            body: {
              code: 'record_referenced',
              message: '徐州云仓 还被 2 个工单（客户） 用着，先改掉这些记录的关联字段再删',
              references: [
                { resource: 'tickets', resourceTitle: '工单', fieldLabel: '客户', count: 2, ids: ['T-1', 'T-7'] },
              ],
            },
          }),
        ),
    });
    await store.refresh();
    expect(await store.remove${entity}(first.id)).toBe(false);
    // 引用没解开，覆盖也没用：别套用「别人改过、可以覆盖」那句模板
    expect(store.get().error).toContain('先改掉这些记录的关联字段再删');
    expect(store.get().error).not.toContain('别人改过');
    expect(store.get().result.rows).toHaveLength(2);
    // 光说「2 个工单在用」还不够：两条都要能点过去
    expect(store.get().errorLinks).toEqual([
      { label: '工单 T-1', href: '/tickets/T-1' },
      { label: '工单 T-7', href: '/tickets/T-7' },
    ]);
  });

  it('删不掉之后把引用改掉再删：错误与去处一起清空，行才真的消失', async () => {
    let attempts = 0;
    let rows = [first, later];
    const source: (query: ${entity}Query) => Promise<${entity}Page> = () =>
      Promise.resolve({ rows, total: rows.length });
    const store = create${entity}ListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: () => Promise.resolve(null),
      remove: async (id: string) => {
        attempts += 1;
        if (attempts === 1) {
          throw new HttpError({
            kind: 'http',
            status: 409,
            url: '/x',
            message: 'HTTP 409',
            body: {
              code: 'record_referenced',
              message: '还有 1 个工单在用，先改掉再删',
              references: [{ resource: 'tickets', resourceTitle: '工单', count: 1, ids: ['T-1'] }],
            },
          });
        }
        rows = rows.filter((row) => row.id !== id);
      },
    });
    await store.refresh();
    expect(await store.remove${entity}(first.id)).toBe(false);
    expect(store.get().errorLinks).toHaveLength(1);
    expect(await store.remove${entity}(first.id)).toBe(true);
    expect(store.get().error).toBe('');
    expect(store.get().errorLinks).toEqual([]);
    expect(store.get().result.rows.map((row) => row.id)).toEqual([later.id]);
  });

  it('409 之后可以覆盖：列表先重取成服务端那份，带 force 重写一次就成功，冲突标记清掉', async () => {
    // 第二次取（冲突后的重取）给的是「别人改完」那份，行里该显示它
    let reads = 0;
    const source: (query: ${entity}Query) => Promise<${entity}Page> = () => {
      reads += 1;
      return Promise.resolve({
        rows: [reads === 1 ? first : { ...first, ${n.nameField}: '别人改完的' }],
        total: 1,
      });
    };
    const calls: Array<{ expectedUpdatedAt: string | undefined; force: boolean | undefined }> = [];
    const store = create${entity}ListStore([], 10, source, {
      create: () => Promise.resolve(null),
      update: (_id, _input, expectedUpdatedAt, force) => {
        calls.push({ expectedUpdatedAt, force });
        return force
          ? Promise.resolve({ ...first, ${n.nameField}: '我覆盖的版本' })
          : Promise.reject(
              new HttpError({ kind: 'http', status: 409, url: '/x', message: '这条已被别人改过' }),
            );
      },
      remove: () => Promise.resolve(),
    });
    await store.refresh();
    const draft = to${entity}Input(${draftOk.join('\n    ')});
    expect(await store.update${entity}(first.id, draft)).toBeNull();

    // 撞了版本不只回滚：还重取当前页，列表里那条变服务端最新那份，冲突行留给页面标出来
    expect(reads).toBe(2);
    expect(store.get().result.rows[0]?.${n.nameField}).toBe('别人改完的');
    expect(store.get().conflict?.id).toBe(first.id);

    // 覆盖：不带版本号，force 交出去；成功之后冲突标记与错误一起清掉
    const forced = await store.update${entity}(first.id, draft, { force: true });
    expect(calls[1]).toEqual({ expectedUpdatedAt: undefined, force: true });
    expect(forced?.${n.nameField}).toBe('我覆盖的版本');
    expect(store.get().conflict).toBeNull();
    expect(store.get().error).toBe('');
  });

  it('保存中：请求还没回来时这一行挂 savingIds，回来就清掉', async () => {
    const first: ${entity}Item = { ...${n.entity.toUpperCase()}_CATALOG[0] };
    let open: () => void = () => {};
    const gate = new Promise<void>((done) => {
      open = done;
    });
    const store = create${entity}ListStore(
      [],
      10,
      () => Promise.resolve({ rows: [first], total: 1 }),
      {
        create: () => Promise.resolve(null),
        update: () => gate.then(() => ({ ...first, ${n.nameField}: '存好了' })),
        remove: () => Promise.resolve(),
      },
    );
    await store.refresh();
    const draft = to${entity}Input(${draftOk.join('\n    ')});

    const pending = store.update${entity}(first.id, draft);
    // 请求挂起：行已经是新值，同时也被标成「保存中」，慢网下不会假装已经存好
    expect(store.get().savingIds).toEqual([first.id]);
    expect(store.get().result.rows[0]?.${n.nameField}).toBe(draft.${n.nameField}.trim());
    open();
    expect(await pending).not.toBeNull();
    expect(store.get().savingIds).toEqual([]);
  });

  it('订阅能收到快照，取消后不再收到', () => {
    const store = create${entity}ListStore();
    const seen: number[] = [];
    const stop = store.subscribe((snapshot) => seen.push(snapshot.totalItems));
    store.setPage(2);
    stop();
    store.setPage(1);
    expect(seen.length).toBe(1);
  });
});

describe('${n.title}领域：表单校验', () => {
  it('空草稿必填项全部报错', () => {
    const errors = validate${entity}Draft(createEmpty${entity}Draft());
    expect(is${entity}DraftValid(errors)).toBe(false);
    for (const key of [${inputFields
      .filter((field) => field.required)
      .map((field) => q(field.key))
      .join(', ')}]) {
      expect(errors[key as keyof typeof errors]).toBeTruthy();
    }
  });

  it('名称重名会被拦下，排除自己则不报', () => {
    const draft = { ...createEmpty${entity}Draft(), ${nameField}: ${q(n.seed[0][nameField] ?? '样例')} };
    expect(validate${entity}Draft(draft, [${q(n.seed[0][nameField] ?? '样例')}]).${nameField}).toBeTruthy();
    expect(validate${entity}Draft(draft, []).${nameField}).toBeUndefined();
  });

  it('合法草稿转 input 时会去空格', () => {
    const draft = to${entity}Draft(${n.entity.toUpperCase()}_CATALOG[0]);
    const input = to${entity}Input(draft);
    ${[...textLikeFields, ...relationFields].map((field) => `expect(input.${field.key}).toBe(input.${field.key}.trim());`).join('\n    ')}
  });
${
  numberFields.length > 0
    ? `
  it('数字字段要拦非数字与越界值', () => {
    const base = validate${entity}Draft(to${entity}Draft(${n.entity.toUpperCase()}_CATALOG[0]));
    expect(base.${numberFields[0].key}).toBeUndefined();

    const notANumber = validate${entity}Draft({
      ...to${entity}Draft(${n.entity.toUpperCase()}_CATALOG[0]),
      ${numberFields[0].key}: 'abc',
    });
    expect(notANumber.${numberFields[0].key}).toBeTruthy();

${
  numberFields[0].max !== undefined
    ? `    const tooBig = validate${entity}Draft({
      ...to${entity}Draft(${n.entity.toUpperCase()}_CATALOG[0]),
      ${numberFields[0].key}: String(${numberFields[0].max} + 1),
    });
    expect(tooBig.${numberFields[0].key}).toBeTruthy();

`
    : ''
}    // 草稿里是字符串，转 input 时必须已经变成 number
    expect(typeof to${entity}Input(to${entity}Draft(${n.entity.toUpperCase()}_CATALOG[0])).${numberFields[0].key}).toBe('number');
  });
`
    : ''
}${
    dateFields.length > 0
      ? `
  it('日期字段要拦格式不对的值', () => {
    const base = validate${entity}Draft(to${entity}Draft(${n.entity.toUpperCase()}_CATALOG[0]));
    expect(base.${dateFields[0].key}).toBeUndefined();

    const badFormat = validate${entity}Draft({
      ...to${entity}Draft(${n.entity.toUpperCase()}_CATALOG[0]),
      ${dateFields[0].key}: '2026/12/01',
    });
    expect(badFormat.${dateFields[0].key}).toBeTruthy();
  });
`
      : ''
  }${(n.rules ?? [])
    .map((rule, index) =>
      ruleTestBlock(rule, n, {
        solo: (n.rules ?? []).filter((item) => item.require === rule.require).length === 1,
        first: (n.rules ?? []).findIndex((item) => item.require === rule.require) === index,
      }),
    )
    .join('')}
});
${readGated.length > 0 ? invisibleFieldTestBlock(n, readGated) : ''}
describe('${n.title}数据源：接口回包映射', () => {
  it('后端行转成列表项，缺字段与非法枚举都走兜底', async () => {
    configureApi({
      baseUrl: '/api',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            rows: [{ id: 7, ${stringFields[0]?.key ?? 'id'}: '来自后端' }],
            total: 42,
            summary: { ${statusValues.map((value, index) => `${q(value)}: ${index + 1}`).join(', ')} },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    });

    const page = await fetch${entity}s();
    expect(page.total).toBe(42);
    expect(page.summary).toEqual({ ${statusValues.map((value, index) => `${q(value)}: ${index + 1}`).join(', ')} });
    const rows = page.rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe('7');
    expect(rows[0].${stringFields[0]?.key ?? 'id'}).toBe('来自后端');
    for (const field of [${stringFields
      .slice(1)
      .map((field) => q(field.key))
      .join(', ')}] as const) {
      expect(rows[0][field]).toBe('');
    }
${numberFields
  .map(
    (field) =>
      `    expect(rows[0].${field.key}).toBe(0); // 后端没给数字就兜成 0，别让列表出现 undefined`,
  )
  .join('\n')}
${enumFields
  .map(
    (field) =>
      `    expect(rows[0].${field.key}).toBe(${q(field.options[0].value)}); // 非法/缺失取第一个选项`,
  )
  .join('\n')}

    configureApi({ baseUrl: '' });
  });

  it('query 原样拼进查询串，total 缺失时退回本页行数', async () => {
    const urls: string[] = [];
    configureApi({
      baseUrl: '/api',
      fetchImpl: async (input) => {
        urls.push(String(input));
        return new Response(JSON.stringify({ rows: [first] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });

    const query: ${entity}Query = {
      ...DEFAULT_${n.entity.toUpperCase()}_FILTER,
      keyword: '来自后端',
      ${firstEnum.key}: ${q(firstEnum.options[0].value)},
      page: 2,
      pageSize: 10,
    };
    const page = await fetch${entity}s(query);
    expect(page.rows).toHaveLength(1);
    expect(page.total).toBe(1);
    expect(page.summary).toBeUndefined(); // 没给 summary 就让页面显示占位，不要编数字
    expect(urls[0]).toContain('page=2');
    expect(urls[0]).toContain('pageSize=10');
    expect(urls[0]).toContain(${q(`${firstEnum.key}=${firstEnum.options[0].value}`)});
    // 「全部」是界面占位，不该出现在请求里
    expect(urls[0]).not.toContain(encodeURIComponent(${n.entity.toUpperCase()}_ALL));

    configureApi({ baseUrl: '' });
  });

  it('服务端出 CSV：表头带逗号冒号也不散，每一格各自编码过去', async () => {
    const urls: string[] = [];
    configureApi({
      baseUrl: '/api',
      fetchImpl: async (input) => {
        urls.push(String(input));
        return new Response('编号\\r\\n', {
          status: 200,
          headers: { 'content-type': 'text/csv' },
        });
      },
    });

    const text = await export${entity}sCsv({ ...DEFAULT_${n.entity.toUpperCase()}_FILTER }, [
      { key: 'id', label: '编号,主键' },
      { key: '${sortSample}', label: '备注:含冒号' },
    ]);

    expect(text).toBe('编号\\r\\n');
    const raw = new URL(urls[0], 'http://localhost').searchParams.get('columns') ?? '';
    // 逗号是列与列的分隔符、冒号是 key 与表头的分隔符：内容里的这两位都得编码
    expect(raw.split(',').map((part) => part.split(':').map(decodeURIComponent))).toEqual([
      ['id', '编号,主键'],
      ['${sortSample}', '备注:含冒号'],
    ]);

    configureApi({ baseUrl: '' });
  });

  it('同步出口回 413：自动建后台任务，轮询到 done 再取文件（顺带回进度）', async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const seen: string[] = [];
    configureApi({
      baseUrl: '/api',
      fetchImpl: async (input, init) => {
        const url = String(input);
        calls.push(\`\${init?.method ?? 'GET'} \${url}\`);
        if (url.includes('/export-jobs/job-1/file')) {
          return new Response('编号\\r\\n', {
            status: 200,
            headers: { 'content-type': 'text/csv' },
          });
        }
        // 建任务：POST /<集合>/export-jobs + 同一套查询串
        if (url.includes('/export-jobs?')) {
          return new Response(JSON.stringify({ id: 'job-1', status: 'pending' }), {
            status: 202,
            headers: { 'content-type': 'application/json' },
          });
        }
        // 状态里带总行数与已处理行数：页面拿它显示 320 / 1400
        if (url.includes('/export-jobs/job-1')) {
          return new Response(
            JSON.stringify({ id: 'job-1', status: 'done', processed: 14, total: 14 }),
            {
              status: 200,
              headers: { 'content-type': 'application/json' },
            },
          );
        }
        // 同步出口：数据量大到出不了文件
        return new Response(JSON.stringify({ code: 'export_too_large', message: '太大了' }), {
          status: 413,
          headers: { 'content-type': 'application/json' },
        });
      },
    });

    try {
      const pending = export${entity}sCsv(
        { ...DEFAULT_${n.entity.toUpperCase()}_FILTER },
        [{ key: 'id', label: '编号' }],
        [],
        { onProgress: (progress) => seen.push(\`\${progress.processed}/\${progress.total}\`) },
      );
      await vi.advanceTimersByTimeAsync(2000);
      expect(await pending).toBe('编号\\r\\n');
      // 建任务仍是 POST，且带着跟同步出口同一套查询串（这里至少要有 columns）
      expect(calls.some((line) => line.startsWith('POST ') && line.includes('columns='))).toBe(true);
      // 轮询过任务状态，最后才取文件
      expect(calls.some((line) => line.includes('/export-jobs/job-1/file'))).toBe(true);
      expect(seen).toEqual(['14/14']);
    } finally {
      vi.useRealTimers();
      configureApi({ baseUrl: '' });
    }
  });

  it('后台任务能取消：先 DELETE 让服务端停机，不取文件、也不报错', async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    configureApi({
      baseUrl: '/api',
      fetchImpl: async (input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        calls.push(\`\${method} \${url}\`);
        if (method === 'DELETE') {
          return new Response('{}', {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (url.includes('/export-jobs?')) {
          return new Response(JSON.stringify({ id: 'job-9', status: 'pending' }), {
            status: 202,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (url.includes('/export-jobs/job-9')) {
          return new Response(JSON.stringify({ id: 'job-9', status: 'pending', processed: 3, total: 14 }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ code: 'export_too_large', message: '太大了' }), {
          status: 413,
          headers: { 'content-type': 'application/json' },
        });
      },
    });

    try {
      const pending = export${entity}sCsv(
        { ...DEFAULT_${n.entity.toUpperCase()}_FILTER },
        [{ key: 'id', label: '编号' }],
        [],
        { shouldCancel: () => true },
      );
      await vi.advanceTimersByTimeAsync(2000);
      // 取消是「没有文件」而不是失败：页面据此写「已取消导出」，不会退到本地拼
      expect(await pending).toBeNull();
      expect(calls.some((line) => line.startsWith('DELETE ') && line.includes('/export-jobs/job-9'))).toBe(
        true,
      );
      // 停了就不该再取文件
      expect(calls.some((line) => line.includes('/file'))).toBe(false);
    } finally {
      vi.useRealTimers();
      configureApi({ baseUrl: '' });
    }
  });

  it('按编号取单条：样例里能命中，找不到返回 null', async () => {
    configureApi({ baseUrl: '' });
    const hit = await get${entity}(first.id);
    expect(hit?.id).toBe(first.id);
    expect(await get${entity}('NOPE-404')).toBeNull();
  });
});

describe('${n.title}领域：远端分页状态机', () => {
  const makeSource = (pages: ${entity}Page[]) => {
    const source = vi.fn<(${entity}Query) => Promise<${entity}Page>>();
    pages.forEach((page) => source.mockResolvedValueOnce(page));
    return source;
  };

  it('首屏带默认筛选请求第一页，快照吃 rows / total / summary', async () => {
    const source = makeSource([
      { rows: [first, later], total: 25, summary: { ${statusValues.map((value, index) => `${q(value)}: ${index === 0 ? 2 : 0}`).join(', ')} } },
    ]);
    const store = create${entity}ListStore([], 10, source);
    expect(store.get().status).toBe('loading');

    await store.refresh();
    const snapshot = store.get();
    expect(source).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, pageSize: 10 }),
    );
    expect(snapshot.status).toBe('ready');
    expect(snapshot.result.rows).toHaveLength(2);
    expect(snapshot.totalItems).toBe(25);
    expect(snapshot.result.totalPages).toBe(3);
    expect(snapshot.summaryKnown).toBe(true);
    expect(snapshot.summary[${q(statusValues[0])}]).toBe(2);
  });

  it('翻页与改筛选都会重新请求，改筛选回到第一页', async () => {
    const source = makeSource([
      { rows: [first], total: 25 },
      { rows: [later], total: 25 },
      { rows: [], total: 0 },
    ]);
    const store = create${entity}ListStore([], 10, source);
    await store.refresh();

    store.setPage(3);
    await settle();
    expect(source).toHaveBeenLastCalledWith(expect.objectContaining({ page: 3 }));

    store.set${cap(enumFields[0].key)}(${q(firstEnum.options[0].value)});
    await settle();
    expect(source).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, ${firstEnum.key}: ${q(firstEnum.options[0].value)} }),
    );
    // 远端没给 summary 时页面显示占位，而不是拿当前页瞎算
    expect(store.get().summaryKnown).toBe(false);
  });

  it('导出走远端时按 100 条翻页拉全，拉够 total 就停', async () => {
    const source = makeSource([
      { rows: [first], total: 2 }, // 首屏
      { rows: [first], total: 2 }, // 导出第 1 页
      { rows: [later], total: 2 }, // 导出第 2 页
    ]);
    const store = create${entity}ListStore([], 10, source);
    await store.refresh();

    const all = await store.exportRows();
    expect(all.map((item) => item.id)).toEqual([first.id, later.id]);
    expect(source).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, pageSize: 100 }));
    expect(source).toHaveBeenCalledTimes(3); // refresh 一次 + 导出两页
  });

  it('请求失败保留上一页数据，只把错误交给页面', async () => {    const source = makeSource([{ rows: [first], total: 25 }]);
    source.mockRejectedValueOnce(new Error('后端 502'));
    const store = create${entity}ListStore([], 10, source);
    await store.refresh();
    expect(store.get().result.rows).toHaveLength(1);

    await store.refresh();
    expect(store.get().status).toBe('error');
    expect(store.get().error).toBe('后端 502');
    expect(store.get().result.rows).toHaveLength(1); // 失败不清空
  });
});

describe('${n.title}领域：URL 状态', () => {
  it('读 URL：非法枚举、页码、排序列一律回默认', () => {
    const state = read${entity}UrlState({
      keyword: '  导出 ',
      ${firstEnum.key}: 'nope',
      ${secondEnum.key}: [${q(secondEnumPick)}, 'x'],
      page: '0',
      sort: 'nope',
      order: 'sideways',
    });
    expect(state.keyword).toBe('导出');
    expect(state.${firstEnum.key}).${firstEnum.filterMultiple ? 'toEqual([])' : `toBe(${n.entity.toUpperCase()}_ALL)`};
    expect(state.${secondEnum.key}).${secondEnum.filterMultiple ? `toEqual([${q(secondEnumPick)}])` : `toBe(${q(secondEnumPick)})`};
    expect(state.page).toBe(1);
    expect(state.sorts).toEqual([]);
  });

  it('写 URL 只带非默认值，规范化串与参数顺序无关', () => {
    expect(
      to${entity}UrlQuery({
        ...DEFAULT_${n.entity.toUpperCase()}_FILTER,
        page: 1,
        sorts: [],
      }),
    ).toEqual({});
    const state = {
      ...DEFAULT_${n.entity.toUpperCase()}_FILTER,
      keyword: '导出',
      ${secondEnum.key}: ${secondEnum.filterMultiple ? `[${q(secondEnumPick)}]` : q(secondEnumPick)},
      page: 3,
      sorts: [{ key: '${sortSample}' as const, order: 'desc' as const }],
    };
    expect(to${entity}UrlQuery(state)).toEqual({
      keyword: '导出',
      ${secondEnum.key}: ${q(secondEnumPick)},
      sort: '${sortSample}:desc',
      page: '3',
    });
    const shuffled = {
      page: '3',
      sort: '${sortSample}:desc',
      ${secondEnum.key}: ${q(secondEnumPick)},
      keyword: '导出',
    };
    expect(to${entity}UrlSearch(read${entity}UrlState(shuffled))).toBe(to${entity}UrlSearch(state));
  });

  it('多列排序进 URL：sort=列:方向,列:方向；旧链接 sort+order 仍按单列读', () => {
    const state = read${entity}UrlState({ sort: '${sortSample}:desc,id:asc' });
    expect(state.sorts).toEqual([
      { key: '${sortSample}', order: 'desc' },
      { key: 'id', order: 'asc' },
    ]);
    expect(
      to${entity}UrlQuery({
        ...DEFAULT_${n.entity.toUpperCase()}_FILTER,
        page: 1,
        sorts: state.sorts,
      }).sort,
    ).toBe('${sortSample}:desc,id:asc');

    // 旧链接（sort + order 两个参数）还是单列语义，刷新不丢
    expect(read${entity}UrlState({ sort: '${sortSample}', order: 'desc' }).sorts).toEqual([
      { key: '${sortSample}', order: 'desc' },
    ]);
    // 非法列丢掉，合法项照读
    expect(read${entity}UrlState({ sort: 'nope:asc,${sortSample}:asc' }).sorts).toEqual([
      { key: '${sortSample}', order: 'asc' },
    ]);
  });

  it('每页条数进 URL：只认 5 / 10 / 20 / 50，坏值回默认档', () => {
    // 下拉档位与默认档都出自同一份常量，页面与 URL 不会各说各话
    expect([...${n.entity.toUpperCase()}_PAGE_SIZE_OPTIONS]).toEqual([5, 10, 20, 50]);
    expect(read${entity}UrlState({ pageSize: '20' }).pageSize).toBe(20);
    expect(read${entity}UrlState({ pageSize: '7' }).pageSize).toBe(
      ${n.entity.toUpperCase()}_PAGE_SIZE,
    );
    expect(read${entity}UrlState({}).pageSize).toBe(${n.entity.toUpperCase()}_PAGE_SIZE);

    expect(
      to${entity}UrlQuery({
        ...DEFAULT_${n.entity.toUpperCase()}_FILTER,
        page: 1,
        pageSize: 50,
        sorts: [],
      }).pageSize,
    ).toBe('50');
    // 默认档位不写进链接：老链接没有这个参数，行为不变
    expect(
      to${entity}UrlQuery({
        ...DEFAULT_${n.entity.toUpperCase()}_FILTER,
        page: 1,
        pageSize: ${n.entity.toUpperCase()}_PAGE_SIZE,
        sorts: [],
      }).pageSize,
    ).toBeUndefined();
  });

  it('换每页条数回到第 1 页，快照与结果同步；restore 也认链接里的档位', () => {
    const store = create${entity}ListStore();
    store.setPage(2);
    store.setPageSize(20);
    let snap = store.get();
    expect(snap.page).toBe(1);
    expect(snap.pageSize).toBe(20);
    expect(snap.result.pageSize).toBe(20);

    // 档位外的值当没点：页面不会被一个怪参数从 20 打回默认
    store.setPageSize(7);
    expect(store.get().pageSize).toBe(20);

    // restore 认链接里的档位；样例只有 6 条，10 条/页时页码回夹到 1
    store.restore({ ...DEFAULT_${n.entity.toUpperCase()}_FILTER, page: 2, pageSize: 10, sorts: [] });
    snap = store.get();
    expect(snap.page).toBe(1);
    expect(snap.pageSize).toBe(10);
    expect(snap.result.pageSize).toBe(10);

    // 5 条/页时第 2 页是实的，页码原样还原
    store.restore({ ...DEFAULT_${n.entity.toUpperCase()}_FILTER, page: 2, pageSize: 5, sorts: [] });
    snap = store.get();
    expect(snap.page).toBe(2);
    expect(snap.pageSize).toBe(5);
    expect(snap.result.pageSize).toBe(5);
  });

  it('restore 一次还原筛选、页码与排序，结果页跟着走', () => {
    const store = create${entity}ListStore();
    store.restore({
      ...DEFAULT_${n.entity.toUpperCase()}_FILTER,
      keyword: '${n.entityLabel}',
      page: 1,
      sorts: [{ key: '${sortSample}', order: 'asc' }],
    });
    const snap = store.get();
    expect(snap.filter.keyword).toBe('${n.entityLabel}');
    expect(snap.page).toBe(1);
    expect(snap.result.page).toBe(1);
    expect(snap.sort).toEqual([{ key: '${sortSample}', order: 'asc' }]);
  });

  it('点表头循环排序：升序 → 降序 → 取消，排序变化回到第 1 页', () => {
    const store = create${entity}ListStore();
    store.setPage(2);
    store.setSort('${sortSample}');
    expect(store.get().sort).toEqual([{ key: '${sortSample}', order: 'asc' }]);
    expect(store.get().page).toBe(1);
    store.setSort('${sortSample}');
    expect(store.get().sort).toEqual([{ key: '${sortSample}', order: 'desc' }]);
    store.setSort('${sortSample}');
    expect(store.get().sort).toEqual([]);
  });

  it('Shift 点表头：追加第二列，再点改方向、第三次去掉', () => {
    const store = create${entity}ListStore();
    store.setSort('${sortSample}');
    store.setSort('${firstEnum.key}', true);
    expect(store.get().sort).toEqual([
      { key: '${sortSample}', order: 'asc' },
      { key: '${firstEnum.key}', order: 'asc' },
    ]);
    // 追加不改变第一列的顺序，页码也回到 1
    expect(store.get().page).toBe(1);

    store.setSort('${firstEnum.key}', true);
    expect(store.get().sort[1]).toEqual({ key: '${firstEnum.key}', order: 'desc' });
    store.setSort('${firstEnum.key}', true);
    expect(store.get().sort.map((entry) => entry.key)).toEqual(['${sortSample}']);

    // 普通点击换列：只留这一列，从升序开始
    store.setSort('${firstEnum.key}');
    expect(store.get().sort).toEqual([{ key: '${firstEnum.key}', order: 'asc' }]);
  });

  it('多列排序：主列相同才看次列，次列方向独立生效', () => {
    const base = ${n.entity.toUpperCase()}_CATALOG[0];
    const second = ${n.entity.toUpperCase()}_CATALOG[1];
    const rows = [
      { ...base, id: 'Z-1', ${firstEnum.key}: ${q(firstEnum.options[0].value)} },
      { ...second, id: 'A-2', ${firstEnum.key}: ${q(firstEnum.options[0].value)} },
    ];
    const sorted = sort${entity}s(rows, [
      { key: '${firstEnum.key}', order: 'asc' },
      { key: 'id', order: 'desc' },
    ]);
    // 主列一样，次列按 id 降序；只看第一列应该是按原序稳定排列
    expect(sorted.map((item) => item.id)).toEqual(['Z-1', 'A-2']);
  });

  it('本地排序：${numberFields.length > 0 ? '数字按大小' : '文本按本地化顺序'}，取消排序回到原序', () => {
    const asc = sort${entity}s(${n.entity.toUpperCase()}_CATALOG, {
      key: '${sortSample}',
      order: 'asc',
    });
    const values = asc.map((item) => item.${sortSample});
    expect(values).toEqual([...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    expect(sort${entity}s(${n.entity.toUpperCase()}_CATALOG, null).map((item) => item.id)).toEqual(
      ${n.entity.toUpperCase()}_CATALOG.map((item) => item.id),
    );
  });

  it('导出跟着当前排序走，而不是原序', async () => {
    const store = create${entity}ListStore();
    store.setSort('${sortSample}');
    const exported = await store.exportRows();
    const values = exported.map((item) => item.${sortSample});
    const expected = [...values].sort((a, b) =>
      typeof a === 'number' && typeof b === 'number'
        ? a - b
        : String(a).localeCompare(String(b), 'zh-Hans-CN'),
    );
    expect(values).toEqual(expected);
  });

  it('服务端导出：一次请求交给 exportSource，带上筛选与排序，不带分页', async () => {
    const queries: ${entity}ExportQuery[] = [];
    const store = create${entity}ListStore(
      undefined,
      undefined,
      undefined,
      undefined,
      (query) => {
        queries.push(query);
        return Promise.resolve([${n.entity.toUpperCase()}_CATALOG[0]]);
      },
    );
    store.set${cap(enumFields[0].key)}(${q(firstEnum.options[0].value)});
    store.setSort('${sortSample}');

    const rows = await store.exportRows();

    // 页面拿到的就是后端那批，不再二次筛选或排序
    expect(rows.map((item) => item.id)).toEqual([${n.entity.toUpperCase()}_CATALOG[0].id]);
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatchObject({
      ${firstEnum.key}: ${q(firstEnum.options[0].value)},
      sorts: '${sortSample}:asc',
    });
    // 导出不分页，也就不会把 page/pageSize 传给后端
    expect(queries[0]).not.toHaveProperty('page');
    expect(queries[0]).not.toHaveProperty('pageSize');
  });

  it('服务端出 CSV：列与顺序、选中 id 一起交给后端，回文本原样返回', async () => {
    const calls: Array<{
      query: ${entity}ExportQuery;
      columns: ${entity}CsvColumn[];
      ids: string[];
    }> = [];
    const store = create${entity}ListStore(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      (query, columns, ids) => {
        calls.push({ query, columns: [...columns], ids: [...ids] });
        return Promise.resolve('编号,工单标题\\r\\n' + first.id + ',x');
      },
    );
    store.set${cap(enumFields[0].key)}(${q(firstEnum.options[0].value)});

    const text = await store.exportCsv(
      [
        { key: 'id', label: '编号' },
        { key: '${sortSample}', label: '自定义表头' },
      ],
      [first.id],
    );

    expect(text).toBe('编号,工单标题\\r\\n' + first.id + ',x');
    expect(calls).toHaveLength(1);
    // 列与顺序原样带过去：页面藏了哪几列、怎么排，文件就跟屏幕一致
    expect(calls[0]?.columns).toEqual([
      { key: 'id', label: '编号' },
      { key: '${sortSample}', label: '自定义表头' },
    ]);
    expect(calls[0]?.ids).toEqual([first.id]);
    expect(calls[0]?.query).toMatchObject({ ${firstEnum.key}: ${q(firstEnum.options[0].value)} });
  });

  it('服务端出不了文件就回 null：没给 csvSource、后端回 null、请求报错都一样', async () => {
    expect(await create${entity}ListStore().exportCsv([{ key: 'id', label: '编号' }])).toBeNull();
    const quiet = create${entity}ListStore(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      () => Promise.resolve(null),
    );
    expect(await quiet.exportCsv([{ key: 'id', label: '编号' }])).toBeNull();
    const broken = create${entity}ListStore(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      () => Promise.reject(new Error('GET /export 失败：HTTP 404')),
    );
    expect(await broken.exportCsv([{ key: 'id', label: '编号' }])).toBeNull();
  });

  it('视图：读账号上的列表时去问号、按 id 去重，坏条目丢掉', () => {
    const views = parse${entity}Views([
      { id: 'v-1', name: '  第一条  ', search: '?page=2' },
      { id: 'v-1', name: '重复的', search: 'page=3' },
      { id: 'v-2', name: 'x'.repeat(31), search: 'page=4' },
      { id: 'v-3', name: '', search: '' },
      { name: '按名字兜底', search: 'page=5' },
      null,
    ]);
    expect(views.map((view) => view.name)).toEqual(['第一条', '按名字兜底']);
    expect(views[0]).toEqual({ id: 'v-1', name: '第一条', search: 'page=2', pinned: false });
    expect(views[1].id).toBe('按名字兜底');
  });

  it('视图：不是数组或条目不成形，一律当没存过', () => {
    expect(parse${entity}Views(null)).toEqual([]);
    expect(parse${entity}Views({ id: 'v-1' })).toEqual([]);
    expect(parse${entity}Views([{ id: 'v-9' }])).toEqual([]);
  });

  it('共享视图：结构照样校验，按 id 回查发布者并标出「是不是我发的」', () => {
    const shared = parse${entity}SharedViews(
      [
        { id: 'v-1', name: '一号', search: 'status=open', owner: 'u-admin', ownerName: '管理员' },
        { id: 'v-2', name: '二号', search: '', owner: 'u-editor', ownerName: '林一' },
        // 坏条目（没名字）连同它的 owner 一起丢掉，不能靠下标错位把别人认成自己
        { id: 'v-3', owner: 'u-admin' },
      ],
      'u-admin',
    );
    expect(shared.map((view) => view.id)).toEqual(['v-1', 'v-2']);
    expect(shared[0]).toMatchObject({ owner: 'u-admin', ownerName: '管理员', mine: true });
    expect(shared[1]).toMatchObject({ owner: 'u-editor', mine: false });
    // 没登录 / 旧数据没 owner：谁也不算「我的」；没 rev 的旧条一律当 0 版
    expect(parse${entity}SharedViews([{ id: 'v-4', name: '四号' }], '')).toEqual([
      {
        id: 'v-4',
        name: '四号',
        search: '',
        pinned: false,
        owner: '',
        ownerName: '',
        mine: false,
        rev: 0,
      },
    ]);
    // rev 读得回来：发布过两次的那条是第 2 版
    expect(
      parse${entity}SharedViews([{ id: 'v-5', name: '五号', owner: 'u-admin', rev: 2 }], 'u-admin')[0]
        ?.rev,
    ).toBe(2);
    expect(parse${entity}SharedViews(null, 'u-admin')).toEqual([]);
  });

  it('视图：存一个挪到最前、同 id 覆盖，删掉只少那一条', () => {
    const base = parse${entity}Views([{ id: 'v-1', name: '一号', search: 'page=2', pinned: true }]);
    const next = upsert${entity}View(base, {
      id: 'v-2',
      name: '二号',
      search: '',
      pinned: false,
    });
    expect(next.map((view) => view.id)).toEqual(['v-2', 'v-1']);
    expect(
      upsert${entity}View(next, { id: 'v-1', name: '一号改', search: 'page=3', pinned: false })[0],
    ).toEqual({ id: 'v-1', name: '一号改', search: 'page=3', pinned: true });
    expect(remove${entity}View(next, 'v-2').map((view) => view.id)).toEqual(['v-1']);
  });

  it('视图：置顶的排到前面、组内保持原顺序，取消置顶就回原位', () => {
    const base = parse${entity}Views([
      { id: 'v-1', name: '一号', search: 'page=2' },
      { id: 'v-2', name: '二号', search: '' },
      { id: 'v-3', name: '三号', search: 'keyword=a' },
    ]);
    const pinned = pin${entity}View(base, 'v-2', true);
    expect(pinned.map((view) => view.id)).toEqual(['v-2', 'v-1', 'v-3']);
    expect(pinned[0]?.pinned).toBe(true);
    // 再置顶一次不动（幂等），取消之后回到原来的相对顺序
    expect(pin${entity}View(pinned, 'v-2', true)).toEqual(pinned);
    expect(pin${entity}View(pinned, 'v-2', false).map((view) => view.id)).toEqual([
      'v-2',
      'v-1',
      'v-3',
    ]);
    // 两条都置顶时，组内按置顶先后排
    expect(
      pin${entity}View(pinned, 'v-3', true).map((view) => view.id),
    ).toEqual(['v-2', 'v-3', 'v-1']);
    expect(pin${entity}View(base, 'v-9', true)).toEqual(base);
  });

  it('视图：上移下移不跨置顶线，置顶那条也不会被挤下去', () => {
    const base = pin${entity}View(
      parse${entity}Views([
        { id: 'v-1', name: '一号', search: 'page=2' },
        { id: 'v-2', name: '二号', search: '' },
      ]),
      'v-2',
      true,
    );
    expect(base.map((view) => view.id)).toEqual(['v-2', 'v-1']);
    // 未置顶的往上挤，会跨过置顶线——原样退回
    expect(move${entity}View(base, 'v-1', -1)).toEqual(base);
    // 置顶的想往下走，同样不跨
    expect(move${entity}View(base, 'v-2', 1)).toEqual(base);
  });

  it('视图：改名只换名字、不动顺序；空名、超长、撞名、找不到 id 都原样返回', () => {
    const base = parse${entity}Views([
      { id: 'v-1', name: '一号', search: 'page=2' },
      { id: 'v-2', name: '二号', search: '' },
    ]);
    const renamed = rename${entity}View(base, 'v-2', '  二号改  ');
    expect(renamed.map((view) => view.name)).toEqual(['一号', '二号改']);
    expect(renamed.map((view) => view.id)).toEqual(['v-1', 'v-2']);
    expect(renamed[1].search).toBe('');
    expect(rename${entity}View(renamed, 'v-2', '   ')).toEqual(renamed);
    expect(rename${entity}View(renamed, 'v-2', 'x'.repeat(31))).toEqual(renamed);
    expect(rename${entity}View(renamed, 'v-2', '一号')).toEqual(renamed);
    expect(rename${entity}View(renamed, 'v-9', '新名')).toEqual(renamed);
  });

  it('视图：挪一位只和邻居换位置，到边界或找不到 id 原样返回', () => {
    const base = parse${entity}Views([
      { id: 'v-1', name: '一号', search: 'page=2' },
      { id: 'v-2', name: '二号', search: '' },
      { id: 'v-3', name: '三号', search: 'keyword=a' },
    ]);
    expect(move${entity}View(base, 'v-2', -1).map((view) => view.id)).toEqual([
      'v-2',
      'v-1',
      'v-3',
    ]);
    expect(move${entity}View(base, 'v-2', 1).map((view) => view.id)).toEqual([
      'v-1',
      'v-3',
      'v-2',
    ]);
    // 内容跟着走，名字和查询串都不丢
    expect(move${entity}View(base, 'v-2', -1)[0]).toEqual({
      id: 'v-2',
      name: '二号',
      search: '',
      pinned: false,
    });
    expect(move${entity}View(base, 'v-1', -1)).toEqual(base);
    expect(move${entity}View(base, 'v-3', 1)).toEqual(base);
    expect(move${entity}View(base, 'v-9', 1)).toEqual(base);
    expect(move${entity}View(base, 'v-2', 0)).toEqual(base);
  });

  it('视图：名字由筛选拼出来，空筛选回「全部」', () => {
    expect(describe${entity}Filter(DEFAULT_${n.entity.toUpperCase()}_FILTER)).toBe(
      '全部${n.entityLabel}',
    );
    expect(
      describe${entity}Filter({
        ...DEFAULT_${n.entity.toUpperCase()}_FILTER,
        keyword: ' ${n.entityLabel} ',
        ${plainEnum.key}: ${q(plainEnumValue)},
      }),
    ).toBe('搜索“${n.entityLabel}” · ${viewPlainLabel}');
  });

  it('视图名跟着语言走：给 translator 就用字典里的词，不给仍是中文', () => {
    const dict: Record<string, string> = {
      ${q(`${n.fileBase}.ui.viewNameKeyword`)}: 'Search “{keyword}”',
      ${q(`${n.fileBase}.enum.${plainEnum.key}.${plainEnumValue}`)}: 'Picked',
      ${q(`${n.fileBase}.ui.listSeparator`)}: ', ',
      ${q(`${n.fileBase}.ui.viewNameAll`)}: 'All picked',
    };
    const t = (key: string, params?: Record<string, string | number>) =>
      (dict[key] ?? key).replace(/\\{(\\w+)\\}/g, (whole, name: string) =>
        params?.[name] === undefined ? whole : String(params[name]),
      );
    expect(describe${entity}Filter(DEFAULT_${n.entity.toUpperCase()}_FILTER, t)).toBe('All picked');
    expect(
      describe${entity}Filter({ ...DEFAULT_${n.entity.toUpperCase()}_FILTER, keyword: 'q' }, t),
    ).toBe('Search “q”');
    expect(
      describe${entity}Filter(
        { ...DEFAULT_${n.entity.toUpperCase()}_FILTER, ${plainEnum.key}: ${q(plainEnumValue)} },
        t,
      ),
    ).toBe('Picked');
  });
${viewMultiBlock}${rangeTestBlock}${hiddenTestBlock}${overdueTestBlock}${csvImportTestBlock}});
${cascadeTests}`;
}

/* ---------------------------------- 页面 ---------------------------------- */

/**
 * 业务文案表：页面里「随 spec 变」的那些字。
 * 键固定为 `<key>.<用途>`：页面级 title/emptyText、列名 `field.<字段>`、
 * 枚举标签 `enum.<字段>.<值>`、以及 `col.* / stat.* / ui.* / action.*` 这组固定用途。
 * 中文取 spec，英文取 spec.i18n.enUS（缺哪条就在英文界面退回中文）。
 * 表单弹层、详情页的字段名与校验消息还没进来，见 README「语言切换」的边界。
 */
function messagesSource(n) {
  const en = n.i18n?.enUS ?? {};
  const enFields = en.fields ?? {};
  const enEnums = en.enums ?? {};
  const enUi = en.ui ?? {};
  const enForm = en.form ?? {};
  const enSections = en.sections ?? {};
  // 反向区每块的英文：i18n.enUS.reverse.<业务 key> = { title, empty }
  const enReverse = en.reverse ?? {};
  // 校验消息的十个键位：中文写全，英文按 spec.i18n.enUS.validation 给，缺的退回中文
  const validationZh = [
    ['required', '{label}不能为空'],
    ['lengthRange', '{label}需要 {min}-{max} 个字'],
    ['tooLong', '{label}最多 {max} 个字'],
    ['tooShort', '{label}至少 {min} 个字'],
    ['notNumber', '{label}得填数字'],
    ['numberRange', '{label}需要在 {min}-{max} 之间'],
    ['numberTooBig', '{label}不能大于 {max}'],
    ['numberTooSmall', '{label}不能小于 {min}'],
    ['dateFormat', '{label}要写成 2026-12-01 这种格式'],
    ['duplicate', '{label}「{value}」已存在'],
  ];
  const enValidation = en.validation ?? {};
  const enRules = en.rules ?? {};
  const rows = (list) =>
    list
      .map(([key, text]) => {
        // `@nav` 是唯一不带业务前缀的键：导航栏全应用共用 nav.<key> 这一格
        const full = key === '@nav' ? `nav.${n.fileBase}` : `${n.fileBase}.${key}`;
        return `    '${full}': ${JSON.stringify(text)},`;
      })
      .join('\n');
  // 段标题去重：spec 里同一个 section 写了很多次，字典里只留一条
  const sectionNames = [...new Set(n.fields.map((field) => field.section).filter(Boolean))];
  // 表单字段的 placeholder / hint：有没有写都记一条，没写的是「按目标业务拼」的默认句
  const formRows = (field) => {
    const isRelation = field.type === 'relation';
    const placeholder = isRelation
      ? (field.placeholder ?? `选择${field.related.label}档案`)
      : (field.placeholder ?? '');
    const hint = isRelation
      ? (field.hint ?? `关联${field.related.label}档案，可不填`)
      : (field.hint ?? '');
    const list = [];
    if (placeholder !== '') list.push([`form.${field.key}.placeholder`, placeholder]);
    if (hint !== '') list.push([`form.${field.key}.hint`, hint]);
    if (field.search) {
      list.push([
        `form.${field.key}.searchPlaceholder`,
        field.search.placeholder ?? `输入${field.related.label}名称搜索`,
      ]);
      list.push([
        `form.${field.key}.searchEmpty`,
        field.search.emptyHint ?? `没搜到${field.related.label}`,
      ]);
    }
    return list;
  };

  const zh = [
    // 导航栏那一格：路由 key 是 <key>，界面查 nav.<key>
    ['@nav', n.navLabel],
    ['title', n.title],
    ['subtitle', n.subtitle ?? ''],
    ['listTitle', `${n.entityLabel}列表`],
    ['emptyText', `没有匹配的${n.entityLabel}，试试放宽筛选条件`],
    ['keywordHint', n.keywordHint],
    ['detailTitle', `${n.entityLabel}详情`],
    ['detailSubtitle', '由 gen:feature 生成；编辑用的是与列表页同一个弹层'],
    ['backLabel', '返回列表'],
    ['editLabel', `编辑${n.entityLabel}`],
    // 固定用途
    ['col.id', '编号'],
    ['col.updatedAt', '更新'],
    ['stat.total', '共'],
    ['stat.unit', n.unit],
    ['ui.allOf', '全部{label}'],
    ['ui.rangeFrom', '起'],
    ['ui.rangeTo', '止'],
    ['action.edit', '修改'],
    ['action.delete', '删除'],
    ['action.deleteConfirm', '删除后不可恢复，确定删除「{name}」？'],
    ['ui.batchEdit', '批量修改'],
    ['ui.batchField', '要改的字段'],
    ['ui.batchValue', '改成'],
    ['ui.batchHeader', '批量改{label}'],
    ['ui.batchHeaderMany', '批量改 {count} 个字段'],
    ['ui.batchAdd', '再加一个字段'],
    ['ui.batchRemove', '移除'],
    ['ui.batchPickValue', '有一项还没选值'],
    ['ui.batchFailed', '批量修改失败，请稍后重试'],
    ['ui.batchConfirm', '确定修改'],
    ['ui.batchHint', '选中的 {count} 条一起改，更新日期刷新为今天。'],
    // 列表页的编排文案：区块标题、工具栏、视图条
    ['ui.overview', '概览'],
    ['ui.filters', '筛选'],
    ['ui.resetFilters', '重置条件'],
    ['ui.create', `新建${n.entityLabel}`],
    ['ui.export', '导出 CSV'],
    ['ui.cancelExport', '取消'],
    // CSV 导入：入口按钮、弹层、预览与问题清单。句子里只留占位，具体数字由页面填
    ['ui.import', '导入 CSV'],
    ['ui.importTitle', `从 CSV 导入${n.entityLabel}`],
    ['ui.importHint', '表头用导出的列名即可；客户这类关联列填编号或名字都行'],
    ['ui.importPick', '选择 CSV 文件'],
    ['ui.importPicked', '已读取「{name}」'],
    ['ui.importTemplate', '下载模板'],
    ['ui.importTemplateHint', '模板带一行示例，改掉或删掉再导入'],
    ['ui.importReady', '{count} 行可以导入'],
    ['ui.importIssues', '{count} 行有问题，改好再导'],
    ['ui.importLine', '第 {line} 行'],
    ['ui.importIgnored', '这几列没认出来：{columns}'],
    ['ui.importConfirm', '导入 {count} 条'],
    ['ui.importEmpty', '文件里没有可导入的数据行'],
    ['ui.importIdle', '选好文件后，这里先列出能导入的与要改的，确认无误再落库'],
    ['ui.importNoHeader', '第一行得是表头，需要的列：{columns}'],
    ['ui.importLimit', '一次最多 {limit} 行，后面的没读'],
    ['ui.importBadEnum', '{value} 不是{field}的取值'],
    ['ui.importBadRelation', '{value} 找不到对应的{field}'],
    ['ui.importDone', '已导入 {count} 条'],
    ['ui.importPartial', '导入 {ok} 条，{bad} 条被服务端拒掉'],
    ['ui.importRejected', '第 {line} 行：{message}'],
    ['ui.importFailed', '导入失败，请稍后重试'],
    ['ui.viewPlaceholder', '选择视图'],
    ['ui.saveView', '存为视图'],
    ['ui.renameView', '重命名'],
    ['ui.pinView', '置顶'],
    ['ui.unpinView', '取消置顶'],
    ['ui.moveUp', '上移'],
    ['ui.moveDown', '下移'],
    ['ui.deleteView', '删除视图'],
    // 整屏预置：把这一屏的查询串打包成一段可粘贴的文本，别人粘回来就复原同一屏
    ['ui.presetCopy', '分享这一屏'],
    ['ui.presetPaste', '套用预置'],
    ['ui.presetCopied', '这一屏的设置已复制，发给同事就行'],
    ['ui.presetEmpty', '这一屏还是默认状态，没有可分享的设置'],
    ['ui.presetTitle', '套用同事的预置'],
    ['ui.presetHint', '把同事发来的那一段整段贴进来 —— 前后多几个字也认'],
    ['ui.presetPlaceholder', '粘贴到这里'],
    ['ui.presetApply', '套用'],
    ['ui.presetApplied', '已套用同事的预置'],
    ['ui.presetInvalid', '这段预置读不懂，确认一下是不是同事发的那一段'],
    // 操作单历史：回执关掉之后，「我刚改过什么」还从这里翻得到
    ['ui.batchHistory', '操作单历史'],
    ['ui.batchHistoryTitle', '操作单历史'],
    ['ui.batchHistoryHint', '最近 24 小时你自己改过的批次；撤过、过期的也留着，只是不能再撤'],
    ['ui.batchHistoryEmpty', '还没有批量改过'],
    ['ui.batchHistoryClose', '关掉'],
    ['ui.batchHistoryReverted', '已撤回'],
    ['ui.batchHistoryExpired', '已过期'],
    ['ui.batchHistoryCount', '{count} 条'],
    ['ui.total', '合计'],
    ['ui.totalHint', '全部 {count} 条合计'],
    // 表单弹层与详情页
    ['ui.editTitle', `编辑${n.entityLabel} · {id}`],
    ['ui.loadFailed', '加载失败'],
    ['ui.saveFailed', '保存失败，请稍后重试'],
    // 成功也要出声：以前写成功就悄悄关弹层，人分不清「成了」和「没反应」
    ['ui.created', '已新建「{name}」'],
    ['ui.saved', '已保存「{name}」'],
    ['ui.deleted', '已删除「{name}」'],
    ['ui.batchUpdated', '已更新 {count} 条'],
    ['ui.batchDeleted', '已删除 {count} 条'],
    // 批量改的回执与整批撤回：{summary} 是「优先级 P0 紧急、状态 处理中」这种拼出来的说法
    ['ui.batchUndoText', '刚把 {count} 条改成{summary}'],
    ['ui.batchUndo', '撤回这次批量'],
    ['ui.batchUndoing', '撤回中…'],
    ['ui.batchUndoDone', '已撤回 {count} 条'],
    ['ui.batchUndoPartial', '撤回 {done} 条；{skipped} 条已被人改过，没动它们'],
    ['ui.batchUndoDismiss', '知道了'],
    ['ui.batchUndoFailed', '这批退不回去了：{reason}'],
    ['ui.conflictHint', '这条已被别人改过；你改的那版还在，要覆盖对方的改动就点「仍然保存我的」'],
    ['ui.forceSave', '仍然保存我的'],
    ['ui.forceSaveNote', '会覆盖对方先提交的改动'],
    ['ui.reloadHint', '保存后会重新读取这一条'],
    ['ui.relationPick', '选择{label}档案'],
    ['ui.relationHint', '关联{label}档案，可不填'],
    ['ui.relationSearch', '输入{label}名称搜索'],
    ['ui.relationSearchEmpty', '没搜到{label}'],
    ['ui.listSeparator', '、'],
    ['ui.notAllowed', '无权查看'],
    // 附件：列表列只出「2 个附件」，详情里空的时候给一句「无附件」而不是一个破折号
    ...(n.groups.attachmentFields.length > 0
      ? [
          ['ui.attachmentCount', '{count} 个附件'],
          ['ui.noAttachment', '无附件'],
        ]
      : []),
    ['ui.emptyCell', '—'],
    ['ui.id', '编号'],
    ['ui.updatedAtFull', '更新时间'],
    // 存视图时输入框里预填的名字：这句以前是在领域层拿中文硬拼的
    ['ui.viewNameKeyword', '搜索“{keyword}”'],
    ['ui.viewNameAll', `全部${n.entityLabel}`],
    // 链接带来的上下文那一行（「只看这一家的工单」+「看全部」）：只有声明了隐藏筛选才有
    ...((n.groups.hiddenFilterFields ?? []).length > 0
      ? [
          ['ui.scopeNote', `只看「{name}」的${n.entityLabel}`],
          ['ui.scopeClear', `看全部${n.entityLabel}`],
        ]
      : []),
    // 逾期筛选那一格：中文两档，'只看逾期' 直接用 spec 写在字段上的 label，不在两处各写一遍
    ...(n.overdue
      ? [
          ['ui.overdueAll', '不限'],
          ['ui.overdueOnly', n.overdue.overdue.label],
        ]
      : []),
    // 处理记录：标题与空态来自 spec，句子（谁把什么改成什么）在这；英文查 i18n.enUS.ui
    ...(n.activity
      ? [
          ['activity.title', n.activity.title],
          ['ui.activityEmpty', n.activity.emptyText],
          ['ui.activityFailed', '这一栏没取到，稍后再看'],
          ['ui.activityCount', '共 {count} 条'],
          ['ui.activityAnonymous', '有人'],
          // 按字段筛流水：选项里的「全部」与筛空的提示
          ['ui.activityAllFields', '全部字段'],
          ['ui.activityFilterEmpty', '这个字段还没有改动记录'],
          // 中文没有词间空格：把{field}贴着写；值两侧留空格，数字与汉字才不挤在一起
          ['ui.activityLine', '{actor}把{field}从 {from} 改成 {to}'],
          // 撤回：按钮、进行中、成功回执、悬停说明、失败兜底
          ['ui.revert', '撤回'],
          ['ui.reverting', '撤回中…'],
          ['ui.reverted', '已把{field}撤回'],
          ['ui.revertHint', '改回这次改动之前的取值'],
          ['ui.revertFailed', '撤回没成功，稍后再试'],
          // 导出：按钮与文件里的五个列名（导出的是给人看的表，列名说人话）
          ['ui.activityExport', '导出 CSV'],
          ['activity.colAt', '时间'],
          ['activity.colActor', '操作人'],
          ['activity.colField', '字段'],
          ['activity.colFrom', '原值'],
          ['activity.colTo', '新值'],
        ]
      : []),
    // 反向区：每块一个小标题、一句空态，外加「看全部 N 条」——中文在这，英文查 i18n.enUS.reverse.<key>
    ...(n.reverses ?? []).flatMap((reverse) => [
      [`ui.reverse.${reverse.key}.title`, reverse.title],
      [`ui.reverse.${reverse.key}.empty`, reverse.emptyText],
    ]),
    ...((n.reverses ?? []).length > 0 ? [['ui.relatedMore', '看全部 {count} 条']] : []),
    ...((n.reverses ?? []).length > 0 ? [['ui.relatedFailed', '这一栏没取到，稍后再看']] : []),
    // ui-kit 自己那几句：加载中、重试、已选、列设置计数、分页脚注、行内标语
    ['ui.loading', '正在加载数据…'],
    ['ui.retry', '重试'],
    ['ui.usedByPrefix', '在用这几条：'],
    ['ui.selectedCount', '已选 {n} 条'],
    ['ui.clearSelection', '清空选择'],
    ['ui.columnSettings', '列设置 · {visible}/{total}'],
    ['ui.columnReset', '恢复默认'],
    ['ui.columnResize', '拖动调整列宽'],
    ['ui.operations', '操作'],
    ['ui.pager', '第 {page} / {pages} 页，共 {total} 条'],
    ['ui.saving', '保存中…'],
    ['ui.conflict', '已被别人改过'],
    ['ui.conflictTitle', '服务端说这条已被别人改过，列表已刷新成最新'],
    ['ui.searchShortcut', '按一下聚焦搜索'],
    // 「复制链接」：按钮本身与两秒回执（成功 / 失败）
    ['ui.share', '复制链接'],
    ['ui.shareDone', '链接已复制'],
    ['ui.shareFail', '复制失败'],
    // 就地改一格：悬停提示、改完的回执、拒绝时的兜底（具体原因优先用服务端那句）
    ['ui.cellEditHint', '点一下就地改这一格'],
    ['ui.cellSaved', '改好了'],
    ['ui.cellFailed', '这一格没改成，稍后再试'],
    ['ui.groupBy', '分组'],
    ['ui.groupNone', '不分组'],
    // 共享视图：发布给同事、撤回、两句回执与只读说明
    ['ui.shareView', '共享给同事'],
    ['ui.unshareView', '取消共享'],
    ['ui.sharedOn', '已共享给同事'],
    ['ui.sharedOff', '已取消共享'],
    ['ui.sharedFail', '共享失败：需要这个集合的写权限'],
    ['ui.sharedConflict', '这条视图刚被别人改过，没覆盖；刷新后再试'],
    ['ui.sharedHint', '同事共享的视图，只能套用'],
    ['ui.sharedBy', '由 {name} 共享，只能套用'],
    // 逐条 CAS 撞车：谁改的、我这版要不要盖上去
    ['ui.viewCasTitle', '这条共享视图刚被别人改过'],
    ['ui.viewCasGoneTitle', '这条共享视图刚被别人撤掉了'],
    ['ui.viewCasHint', '按「用我这版覆盖」会把他的改动盖掉；也可以先放弃，看看他改成了什么'],
    ['ui.viewCasGoneHint', '他已经不再共享这条了：要么你重新发布一份，要么就算了'],
    ['ui.viewCasKeepMine', '用我这版覆盖'],
    ['ui.viewCasKeeping', '正在覆盖…'],
    ['ui.viewCasDiscard', '放弃，看他的'],
    ['ui.viewCasDropped', '已改成他那版'],
    ['ui.viewCasUnshareHint', '他刚改过这条：照样撤会把他的改动一起撤掉'],
    ['ui.viewCasUnshareAnyway', '照样撤掉'],
    // 详情页上下条：两个方向的名字 + 中间那句位置说明
    ['ui.prevItem', '上一条'],
    ['ui.nextItem', '下一条'],
    ['ui.positionIn', '第 {index} / {total} 条'],
    // 控件自己的空占位：字段没写 placeholder 时用
    ['ui.datePlaceholder', '请选择日期'],
    ['ui.selectPlaceholder', '请选择'],
    ['ui.batchDelete', '批量删除'],
    ['ui.batchDeleteConfirm', '删除后不可恢复，确定删除选中的 {count} 条？'],
    // 弹层底部那两个按钮：FormSection 的 submitLabel / cancelLabel，默认值是中文
    ['ui.save', '保存'],
    ['ui.cancel', '取消'],
    // 字段名与枚举标签
    ...n.fields.map((field) => [`field.${field.key}`, field.label]),
    ...n.fields.flatMap((field) =>
      (field.options ?? []).map((option) => [`enum.${field.key}.${option.value}`, option.label]),
    ),
    // 表单弹层的占位与说明、段标题
    ...n.fields.flatMap(formRows),
    ...sectionNames.map((name) => [`section.${name}`, name]),
    // 校验消息与跨字段规则：句子全在这里，领域层只引键（见 validate<Entity>Draft）
    ...validationZh.map(([key, text]) => [`validation.${key}`, text]),
    ...(n.rules ?? []).map((rule) => [`rule.${rule.message}`, rule.message]),
  ];

  // 英文侧：页面级键同名；固定用途在 spec 里只写 id / total / edit 这种短名，这里补全前缀
  const uiKeys = [
    ['col.id', 'id'],
    ['col.updatedAt', 'updatedAt'],
    ['stat.total', 'total'],
    ['stat.unit', 'unit'],
    ['ui.allOf', 'allOf'],
    ['ui.rangeFrom', 'rangeFrom'],
    ['ui.rangeTo', 'rangeTo'],
    ['action.edit', 'edit'],
    ['action.delete', 'delete'],
    ['action.deleteConfirm', 'deleteConfirm'],
    ['ui.batchEdit', 'batchEdit'],
    ['ui.batchField', 'batchField'],
    ['ui.batchValue', 'batchValue'],
    ['ui.batchHeader', 'batchHeader'],
    ['ui.batchConfirm', 'batchConfirm'],
    ['ui.batchHint', 'batchHint'],
    ['ui.overview', 'overview'],
    ['ui.filters', 'filters'],
    ['ui.resetFilters', 'resetFilters'],
    ['ui.create', 'create'],
    ['ui.export', 'export'],
    ['ui.cancelExport', 'cancelExport'],
    ['ui.import', 'import'],
    ['ui.importTitle', 'importTitle'],
    ['ui.importHint', 'importHint'],
    ['ui.importPick', 'importPick'],
    ['ui.importPicked', 'importPicked'],
    ['ui.importTemplate', 'importTemplate'],
    ['ui.importTemplateHint', 'importTemplateHint'],
    ['ui.importReady', 'importReady'],
    ['ui.importIssues', 'importIssues'],
    ['ui.importLine', 'importLine'],
    ['ui.importIgnored', 'importIgnored'],
    ['ui.importConfirm', 'importConfirm'],
    ['ui.importEmpty', 'importEmpty'],
    ['ui.importIdle', 'importIdle'],
    ['ui.importNoHeader', 'importNoHeader'],
    ['ui.importLimit', 'importLimit'],
    ['ui.importBadEnum', 'importBadEnum'],
    ['ui.importBadRelation', 'importBadRelation'],
    ['ui.importDone', 'importDone'],
    ['ui.importPartial', 'importPartial'],
    ['ui.importRejected', 'importRejected'],
    ['ui.importFailed', 'importFailed'],
    ['ui.viewPlaceholder', 'viewPlaceholder'],
    ['ui.saveView', 'saveView'],
    ['ui.renameView', 'renameView'],
    ['ui.pinView', 'pinView'],
    ['ui.unpinView', 'unpinView'],
    ['ui.moveUp', 'moveUp'],
    ['ui.moveDown', 'moveDown'],
    ['ui.deleteView', 'deleteView'],
    ['ui.presetCopy', 'presetCopy'],
    ['ui.presetPaste', 'presetPaste'],
    ['ui.presetCopied', 'presetCopied'],
    ['ui.presetEmpty', 'presetEmpty'],
    ['ui.presetTitle', 'presetTitle'],
    ['ui.presetHint', 'presetHint'],
    ['ui.presetPlaceholder', 'presetPlaceholder'],
    ['ui.presetApply', 'presetApply'],
    ['ui.presetApplied', 'presetApplied'],
    ['ui.presetInvalid', 'presetInvalid'],
    ['ui.batchHistory', 'batchHistory'],
    ['ui.batchHistoryTitle', 'batchHistoryTitle'],
    ['ui.batchHistoryHint', 'batchHistoryHint'],
    ['ui.batchHistoryEmpty', 'batchHistoryEmpty'],
    ['ui.batchHistoryClose', 'batchHistoryClose'],
    ['ui.batchHistoryReverted', 'batchHistoryReverted'],
    ['ui.batchHistoryExpired', 'batchHistoryExpired'],
    ['ui.batchHistoryCount', 'batchHistoryCount'],
    ['ui.total', 'total'],
    ['ui.totalHint', 'totalHint'],
    ['ui.editTitle', 'editTitle'],
    ['ui.loadFailed', 'loadFailed'],
    ['ui.saveFailed', 'saveFailed'],
    ['ui.created', 'created'],
    ['ui.saved', 'saved'],
    ['ui.deleted', 'deleted'],
    ['ui.batchUpdated', 'batchUpdated'],
    ['ui.batchDeleted', 'batchDeleted'],
    ['ui.batchUndoText', 'batchUndoText'],
    ['ui.batchUndo', 'batchUndo'],
    ['ui.batchUndoing', 'batchUndoing'],
    ['ui.batchUndoDone', 'batchUndoDone'],
    ['ui.batchUndoPartial', 'batchUndoPartial'],
    ['ui.batchUndoDismiss', 'batchUndoDismiss'],
    ['ui.batchUndoFailed', 'batchUndoFailed'],
    ['ui.conflictHint', 'conflictHint'],
    ['ui.forceSave', 'forceSave'],
    ['ui.forceSaveNote', 'forceSaveNote'],
    ['ui.reloadHint', 'reloadHint'],
    ['ui.relationPick', 'relationPick'],
    ['ui.relationHint', 'relationHint'],
    ['ui.relationSearch', 'relationSearch'],
    ['ui.relationSearchEmpty', 'relationSearchEmpty'],
    ['ui.listSeparator', 'listSeparator'],
    ['ui.notAllowed', 'notAllowed'],
    ...(n.groups.attachmentFields.length > 0
      ? [
          ['ui.attachmentCount', 'attachmentCount'],
          ['ui.noAttachment', 'noAttachment'],
        ]
      : []),
    ['ui.emptyCell', 'emptyCell'],
    ['ui.id', 'id'],
    ['ui.updatedAtFull', 'updatedAtFull'],
    ['ui.viewNameKeyword', 'viewNameKeyword'],
    ['ui.viewNameAll', 'allLabel'],
    ...((n.groups.hiddenFilterFields ?? []).length > 0
      ? [
          ['ui.scopeNote', 'scopeNote'],
          ['ui.scopeClear', 'scopeClear'],
        ]
      : []),
    ...(n.overdue
      ? [
          ['ui.overdueAll', 'overdueAll'],
          ['ui.overdueOnly', 'overdueOnly'],
        ]
      : []),
    ...(n.activity
      ? [
          ['activity.title', 'activityTitle'],
          ['ui.activityEmpty', 'activityEmpty'],
          ['ui.activityFailed', 'activityFailed'],
          ['ui.activityCount', 'activityCount'],
          ['ui.activityAnonymous', 'activityAnonymous'],
          ['ui.activityLine', 'activityLine'],
          ['ui.revert', 'revert'],
          ['ui.reverting', 'reverting'],
          ['ui.reverted', 'reverted'],
          ['ui.revertHint', 'revertHint'],
          ['ui.revertFailed', 'revertFailed'],
          ['ui.activityAllFields', 'activityAllFields'],
          ['ui.activityFilterEmpty', 'activityFilterEmpty'],
          // 导出：按钮与文件表头五列
          ['ui.activityExport', 'activityExport'],
          ['activity.colAt', 'activityColAt'],
          ['activity.colActor', 'activityColActor'],
          ['activity.colField', 'activityColField'],
          ['activity.colFrom', 'activityColFrom'],
          ['activity.colTo', 'activityColTo'],
        ]
      : []),
    ['ui.loading', 'loading'],
    ['ui.retry', 'retry'],
    ['ui.usedByPrefix', 'usedByPrefix'],
    ['ui.selectedCount', 'selectedCount'],
    ['ui.clearSelection', 'clearSelection'],
    ['ui.columnSettings', 'columnSettings'],
    ['ui.columnReset', 'columnReset'],
    ['ui.columnResize', 'columnResize'],
    ['ui.operations', 'operations'],
    ['ui.pager', 'pager'],
    ['ui.saving', 'saving'],
    ['ui.conflict', 'conflict'],
    ['ui.conflictTitle', 'conflictTitle'],
    ['ui.searchShortcut', 'searchShortcut'],
    ['ui.share', 'share'],
    ['ui.shareDone', 'shareDone'],
    ['ui.shareFail', 'shareFail'],
    ['ui.cellEditHint', 'cellEditHint'],
    ['ui.cellSaved', 'cellSaved'],
    ['ui.cellFailed', 'cellFailed'],
    ['ui.groupBy', 'groupBy'],
    ['ui.groupNone', 'groupNone'],
    ['ui.shareView', 'shareView'],
    ['ui.unshareView', 'unshareView'],
    ['ui.sharedOn', 'sharedOn'],
    ['ui.sharedOff', 'sharedOff'],
    ['ui.sharedFail', 'sharedFail'],
    ['ui.sharedConflict', 'sharedConflict'],
    ['ui.sharedHint', 'sharedHint'],
    ['ui.sharedBy', 'sharedBy'],
    ['ui.viewCasTitle', 'viewCasTitle'],
    ['ui.viewCasGoneTitle', 'viewCasGoneTitle'],
    ['ui.viewCasHint', 'viewCasHint'],
    ['ui.viewCasGoneHint', 'viewCasGoneHint'],
    ['ui.viewCasKeepMine', 'viewCasKeepMine'],
    ['ui.viewCasKeeping', 'viewCasKeeping'],
    ['ui.viewCasDiscard', 'viewCasDiscard'],
    ['ui.viewCasDropped', 'viewCasDropped'],
    ['ui.viewCasUnshareHint', 'viewCasUnshareHint'],
    ['ui.viewCasUnshareAnyway', 'viewCasUnshareAnyway'],
    ['ui.prevItem', 'prevItem'],
    ['ui.nextItem', 'nextItem'],
    ['ui.positionIn', 'positionIn'],
    ['ui.datePlaceholder', 'datePlaceholder'],
    ['ui.selectPlaceholder', 'selectPlaceholder'],
    ['ui.batchDelete', 'batchDelete'],
    ['ui.batchDeleteConfirm', 'batchDeleteConfirm'],
    ['ui.save', 'save'],
    ['ui.cancel', 'cancel'],
    ...((n.reverses ?? []).length > 0
      ? [
          ['ui.relatedMore', 'relatedMore'],
          ['ui.relatedFailed', 'relatedFailed'],
        ]
      : []),
  ];
  // 表单字段的英文：spec.i18n.enUS.form.<字段> 里放 placeholder / hint / searchPlaceholder / searchEmpty
  const formEnglish = n.fields.flatMap((field) => {
    const pack = enForm[field.key] ?? {};
    return ['placeholder', 'hint', 'searchPlaceholder', 'searchEmpty']
      .filter((slot) => typeof pack[slot] === 'string' && pack[slot] !== '')
      .map((slot) => [`form.${field.key}.${slot}`, pack[slot]]);
  });
  const sectionEnglish = sectionNames
    .filter((name) => typeof enSections[name] === 'string' && enSections[name] !== '')
    .map((name) => [`section.${name}`, enSections[name]]);
  const english = [
    // 导航栏：spec.i18n.enUS.nav 没给就退回中文 navLabel
    ...(typeof en.nav === 'string' && en.nav !== '' ? [['@nav', en.nav]] : []),
    ...[
      'title',
      'subtitle',
      'listTitle',
      'emptyText',
      'keywordHint',
      'detailTitle',
      'detailSubtitle',
      'backLabel',
      'editLabel',
    ]
      .filter((key) => typeof en[key] === 'string' && en[key] !== '')
      .map((key) => [key, en[key]]),
    ...uiKeys
      .filter(([, src]) => typeof enUi[src] === 'string' && enUi[src] !== '')
      .map(([key, src]) => [key, enUi[src]]),
    ...n.fields
      .filter((field) => typeof enFields[field.key] === 'string' && enFields[field.key] !== '')
      .map((field) => [`field.${field.key}`, enFields[field.key]]),
    ...n.fields.flatMap((field) =>
      (field.options ?? [])
        .filter((option) => typeof enEnums[field.key]?.[option.value] === 'string')
        .map((option) => [`enum.${field.key}.${option.value}`, enEnums[field.key][option.value]]),
    ),
    ...formEnglish,
    ...sectionEnglish,
    // 校验消息与规则：只写 spec 给了英文的，没给的键由 translate 退回中文
    ...validationZh
      .filter(([key]) => typeof enValidation[key] === 'string' && enValidation[key] !== '')
      .map(([key]) => [`validation.${key}`, enValidation[key]]),
    ...(n.rules ?? [])
      .filter((rule) => typeof enRules[rule.message] === 'string' && enRules[rule.message] !== '')
      .map((rule) => [`rule.${rule.message}`, enRules[rule.message]]),
    // 反向区每块的小标题与空态：中文在 spec 的 reverses 里，英文查 i18n.enUS.reverse.<key>
    ...(n.reverses ?? []).flatMap((reverse) => {
      const pack = enReverse[reverse.key] ?? {};
      return ['title', 'empty']
        .filter((slot) => typeof pack[slot] === 'string' && pack[slot] !== '')
        .map((slot) => [`ui.reverse.${reverse.key}.${slot}`, pack[slot]]);
    }),
  ];

  return `/**
 * 业务文案：由 gen:feature 从 spec 生成，勿手改。
 * 键是 \`<key>.<用途>\`：页面级 title / emptyText、列名 field.<字段>、
 * 枚举标签 enum.<字段>.<值>，以及 col.* / stat.* / ui.* / action.* 这组固定用途。
 * 中文表是全量，英文表只写 spec.i18n.enUS 给了的 —— 缺的键由 translate 退回中文。
 */
import type { MessagePack } from '@tdesignui/shared';

export const ${n.fileBase}Messages: MessagePack = {
  'zh-CN': {
${rows(zh)}
  },
  'en-US': ${english.length > 0 ? `{\n${rows(english)}\n  }` : '{}'},
};
`;
}

function vuePageSource(n) {
  const { entity, fields, statusField } = n;
  const statusFieldMeta = fields.find((field) => field.key === statusField);
  const enumFields = fields.filter((field) => field.type === 'enum');
  // 批量改的字段清单：只有枚举字段能批量改；字段多于一档时先选字段再选值
  const batchFieldsCode = enumFields
    .map(
      (field) => `    {
      key: '${field.key}',
      label: t('${n.fileBase}.field.${field.key}'),
      options: ${enumConstName(n, field)},
      text: (value: string) => t('${n.fileBase}.enum.${field.key}.' + value),
    },`,
    )
    .join('\n');
  const rangeFields = n.groups.rangeFields;
  // 逾期筛选：spec 在日期字段上声明了 overdue 才有这一格
  const overdueField = n.overdue;
  // 带读权限门的区间字段：筛选区要按权限整块消失（见「看不见的字段」那一轮的口径）
  const gatedRangeFields = rangeFields.filter((field) => field.access?.read);
  const relations = fields.filter((field) => field.type === 'relation');
  // 附件列要用 shared 的摘要函数：没有附件字段的实体不该多引一个没用的名字（lint 会报）
  const hasAttachment = n.groups.attachmentFields.length > 0;
  const ALL = `${n.entity.toUpperCase()}_ALL`;
  const hintText = '编号与列表顺序不变，保存后更新日期刷新为今天';
  // 链接带过来的隐藏筛选（?customerId=C-1001）：查询条上没有这一格，用一行上下文说清楚，
  // 再给一条「看全部」的出口 —— 否则人只会看到「怎么只剩 3 条」而找不到原因
  const scopeField = (n.groups.hiddenFilterFields ?? [])[0] ?? null;
  const scopeLabelFn = scopeField ? `${scopeField.key}Label` : '';
  const scopeSlot = scopeField
    ? `
    <!-- 链接带过来的${scopeField.label}：查询条上没有这一格，在这儿说明白，并给一条回全体的出口 -->
    <template v-if="scopeName" #scope>
      <span class="tds-scope__text">{{
        t('${n.fileBase}.ui.scopeNote', { name: scopeName })
      }}</span>
      <button type="button" class="tds-scope__clear" @click="clearScope">
        {{ t('${n.fileBase}.ui.scopeClear') }}
      </button>
    </template>`
    : '';
  const scopeState = scopeField
    ? `
// 链接带过来的${scopeField.label}：查得到名字就写名字，查不到就写编号
const scopeName = computed(() => {
  const value = snapshot.value.filter.${scopeField.key};
  return value ? ${scopeLabelFn}(value) : '';
});
const clearScope = () => void router.push('/${n.fileBase}');
`
    : '';
  // 字段级读权限：有声明才生成「过滤读不到的列」这段，没声明保持原输出
  const gatedReads = fields.filter((field) => field.access?.read);
  const vueReadableColumns = gatedReads.length
    ? `// 字段级读权限：没权限的列直接不存在——列设置里看不到、导出也不会带上
const FIELD_READ_GATES: Readonly<Record<string, string>> = { ${gatedReads.map((field) => `${field.key}: ${q(field.access.read)}`).join(', ')} };
const readableColumns = computed(() =>
  columns.value.filter((column) => {
    const gate = FIELD_READ_GATES[column.key];
    return gate === undefined || allows(auth.value, gate);
  }),
);
`
    : '';

  // 关联字段：额外的领域包导入 + 候选项加载（没有读权限就不发请求）
  const relationImports = relationImportLines(relations, fields);
  const relationState = relations
    .map(
      (field) => `const ${field.key}Options = ref<FormSelectOption[]>([]);
${relationLabelLines(field, `${field.key}Options.value`, '', n)}`,
    )
    .join('\n\n');
  const relationLoad = relationGroups(relations)
    .map((group) => {
      const assigns = group.fields
        .map(
          (field) =>
            `${field.key}Options.value = page.rows.map((row) => ({ value: row.id, label: row.${group.related.nameField} }));`,
        )
        .join('\n    ');
      return `  if (allows(auth.value, ${group.related.readPermission})) {
    const page = await ${group.related.apiFn}({ ...${group.related.defaultFilter}, page: 1, pageSize: 100 });
    ${assigns}
  }`;
    })
    .join('\n');
  const relationBlock =
    relations.length > 0
      ? `
// 关联字段的候选项：没有目标表的读权限就不请求，列表与表单只显示编号
${relationState}

onMounted(async () => {
${relationLoad}
});
`
      : '';
  const relationSearchBlock = vueRelationSearchBlock(n);
  const relationCascadeBlock = vueRelationCascadeBlock(fields);
  // CSV 导入：脚本与弹层分两块拼。关联列的候选直接复用页面上已加载的那份（名字→编号靠它）
  const importRelations =
    relations.length > 0
      ? relations.map((field) => `${field.key}: ${field.key}Options.value`).join(', ')
      : '';
  const importScript = `
/*
 * CSV 导入：选文件 → 先在本地把「能导入的」与「有问题的」分开 → 只把能导入的交上去。
 * 校验跑的是与弹层同一套 validate（领域层 parse 里做的）：必填、字数、重名与手工新建一致；
 * 服务端还会再过一遍唯一键与字段权限，拒掉的连行号回来。
 */
const importVisible = ref(false);
const importFileName = ref('');
const importResult = ref<${entity}CsvParseResult | null>(null);
const importIssues = ref<{ key: string; line: number; message: string }[]>([]);
const importSaving = ref(false);

function resetImport() {
  importFileName.value = '';
  importResult.value = null;
  importIssues.value = [];
}

function openImport() {
  importVisible.value = true;
  resetImport();
}

function closeImport() {
  importVisible.value = false;
  resetImport();
}

// 一条问题 = 行号 + 句子；句子自己带着字段名（字典里那句），不再拼一遍「字段：」
function toImportIssues(issues: ${entity}CsvIssue[]) {
  return issues.map((issue, index) => ({
    key: String(issue.line) + '-' + index,
    line: issue.line,
    message: issue.message,
  }));
}

async function pickImportFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  // 清空 value：改完文件再选同一个，change 才会再触发
  input.value = '';
  if (!file) return;
  importFileName.value = file.name;
  const text = await file.text();
  const parsed = parse${entity}Csv(text, {
    t,
    // 判重名只拿得到当前页：批内重名这一层自己拦，跨页重名交给服务端 422
    existingNames: snapshot.value.result.rows.map((row) => row.${n.nameField}),
    relations: { ${importRelations} },
  });
  importResult.value = parsed;
  importIssues.value = toImportIssues(parsed.issues);
}

function downloadImportTemplate() {
  downloadCsv(\`${n.fileBase}-template.csv\`, ${lowerFirst(entity)}ImportTemplate(t));
}

async function confirmImport() {
  const parsed = importResult.value;
  if (!parsed || parsed.rows.length === 0) return;
  importSaving.value = true;
  try {
    const receipt = await store.import${entity}s(
      parsed.rows.map((row) => ({ line: row.line, input: to${entity}Input(row.draft) })),
    );
    if (receipt.errors.length > 0) {
      // 部分成功：收下的已经进列表，被拒的那几行留在弹层里 —— 两边的数都不让人猜
      importIssues.value = toImportIssues(receipt.errors);
      importResult.value = { ...parsed, rows: [] };
      pushToast(
        receipt.created.length > 0
          ? t('${n.fileBase}.ui.importPartial', {
              ok: receipt.created.length,
              bad: receipt.errors.length,
            })
          : t('${n.fileBase}.ui.importFailed'),
      );
      return;
    }
    pushToast(t('${n.fileBase}.ui.importDone', { count: receipt.created.length }));
    closeImport();
  } finally {
    importSaving.value = false;
  }
}
`;
  const importDialog = `
  <!-- CSV 导入：先看清哪些行能进、哪些行有问题，再一次性提交能进的那些 -->
  <t-dialog
    v-model:visible="importVisible"
    :header="t('${n.fileBase}.ui.importTitle')"
    :footer="false"
    width="620px"
  >
    <div class="tds-import">
      <p class="tds-import-hint">{{ t('${n.fileBase}.ui.importHint') }}</p>
      <div class="tds-import-bar">
        <label class="tds-import-pick">
          <input type="file" accept=".csv,text/csv" @change="pickImportFile" />
          <span>{{ t('${n.fileBase}.ui.importPick') }}</span>
        </label>
        <t-button variant="text" size="small" @click="downloadImportTemplate">{{
          t('${n.fileBase}.ui.importTemplate')
        }}</t-button>
        <span class="tds-import-note">{{ t('${n.fileBase}.ui.importTemplateHint') }}</span>
      </div>
      <p v-if="importFileName" class="tds-import-file">
        {{ t('${n.fileBase}.ui.importPicked', { name: importFileName }) }}
      </p>
      <template v-if="importResult">
        <div class="tds-import-summary">
          <span v-if="importResult.rows.length > 0" class="tds-import-ready">{{ t('${n.fileBase}.ui.importReady', { count: importResult.rows.length }) }}</span>
          <span v-if="importIssues.length > 0" class="tds-import-bad">
            {{ t('${n.fileBase}.ui.importIssues', { count: importIssues.length }) }}
          </span>
        </div>
        <p v-if="importResult.ignored.length > 0" class="tds-import-ignored">
          {{
            t('${n.fileBase}.ui.importIgnored', {
              columns: importResult.ignored.join(t('${n.fileBase}.ui.listSeparator')),
            })
          }}
        </p>
        <ol v-if="importIssues.length > 0" class="tds-import-issues">
          <li v-for="issue in importIssues" :key="issue.key">
            <span class="tds-import-line">{{ t('${n.fileBase}.ui.importLine', { line: issue.line }) }}</span>
            <span class="tds-import-message">{{ issue.message }}</span>
          </li>
        </ol>
        <p v-else-if="importResult.rows.length === 0" class="tds-import-empty">
          {{ t('${n.fileBase}.ui.importEmpty') }}
        </p>
      </template>
      <p v-else class="tds-import-idle">{{ t('${n.fileBase}.ui.importIdle') }}</p>
      <div class="tds-import-footer">
        <t-button variant="outline" @click="closeImport">{{ t('${n.fileBase}.ui.cancel') }}</t-button>
        <t-button
          theme="primary"
          :loading="importSaving"
          :disabled="importResult === null || importResult.rows.length === 0"
          @click="confirmImport"
        >
          {{ t('${n.fileBase}.ui.importConfirm', { count: importResult?.rows.length ?? 0 }) }}
        </t-button>
      </div>
    </div>
  </t-dialog>
`;

  return `<script lang="ts" setup>
import {
  BatchHistoryDrawer,
  ConflictNotice,
  ListPage,
  SavedViews,
  TagPicker,
  Toasts,
  pushToast,
} from '@tdesignui/ui-kit/vue';
import ${n.entity}FormDialog from '../components/gen/${n.entity}FormDialog.vue';
import { useI18n } from '../i18n';
import type {
${relations.length > 0 ? '  FormSelectOption,\n' : ''}${searchableRelations(fields).length > 0 ? '  FormSelectSearch,\n' : ''}${cascadeRelations(fields).length > 0 ? '  FormSelectCascade,\n' : ''}  BatchHistoryEntry,
  ListAction,
  ListBatchAction,
  ListCellEditing,
  ListCellError,
  ListColumn,
  QueryField,
  StatItem,
} from '@tdesignui/ui-kit/contract';
import {
  ${ALL},
  ${enumFields.map((field) => enumConstName(n, field).replace('_OPTIONS', '_FILTER_OPTIONS')).join(',\n  ')},
  ${n.storeName},
  ${n.entity.toUpperCase()}_EXPORT_LIMIT,
  ${n.entity.toUpperCase()}_PAGE_SIZE_OPTIONS,
  ${n.entity.toUpperCase()}_TOTAL_FIELDS,
  ${n.entity.toUpperCase()}_PERMISSION_WRITE,
  ${n.entity.toUpperCase()}_VIEW_PREF_KEY,
  ${n.entity.toUpperCase()}_VIEW_PREF_VERSION,
${relationImports}${relations.length > 0 ? '\n' : ''}${gatedRangeFields.length > 0 ? `  invisible${entity}Fields,\n` : ''}  describe${entity}Filter,
  parse${entity}Csv,
  parse${entity}SharedViews,
  parse${entity}Views,
  fetch${entity}Batches,
  get${entity},
  latest${entity}Batch,
  patch${entity},
  pin${entity}View,
  read${entity}UrlState,
  remove${entity}View,
  rename${entity}View,
  move${entity}View,
  take${entity}Batch,
  to${entity}Input,
  to${entity}UrlQuery,
  to${entity}UrlSearch,
  undo${entity}Batch,
  upsert${entity}View,
  ${lowerFirst(entity)}${cap(statusField)}Theme,
  ${lowerFirst(entity)}ImportTemplate,
  type ${entity}CsvIssue,
  type ${entity}CsvParseResult,
  ${enumFields.map((field) => enumConstName(n, field)).join(',\n  ')},
  type ${entity}BatchPatch,
  type ${entity}BatchSummary,
  type ${entity}Patch,
  type ${entity}Input,
  type ${entity}Item,
  type ${entity}SharedView,
  type ${entity}SortKey,
  type ${entity}Snapshot,
  type ${entity}UrlState,
  type ${entity}View,
  ${enumFields
    .filter((field) => !field.filterMultiple)
    .map((field) => `type ${enumFilterTypeName(n, field)}`)
    .join(',\n  ')}
} from '@tdesignui/demo-domain';
import {
  ${hasAttachment ? 'attachmentSummary,\n  ' : ''}allows,
  buildScreenPreset,
  clearPersisted,
  clearRemotePreference,
  columnViewPreferenceKey,
  copyText,
  csvStamp,
  defaultStorage,
  downloadCsv,
  formatNumberCell,
  formatTotal,
  hasApiBackend,
  isColumnWidth,
  normalizeColumnOrder,
  parseScreenPreset,
  readColumnView,
  readPersisted,
  readRemotePreference,
  readSharedPreference,
${gatedReads.length > 0 ? '  sanitizeSorts,\n' : ''}  serializeScreenPreset,
  toColumnView,
  toColumnViewQuery,
  toCsv,
  toQueryString,
  writePersisted,
  writeRemotePreference,
  writeSharedView,
  deleteSharedView,
  readConflictRow,
  type ColumnView,
  type KeyValueStorage,
} from '@tdesignui/shared';
import { useAuth } from '../useAuth';
import { useRoute, useRouter } from 'vue-router';

// 列表状态机来自领域包的共享单例：同一页面里的增删改查都订阅这一份状态
const store = ${n.storeName};
const snapshot = ref(store.get());
const router = useRouter();
const route = useRoute();
// 页面级文案走字典（键由 spec 生成，见 <key>.messages.gen.ts）：切语言时模板里的 t 会重算
// locale 单独取一份：存视图的默认名是在 computed 里拼的，得让它跟着语言重算
const { t, locale } = useI18n();
onUnmounted(store.subscribe((next) => void (snapshot.value = next)));

const urlStateOf = (state: ${entity}Snapshot): ${entity}UrlState => ({
  ...state.filter,
  page: state.page,
  pageSize: state.pageSize,
  sorts: state.sort,
});
${scopeState}
// 表头点一下：同一列 升序 → 降序 → 取消；换列从升序开始，页码回 1
const onSortChange = (key: string, additive?: boolean) =>
  store.setSort(key as ${entity}SortKey, additive);

// URL 是列表状态的落点：进页面先按链接还原（刷新/分享都能复现），之后筛选与翻页再写回去
store.restore(read${entity}UrlState(route.query));
watch(snapshot, (next) => {
  // 已经不在本页就别往回写：否则会把刚跳过去那条路由的地址改成本页的
  if (route.name !== '${n.fileBase}') return;
  const nextState = urlStateOf(next);
  if (to${entity}UrlSearch(nextState) === to${entity}UrlSearch(read${entity}UrlState(route.query)))
    return;
  void router.replace({ query: { ...to${entity}UrlQuery(nextState), ...viewQuery() } });
});
// 浏览器前进/后退改的是 URL：对得上就不动，对不上才让 store 跟上
watch(
  () => route.query,
  (query) => {
    // 同一页才认这个 query：切到别的页面时别拿它的参数去改本页 store
    if (route.name !== '${n.fileBase}') return;
    const next = read${entity}UrlState(query);
    if (to${entity}UrlSearch(next) !== to${entity}UrlSearch(urlStateOf(snapshot.value))) {
      store.restore(next);
    }
    // 列设置也随链接走：后退到带另一组列参数的历史记录时，列跟着换
    const view = readColumnView(query, columnKeys.value);
    if (view) applyColumnView(view);
  },
);

// 按钮级权限：没配后端的演示模式一律放行，配了后端就看登录用户的 permissions
const auth = useAuth();
const canWrite = computed(() => allows(auth.value, ${n.entity.toUpperCase()}_PERMISSION_WRITE));
${
  gatedReads.length > 0
    ? `// 权限变了（多半是刚点「刷新权限」）：列集合会重算，数据也得重拉——
// 旧回包里根本没有新字段，不重拉就只能看到一排空格
watch(
  () => auth.value.user?.permissions.join('|') ?? '',
  () => void store.refresh(),
);
`
    : ''
}${relationBlock}${relationSearchBlock}${relationCascadeBlock}
// 概览条只讲「这批数据长什么样」：总量加状态分布。
// 不再报「匹配结果 N」：远端模式下 totalItems 本身就是筛选后的总数，两块并排等于同一个数字说两遍；
// 筛选命中多少条，分页脚注「共 N 条」已经交代过
const stats = computed<StatItem[]>(() => {
  const { totalItems, summary, summaryKnown } = snapshot.value;
  return [
    { key: 'total', label: t('${n.fileBase}.stat.total'), value: totalItems, unit: t('${n.fileBase}.stat.unit'), theme: 'primary' },
${statusFieldMeta.options
  .map(
    (option) =>
      `    { key: ${q(option.value)}, label: t('${n.fileBase}.enum.${statusField}.${option.value}'), value: summaryKnown ? summary[${q(option.value)}] : '—', theme: ${q(option.theme ?? 'default')}, statusKey: ${q(option.value)} },`,
  )
  .join('\n')}
  ];
});

${enumFields
  .map(
    (field) =>
      `const ${field.key}Text = (value: string) =>
  value === ${ALL}
    ? t('${n.fileBase}.ui.allOf', { label: t('${n.fileBase}.field.${field.key}') })
    : t(\`${n.fileBase}.enum.${field.key}.\${value}\`);`,
  )
  .join('\n\n')}

${
  gatedRangeFields.length > 0
    ? `// 读不到的字段：区间筛选也不该出现（列、排序早就这样了，同一条口径）
const hiddenFieldKeys = computed(() =>
  invisible${entity}Fields((permission) => allows(auth.value, permission)),
);
const withoutHiddenRanges = (items: QueryField[]): QueryField[] =>
  hiddenFieldKeys.value.length === 0
    ? items
    : items.filter(
        (item) =>
          !hiddenFieldKeys.value.some(
            (key) => item.key === \`\${key}From\` || item.key === \`\${key}To\`,
          ),
      );

`
    : ''
}const filters = computed<QueryField[]>(() => {
  const { keyword } = snapshot.value.filter;
  return ${gatedRangeFields.length > 0 ? 'withoutHiddenRanges(' : ''}[
    { key: 'keyword', type: 'input', value: keyword, placeholder: t('${n.fileBase}.keywordHint') },
${enumFields
  .map(
    (field) => `    {
      key: ${q(field.key)},
      type: 'tags',
      label: t('${n.fileBase}.field.${field.key}'),
      options: ${enumConstName(n, field).replace('_OPTIONS', '_FILTER_OPTIONS')},
      value: ${
        field.filterMultiple
          ? `snapshot.value.filter.${field.key}.join(',')`
          : `snapshot.value.filter.${field.key}`
      },
      text: ${field.key}Text,${field.filterMultiple ? `\n      multiple: true,\n      allValue: ${ALL},` : ''}
    },`,
  )
  .join('\n')}
${rangeFields
  .map(
    (field) => `    {
      key: ${q(`${field.key}From`)},
      type: 'range',
      label: t('${n.fileBase}.field.${field.key}'),
      fromKey: ${q(`${field.key}From`)},
      toKey: ${q(`${field.key}To`)},
      from: snapshot.value.filter.${field.key}From,
      to: snapshot.value.filter.${field.key}To,
      inputType: ${q(field.type === 'number' ? 'number' : 'date')},
      placeholder: { from: t('${n.fileBase}.ui.rangeFrom'), to: t('${n.fileBase}.ui.rangeTo') },
    },`,
  )
  .join('\n')}
${
  overdueField
    ? `    {
      // 逾期不是字段等值：两档，'1' 才算筛。放在条件最后一格，因为它筛的是一段时间的结论
      key: 'overdue',
      type: 'tags',
      label: t('${n.fileBase}.field.${overdueField.key}'),
      // TagPicker 的 options 是值数组，中文由 text 回调给（与枚举筛选同一套写法）
      options: ['', '1'],
      value: snapshot.value.filter.overdue,
      text: (value: string) =>
        value === '1' ? t('${n.fileBase}.ui.overdueOnly') : t('${n.fileBase}.ui.overdueAll'),
    },`
    : ''
}
  ]${gatedRangeFields.length > 0 ? ')' : ''};
});

// 列名与枚举标签都走 t()：切语言要重新求值，所以是 computed 而不是常量数组
// 宽度按字段类型给默认值（见 columnWidthOf），名称 / 备注这类长文本列留空吃剩余宽度
const columns = computed<ListColumn<${entity}Item>[]>(() => [
  { key: 'id', label: t('${n.fileBase}.col.id'), width: '92px' },
${fields
  .map((field) => {
    const width = columnWidthOf(field, n.nameField);
    // 标了 group 的列即可当分组轴：分组选择器里会列出它（只有枚举列才给这个标）
    const widthPart = `${width ? `width: '${width}', ` : ''}${field.group ? 'groupable: true, ' : ''}`;
    const inline = inlineEditOf(n, field);
    if (field.type === 'number') {
      return `  {
    key: ${q(field.key)},
    label: t('${n.fileBase}.field.${field.key}'),
    ${widthPart}align: 'right',
    text: (row) => formatNumberCell(row.${field.key}),
${inline}
  },`;
    }
    if (field.type === 'text' || field.type === 'date' || field.type === 'textarea')
      return `  { key: ${q(field.key)}, label: t('${n.fileBase}.field.${field.key}'), ${widthPart}},`;
    if (field.type === 'relation')
      return `  { key: ${q(field.key)}, label: t('${n.fileBase}.field.${field.key}'), ${widthPart}text: (row) => ${field.key}Label(row.${field.key}) },`;
    // 附件列只出「2 个附件」：一行里塞文件名会把列撑爆，点进详情才看是哪几个
    if (field.type === 'attachment')
      return `  {
    key: ${q(field.key)},
    label: t('${n.fileBase}.field.${field.key}'),
    ${widthPart}text: (row) =>
      attachmentSummary(row.${field.key}, {
        count: (count) => t('${n.fileBase}.ui.attachmentCount', { count }),
        empty: t('${n.fileBase}.ui.noAttachment'),
      }),
  },`;
    if (field.key === statusField) {
      return `  {
    key: ${q(field.key)},
    label: t('${n.fileBase}.field.${field.key}'),
    ${widthPart}tag: (row) => ({ text: ${field.key}Text(row.${field.key}), theme: ${lowerFirst(entity)}${cap(field.key)}Theme(row.${field.key}) }),
${inline}
  },`;
    }
    return `  {
    key: ${q(field.key)},
    label: t('${n.fileBase}.field.${field.key}'),
    ${widthPart}text: (row) => ${field.key}Text(row.${field.key}),
${inline}
  },`;
  })
  .join('\n')}
  { key: 'updatedAt', label: t('${n.fileBase}.col.updatedAt'), width: '112px' },
]);

// 服务端认识的列：导出交给后端时只送这些 key。手写层追加的派生列（工时档这种）
// 是在页面里按行算出来的，后端既没这个字段也没这段逻辑，一列都不能混进去。
const SPEC_COLUMN_KEYS = new Set<string>([${['id', ...fields.map((field) => field.key), 'updatedAt']
    .map((key) => q(key))
    .join(', ')}]);

// 没有写权限就不给操作列：按钮看得见却点了报错，比不显示更糟
const actions = computed<ListAction<${entity}Item>[]>(() =>
  canWrite.value
    ? [
        { key: 'edit', label: t('${n.fileBase}.action.edit'), theme: 'primary', variant: 'text' },
        {
          key: 'delete',
          label: t('${n.fileBase}.action.delete'),
          theme: 'danger',
          variant: 'text',
          confirm: (row) => t('${n.fileBase}.action.deleteConfirm', { name: row.${n.nameField} }),
        },
      ]
    : [],
);

const rowKey = (row: ${entity}Item) => row.id;

/*
 * 手写层扩展点：额外列 / 额外操作由手写层以 props 传进来，生成物不用改。
 * 导出 CSV 也按合并后的列走，表头、页面、文件三处一致。
 */
const props = defineProps<{
  extraColumns?: ListColumn<${entity}Item>[];
  extraActions?: ListAction<${entity}Item>[];
}>();
// 每个字段都能排序：表头只回传列 key，升序/降序/取消由 store 决定，导出列照旧
${vueReadableColumns}const allColumns = computed(() =>
  [...${gatedReads.length ? 'readableColumns.value' : 'columns.value'}, ...(props.extraColumns ?? [])].map((column) => ({ ...column, sortable: true })),
);
const allActions = computed(() => [...actions.value, ...(props.extraActions ?? [])]);

// 合计行：只给这一屏真看得见的列 —— 额度那列没权限时，不能靠一行「总额」把人绕过去
const summaryRow = computed(() => {
  if (${n.entity.toUpperCase()}_TOTAL_FIELDS.length === 0 || !snapshot.value.totalsKnown) {
    return undefined;
  }
  const visible = new Set(allColumns.value.map((column) => column.key));
  const cells: Record<string, string> = {};
  for (const field of ${n.entity.toUpperCase()}_TOTAL_FIELDS) {
    if (visible.has(field.key)) cells[field.key] = formatTotal(snapshot.value.totals[field.key]);
  }
  if (Object.keys(cells).length === 0) return undefined;
  return {
    label: t('${n.fileBase}.ui.total'),
    hint: t('${n.fileBase}.ui.totalHint', { count: snapshot.value.result.total }),
    cells,
  };
});

/*
 * 列设置：勾掉的列不渲染、顺序可调、宽度可拖。状态有两个落点——
 * 链接里（分享/刷新都能复现同一张表）与本机存储（没带视图参数的链接沿用上次）。
 * 至少留一列——全藏起来只剩空表，用户会以为坏了。
 */
const COLUMN_STORAGE_KEY = 'tds-columns:${n.fileBase}';
const COLUMN_ORDER_KEY = 'tds-column-order:${n.fileBase}';
const COLUMN_WIDTH_KEY = 'tds-col-widths:${n.fileBase}';
const columnStorage = defaultStorage();
const isKeyList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');
// 记录下来的列宽：只认 64–640 的数字，手改的怪值当没存（组件本身也会夹在这个区间）
const isWidthMap = (value: unknown): value is Record<string, number> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((item) => isColumnWidth(item));
const columnKeys = computed(() => allColumns.value.map((column) => column.key));
${
  gatedReads.length > 0
    ? `// 读权限把整列摘掉之后，链接里遗留的排序也不能再认：列都看不见，按它排只是自欺
// （immediate 一次，之后列集合随权限刷新变化时再收一次）
watch(
  () => columnKeys.value.join('|'),
  () => {
    const current = snapshot.value;
    const kept = sanitizeSorts(current.sort, columnKeys.value);
    if (kept.length !== current.sort.length) {
      store.restore({ ...urlStateOf(current), sorts: kept });
    }
  },
  { immediate: true },
);
${
  gatedRangeFields.length > 0
    ? `${gatedRangeFields
        .map(
          (field) => `// 同理：读不到的字段带着的区间参数也从状态里摘掉——筛选区都没这一块了，
// 链接里留着 ${field.key}From / ${field.key}To 只会让结果莫名少几条（服务端也不认，双保险）
watch(
  () => hiddenFieldKeys.value.join('|'),
  (keys) => {
    if (!keys.includes(${q(field.key)})) return;
    const current = snapshot.value.filter;
    if (current.${field.key}From === '' && current.${field.key}To === '') return;
    store.set${cap(field.key)}Range('', '');
  },
  { immediate: true },
);
`,
        )
        .join('')}`
    : ''
}
`
    : ''
}
// 链接优先：带 hide / cols / widths 就以链接为准；没带就沿用本机记住的
const storedView: ColumnView = {
  hidden: readPersisted<string[]>(columnStorage, COLUMN_STORAGE_KEY, 1, isKeyList) ?? [],
  order: readPersisted<string[]>(columnStorage, COLUMN_ORDER_KEY, 1, isKeyList) ?? [],
  widths:
    readPersisted<Record<string, number>>(columnStorage, COLUMN_WIDTH_KEY, 1, isWidthMap) ?? {},
};
const initialView: ColumnView = readColumnView(route.query, columnKeys.value) ?? {
  hidden: storedView.hidden,
  order: normalizeColumnOrder(storedView.order, columnKeys.value),
  widths: storedView.widths,
  group: '',
};
const hiddenColumns = ref<string[]>(initialView.hidden);
const columnOrder = ref<string[]>(initialView.order);
const columnWidths = ref<Record<string, number>>(initialView.widths);
// 按哪一列分组：空串是不分组。它跟列设置一起进出链接与账号偏好（同一屏长什么样）
const groupBy = ref(initialView.group ?? '');
// 收起来的那几块：只活在这一屏里，不进链接——「我先收起来看看」不是要分享的状态
const collapsedGroups = ref<string[]>([]);
// 能当分组轴的列：由 spec 里标了 group 的字段决定，页面不写死列名
const groupableColumns = computed(() => allColumns.value.filter((column) => column.groupable));
const visibleColumns = computed(() =>
  allColumns.value.filter((column) => !hiddenColumns.value.includes(column.key)),
);

// 当前的列设置 → URL 参数；全默认时是空对象，链接保持干净
function viewQuery(): Record<string, string> {
  return toColumnViewQuery(
    {
      hidden: hiddenColumns.value,
      order: columnOrder.value,
      widths: columnWidths.value,
      group: groupBy.value,
    },
    columnKeys.value,
  );
}

function applyColumnView(view: ColumnView) {
  if (toQueryString(toColumnViewQuery(view, columnKeys.value)) === toQueryString(viewQuery())) return;
  hiddenColumns.value = view.hidden;
  columnOrder.value = view.order;
  columnWidths.value = view.widths;
  groupBy.value = view.group ?? '';
}

// 换分组轴：收起过的块一律展开——换了轴，那些键已经不是同一块了
function setGroup(key: string) {
  if (groupBy.value === key) return;
  groupBy.value = key;
  collapsedGroups.value = [];
  rememberView();
}

function toggleGroup(key: string, collapsed: boolean) {
  collapsedGroups.value = collapsed
    ? [...collapsedGroups.value, key]
    : collapsedGroups.value.filter((item) => item !== key);
}

/*
 * 列设置跟着账号走：链接 > 远端（按登录用户）> 本机存储 > 默认。
 * 本机存储还在（没登录/没后端时它就是唯一的落点），远端只负责跨设备一致。
 */
const COLUMN_VIEW_KEY = columnViewPreferenceKey('${n.fileBase}');
// 用户手动改过就别让晚到的远端值盖掉（网络慢时也以手上这次为准）
let viewTouched = false;

async function loadRemoteView() {
  // 链接带了视图参数就是链接为准，别拿账号上的旧值盖掉别人分享的那张表
  if (readColumnView(route.query, columnKeys.value)) return;
  const view = toColumnView(await readRemotePreference(COLUMN_VIEW_KEY, 1), columnKeys.value);
  if (view && !viewTouched) applyColumnView(view);
}

// 面板底部的同步状态：只在真正动作之后出现，进页面就挂一句话是噪音
const columnHint = ref('');

// 改列设置：本机照旧写，再顺手同步到账号上；同步失败只丢这次同步，界面照旧
function rememberView() {
  viewTouched = true;
  void writeRemotePreference(COLUMN_VIEW_KEY, 1, {
    hidden: hiddenColumns.value,
    order: columnOrder.value,
    widths: columnWidths.value,
    // 分组也记在账号上：换台机器打开，同一屏还是按同一列切着
    group: groupBy.value,
  }).then((synced) => {
    // 没配后端、没登录、接口挂了：对用户都是同一件事——这份设置只活在这台机器上
    columnHint.value = synced ? '已同步到账号' : '仅保存在本机';
  });
}

// 恢复默认：本机三键与远端一起清，再套回默认视图（URL 上的 hide / cols / widths 随之消失）
async function resetColumnView() {
  viewTouched = true;
  clearPersisted(columnStorage, COLUMN_STORAGE_KEY);
  clearPersisted(columnStorage, COLUMN_ORDER_KEY);
  clearPersisted(columnStorage, COLUMN_WIDTH_KEY);
  const remoteCleared = await clearRemotePreference(COLUMN_VIEW_KEY);
  columnHint.value = remoteCleared ? '恢复默认 · 账号已同步' : '恢复默认 · 仅本机';
  applyColumnView({
    hidden: [],
    order: normalizeColumnOrder([], columnKeys.value),
    widths: {},
    group: '',
  });
}

// 挂载即拉一次：远端存过就换成那组列，没存过就保持本机
void loadRemoteView();

function toggleColumn(key: string) {
  const hiding = !hiddenColumns.value.includes(key);
  if (hiding && visibleColumns.value.length <= 1) return;
  hiddenColumns.value = hiding
    ? [...hiddenColumns.value, key]
    : hiddenColumns.value.filter((item) => item !== key);
  writePersisted(columnStorage, COLUMN_STORAGE_KEY, 1, hiddenColumns.value);
  rememberView();
}

function moveColumn(key: string, offset: -1 | 1) {
  // 换的是「看得见的邻居」：藏起来的列不参与调序，否则点了箭头画面不动
  const visibleKeys = columnOrder.value.filter((item) => !hiddenColumns.value.includes(item));
  const from = visibleKeys.indexOf(key);
  const target = visibleKeys[from + offset];
  if (from < 0 || !target) return;
  const next = [...columnOrder.value];
  next[next.indexOf(key)] = target;
  next[next.indexOf(target)] = key;
  columnOrder.value = next;
  writePersisted(columnStorage, COLUMN_ORDER_KEY, 1, next);
  rememberView();
}

function resizeColumn(key: string, width: number) {
  columnWidths.value = { ...columnWidths.value, [key]: width };
  writePersisted(columnStorage, COLUMN_WIDTH_KEY, 1, columnWidths.value);
  rememberView();
}

// 列设置一改就写回链接：同一张表分享出去，别人打开看到的是同一组列、列宽与分组
watch(
  [hiddenColumns, columnOrder, columnWidths, groupBy],
  () => {
    const query = { ...to${entity}UrlQuery(urlStateOf(snapshot.value)), ...viewQuery() };
    if (router.resolve({ query }).fullPath === route.fullPath) return;
    void router.replace({ query });
  },
  { deep: true },
);

/*
 * 视图：把「眼前这一屏」存成一段查询串，按账号同步。
 * 查询串本身已经带着筛选、排序和列设置，所以应用视图就是换一条链接。
 */
const VIEWS_KEY = ${n.entity.toUpperCase()}_VIEW_PREF_KEY;
// 视图比较不看页码（存的时候也去掉）：同一组条件翻到第 3 页仍然算同一条视图
function normalizeSearch(search: string): string {
  const query = new URLSearchParams(search);
  query.delete('page');
  const keys = [...new Set(query.keys())].sort();
  return keys
    .map((key) => encodeURIComponent(key) + '=' + encodeURIComponent(query.get(key) ?? ''))
    .join('&');
}
const views = ref<${entity}View[]>([]);
const viewHint = ref('');
const currentSearch = computed(() => normalizeSearch(route.fullPath.split('?')[1] ?? ''));
const activeView = computed(() =>
  views.value.find((view) => normalizeSearch(view.search) === currentSearch.value),
);
// 存视图时输入框的默认名：store 不是响应式的，所以跟着 URL（currentSearch）和语言重算
const defaultViewName = computed(() => {
  // t 是闭包、computed 认不出它依赖语言，显式读一下 locale
  void currentSearch.value;
  void locale.value;
  return describe${entity}Filter(store.get().filter, t);
});

void readRemotePreference(VIEWS_KEY, ${n.entity.toUpperCase()}_VIEW_PREF_VERSION).then((raw) => {
  views.value = parse${entity}Views(raw);
});

/*
 * 共享视图：这个集合大家都能看见的那一份，存在集合级偏好里（端点与个人偏好不同）。
 * 读只要登录，写要集合写权限——没有权限就照实说「共享失败」，不假装发布成功。
 */
const sharedViews = ref<${entity}SharedView[]>([]);
// 自己那条视图命中当前筛选时先算自己的：自己发布出去的视图不该被当成「只能套用」的共享条
const activeSharedView = computed(() =>
  activeView.value
    ? undefined
    : sharedViews.value.find((view) => normalizeSearch(view.search) === currentSearch.value),
);
// 只说「同事共享」太含糊：知道是谁就点名，不知道才退回那句通用说明
const sharedHintText = computed(() =>
  activeSharedView.value?.ownerName
    ? t('${n.fileBase}.ui.sharedBy', { name: activeSharedView.value.ownerName })
    : t('${n.fileBase}.ui.sharedHint'),
);

function loadSharedViews() {
  const viewerId = auth.value.user?.id ?? '';
  void readSharedPreference(VIEWS_KEY, ${n.entity.toUpperCase()}_VIEW_PREF_VERSION).then((raw) => {
    sharedViews.value = parse${entity}SharedViews(raw, viewerId);
  });
}
loadSharedViews();

/*
 * 发布 / 取消共享都按条写，带 If-Match（CAS）：共享区是所有人共用的一张表。
 * 从前是「读远端 → 只动我这条 → 整份写回」，版本比较在前端：
 * 两个人同时发布**不同的**两条时，各自手里那份都不含对方那条，后写的把对方抹掉，双方都以为成功。
 * 现在比较与写入由服务端在同一个请求里完成 —— 我输了就拿到 409，连同他那一条。
 */
interface SharedConflictState {
  /** 哪一条视图（服务端没给名字就用本地那个） */
  label: string;
  /** 谁、什么时候改的；这条已经被撤掉时是空串 */
  meta: string;
  /** 服务端现在的版本号：点「覆盖 / 照样撤」时拿它重发 */
  rev: number;
  /** 别人把这条撤掉了，而不是改成了新版 */
  gone: boolean;
  /** 我刚才想干的是发布还是撤回：两件事撞车后的说法不一样 */
  intent: 'publish' | 'unpublish';
}

const sharedConflict = ref<SharedConflictState | null>(null);
const sharedConflictId = ref('');
const sharedConflictBusy = ref(false);

const sharedConflictTexts = computed(() => {
  const state = sharedConflict.value;
  const gone = state?.gone === true;
  // 撤回撞车不该说「覆盖会把他的改动盖掉」：我要的是撤掉，按钮也就不能叫「用我这版覆盖」
  const unshare = state?.intent === 'unpublish';
  return {
    title: t(
      \`${n.fileBase}.ui.\${gone ? 'viewCasGoneTitle' : 'viewCasTitle'}\`,
    ),
    hint: t(
      \`${n.fileBase}.ui.\${gone ? 'viewCasGoneHint' : unshare ? 'viewCasUnshareHint' : 'viewCasHint'}\`,
    ),
    keepMine: t(\`${n.fileBase}.ui.\${unshare ? 'viewCasUnshareAnyway' : 'viewCasKeepMine'}\`),
    keeping: t('${n.fileBase}.ui.viewCasKeeping'),
    discard: t('${n.fileBase}.ui.viewCasDiscard'),
  };
});

/** 就地记下这次撞车，并把共享区刷成他那版：放弃时屏幕上得是他改后的样子 */
function raiseSharedConflict(
  id: string,
  label: string,
  rev: number,
  row: unknown,
  intent: 'publish' | 'unpublish',
) {
  const info = readConflictRow(row);
  sharedConflictId.value = id;
  sharedConflict.value = {
    label: info.name || label,
    meta: info.gone ? '' : [info.ownerName, info.at].filter(Boolean).join(' · '),
    rev,
    gone: info.gone,
    intent,
  };
  viewHint.value = '';
  loadSharedViews();
}

const sharedViewPayload = (view: ${entity}View) => ({
  name: view.name,
  search: view.search,
  pinned: view.pinned,
});

async function publishView(id: string) {
  const view = views.value.find((item) => item.id === id);
  if (!view) return;
  const known = sharedViews.value.find((item) => item.id === id);
  const outcome = await writeSharedView(
    VIEWS_KEY,
    ${n.entity.toUpperCase()}_VIEW_PREF_VERSION,
    id,
    sharedViewPayload(view),
    known?.rev ?? 0,
  );
  if (outcome.ok) {
    sharedConflict.value = null;
    viewHint.value = t('${n.fileBase}.ui.sharedOn');
    loadSharedViews();
    return;
  }
  if (outcome.conflict) {
    raiseSharedConflict(id, view.name, outcome.conflict.rev, outcome.conflict.row, 'publish');
    return;
  }
  viewHint.value = t('${n.fileBase}.ui.sharedFail');
}

async function unpublishView(id: string) {
  const known = sharedViews.value.find((item) => item.id === id);
  const outcome = await deleteSharedView(VIEWS_KEY, id, known?.rev ?? 0);
  if (outcome.ok) {
    sharedConflict.value = null;
    viewHint.value = t('${n.fileBase}.ui.sharedOff');
    loadSharedViews();
    return;
  }
  if (outcome.conflict) {
    raiseSharedConflict(
      id,
      known?.name ?? '',
      outcome.conflict.rev,
      outcome.conflict.row,
      'unpublish',
    );
    return;
  }
  viewHint.value = t('${n.fileBase}.ui.sharedFail');
}

/**
 * 撞车之后仍然照我的意思办：拿 409 给的 rev 再发一次。
 * 这是明确的二次决定 —— 发布撞车就是「用我这版覆盖」，撤回撞车就是「照样撤掉」。
 */
async function keepMySharedVersion() {
  const id = sharedConflictId.value;
  const view = views.value.find((item) => item.id === id);
  if (!id || !view) {
    sharedConflict.value = null;
    return;
  }
  const intent = sharedConflict.value?.intent ?? 'publish';
  const rev = sharedConflict.value?.rev ?? 0;
  sharedConflictBusy.value = true;
  const outcome =
    intent === 'unpublish'
      ? await deleteSharedView(VIEWS_KEY, id, rev)
      : await writeSharedView(
          VIEWS_KEY,
          ${n.entity.toUpperCase()}_VIEW_PREF_VERSION,
          id,
          sharedViewPayload(view),
          rev,
        );
  sharedConflictBusy.value = false;
  if (outcome.ok) {
    sharedConflict.value = null;
    viewHint.value = t(
      \`${n.fileBase}.ui.\${intent === 'unpublish' ? 'sharedOff' : 'sharedOn'}\`,
    );
    loadSharedViews();
    return;
  }
  if (outcome.conflict) {
    raiseSharedConflict(id, view.name, outcome.conflict.rev, outcome.conflict.row, intent);
    return;
  }
  viewHint.value = t('${n.fileBase}.ui.sharedFail');
}

/** 放弃：不写，收起提示条，屏幕上是刚刷下来的他那版 */
function dropSharedConflict() {
  sharedConflict.value = null;
  viewHint.value = t('${n.fileBase}.ui.viewCasDropped');
}

function persistViews(next: ${entity}View[]) {
  views.value = next;
  void writeRemotePreference(VIEWS_KEY, ${n.entity.toUpperCase()}_VIEW_PREF_VERSION, next).then(
    (synced) => {
      viewHint.value = synced ? '视图已同步到账号' : '视图这次只存在本页，未同步到账号';
    },
  );
}

// 存当前这屏：默认名按筛选拼，用户改了就用改的；同名就覆盖旧的
function saveView(name?: string) {
  const nextName = (name ?? '').trim() || describe${entity}Filter(store.get().filter, t);
  const existing = views.value.find((view) => view.name === nextName);
  persistViews(
    upsert${entity}View(views.value, {
      id: existing?.id ?? 'view-' + String(Date.now()),
      name: nextName,
      search: currentSearch.value,
      // 同名覆盖时不把置顶状态丢掉：存一次等于更新这条视图，不是新建
      pinned: existing?.pinned ?? false,
    }),
  );
}

// 改名：只换名字、顺序不动；空名 / 超长 / 撞名由领域层原样退回
function renameView(id: string, name: string) {
  persistViews(rename${entity}View(views.value, id, name));
}

// 置顶：置顶的排前面、组内顺序不动；跟着账号同步
function pinView(id: string, pinned: boolean) {
  persistViews(pin${entity}View(views.value, id, pinned));
}

// 挪一位：到边界不动，顺序按账号同步
function moveView(id: string, offset: number) {
  persistViews(move${entity}View(views.value, id, offset));
}

function applyView(id: string) {
  const view = views.value.find((item) => item.id === id);
  if (!view) return;
  void router.replace({ query: Object.fromEntries(new URLSearchParams(view.search)) });
}

function removeView() {
  if (!activeView.value) return;
  persistViews(remove${entity}View(views.value, activeView.value.id));
}

/*
 * 多选与导出：勾选状态留在页面（列表组件只回传主键），跨页也能攒；
 * 批量删除按主键走一次请求（本页以外的选中行同样生效），导出直接借列定义的表头与取值函数；
 * 改筛选条件会清空选择——选中的行已经不在结果里，留着只会删错人。
 */
const selectedKeys = ref<string[]>([]);
const batchActions = computed<ListBatchAction[]>(() =>
  canWrite.value
    ? [
        {
          key: 'delete',
          label: t('${n.fileBase}.ui.batchDelete'),
          theme: 'danger',
          variant: 'outline',
          confirm: (count) => t('${n.fileBase}.ui.batchDeleteConfirm', { count }),
        },
        // 只开放枚举字段：一次批量把人名、工时也改掉，后果比改错状态严重
        {
          key: 'batch-edit',
          label: t('${n.fileBase}.ui.batchEdit'),
          variant: 'outline',
        },
      ]
    : [],
);

async function onBatchAction(key: string, rows: ${entity}Item[], keys: string[]) {
  if (!canWrite.value) return;
  if (key !== 'delete' && key !== 'batch-edit') return;
  // 勾选跨页也能攒，所以按主键办；一次批量请求，后端没有批量接口时 store 自己退回逐条
  const ids = keys.length > 0 ? [...keys] : rows.map((row) => row.id);
  if (key === 'batch-edit') {
    batchTargets.value = ids;
    batchError.value = '';
    resetBatchDrafts();
    batchVisible.value = true;
    return;
  }
  const ok = await store.remove${entity}s(ids);
  if (ok) {
    selectedKeys.value = [];
    // 批量删除一次动好几条：改完立刻报条数，人不用回表里数少了几个
    pushToast(t(${q(`${n.fileBase}.ui.batchDeleted`)}, { count: ids.length }));
  }
}

/*
 * 批量改：只开放枚举字段，一次能挑好几个字段各给一个值，落库仍然是一次 PATCH；
 * 成功才清空勾选，失败把错误留在弹层里，方便改完重试。
 */
const batchVisible = ref(false);
const batchSaving = ref(false);
const batchError = ref('');
const batchTargets = ref<string[]>([]);
const batchFields = computed(() => [
${batchFieldsCode}
]);

// 「改动清单」：一行一个字段 + 一个值，默认一行，还能再加 —— 同一批里「优先级和状态一起改」
// 是真需求，逼人开两次弹层只会让第二次忘掉第一次的勾选。
interface BatchDraft {
  key: string;
  value: string;
}

const batchDrafts = ref<BatchDraft[]>([]);

function batchFieldOf(key: string) {
  return batchFields.value.find((item) => item.key === key);
}

// 字段名与取值文案都从这里取，切语言时整块跟着换
function batchFieldLabel(key: string): string {
  return batchFieldOf(key)?.label ?? key;
}

function batchChoicesOf(key: string): string[] {
  const field = batchFieldOf(key);
  return field ? field.options.map((option) => option.value) : [];
}

function batchTextOf(key: string): (value: string) => string {
  const field = batchFieldOf(key);
  return field ? field.text : (value: string) => value;
}

// 打开弹层时重置成「第一个字段 + 它的第一档」：上一次改到一半的残留不该跟着进来
function resetBatchDrafts() {
  const first = batchFields.value[0];
  batchDrafts.value = first
    ? [{ key: first.key, value: batchChoicesOf(first.key)[0] ?? '' }]
    : [];
}

// 这一行能选哪些字段：没被别的行占用的（同一个字段在一批里改两个值没有意义）
function batchDraftFieldKeys(index: number): string[] {
  const taken = new Set(
    batchDrafts.value.filter((_, at) => at !== index).map((draft) => draft.key),
  );
  return batchFields.value.filter((field) => !taken.has(field.key)).map((field) => field.key);
}

function batchDraftChoices(index: number): string[] {
  return batchChoicesOf(batchDrafts.value[index]?.key ?? '');
}

function batchDraftText(index: number): (value: string) => string {
  return batchTextOf(batchDrafts.value[index]?.key ?? '');
}

// 换字段就把值落到那一档的第一项：不然「改成」还挂着上一个字段的值，看着像已选好
function pickBatchDraftField(index: number, key: string) {
  const draft = batchDrafts.value[index];
  if (!draft) return;
  draft.key = key;
  draft.value = batchChoicesOf(key)[0] ?? '';
}

function pickBatchDraftValue(index: number, value: string) {
  const draft = batchDrafts.value[index];
  if (draft) draft.value = value;
}

function addBatchDraft() {
  const taken = new Set(batchDrafts.value.map((draft) => draft.key));
  const next = batchFields.value.find((field) => !taken.has(field.key));
  if (!next) return;
  batchDrafts.value.push({ key: next.key, value: batchChoicesOf(next.key)[0] ?? '' });
}

function removeBatchDraft(index: number) {
  // 至少留一行：清单空了，这个弹层就没有可确认的东西了
  if (batchDrafts.value.length > 1) batchDrafts.value.splice(index, 1);
}

/*
 * 撤回这一批：把每条改回它原来的取值。抄旧值必须发生在发请求之前，
 * 而且只有「本页看得见的那几条」抄得到 —— 跨页选中的行不在手上。
 */
interface BatchUndoRow {
  id: string;
  updatedAt: string;
  patch: Record<string, string>;
}

// 一批待撤回的改动：改了哪几个字段、每条原来的值是什么
interface BatchUndoState {
  changes: BatchDraft[];
  /** 服务端那张操作单的编号：有它就让服务端去退，换台电脑也撤得动 */
  batchId?: string;
  rows: BatchUndoRow[];
}

/*
 * 撤回窗口跟着标签页走：刷新之后还该撤得动，关掉这一页就该忘掉。
 * 落 sessionStorage 而不是 localStorage ——「半小时后回来还能撤」不是这里的承诺；
 * 也不跨标签页共享，一个窗口里撤的东西不该从另一个窗口点。
 */
const BATCH_UNDO_KEY = 'tds-batch-undo:${n.fileBase}';
const BATCH_UNDO_VERSION = 1;

function undoWindow(): KeyValueStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    // 隐私模式禁用了 storage：没有窗口就等于不提供撤回，不影响改
    return null;
  }
}

// 读回来的东西要验一遍结构：手改过的、老版本的，一律当没存过
function isBatchUndoState(value: unknown): value is BatchUndoState {
  if (typeof value !== 'object' || value === null) return false;
  const state = value as Record<string, unknown>;
  if (!Array.isArray(state.changes) || !Array.isArray(state.rows)) return false;
  if (state.changes.length === 0 || state.rows.length === 0) return false;
  if (state.batchId !== undefined && typeof state.batchId !== 'string') return false;
  return state.rows.every((row) => {
    if (typeof row !== 'object' || row === null) return false;
    const one = row as Record<string, unknown>;
    return (
      typeof one.id === 'string' &&
      typeof one.updatedAt === 'string' &&
      typeof one.patch === 'object' &&
      one.patch !== null
    );
  });
}

const batchUndo = ref<BatchUndoState | null>(
  readPersisted(undoWindow(), BATCH_UNDO_KEY, BATCH_UNDO_VERSION, isBatchUndoState),
);
const batchUndoing = ref(false);

// 一改就落盘、一撤或一点「知道了」就擦掉：窗口期里刷新不会把「还能撤」弄丢
function rememberBatchUndo(next: BatchUndoState | null) {
  batchUndo.value = next;
  if (next) writePersisted(undoWindow(), BATCH_UNDO_KEY, BATCH_UNDO_VERSION, next);
  else clearPersisted(undoWindow(), BATCH_UNDO_KEY);
}

function undoRowsFor(ids: string[], changes: BatchDraft[]): BatchUndoRow[] {
  const out: BatchUndoRow[] = [];
  for (const row of snapshot.value.result.rows) {
    if (!ids.includes(row.id)) continue;
    const patch: Record<string, string> = {};
    for (const change of changes) {
      patch[change.key] = String((row as unknown as Record<string, unknown>)[change.key] ?? '');
    }
    out.push({ id: row.id, updatedAt: row.updatedAt, patch });
  }
  return out;
}

// 标题跟着清单走：一个字段就说字段名，好几个就说条数
const batchHeaderText = computed(() => {
  if (batchDrafts.value.length === 1) {
    return t(${q(`${n.fileBase}.ui.batchHeader`)}, {
      label: batchFieldLabel(batchDrafts.value[0]?.key ?? ''),
    });
  }
  return t(${q(`${n.fileBase}.ui.batchHeaderMany`)}, { count: batchDrafts.value.length });
});

async function applyBatchPatch() {
  if (batchDrafts.value.length === 0) {
    batchError.value = t(${q(`${n.fileBase}.ui.batchPickValue`)});
    return;
  }
  // 有任何一行没选值就整批不动：改一半比不改更难查
  if (batchDrafts.value.some((draft) => draft.value === '')) {
    batchError.value = t(${q(`${n.fileBase}.ui.batchPickValue`)});
    return;
  }
  const patch: Record<string, string> = {};
  for (const draft of batchDrafts.value) patch[draft.key] = draft.value;
  // 改之前把每条这一版的旧值抄下来：本地没有服务端回执时还得靠它
  const snapshotRows = undoRowsFor(batchTargets.value, batchDrafts.value);
  batchSaving.value = true;
  batchError.value = '';
  const ok = await store.patch${entity}s(batchTargets.value, patch as ${entity}BatchPatch);
  // 服务端把「谁改的、每条改前改后」记成一张操作单，改完立刻取走：有它就能跨设备撤
  const receipt = take${entity}Batch();
  batchSaving.value = false;
  if (!ok) {
    batchError.value = store.get().error ?? t(${q(`${n.fileBase}.ui.batchFailed`)});
    return;
  }
  batchVisible.value = false;
  selectedKeys.value = [];
  // 优先用服务端的操作单；老后端不回执、或跨页选中的行本地抄不到旧值，就退回老规矩
  rememberBatchUndo(
    receipt
      ? {
          batchId: receipt.id,
          changes: receipt.changes.map((change) => ({ key: change.key, value: change.value })),
          rows: receipt.rows.map((row) => ({
            id: row.id,
            updatedAt: row.updatedAt,
            patch: row.before,
          })),
        }
      : snapshotRows.length === batchTargets.value.length
        ? { changes: batchDrafts.value.map((draft) => ({ ...draft })), rows: snapshotRows }
        : null,
  );
  pushToast(
    t(${q(`${n.fileBase}.ui.batchUpdated`)}, { count: batchTargets.value.length }),
  );
}

/*
 * 批量改的撤回：刚改完的那一批，可以整批退回去。
 * 撤的方式是逐条单条 PATCH 并把当时那一版 updatedAt 带上 —— 期间被人改过的那条会被 409 拦住，
 * 不动它，最后报「撤了几条、几条被人改过」。批量接口没有反向语义，只有单条带版本才退得安全。
 */
async function undoBatch() {
  const undo = batchUndo.value;
  if (!undo || batchUndoing.value) return;
  batchUndoing.value = true;
  // 有服务端操作单就让它退：它按每条「当前值是否还等于当时改成的值」逐行比对，
  // 前端不用一条条 GET + PATCH，换台电脑也退得动
  if (undo.batchId) {
    try {
      const result = await undo${entity}Batch(undo.batchId);
      batchUndoing.value = false;
      rememberBatchUndo(null);
      await store.refresh();
      pushToast(
        result.skipped === 0
          ? t(${q(`${n.fileBase}.ui.batchUndoDone`)}, { count: result.reverted })
          : t(${q(`${n.fileBase}.ui.batchUndoPartial`)}, {
              done: result.reverted,
              skipped: result.skipped,
            }),
      );
    } catch (error) {
      batchUndoing.value = false;
      // 单子过期、已经被撤过、或者网络断：回执留着，人点「知道了」就行，别悄悄清掉
      pushToast(
        t(${q(`${n.fileBase}.ui.batchUndoFailed`)}, {
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
    return;
  }
  let done = 0;
  let skipped = 0;
  for (const row of undo.rows) {
    // 逐条问一下现在这一版是哪个：批量改完的行可能已经不在当前筛选里（状态一改就走了），
    // 拿不到最新版本就没法安全地退，只能跳过
    let now: ${entity}Item | null = null;
    try {
      now = await get${entity}(row.id);
    } catch {
      now = null;
    }
    // 只看我们改过的那几个字段：还等于我们改成的值，才说明这段时间没人动过它
    const untouched =
      now !== null &&
      undo.changes.every(
        (change) =>
          String((now as unknown as Record<string, unknown>)[change.key] ?? '') === change.value,
      );
    if (!now || !untouched) {
      // 别人改过、或这条已经不在了：不动它，别把别人的改动盖回去
      skipped += 1;
      continue;
    }
    try {
      await patch${entity}(row.id, row.patch as ${entity}Patch, now.updatedAt);
      done += 1;
    } catch {
      skipped += 1;
    }
  }
  batchUndoing.value = false;
  // 撤完了就把窗口关掉：这批已经退回去，再点一次没有意义
  rememberBatchUndo(null);
  await store.refresh();
  pushToast(
    skipped === 0
      ? t(${q(`${n.fileBase}.ui.batchUndoDone`)}, { count: done })
      : t(${q(`${n.fileBase}.ui.batchUndoPartial`)}, { done, skipped }),
  );
}

/*
 * 换台电脑、关过标签页再进来：本地 sessionStorage 里没有回执，但服务端还记着我刚改的那一批。
 * 只补一句回执，不自动改数据 —— 撤不撤还是人点。
 */
async function restoreBatchUndo() {
  if (batchUndo.value || !hasApiBackend()) return;
  const receipt = await latest${entity}Batch();
  if (!receipt) return;
  rememberBatchUndo({
    batchId: receipt.id,
    changes: receipt.changes.map((change) => ({ key: change.key, value: change.value })),
    rows: receipt.rows.map((row) => ({ id: row.id, updatedAt: row.updatedAt, patch: row.before })),
  });
}

// 进页面就问一次：本地没记住回执时，靠服务端那张「刚改完的单子」把入口找回来
void restoreBatchUndo();

// 清单里的几行拼成一句人话：字段名与取值都走字典，切语言时这句也跟着变
const batchUndoSummary = computed(() =>
  (batchUndo.value?.changes ?? [])
    .map((change) => batchFieldLabel(change.key) + ' ' + batchTextOf(change.key)(change.value))
    .join('、'),
);

/*
 * 操作单历史：右抽屉里列出「我刚改过什么」——哪一批、改了几条、把哪几列改成了什么、
 * 还能不能退。这是回执之外的第二个入口：回执只讲「刚改的那一批」，回执关掉之后就靠这里翻。
 * 数据每次都现拉：单子会过期、会被别处撤掉，缓存一份只会让人对着旧状态点。
 */
const batchHistoryOpen = ref(false);
const batchHistoryLoading = ref(false);
const batchHistoryRows = ref<${entity}BatchSummary[]>([]);
const batchHistoryUndoing = ref('');

// 抽屉里的文案全走字典：组件本身不认语言，切语言时这边重新求值
const batchHistoryTexts = computed(() => ({
  title: t('${n.fileBase}.ui.batchHistoryTitle'),
  hint: t('${n.fileBase}.ui.batchHistoryHint'),
  empty: t('${n.fileBase}.ui.batchHistoryEmpty'),
  close: t('${n.fileBase}.ui.batchHistoryClose'),
  undo: t('${n.fileBase}.ui.batchUndo'),
  undoing: t('${n.fileBase}.ui.batchUndoing'),
  reverted: t('${n.fileBase}.ui.batchHistoryReverted'),
  expired: t('${n.fileBase}.ui.batchHistoryExpired'),
  count: t('${n.fileBase}.ui.batchHistoryCount'),
}));

async function loadBatchHistory() {
  batchHistoryLoading.value = true;
  batchHistoryRows.value = await fetch${entity}Batches();
  batchHistoryLoading.value = false;
}

async function openBatchHistory() {
  batchHistoryOpen.value = true;
  await loadBatchHistory();
}

// 一行一张单子：字段名与取值都翻成人话，与回执条同一套写法
const batchHistoryEntries = computed<BatchHistoryEntry[]>(() =>
  batchHistoryRows.value.map((one) => ({
    id: one.id,
    createdAt: one.createdAt,
    count: one.count,
    changes: one.changes.map((change) => ({
      label: batchFieldLabel(change.key),
      value: batchTextOf(change.key)(change.value),
    })),
    rowIds: one.rowIds,
    reverted: one.reverted,
    expired: one.expired,
  })),
);

/** 从历史里撤一张：与回执条那条走同一个接口，撤完把列表和抽屉一起刷新 */
async function undoBatchFromHistory(id: string) {
  if (batchHistoryUndoing.value !== '') return;
  batchHistoryUndoing.value = id;
  try {
    const result = await undo${entity}Batch(id);
    // 撤的就是回执条上那一批：回执也该收起来了，别让人再点一次
    if (batchUndo.value?.batchId === id) rememberBatchUndo(null);
    await store.refresh();
    await loadBatchHistory();
    pushToast(
      result.skipped === 0
        ? t('${n.fileBase}.ui.batchUndoDone', { count: result.reverted })
        : t('${n.fileBase}.ui.batchUndoPartial', {
            done: result.reverted,
            skipped: result.skipped,
          }),
    );
  } catch (error) {
    // 单子过期、已经被撤过、或网络断：抽屉留着，人看得到原因
    pushToast(
      t('${n.fileBase}.ui.batchUndoFailed', {
        reason: error instanceof Error ? error.message : String(error),
      }),
    );
  } finally {
    batchHistoryUndoing.value = '';
  }
}

/*
 * 整屏预置：把这一屏（筛选、关键字、页码、排序、列显示/顺序/宽度）打成一段可粘贴的 JSON。
 * 不生成站内链接 —— 换个环境（5173 / 5180 / 线上）就点不开；查询串与环境无关，
 * 谁在哪台机器上粘都能落到自己那一份后端上。粘贴侧整段交给路由，页面本来就从 URL 读状态。
 */
const presetVisible = ref(false);
const presetText = ref('');
const presetError = ref('');

async function copyScreenPreset() {
  const preset = buildScreenPreset(window.location.search);
  if (!preset) {
    pushToast(t('${n.fileBase}.ui.presetEmpty'));
    return;
  }
  const text = serializeScreenPreset(preset);
  if (await copyText(text)) {
    pushToast(t('${n.fileBase}.ui.presetCopied'));
    return;
  }
  // 剪贴板不可用（内网 http、权限被拒、远程桌面）：把这一段摆出来让人自己选走
  presetText.value = text;
  presetError.value = '';
  presetVisible.value = true;
}

function openPresetPaste() {
  presetText.value = '';
  presetError.value = '';
  presetVisible.value = true;
}

function applyScreenPreset() {
  const preset = parseScreenPreset(presetText.value);
  if (!preset) {
    presetError.value = t('${n.fileBase}.ui.presetInvalid');
    return;
  }
  presetVisible.value = false;
  // 直接拼串：重复键（多选筛选）原样保留，交给页面自己的 URL 解析
  void router.replace(\`\${route.path}?\${preset.query}\`);
  pushToast(t('${n.fileBase}.ui.presetApplied'));
}

// 导出的是「当前筛选下的全部」：本地直接筛，远端由 store 按 100 条翻页拉全
const exportHint = ref('');
// 后台任务慢，得让人看得见它在动、也能停下：这两个状态只在导出这段时间里有意义
const exporting = ref(false);
const exportCancelled = ref(false);

function cancelExport() {
  // 只是立个旗子：真正的 DELETE 由正在轮询的这次导出顺手发，页面不用两处都管任务 id
  exportCancelled.value = true;
  exportHint.value = '正在取消…';
}

async function exportCsv() {
  exporting.value = true;
  exportCancelled.value = false;
  try {
    await runExport();
  } finally {
    exporting.value = false;
  }
}

async function runExport() {
  // 后台任务要等一会儿才出文件：先给一句「正在导出」，不然点了像没反应
  exportHint.value = '正在导出…';
  // 有后端就先让后端出文件：列与顺序跟着屏幕走，选中行也一起交过去
  const columns = visibleColumns.value.map((column) => ({
    key: column.key,
    label: column.label,
  }));
  // 页面追加的派生列服务端不认识：只要屏幕上还留着这种列，就整份留在本地拼
  const allServerKnown = visibleColumns.value.every((column) => SPEC_COLUMN_KEYS.has(column.key));
  if (allServerKnown && hasApiBackend()) {
    const text = await store.exportCsv(columns, [...selectedKeys.value], {
      onProgress: (progress) => {
        exportHint.value = \`正在导出… \${progress.processed} / \${progress.total}\`;
      },
      shouldCancel: () => exportCancelled.value,
    });
    if (text) {
      exportHint.value = '';
      downloadCsv(\`${n.fileBase}-\${csvStamp()}.csv\`, text);
      return;
    }
    // 人按了取消，任务也让服务端停了：这时候悄悄退到本地拼一份，等于取消没生效
    if (exportCancelled.value) {
      exportHint.value = '已取消导出';
      return;
    }
  }
  let rows: ${entity}Item[];
  try {
    rows = await store.exportRows();
  } catch (cause) {
    exportHint.value = cause instanceof Error ? cause.message : '导出失败，请稍后重试';
    return;
  }
  // 本地这条路没在等后台，先把「正在导出」收掉，后面的提示按实际情况写
  exportHint.value = '';
  // 服务端导出不分页、也不受前端上限约束；只有本地分页兜底时才可能截断
  if (!hasApiBackend() && rows.length >= ${n.entity.toUpperCase()}_EXPORT_LIMIT) {
    exportHint.value = \`超过 2000 条，只导出了前 2000 条，请缩小筛选范围\`;
  }
  // 派生列（手写层加的「工时档」这种）服务端不认识，文件只能在本地拼：得说清楚是谁出的
  const localOnly = visibleColumns.value.filter((column) => !SPEC_COLUMN_KEYS.has(column.key));
  if (hasApiBackend() && localOnly.length > 0) {
    exportHint.value = \`「\${localOnly.map((column) => column.label).join('、')}」服务端算不了，这份文件由本地拼出\`;
  }
  const picked = selectedKeys.value.length > 0
    ? rows.filter((row) => selectedKeys.value.includes(row.id))
    : rows;
  // 导出只按「看得见的列」走：藏起来又出现在文件里，用户会以为导错了表
  const header = visibleColumns.value.map((column) => column.label);
  const body = picked.map((row) =>
    visibleColumns.value.map((column) =>
      column.tag
        ? column.tag(row).text
        : column.text
          ? column.text(row)
          : String((row as unknown as Record<string, unknown>)[column.key] ?? ''),
    ),
  );
  downloadCsv(\`${n.fileBase}-\${csvStamp()}.csv\`, toCsv([header, ...body]));
}
${importScript}
function onFilter(key: string, value: string) {
  // 换条件等于换结果集，之前的勾选不再对应眼前的行
  selectedKeys.value = [];
  if (key === 'keyword') store.setKeyword(value);
${enumFields
  .map((field) =>
    field.filterMultiple
      ? `  else if (key === ${q(field.key)}) store.set${cap(field.key)}(value);`
      : `  else if (key === ${q(field.key)}) store.set${cap(field.key)}(value as ${enumFilterTypeName(n, field)});`,
  )
  .join('\n')}
${rangeFields
  .map(
    (field) =>
      `  // 区间只改了一头：另一头从当前状态里原样带上，别把已经填好的那端冲掉\n  else if (key === ${q(`${field.key}From`)})\n    store.set${cap(field.key)}Range(value, store.get().filter.${field.key}To);\n  else if (key === ${q(`${field.key}To`)})\n    store.set${cap(field.key)}Range(store.get().filter.${field.key}From, value);`,
  )
  .join('\n')}
${overdueField ? `  // 逾期不是字段等值：交给 store 自己认 '1'，脏值在那一层就被挡掉\n  else if (key === 'overdue') store.setOverdue(value);` : ''}
}

function onFilterReset() {
  selectedKeys.value = [];
  store.reset();
}

// 概览条与筛选是同一个状态：点「处理中」那格等于把状态筛成处理中，再点一次退回全部
function onStatSelect(statusKey: string) {
${statSelectOn(n, '  ')}
  onFilter(${q(n.statusField)}, on ? ${ALL} : statusKey);
}


async function onAction(key: string, row: ${entity}Item) {
  if (!canWrite.value) return;
  if (key === 'edit') openEdit(row);
  else if (key === 'delete') {
    const ok = await store.remove${entity}(row.id);
    // 删掉的行不该继续占着勾选，否则批量栏的条数与实际不符
    if (ok) {
      selectedKeys.value = selectedKeys.value.filter((id) => id !== row.id);
      // 删除不可逆，成没成得当面说清：名字取这一行的名称字段
      pushToast(
        t(${q(`${n.fileBase}.ui.deleted`)}, { name: String(row.${n.nameField} ?? '') }),
      );
    }
  }
}

/*
 * 新建 / 编辑共用同一个弹层（生成的 components/gen/${entity}FormDialog.vue）：
 * 页面只管「打开哪一条」和「保存成功后关掉」，字段、草稿与校验都在弹层里。
 */
const dialogVisible = ref(false);
const editing = ref<${entity}Item | null>(null);
// 重名检查要排除自己：弹层拿到的名字列表里不该有正在编辑的这条
// 先读一下 snapshot：store 是普通对象，不碰响应式值的话，列表加载完这里也不会重算
const dialogNames = computed(() => {
  void snapshot.value;
  return store.names(editing.value?.id ?? '');
});
const relationOptions = ${
    relations.length > 0
      ? `computed<Record<string, FormSelectOption[]>>(() => ({
${relations.map((field) => `  ${field.key}: ${field.key}Options.value,`).join('\n')}
}))`
      : `computed(() => ({}))`
  };
// 远端写失败时弹层不关：草稿还在，提示在上方，改完可以直接重试
const saving = ref(false);
const saveError = ref('');
// 撞过 409 的那份草稿（覆盖保存用）；不是同一条的冲突不算
const pendingInput = ref<${entity}Input | null>(null);
const FORCE_ACTION = computed(() => ({
  label: t(${q(`${n.fileBase}.ui.forceSave`)}),
  note: t(${q(`${n.fileBase}.ui.forceSaveNote`)}),
}));
const forceAction = computed(() => (pendingInput.value ? FORCE_ACTION.value : undefined));
// 列表页自带的零碎文案：整包交给组件，切语言时 computed 跟着 t 重算
const listTexts = computed(() => ({
  loading: t('${n.fileBase}.ui.loading'),
  loadFailed: t('${n.fileBase}.ui.loadFailed'),
  retry: t('${n.fileBase}.ui.retry'),
  usedByPrefix: t('${n.fileBase}.ui.usedByPrefix'),
  selectedCount: t('${n.fileBase}.ui.selectedCount'),
  clearSelection: t('${n.fileBase}.ui.clearSelection'),
  columnSettings: t('${n.fileBase}.ui.columnSettings'),
  moveUp: t('${n.fileBase}.ui.moveUp'),
  moveDown: t('${n.fileBase}.ui.moveDown'),
  columnReset: t('${n.fileBase}.ui.columnReset'),
  columnResize: t('${n.fileBase}.ui.columnResize'),
  operations: t('${n.fileBase}.ui.operations'),
  pager: t('${n.fileBase}.ui.pager'),
  saving: t('${n.fileBase}.ui.saving'),
  conflict: t('${n.fileBase}.ui.conflict'),
  conflictTitle: t('${n.fileBase}.ui.conflictTitle'),
  searchShortcut: t('${n.fileBase}.ui.searchShortcut'),
  share: t('${n.fileBase}.ui.share'),
  shareDone: t('${n.fileBase}.ui.shareDone'),
  shareFail: t('${n.fileBase}.ui.shareFail'),
  cellEditHint: t('${n.fileBase}.ui.cellEditHint'),
}));

/*
 * 就地改一格：只改这一行的一个字段，发的是「把这一行原样带回 + 这一格新值」的更新，
 * 与弹层保存同一个接口、同一套乐观锁（带上这行的 updatedAt）。
 * 只读字段原样带回不会被服务端拦（字段级权限只拦「值真的变了」的字段）。
 */
const cellEditing = ref<ListCellEditing | null>(null);
const cellSaving = ref(false);
const cellError = ref<ListCellError | null>(null);

/** 行 → 提交体：把这一行搬成一份输入，再把要改的那一格换掉 */
function cellInputOf(row: ${entity}Item, key: string, value: string): ${entity}Input {
  return {
${cellInputEntries(fields, 4)}
  } as unknown as ${entity}Input;
}

function openCellEdit(row: ${entity}Item, key: string) {
  // 没写权限就不给进：让控件弹出来再报 403，比没有这个动作更糟
  if (!canWrite.value) return;
  cellError.value = null;
  cellEditing.value = { rowKey: rowKey(row), key };
}

function cancelCellEdit() {
  cellEditing.value = null;
  cellError.value = null;
}

async function commitCellEdit(row: ${entity}Item, key: string, value: string) {
  const cell = cellEditing.value;
  if (!cell || cellSaving.value) return;
  if (value === String((row as unknown as Record<string, unknown>)[key] ?? '')) {
    cancelCellEdit();
    return;
  }
  cellSaving.value = true;
  cellError.value = null;
  const result = await store.update${entity}(row.id, cellInputOf(row, key, value));
  cellSaving.value = false;
  if (!result) {
    const state = store.get();
    // 422：这一格自己的毛病（比如工时超范围），把话挂回格子上
    const mine = state.fieldErrors[key];
    // 409：别人先改了这条，列表已经刷新成最新，这一格也跟着回到他那一版
    const message = mine || state.conflict?.message || state.error || t('${n.fileBase}.ui.cellFailed');
    cellError.value = { rowKey: cell.rowKey, key, message };
    pushToast(message);
    return;
  }
  cellEditing.value = null;
  pushToast(t('${n.fileBase}.ui.cellSaved'));
}

/*
 * 「复制链接」：把这一屏的地址（筛选、排序、列设置、页码都在 URL 上）交给剪贴板。
 * 返回复制成功与否，按钮旁边那句回执由组件自己排。
 */
async function shareView(): Promise<boolean> {
  return copyText(window.location.href);
}

function openCreate() {
  if (!canWrite.value) return;
  editing.value = null;
  pendingInput.value = null;
  saveError.value = '';
  dialogVisible.value = true;
}

function openEdit(row: ${entity}Item) {
  editing.value = row;
  pendingInput.value = null;
  saveError.value = '';
  dialogVisible.value = true;
}

function closeDialog() {
  dialogVisible.value = false;
  editing.value = null;
  pendingInput.value = null;
  saveError.value = '';
}

async function save(input: ${entity}Input, force = false) {
  if (saving.value) return;
  saving.value = true;
  saveError.value = '';
  const target = editing.value;
  const result = target
    ? force
      ? await store.update${entity}(target.id, pendingInput.value ?? input, { force: true })
      : await store.update${entity}(target.id, input)
    : await store.add${entity}(input);
  saving.value = false;

  if (!result) {
    // 409：store 记下了是哪条冲突；把草稿留着，等人决定要不要覆盖
    const conflict = store.get().conflict;
    if (target && conflict && conflict.id === target.id) {
      pendingInput.value = force ? (pendingInput.value ?? input) : input;
      saveError.value = t(${q(`${n.fileBase}.ui.conflictHint`)});
      return;
    }
    // 422 逐字段都标在输入框下面了，顶部就别再来一句笼统的「保存失败」
    const state = store.get();
    saveError.value =
      state.error || (Object.keys(state.fieldErrors).length > 0 ? '' : t(${q(`${n.fileBase}.ui.saveFailed`)}));
    return;
  }
  // 成功也得回一句：弹层一关就什么都不说，人分不清是成了还是悄悄失败了
  pushToast(
    t(target ? ${q(`${n.fileBase}.ui.saved`)} : ${q(`${n.fileBase}.ui.created`)}, {
      name: String(input.${n.nameField} ?? ''),
    }),
  );
  closeDialog();
}

// 「仍然保存我的」：用的是撞冲突时的草稿，不是弹层里可能被改过的那份
function saveAnyway(input: ${entity}Input) {
  void save(pendingInput.value ?? input, true);
}
</script>

<template>
  <ListPage
    :title="t('${n.fileBase}.title')"
    :subtitle="t('${n.fileBase}.subtitle')"
    :stats="stats"
    :stats-title="t('${n.fileBase}.ui.overview')"
    :stat-active="${statActiveExpr(n)}"
    :query="filters"
    :query-title="t('${n.fileBase}.ui.filters')"
    :filter-reset-label="t('${n.fileBase}.ui.resetFilters')"
    :list-title="t('${n.fileBase}.listTitle')"
    :columns="allColumns"
    :summary-row="summaryRow"
    :rows="snapshot.result.rows"
    :row-key="rowKey"
    :actions="allActions"
    :page="snapshot.page"
    :page-size="snapshot.pageSize"
    :page-size-options="${n.entity.toUpperCase()}_PAGE_SIZE_OPTIONS"
    :total="snapshot.result.total"
    :status="snapshot.status"
    :error="snapshot.error"
    :error-links="snapshot.errorLinks"
    :empty-text="t('${n.fileBase}.emptyText')"
    row-clickable
    :conflict-keys="snapshot.conflictIds"
    :saving-keys="snapshot.savingIds"
    selectable
    :selected-keys="selectedKeys"
    :batch-actions="batchActions"
    :sorts="snapshot.sort"
    :hidden-columns="hiddenColumns"
    :column-order="columnOrder"
    :column-widths="columnWidths"
    :column-hint="columnHint"
    :on-share="shareView"
    :texts="listTexts"
    :cell-editing="cellEditing"
    :cell-saving="cellSaving"
    :cell-error="cellError"
    :group-by="groupBy"
    :collapsed-groups="collapsedGroups"
    @cell-edit="openCellEdit"
    @cell-commit="commitCellEdit"
    @cell-cancel="cancelCellEdit"
    @group-toggle="toggleGroup"
    @error-link="(link) => router.push(link.href)"
    @sort-change="onSortChange"
    @column-toggle="toggleColumn"
    @column-move="moveColumn"
    @column-resize="resizeColumn"
    @column-reset="resetColumnView"
    @selection-change="(keys) => (selectedKeys = keys)"
    @batch-action="onBatchAction"
    @row-click="(row) => router.push({ path: '/${n.fileBase}/' + row.id, query: { from: route.fullPath } })"
    @filter-change="onFilter"
    @filter-reset="onFilterReset"
    @stat-select="onStatSelect"
    @page-change="store.setPage"
    @page-size-change="store.setPageSize"
    @retry="store.refresh()"
    @action="onAction"
  >
    <template #actions>
      <t-button v-if="canWrite" theme="primary" @click="openCreate">{{ t('${n.fileBase}.ui.create') }}</t-button>
      <t-button variant="outline" :loading="exporting" @click="exportCsv">{{ t('${n.fileBase}.ui.export') }}</t-button>
      <t-button v-if="canWrite" variant="outline" @click="openImport">{{ t('${n.fileBase}.ui.import') }}</t-button>
      <t-button v-if="exporting" variant="text" size="small" @click="cancelExport">{{ t('${n.fileBase}.ui.cancelExport') }}</t-button>
      <span v-if="exportHint" class="tds-hint">{{ exportHint }}</span>
    </template>
${scopeSlot}
    <!-- 刚改完的那一批：说明改成了什么，并给一条整批退回的出口 -->
    <template v-if="batchUndo" #notice>
      <span class="tds-notice__text">
        {{ t('${n.fileBase}.ui.batchUndoText', { count: batchUndo.rows.length, summary: batchUndoSummary }) }}
      </span>
      <button
        type="button"
        class="tds-notice__action"
        :disabled="batchUndoing"
        @click="undoBatch"
      >
        {{ batchUndoing ? t('${n.fileBase}.ui.batchUndoing') : t('${n.fileBase}.ui.batchUndo') }}
      </button>
      <button type="button" class="tds-notice__dismiss" @click="rememberBatchUndo(null)">
        {{ t('${n.fileBase}.ui.batchUndoDismiss') }}
      </button>
    </template>
    <template #toolbar>
      <SavedViews
        :views="views"
        :shared-views="sharedViews"
        :active-id="activeView?.id ?? ''"
        :active-shared-id="activeSharedView?.id ?? ''"
        :default-name="defaultViewName"
        :placeholder="t('${n.fileBase}.ui.viewPlaceholder')"
        :save-label="t('${n.fileBase}.ui.saveView')"
        :rename-label="t('${n.fileBase}.ui.renameView')"
        :pin-label="t('${n.fileBase}.ui.pinView')"
        :unpin-label="t('${n.fileBase}.ui.unpinView')"
        :move-up-label="t('${n.fileBase}.ui.moveUp')"
        :move-down-label="t('${n.fileBase}.ui.moveDown')"
        :delete-label="t('${n.fileBase}.ui.deleteView')"
        :share-label="t('${n.fileBase}.ui.shareView')"
        :unshare-label="t('${n.fileBase}.ui.unshareView')"
        :shared-hint="sharedHintText"
        :hint="viewHint"
        @apply="applyView"
        @save="saveView"
        @rename="renameView"
        @pin="pinView"
        @move="moveView"
        @remove="removeView"
        @publish="publishView"
        @unpublish="unpublishView"
      />
      <!-- 分组：按哪一列把这一屏切成几块。它跟列设置一起进链接，分享出去也是同一屏 -->
      <label class="tds-group-picker">
        <span class="tds-group-picker-label">{{ t('${n.fileBase}.ui.groupBy') }}</span>
        <select
          class="tds-group-picker-select"
          :value="groupBy"
          @change="setGroup(($event.target as HTMLSelectElement).value)"
        >
          <option value="">{{ t('${n.fileBase}.ui.groupNone') }}</option>
          <option v-for="column in groupableColumns" :key="column.key" :value="column.key">
            {{ column.label }}
          </option>
        </select>
      </label>
      <!-- 整屏预置：把这一屏发给同事，或套用同事发来的那一段 -->
      <div class="tds-preset">
        <button type="button" class="tds-preset-btn" @click="copyScreenPreset">
          {{ t('${n.fileBase}.ui.presetCopy') }}
        </button>
        <button type="button" class="tds-preset-btn" @click="openPresetPaste">
          {{ t('${n.fileBase}.ui.presetPaste') }}
        </button>
        <!-- 操作单历史：回执关掉之后，改过什么还从这里翻得到 -->
        <button type="button" class="tds-preset-btn" @click="openBatchHistory">
          {{ t('${n.fileBase}.ui.batchHistory') }}
        </button>
      </div>
    </template>
    <!-- 共享视图撞车：一条要人做选择的提示，不是飘一下就没的 toast -->
    <template #above>
      <ConflictNotice
        :conflict="sharedConflict"
        :texts="sharedConflictTexts"
        :busy="sharedConflictBusy"
        @keep-mine="keepMySharedVersion"
        @discard="dropSharedConflict"
      />
    </template>
  </ListPage>

  <BatchHistoryDrawer
    :open="batchHistoryOpen"
    :rows="batchHistoryEntries"
    :loading="batchHistoryLoading"
    :undoing-id="batchHistoryUndoing"
    :texts="batchHistoryTexts"
    @close="batchHistoryOpen = false"
    @undo="undoBatchFromHistory"
  />

  <${entity}FormDialog
    :visible="dialogVisible"
    :item="editing"
    :names="dialogNames"
    :relation-options="relationOptions"${searchableRelations(fields).length > 0 ? '\n    :relation-searches="relationSearches"' : ''}${cascadeRelations(fields).length > 0 ? '\n    :relation-cascades="relationCascades"' : ''}
    :submitting="saving"
    :error="saveError"
    :field-errors="snapshot.fieldErrors"
    :secondary="forceAction"
    hint=${JSON.stringify(hintText)}
    @submit="save"
    @secondary="saveAnyway"
    @cancel="closeDialog"
  />

  <t-dialog
    v-model:visible="batchVisible"
    :header="batchHeaderText"
    :width="560"
    :confirm-btn="{ content: t('${n.fileBase}.ui.batchConfirm'), loading: batchSaving }"
    @confirm="applyBatchPatch"
  >
    <p class="tds-hint">{{ t('${n.fileBase}.ui.batchHint', { count: batchTargets.length }) }}</p>
    <!-- 改动清单：列头说清两列是什么，每行一对「字段 + 值」；只有一个枚举字段时字段列不出现 -->
    <div class="tds-batch-rows">
      <div class="tds-batch-row is-head" aria-hidden="true">
        <span v-if="batchFields.length > 1" class="tds-batch-cell is-field">{{
          t('${n.fileBase}.ui.batchField')
        }}</span>
        <span class="tds-batch-cell is-value">{{ t('${n.fileBase}.ui.batchValue') }}</span>
        <span v-if="batchDrafts.length > 1" class="tds-batch-remove"></span>
      </div>
      <div v-for="(draft, index) in batchDrafts" :key="index" class="tds-batch-row">
        <div v-if="batchFields.length > 1" class="tds-batch-cell is-field">
          <TagPicker
            :label="''"
            :options="batchDraftFieldKeys(index)"
            :selected="draft.key"
            :text="(value) => batchFieldLabel(value)"
            inline
            @pick="(value) => pickBatchDraftField(index, value)"
          />
        </div>
        <div class="tds-batch-cell is-value">
          <TagPicker
            :label="''"
            :options="batchDraftChoices(index)"
            :selected="draft.value"
            :text="batchDraftText(index)"
            inline
            @pick="(value) => pickBatchDraftValue(index, value)"
          />
        </div>
        <button
          v-if="batchDrafts.length > 1"
          type="button"
          class="tds-batch-remove"
          @click="removeBatchDraft(index)"
        >
          {{ t('${n.fileBase}.ui.batchRemove') }}
        </button>
      </div>
    </div>
    <button
      v-if="batchDrafts.length < batchFields.length"
      type="button"
      class="tds-batch-add"
      @click="addBatchDraft"
    >
      {{ t('${n.fileBase}.ui.batchAdd') }}
    </button>
    <p v-if="batchError" class="tds-field-error" role="alert">{{ batchError }}</p>
  </t-dialog>
${importDialog}
  <!-- 整屏预置：贴一段同事发来的文本，套用到这一屏 -->
  <t-dialog
    v-model:visible="presetVisible"
    :header="t('${n.fileBase}.ui.presetTitle')"
    :footer="false"
    width="560px"
  >
    <div class="tds-preset-panel">
      <p class="tds-preset-hint">{{ t('${n.fileBase}.ui.presetHint') }}</p>
      <textarea
        v-model="presetText"
        class="tds-preset-input"
        rows="5"
        spellcheck="false"
        :placeholder="t('${n.fileBase}.ui.presetPlaceholder')"
      />
      <p v-if="presetError" class="tds-field-error" role="alert">{{ presetError }}</p>
      <div class="tds-preset-footer">
        <t-button variant="outline" @click="presetVisible = false">{{
          t('${n.fileBase}.ui.cancel')
        }}</t-button>
        <t-button theme="primary" @click="applyScreenPreset">{{
          t('${n.fileBase}.ui.presetApply')
        }}</t-button>
      </div>
    </div>
  </t-dialog>

  <!-- 写操作的回执容器：保存 / 删除 / 批量改完都在这里出声音 -->
  <Toasts />
</template>
`;
}

function reactPageSource(n) {
  const { entity, fields, statusField } = n;
  const statusFieldMeta = fields.find((field) => field.key === statusField);
  const enumFields = fields.filter((field) => field.type === 'enum');
  // 批量改的字段清单：只有枚举字段能批量改；字段多于一档时先选字段再选值
  const batchFieldsCode = enumFields
    .map(
      (field) => `    {
      key: '${field.key}',
      label: t('${n.fileBase}.field.${field.key}'),
      options: ${enumConstName(n, field)},
      text: (value: string) => t('${n.fileBase}.enum.${field.key}.' + value),
    },`,
    )
    .join('\n');
  const rangeFields = n.groups.rangeFields;
  // 逾期筛选：spec 在日期字段上声明了 overdue 才有这一格
  const overdueField = n.overdue;
  // 带读权限门的区间字段：筛选区要按权限整块消失（见「看不见的字段」那一轮的口径）
  const gatedRangeFields = rangeFields.filter((field) => field.access?.read);
  const relations = fields.filter((field) => field.type === 'relation');
  // 附件列要用 shared 的摘要函数：没有附件字段的实体不该多引一个没用的名字（lint 会报）
  const hasAttachment = n.groups.attachmentFields.length > 0;
  const ALL = `${n.entity.toUpperCase()}_ALL`;
  const hintText = '编号与列表顺序不变，保存后更新日期刷新为今天';
  // 链接带过来的隐藏筛选（React 版）：同一句话、同一条出口，只是换成 JSX 写法
  const reactScopeField = (n.groups.hiddenFilterFields ?? [])[0] ?? null;
  const reactScopeValue = reactScopeField ? `snapshot.filter.${reactScopeField.key}` : '';
  const scopeProp = reactScopeField
    ? `
        scope={
          ${reactScopeValue} ? (
            <>
              <span className="tds-scope__text">
                {t('${n.fileBase}.ui.scopeNote', { name: ${reactScopeField.key}Label(${reactScopeValue}) })}
              </span>
              <button
                type="button"
                className="tds-scope__clear"
                onClick={() => navigate('/${n.fileBase}')}
              >
                {t('${n.fileBase}.ui.scopeClear')}
              </button>
            </>
          ) : undefined
        }`
    : '';
  // 字段级读权限：有声明才过滤列，没声明保持原输出
  const gatedReads = fields.filter((field) => field.access?.read);
  const reactReadableColumns = gatedReads.length
    ? `// 字段级读权限：没权限的列直接不存在——列设置里看不到、导出也不会带上
  const FIELD_READ_GATES: Readonly<Record<string, string>> = { ${gatedReads.map((field) => `${field.key}: ${q(field.access.read)}`).join(', ')} };
  const readableColumns = columns.filter((column) => {
    const gate = FIELD_READ_GATES[column.key];
    return gate === undefined || allows(auth, gate);
  });
`
    : '';

  const relationImports = relationImportLines(relations, fields);
  const relationState = relations
    .map(
      (
        field,
      ) => `  const [${field.key}Options, set${cap(field.key)}Options] = useState<FormSelectOption[]>([]);
${relationLabelLines(field, `${field.key}Options`, '  ', n)}`,
    )
    .join('\n');
  const relationPermission = relations
    .map(
      (field) =>
        `  const canRead${cap(field.key)} = allows(auth, ${field.related.readPermission});`,
    )
    .join('\n');
  const relationLoad = relationGroups(relations)
    .map((group) => {
      const guards = group.fields.map((field) => `canRead${cap(field.key)}`).join(' || ');
      const assigns = group.fields
        .map((field) => `if (canRead${cap(field.key)}) set${cap(field.key)}Options(options);`)
        .join('\n        ');
      return `    if (${guards}) {
      void ${group.related.apiFn}({ ...${group.related.defaultFilter}, page: 1, pageSize: 100 }).then((page) => {
        const options = page.rows.map((row) => ({ value: row.id, label: row.${group.related.nameField} }));
        if (!alive) return;
        ${assigns}
      });
    }`;
    })
    .join('\n');
  const relationBlock =
    relations.length > 0
      ? `
  // 关联字段的候选项：没有目标表的读权限就不请求，列表与表单只显示编号
${relationState}
${relationPermission}
  useEffect(() => {
    let alive = true;
${relationLoad}
    return () => {
      alive = false;
    };
  }, [${relations.map((field) => `canRead${cap(field.key)}`).join(', ')}]);
`
      : '';
  const relationSearchBlock = reactRelationSearchBlock(n);
  const relationCascadeBlock = reactRelationCascadeBlock(n.fields);
  // CSV 导入：脚本与弹层两块。逻辑与 Vue 一致，只是 state 换成 useState
  const importRelations =
    relations.length > 0
      ? relations.map((field) => `${field.key}: ${field.key}Options`).join(', ')
      : '';
  const importScript = `
  /*
   * CSV 导入：选文件 → 先在本地把「能导入的」与「有问题的」分开 → 只把能导入的交上去。
   * 校验跑的是与弹层同一套 validate（领域层 parse 里做的）；服务端再过一遍唯一键与字段权限，
   * 拒掉的连行号回来。部分成功也照实说，不把整批当失败。
   */
  const [importVisible, setImportVisible] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importResult, setImportResult] = useState<${entity}CsvParseResult | null>(null);
  const [importIssues, setImportIssues] = useState<
    { key: string; line: number; message: string }[]
  >([]);
  const [importSaving, setImportSaving] = useState(false);

  const resetImport = () => {
    setImportFileName('');
    setImportResult(null);
    setImportIssues([]);
  };

  const openImport = () => {
    setImportVisible(true);
    resetImport();
  };

  const closeImport = () => {
    setImportVisible(false);
    resetImport();
  };

  // 一条问题 = 行号 + 句子；句子自己带着字段名（字典里那句），不再拼一遍「字段：」
  const toImportIssues = (issues: ${entity}CsvIssue[]) =>
    issues.map((issue, index) => ({
      key: String(issue.line) + '-' + index,
      line: issue.line,
      message: issue.message,
    }));

  const pickImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    // 清空 value：改完文件再选同一个，change 才会再触发
    input.value = '';
    if (!file) return;
    setImportFileName(file.name);
    const text = await file.text();
    const parsed = parse${entity}Csv(text, {
      t,
      // 判重名只拿得到当前页：批内重名这一层自己拦，跨页重名交给服务端 422
      existingNames: snapshot.result.rows.map((row) => row.${n.nameField}),
      relations: { ${importRelations} },
    });
    setImportResult(parsed);
    setImportIssues(toImportIssues(parsed.issues));
  };

  const downloadImportTemplate = () => {
    downloadCsv(\`${n.fileBase}-template.csv\`, ${lowerFirst(entity)}ImportTemplate(t));
  };

  const confirmImport = async () => {
    const parsed = importResult;
    if (!parsed || parsed.rows.length === 0) return;
    setImportSaving(true);
    try {
      const receipt = await store.import${entity}s(
        parsed.rows.map((row) => ({ line: row.line, input: to${entity}Input(row.draft) })),
      );
      if (receipt.errors.length > 0) {
        // 部分成功：收下的已经进列表，被拒的那几行留在弹层里 —— 两边的数都不让人猜
        setImportIssues(toImportIssues(receipt.errors));
        setImportResult({ ...parsed, rows: [] });
        pushToast(
          receipt.created.length > 0
            ? t('${n.fileBase}.ui.importPartial', {
                ok: receipt.created.length,
                bad: receipt.errors.length,
              })
            : t('${n.fileBase}.ui.importFailed'),
        );
        return;
      }
      pushToast(t('${n.fileBase}.ui.importDone', { count: receipt.created.length }));
      closeImport();
    } finally {
      setImportSaving(false);
    }
  };
`;
  const importDialog = `
      {/* CSV 导入：先看清哪些行能进、哪些行有问题，再一次性提交能进的那些 */}
      <Dialog
        visible={importVisible}
        header={t('${n.fileBase}.ui.importTitle')}
        footer={false}
        width="620px"
        onClose={closeImport}
      >
        <div className="tds-import">
          <p className="tds-import-hint">{t('${n.fileBase}.ui.importHint')}</p>
          <div className="tds-import-bar">
            <label className="tds-import-pick">
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => void pickImportFile(event)}
              />
              <span>{t('${n.fileBase}.ui.importPick')}</span>
            </label>
            <Button variant="text" size="small" onClick={downloadImportTemplate}>
              {t('${n.fileBase}.ui.importTemplate')}
            </Button>
            <span className="tds-import-note">{t('${n.fileBase}.ui.importTemplateHint')}</span>
          </div>
          {importFileName ? (
            <p className="tds-import-file">
              {t('${n.fileBase}.ui.importPicked', { name: importFileName })}
            </p>
          ) : null}
          {importResult ? (
            <>
              <div className="tds-import-summary">
                {importResult.rows.length > 0 ? (
                  <span className="tds-import-ready">
                    {t('${n.fileBase}.ui.importReady', { count: importResult.rows.length })}
                  </span>
                ) : null}
                {importIssues.length > 0 ? (
                  <span className="tds-import-bad">
                    {t('${n.fileBase}.ui.importIssues', { count: importIssues.length })}
                  </span>
                ) : null}
              </div>
              {importResult.ignored.length > 0 ? (
                <p className="tds-import-ignored">
                  {t('${n.fileBase}.ui.importIgnored', {
                    columns: importResult.ignored.join(t('${n.fileBase}.ui.listSeparator')),
                  })}
                </p>
              ) : null}
              {importIssues.length > 0 ? (
                <ol className="tds-import-issues">
                  {importIssues.map((issue) => (
                    <li key={issue.key}>
                      <span className="tds-import-line">
                        {t('${n.fileBase}.ui.importLine', { line: issue.line })}
                      </span>
                      <span className="tds-import-message">{issue.message}</span>
                    </li>
                  ))}
                </ol>
              ) : importResult.rows.length === 0 ? (
                <p className="tds-import-empty">{t('${n.fileBase}.ui.importEmpty')}</p>
              ) : null}
            </>
          ) : (
            <p className="tds-import-idle">{t('${n.fileBase}.ui.importIdle')}</p>
          )}
          <div className="tds-import-footer">
            <Button variant="outline" onClick={closeImport}>
              {t('${n.fileBase}.ui.cancel')}
            </Button>
            <Button
              theme="primary"
              loading={importSaving}
              disabled={importResult === null || importResult.rows.length === 0}
              onClick={() => void confirmImport()}
            >
              {t('${n.fileBase}.ui.importConfirm', { count: importResult?.rows.length ?? 0 })}
            </Button>
          </div>
        </div>
      </Dialog>
`;

  return `import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Button, Dialog } from 'tdesign-react';
import {
  BatchHistoryDrawer,
  ConflictNotice,
  ListPage,
  SavedViews,
  TagPicker,
  Toasts,
  pushToast,
} from '@tdesignui/ui-kit/react';
import { ${n.entity}FormDialog } from '../components/gen/${n.entity}FormDialog';
import { useI18n } from '../i18n';
import type {
${relations.length > 0 ? '  FormSelectOption,\n' : ''}${searchableRelations(fields).length > 0 ? '  FormSelectSearch,\n' : ''}${cascadeRelations(fields).length > 0 ? '  FormSelectCascade,\n' : ''}  BatchHistoryEntry,
  ListAction,
  ListBatchAction,
  ListCellEditing,
  ListCellError,
  ListColumn,
  QueryField,
  StatItem,
} from '@tdesignui/ui-kit/contract';
import {
  ${ALL},
  ${enumFields.map((field) => enumConstName(n, field).replace('_OPTIONS', '_FILTER_OPTIONS')).join(',\n  ')},
  ${n.storeName},
  ${n.entity.toUpperCase()}_EXPORT_LIMIT,
  ${n.entity.toUpperCase()}_PAGE_SIZE_OPTIONS,
  ${n.entity.toUpperCase()}_TOTAL_FIELDS,
  ${n.entity.toUpperCase()}_PERMISSION_WRITE,
  ${n.entity.toUpperCase()}_VIEW_PREF_KEY,
  ${n.entity.toUpperCase()}_VIEW_PREF_VERSION,
${relationImports}${relations.length > 0 ? '\n' : ''}${gatedRangeFields.length > 0 ? `  invisible${entity}Fields,\n` : ''}  describe${entity}Filter,
  parse${entity}Csv,
  parse${entity}SharedViews,
  parse${entity}Views,
  fetch${entity}Batches,
  get${entity},
  latest${entity}Batch,
  patch${entity},
  pin${entity}View,
  read${entity}UrlState,
  remove${entity}View,
  rename${entity}View,
  move${entity}View,
  take${entity}Batch,
  to${entity}Input,
  to${entity}UrlQuery,
  to${entity}UrlSearch,
  undo${entity}Batch,
  upsert${entity}View,
  ${lowerFirst(entity)}${cap(statusField)}Theme,
  ${lowerFirst(entity)}ImportTemplate,
  type ${entity}CsvIssue,
  type ${entity}CsvParseResult,
  ${enumFields.map((field) => enumConstName(n, field)).join(',\n  ')},
  type ${entity}BatchPatch,
  type ${entity}BatchSummary,
  type ${entity}Patch,
  type ${entity}Input,
  type ${entity}Item,
  type ${entity}SharedView,
  type ${entity}SortKey,
  type ${entity}Snapshot,
  type ${entity}UrlState,
  type ${entity}View,
  ${enumFields
    .filter((field) => !field.filterMultiple)
    .map((field) => `type ${enumFilterTypeName(n, field)}`)
    .join(',\n  ')}
} from '@tdesignui/demo-domain';
import {
  ${hasAttachment ? 'attachmentSummary,\n  ' : ''}allows,
  buildScreenPreset,
  clearPersisted,
  clearRemotePreference,
  columnViewPreferenceKey,
  copyText,
  csvStamp,
  defaultStorage,
  downloadCsv,
  formatNumberCell,
  formatTotal,
  hasApiBackend,
  isColumnWidth,
  normalizeColumnOrder,
  parseScreenPreset,
  readColumnView,
  readPersisted,
  readRemotePreference,
  readSharedPreference,
${gatedReads.length > 0 ? '  sanitizeSorts,\n' : ''}  serializeScreenPreset,
  toColumnView,
  toColumnViewQuery,
  toCsv,
  toQueryString,
  writePersisted,
  writeRemotePreference,
  writeSharedView,
  deleteSharedView,
  readConflictRow,
  type ColumnView,
  type KeyValueStorage,
} from '@tdesignui/shared';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../useAuth';

/** ${n.title}：数据、筛选、分页、校验全部来自领域包，这里只声明「有哪些列、哪些字段」 */
export interface ${n.pageComponent}Props {
  /** 手写层扩展点：追加到生成列之后，导出 CSV 也一起带上 */
  extraColumns?: ListColumn<${entity}Item>[];
  /** 手写层扩展点：追加到「修改 / 删除」之后，权限判断仍由调用方负责 */
  extraActions?: ListAction<${entity}Item>[];
}

export default function ${n.pageComponent}({
  extraColumns = [],
  extraActions = [],
}: ${n.pageComponent}Props) {
  const store = ${n.storeName};
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [snapshot, setSnapshot] = useState(() => store.get());

  const urlStateOf = (state: ${entity}Snapshot): ${entity}UrlState => ({
    ...state.filter,
    page: state.page,
    pageSize: state.pageSize,
    sorts: state.sort,
  });
  useEffect(() => store.subscribe(setSnapshot), [store]);

  // 首次进页面：远端模式下 store 起手就是 loading，URL 又是默认值时上面的还原不会触发请求，
  // 没人推这一把就一直转圈（实测 React 首屏空白，Vue 靠无条件 restore 躲过了）
  useEffect(() => {
    if (store.get().status === 'loading') void store.refresh();
  }, [store]);

  // URL 是列表状态的落点：进页面/前进后退先按链接还原
  useEffect(() => {
    const next = read${entity}UrlState(Object.fromEntries(searchParams));
    if (to${entity}UrlSearch(next) === to${entity}UrlSearch(urlStateOf(store.get()))) return;
    store.restore(next);
  }, [searchParams, store]);

  // 筛选与翻页写回 URL（replace：不往历史里堆每一步输入）
  useEffect(() => {
    // 取 store 的当前值，不用本次渲染的 snapshot：restore 刚改完页码/条数，
    // 渲染里的那份还是上一帧，照着写回会把链接里的 pageSize 冲掉（实测复现过）
    const nextState = urlStateOf(store.get());
    const current = to${entity}UrlSearch(read${entity}UrlState(Object.fromEntries(searchParams)));
    if (to${entity}UrlSearch(nextState) === current) return;
    // 列设置参数不在领域状态里，写回筛选时原样带上，别被冲掉
    const query = to${entity}UrlQuery(nextState);
    for (const key of ['hide', 'cols', 'widths']) {
      const value = searchParams.get(key);
      if (value !== null) query[key] = value;
    }
    setSearchParams(query, { replace: true });
  }, [snapshot, searchParams, setSearchParams, store]);

  // 详情页的「返回列表」要回到这一屏：把当前查询串一起带过去，from 由详情页决定是否认
  const backTo = (path: string) => {
    const query = searchParams.toString();
    return query === '' ? '' : \`?from=\${encodeURIComponent(path + '?' + query)}\`;
  };

  // 页面级文案走字典（键由 spec 生成，见 <key>.messages.gen.ts）：语言一变组件重渲染，t 跟着换
  const { t } = useI18n();

  // 列表页自带的零碎文案：整包交给组件，切语言时组件重渲染就换掉（不 memo，代价就一个对象）
  const listTexts = {
    loading: t('${n.fileBase}.ui.loading'),
    loadFailed: t('${n.fileBase}.ui.loadFailed'),
    retry: t('${n.fileBase}.ui.retry'),
    usedByPrefix: t('${n.fileBase}.ui.usedByPrefix'),
    selectedCount: t('${n.fileBase}.ui.selectedCount'),
    clearSelection: t('${n.fileBase}.ui.clearSelection'),
    columnSettings: t('${n.fileBase}.ui.columnSettings'),
    moveUp: t('${n.fileBase}.ui.moveUp'),
    moveDown: t('${n.fileBase}.ui.moveDown'),
    columnReset: t('${n.fileBase}.ui.columnReset'),
    columnResize: t('${n.fileBase}.ui.columnResize'),
    operations: t('${n.fileBase}.ui.operations'),
    pager: t('${n.fileBase}.ui.pager'),
    saving: t('${n.fileBase}.ui.saving'),
    conflict: t('${n.fileBase}.ui.conflict'),
    conflictTitle: t('${n.fileBase}.ui.conflictTitle'),
    searchShortcut: t('${n.fileBase}.ui.searchShortcut'),
    share: t('${n.fileBase}.ui.share'),
    shareDone: t('${n.fileBase}.ui.shareDone'),
    shareFail: t('${n.fileBase}.ui.shareFail'),
    cellEditHint: t('${n.fileBase}.ui.cellEditHint'),
  };

  /*
   * 就地改一格：与弹层保存同一个接口、同一套乐观锁（带上这行的 updatedAt）。
   * 只读字段原样带回不会被服务端拦（字段级权限只拦「值真的变了」的字段）。
   */
  const [cellEditing, setCellEditing] = useState<ListCellEditing | null>(null);
  const [cellSaving, setCellSaving] = useState(false);
  const [cellError, setCellError] = useState<ListCellError | null>(null);

  /** 行 → 提交体：把这一行搬成一份输入，再把要改的那一格换掉 */
  const cellInputOf = (row: ${entity}Item, key: string, value: string): ${entity}Input =>
    ({
${cellInputEntries(fields, 6)}
    }) as unknown as ${entity}Input;

  const openCellEdit = (row: ${entity}Item, key: string) => {
    // 没写权限就不给进：控件弹出来再报 403，比没有这个动作更糟
    if (!canWrite) return;
    setCellError(null);
    setCellEditing({ rowKey: row.id, key });
  };

  const cancelCellEdit = () => {
    setCellEditing(null);
    setCellError(null);
  };

  const commitCellEdit = async (row: ${entity}Item, key: string, value: string) => {
    if (!cellEditing || cellSaving) return;
    if (value === String((row as unknown as Record<string, unknown>)[key] ?? '')) {
      cancelCellEdit();
      return;
    }
    setCellSaving(true);
    setCellError(null);
    const result = await store.update${entity}(row.id, cellInputOf(row, key, value));
    setCellSaving(false);
    if (!result) {
      const state = store.get();
      // 422 是这一格自己的毛病（比如工时超范围）；409 是别人先改了这条
      const message =
        state.fieldErrors[key] || state.conflict?.message || state.error || t('${n.fileBase}.ui.cellFailed');
      setCellError({ rowKey: row.id, key, message });
      pushToast(message);
      return;
    }
    setCellEditing(null);
    pushToast(t('${n.fileBase}.ui.cellSaved'));
  };

  /*
   * 「复制链接」：把这一屏的地址（筛选、排序、列设置、页码都在 URL 上）交给剪贴板。
   * 返回复制成功与否，按钮旁边那句回执由组件自己排。
   */
  const shareView = async (): Promise<boolean> => copyText(window.location.href);

  // 按钮级权限：没配后端的演示模式一律放行，配了后端就看登录用户的 permissions
  const auth = useAuth();
  const canWrite = allows(auth, ${n.entity.toUpperCase()}_PERMISSION_WRITE);
${
  gatedReads.length > 0
    ? `  // 权限变了（多半是刚点「刷新权限」）：列集合会重算，数据也得重拉——
  // 旧回包里根本没有新字段，不重拉就只能看到一排空格
  const permissionSig = auth.user?.permissions.join('|') ?? '';
  const lastPermissionSig = useRef(permissionSig);
  useEffect(() => {
    if (lastPermissionSig.current === permissionSig) return;
    lastPermissionSig.current = permissionSig;
    void store.refresh();
  }, [permissionSig, store]);

`
    : ''
}${relationBlock}${relationSearchBlock}${relationCascadeBlock}

  const stats: StatItem[] = [
    { key: 'total', label: t('${n.fileBase}.stat.total'), value: snapshot.totalItems, unit: t('${n.fileBase}.stat.unit'), theme: 'primary' },
${statusFieldMeta.options
  .map(
    (option) =>
      `    { key: ${q(option.value)}, label: t('${n.fileBase}.enum.${statusField}.${option.value}'), value: snapshot.summaryKnown ? snapshot.summary[${q(option.value)}] : '—', theme: ${q(option.theme ?? 'default')}, statusKey: ${q(option.value)} },`,
  )
  .join('\n')}
  ];

${enumFields
  .map(
    (field) =>
      `  const ${field.key}Text = (value: string) =>
    value === ${ALL}
      ? t('${n.fileBase}.ui.allOf', { label: t('${n.fileBase}.field.${field.key}') })
      : t(\`${n.fileBase}.enum.${field.key}.\${value}\`);`,
  )
  .join('\n\n')}

${
  gatedRangeFields.length > 0
    ? `  // 读不到的字段：区间筛选也不该出现（列、排序早就这样了，同一条口径）
  const hiddenFieldKeys = invisible${entity}Fields((permission) => allows(auth, permission));
`
    : ''
}  const ${gatedRangeFields.length > 0 ? 'filterFields' : 'filters'}: QueryField[] = [
    { key: 'keyword', type: 'input', value: snapshot.filter.keyword, placeholder: t('${n.fileBase}.keywordHint') },
${enumFields
  .map(
    (field) => `    {
      key: ${q(field.key)},
      type: 'tags',
      label: t('${n.fileBase}.field.${field.key}'),
      options: ${enumConstName(n, field).replace('_OPTIONS', '_FILTER_OPTIONS')},
      value: ${
        field.filterMultiple
          ? `snapshot.filter.${field.key}.join(',')`
          : `snapshot.filter.${field.key}`
      },
      text: ${field.key}Text,${field.filterMultiple ? `\n      multiple: true,\n      allValue: ${ALL},` : ''}
    },`,
  )
  .join('\n')}
${rangeFields
  .map(
    (field) => `    {
      key: ${q(`${field.key}From`)},
      type: 'range',
      label: t('${n.fileBase}.field.${field.key}'),
      fromKey: ${q(`${field.key}From`)},
      toKey: ${q(`${field.key}To`)},
      from: snapshot.filter.${field.key}From,
      to: snapshot.filter.${field.key}To,
      inputType: ${q(field.type === 'number' ? 'number' : 'date')},
      placeholder: { from: t('${n.fileBase}.ui.rangeFrom'), to: t('${n.fileBase}.ui.rangeTo') },
    },`,
  )
  .join('\n')}
${
  overdueField
    ? `    {
      // 逾期不是字段等值：两档，'1' 才算筛。放在条件最后一格，因为它筛的是一段时间的结论
      key: 'overdue',
      type: 'tags',
      label: t('${n.fileBase}.field.${overdueField.key}'),
      // React 这侧 TagPicker 的 options 是值数组，中文由 text 回调给（Vue 那边直接给 {value,label}）
      options: ['', '1'],
      value: snapshot.filter.overdue,
      text: (value: string) =>
        value === '1' ? t('${n.fileBase}.ui.overdueOnly') : t('${n.fileBase}.ui.overdueAll'),
    },`
    : ''
}
${
  gatedRangeFields.length > 0
    ? `  ];
  const filters = filterFields.filter(
    (field) => !hiddenFieldKeys.some((key) => field.key === \`\${key}From\` || field.key === \`\${key}To\`),
  );`
    : '  ];'
}

  // 列名与枚举标签都走 t()：这份数组每次渲染重建，切语言自然跟着换（不用 useMemo）
  // 宽度按字段类型给默认值（见 columnWidthOf），名称 / 备注这类长文本列留空吃剩余宽度
  const columns: ListColumn<${entity}Item>[] = [
    { key: 'id', label: t('${n.fileBase}.col.id'), width: '92px' },
${fields
  .map((field) => {
    const width = columnWidthOf(field, n.nameField);
    // 标了 group 的列即可当分组轴：分组选择器里会列出它（只有枚举列才给这个标）
    const widthPart = `${width ? `width: '${width}', ` : ''}${field.group ? 'groupable: true, ' : ''}`;
    const inline = inlineEditOf(n, field, 6);
    if (field.type === 'number') {
      return `    {
      key: ${q(field.key)},
      label: t('${n.fileBase}.field.${field.key}'),
      ${widthPart}align: 'right',
      text: (row) => formatNumberCell(row.${field.key}),
${inline}
    },`;
    }
    if (field.type === 'text' || field.type === 'date' || field.type === 'textarea')
      return `    { key: ${q(field.key)}, label: t('${n.fileBase}.field.${field.key}'), ${widthPart}},`;
    if (field.type === 'relation')
      return `    { key: ${q(field.key)}, label: t('${n.fileBase}.field.${field.key}'), ${widthPart}text: (row) => ${field.key}Label(row.${field.key}) },`;
    // 附件列只出「2 个附件」：一行里塞文件名会把列撑爆，点进详情才看是哪几个
    if (field.type === 'attachment')
      return `    {
      key: ${q(field.key)},
      label: t('${n.fileBase}.field.${field.key}'),
      ${widthPart}text: (row) =>
        attachmentSummary(row.${field.key}, {
          count: (count) => t('${n.fileBase}.ui.attachmentCount', { count }),
          empty: t('${n.fileBase}.ui.noAttachment'),
        }),
    },`;
    if (field.key === statusField) {
      return `    {
      key: ${q(field.key)},
      label: t('${n.fileBase}.field.${field.key}'),
      ${widthPart}tag: (row) => ({ text: ${field.key}Text(row.${field.key}), theme: ${lowerFirst(entity)}${cap(field.key)}Theme(row.${field.key}) }),
${inline}
    },`;
    }
    return `    {
      key: ${q(field.key)},
      label: t('${n.fileBase}.field.${field.key}'),
      ${widthPart}text: (row) => ${field.key}Text(row.${field.key}),
${inline}
    },`;
  })
  .join('\n')}
    { key: 'updatedAt', label: t('${n.fileBase}.col.updatedAt'), width: '112px' },
  ];

  // 服务端认识的列：导出交给后端时只送这些 key。手写层追加的派生列（工时档这种）
  // 是在页面里按行算出来的，后端既没这个字段也没这段逻辑，一列都不能混进去。
  const SPEC_COLUMN_KEYS = new Set<string>([${[
    'id',
    ...fields.map((field) => field.key),
    'updatedAt',
  ]
    .map((key) => q(key))
    .join(', ')}]);

  // 没有写权限就不给操作列：按钮看得见却点了报错，比不显示更糟
  const actions: ListAction<${entity}Item>[] = canWrite
    ? [
        { key: 'edit', label: t('${n.fileBase}.action.edit'), theme: 'primary', variant: 'text' },
        {
          key: 'delete',
          label: t('${n.fileBase}.action.delete'),
          theme: 'danger',
          variant: 'text',
          confirm: (row) => t('${n.fileBase}.action.deleteConfirm', { name: row.${n.nameField} }),
        },
      ]
    : [];

  // 手写层扩展点：追加进来的列/操作与生成物合并，导出 CSV 也按合并后的列走
${reactReadableColumns}  const allColumns = [...${gatedReads.length > 0 ? 'readableColumns' : 'columns'}, ...extraColumns].map((column) => ({
    ...column,
    sortable: true,
  }));
  const allActions = [...actions, ...extraActions];

  // 合计行：只给这一屏真看得见的列 —— 额度那列没权限时，不能靠一行「总额」把人绕过去
  const summaryRow = useMemo(() => {
    if (${n.entity.toUpperCase()}_TOTAL_FIELDS.length === 0 || !snapshot.totalsKnown) return undefined;
    const visible = new Set(allColumns.map((column) => column.key));
    const cells: Record<string, string> = {};
    for (const field of ${n.entity.toUpperCase()}_TOTAL_FIELDS) {
      if (visible.has(field.key)) cells[field.key] = formatTotal(snapshot.totals[field.key]);
    }
    if (Object.keys(cells).length === 0) return undefined;
    return {
      label: t('${n.fileBase}.ui.total'),
      hint: t('${n.fileBase}.ui.totalHint', { count: snapshot.result.total }),
      cells,
    };
  }, [snapshot, allColumns, t]);

  /*
   * 列设置：勾掉的列不渲染、顺序可调、宽度可拖。状态有两个落点——
   * 链接里（分享/刷新都能复现同一张表）与本机存储（没带视图参数的链接沿用上次）。
   * 至少留一列——全藏起来只剩空表，用户会以为坏了。
   */
  const COLUMN_STORAGE_KEY = 'tds-columns:${n.fileBase}';
  const COLUMN_ORDER_KEY = 'tds-column-order:${n.fileBase}';
  const COLUMN_WIDTH_KEY = 'tds-col-widths:${n.fileBase}';
  const columnStorage = defaultStorage();
  const isKeyList = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((item) => typeof item === 'string');
  // 记录下来的列宽：只认 64–640 的数字，手改的怪值当没存（组件本身也会夹在这个区间）
  const isWidthMap = (value: unknown): value is Record<string, number> =>
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((item) => isColumnWidth(item));
  const columnKeys = allColumns.map((column) => column.key);
${
  gatedReads.length > 0
    ? `  // 读权限把整列摘掉之后，链接里遗留的排序也不能再认（列都看不见，按它排只是自欺）
  const columnSignature = columnKeys.join('|');
  useEffect(() => {
    const current = store.get();
    const allowed = columnSignature === '' ? [] : columnSignature.split('|');
    const kept = sanitizeSorts(current.sort, allowed);
    if (kept.length === current.sort.length) return;
    store.restore({ ...urlStateOf(current), sorts: kept });
  }, [columnSignature, store]);
${
  gatedRangeFields.length > 0
    ? `${gatedRangeFields
        .map(
          (field) => `  // 同理：读不到的字段带着的区间参数也从状态里摘掉（筛选区都没这一块了，
  // 链接里留着 ${field.key}From / ${field.key}To 只会让结果莫名少几条；服务端也不认，双保险）
  const ${field.key}RangeSignature = hiddenFieldKeys.includes(${q(field.key)}) ? 'hidden' : '';
  useEffect(() => {
    if (${field.key}RangeSignature === '') return;
    const current = store.get().filter;
    if (current.${field.key}From === '' && current.${field.key}To === '') return;
    store.set${cap(field.key)}Range('', '');
  }, [${field.key}RangeSignature, store]);
`,
        )
        .join('')}`
    : ''
}
`
    : ''
}
  // 链接优先：带 hide / cols / widths 就以链接为准；没带就沿用本机记住的
  const storedView: ColumnView = {
    hidden: readPersisted<string[]>(columnStorage, COLUMN_STORAGE_KEY, 1, isKeyList) ?? [],
    order: readPersisted<string[]>(columnStorage, COLUMN_ORDER_KEY, 1, isKeyList) ?? [],
    widths:
      readPersisted<Record<string, number>>(columnStorage, COLUMN_WIDTH_KEY, 1, isWidthMap) ?? {},
  };
  const initialView: ColumnView = readColumnView(Object.fromEntries(searchParams), columnKeys) ?? {
    hidden: storedView.hidden,
    order: normalizeColumnOrder(storedView.order, columnKeys),
    widths: storedView.widths,
    group: '',
  };
  const [hiddenColumns, setHiddenColumns] = useState<string[]>(initialView.hidden);
  const [columnOrder, setColumnOrder] = useState<string[]>(initialView.order);
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>(initialView.widths);
  // 按哪一列分组：空串是不分组。它跟列设置一起进出链接与账号偏好（同一屏长什么样）
  const [groupBy, setGroupBy] = useState<string>(initialView.group ?? '');
  // 收起来的那几块：只活在这一屏里，不进链接——「我先收起来看看」不是要分享的状态
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([]);
  // 能当分组轴的列：由 spec 里标了 group 的字段决定，页面不写死列名
  const groupableColumns = allColumns.filter((column) => column.groupable);
  const visibleColumns = allColumns.filter((column) => !hiddenColumns.includes(column.key));

  const viewQuery = () =>
    toColumnViewQuery(
      { hidden: hiddenColumns, order: columnOrder, widths: columnWidths, group: groupBy },
      columnKeys,
    );

  const applyColumnView = (view: ColumnView) => {
    if (toQueryString(toColumnViewQuery(view, columnKeys)) === toQueryString(viewQuery())) return;
    setHiddenColumns(view.hidden);
    setColumnOrder(view.order);
    setColumnWidths(view.widths);
    setGroupBy(view.group ?? '');
  };

  // 换分组轴：收起过的块一律展开——换了轴，那些键已经不是同一块了
  const setGroup = (key: string) => {
    if (groupBy === key) return;
    setGroupBy(key);
    setCollapsedGroups([]);
    rememberView({ hidden: hiddenColumns, order: columnOrder, widths: columnWidths, group: key });
  };

  const toggleGroup = (key: string, collapsed: boolean) => {
    setCollapsedGroups((current) =>
      collapsed ? [...current, key] : current.filter((item) => item !== key),
    );
  };

  /*
   * 列设置跟着账号走：链接 > 远端（按登录用户）> 本机存储 > 默认。
   * 本机存储还在（没登录/没后端时它就是唯一的落点），远端只负责跨设备一致。
   */
  const COLUMN_VIEW_KEY = columnViewPreferenceKey('${n.fileBase}');
  // 用户手动改过就别让晚到的远端值盖掉（网络慢时也以手上这次为准）
  const viewTouched = useRef(false);
  // 面板底部的同步状态：只在真正动作之后出现
  const [columnHint, setColumnHint] = useState('');

  // 挂载即拉一次：远端存过就换成那组列，没存过就保持本机
  useEffect(() => {
    let alive = true;
    void (async () => {
      // 链接带了视图参数就是链接为准，别拿账号上的旧值盖掉别人分享的那张表
      if (readColumnView(Object.fromEntries(searchParams), columnKeys)) return;
      const view = toColumnView(await readRemotePreference(COLUMN_VIEW_KEY, 1), columnKeys);
      if (alive && view && !viewTouched.current) applyColumnView(view);
    })();
    return () => {
      alive = false;
    };
    // 远端偏好只在挂载时拉一次：它是「我上次的视角」，不是实时数据
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 改列设置：本机照旧写，再顺手同步到账号上；同步失败只丢这次同步，界面照旧
  const rememberView = (view: ColumnView) => {
    viewTouched.current = true;
    void writeRemotePreference(COLUMN_VIEW_KEY, 1, view).then((synced) => {
      // 没配后端、没登录、接口挂了：对用户都是同一件事——这份设置只活在这台机器上
      setColumnHint(synced ? '已同步到账号' : '仅保存在本机');
    });
  };

  // 恢复默认：本机三键与远端一起清，再套回默认视图（URL 上的 hide / cols / widths 随之消失）
  const resetColumnView = async () => {
    viewTouched.current = true;
    clearPersisted(columnStorage, COLUMN_STORAGE_KEY);
    clearPersisted(columnStorage, COLUMN_ORDER_KEY);
    clearPersisted(columnStorage, COLUMN_WIDTH_KEY);
    const remoteCleared = await clearRemotePreference(COLUMN_VIEW_KEY);
    setColumnHint(remoteCleared ? '恢复默认 · 账号已同步' : '恢复默认 · 仅本机');
    applyColumnView({ hidden: [], order: normalizeColumnOrder([], columnKeys), widths: {}, group: '' });
  };

  // URL → 列设置：前进/后退或换一条带列参数的链接时，列跟着换
  useEffect(() => {
    const view = readColumnView(Object.fromEntries(searchParams), columnKeys);
    // 这里就是要用 URL 覆盖本地列状态：effect 是唯一的 URL→state 入口
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (view) applyColumnView(view);
    // columnKeys 由 allColumns 派生，applyColumnView 每次渲染新建：只在 URL 变时重跑
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // 列设置一改就写回链接（replace：不往历史里堆每一步拖拽）
  useEffect(() => {
    // 同样取 store 当前值，避免用上一帧的 snapshot 覆盖刚写进链接的 pageSize
    const query = { ...to${entity}UrlQuery(urlStateOf(store.get())), ...viewQuery() };
    if (toQueryString(Object.fromEntries(searchParams)) === toQueryString(query)) return;
    setSearchParams(query, { replace: true });
    // 列设置之外的依赖都是稳定的 store/路由句柄
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hiddenColumns, columnOrder, columnWidths, groupBy, snapshot, searchParams, setSearchParams, store]);

  /*
   * 视图：把「眼前这一屏」存成一段查询串，按账号同步。
   * 查询串本身已经带着筛选、排序和列设置，所以应用视图就是换一条链接。
   */
  const VIEWS_KEY = ${n.entity.toUpperCase()}_VIEW_PREF_KEY;
  // 视图比较不看页码（存的时候也去掉）：同一组条件翻到第 3 页仍然算同一条视图
  const normalizeSearch = (search: string) => {
    const query = new URLSearchParams(search);
    query.delete('page');
    const keys = [...new Set(query.keys())].sort();
    return keys
      .map((key) => encodeURIComponent(key) + '=' + encodeURIComponent(query.get(key) ?? ''))
      .join('&');
  };
  const [views, setViews] = useState<${entity}View[]>([]);
  const [viewHint, setViewHint] = useState('');
  const currentSearch = normalizeSearch(searchParams.toString());
  const activeView = views.find((view) => normalizeSearch(view.search) === currentSearch);
  // 存视图时输入框的默认名：跟着筛选走，用户想改就改
  const defaultViewName = describe${entity}Filter(store.get().filter, t);

  useEffect(() => {
    let alive = true;
    void readRemotePreference(VIEWS_KEY, ${n.entity.toUpperCase()}_VIEW_PREF_VERSION).then((raw) => {
      if (alive) setViews(parse${entity}Views(raw));
    });
    return () => {
      alive = false;
    };
    // 视图是「我上次存的那几条」，只在挂载时拉一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistViews = (next: ${entity}View[]) => {
    setViews(next);
    void writeRemotePreference(VIEWS_KEY, ${n.entity.toUpperCase()}_VIEW_PREF_VERSION, next).then(
      (synced) => {
        setViewHint(synced ? '视图已同步到账号' : '视图这次只存在本页，未同步到账号');
      },
    );
  };

  // 存当前这屏：默认名按筛选拼，用户改了就用改的；同名就覆盖旧的
  const saveView = (name?: string) => {
    const nextName = (name ?? '').trim() || describe${entity}Filter(store.get().filter, t);
    const existing = views.find((view) => view.name === nextName);
    persistViews(
      upsert${entity}View(views, {
        id: existing?.id ?? 'view-' + String(Date.now()),
        name: nextName,
        search: currentSearch,
        // 同名覆盖时不把置顶状态丢掉：存一次等于更新这条视图，不是新建
        pinned: existing?.pinned ?? false,
      }),
    );
  };

  // 改名：只换名字、顺序不动；空名 / 超长 / 撞名由领域层原样退回
  const renameView = (id: string, name: string) => {
    persistViews(rename${entity}View(views, id, name));
  };

  // 置顶：置顶的排前面、组内顺序不动；跟着账号同步
  const pinView = (id: string, pinned: boolean) => {
    persistViews(pin${entity}View(views, id, pinned));
  };

  // 挪一位：到边界不动，顺序按账号同步
  const moveView = (id: string, offset: number) => {
    persistViews(move${entity}View(views, id, offset));
  };

  const applyView = (id: string) => {
    const view = views.find((item) => item.id === id);
    if (!view) return;
    setSearchParams(new URLSearchParams(view.search), { replace: true });
  };

  const removeView = () => {
    if (!activeView) return;
    persistViews(remove${entity}View(views, activeView.id));
  };

  /*
   * 共享视图：这个集合大家都能看见的那一份，存在集合级偏好里（端点与个人偏好不同）。
   * 读只要登录，写要集合写权限——没有权限就照实说「共享失败」，不假装发布成功。
   */
  const [sharedViews, setSharedViews] = useState<${entity}SharedView[]>([]);
  // 自己那条视图命中当前筛选时先算自己的：自己发布出去的视图不该被当成「只能套用」的共享条
  const activeSharedView = activeView
    ? undefined
    : sharedViews.find((view) => normalizeSearch(view.search) === currentSearch);
  // 只说「同事共享」太含糊：知道是谁就点名，不知道才退回那句通用说明
  const sharedHintText = activeSharedView?.ownerName
    ? t('${n.fileBase}.ui.sharedBy', { name: activeSharedView.ownerName })
    : t('${n.fileBase}.ui.sharedHint');

  const loadSharedViews = () => {
    const viewerId = auth.user?.id ?? '';
    void readSharedPreference(VIEWS_KEY, ${n.entity.toUpperCase()}_VIEW_PREF_VERSION).then((raw) => {
      setSharedViews(parse${entity}SharedViews(raw, viewerId));
    });
  };

  useEffect(() => {
    loadSharedViews();
    // 共享区是「大家的那几条」：挂载拉一次，发布或撤回之后自己再拉
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
   * 发布 / 取消共享都按条写，带 If-Match（CAS）：共享区是所有人共用的一张表。
   * 从前是「读远端 → 只动我这条 → 整份写回」，版本比较在前端：
   * 两个人同时发布**不同的**两条时，各自手里那份都不含对方那条，后写的把对方抹掉，双方都以为成功。
   * 现在比较与写入由服务端在同一个请求里完成 —— 我输了就拿到 409，连同他那一条。
   */
  interface SharedConflictState {
    label: string;
    meta: string;
    rev: number;
    gone: boolean;
    /** 我刚才想干的是发布还是撤回：两件事撞车后的说法不一样 */
    intent: 'publish' | 'unpublish';
  }

  const [sharedConflict, setSharedConflict] = useState<SharedConflictState | null>(null);
  const [sharedConflictId, setSharedConflictId] = useState('');
  const [sharedConflictBusy, setSharedConflictBusy] = useState(false);

  const sharedConflictGone = sharedConflict?.gone === true;
  // 撤回撞车不该说「覆盖会把他的改动盖掉」：我要的是撤掉，按钮也就不能叫「用我这版覆盖」
  const sharedConflictUnshare = sharedConflict?.intent === 'unpublish';
  const sharedConflictTexts = {
    title: t(\`${n.fileBase}.ui.\${sharedConflictGone ? 'viewCasGoneTitle' : 'viewCasTitle'}\`),
    hint: t(
      \`${n.fileBase}.ui.\${sharedConflictGone ? 'viewCasGoneHint' : sharedConflictUnshare ? 'viewCasUnshareHint' : 'viewCasHint'}\`,
    ),
    keepMine: t(\`${n.fileBase}.ui.\${sharedConflictUnshare ? 'viewCasUnshareAnyway' : 'viewCasKeepMine'}\`),
    keeping: t('${n.fileBase}.ui.viewCasKeeping'),
    discard: t('${n.fileBase}.ui.viewCasDiscard'),
  };

  /** 就地记下这次撞车，并把共享区刷成他那版：放弃时屏幕上得是他改后的样子 */
  const raiseSharedConflict = (
    id: string,
    label: string,
    rev: number,
    row: unknown,
    intent: 'publish' | 'unpublish',
  ) => {
    const info = readConflictRow(row);
    setSharedConflictId(id);
    setSharedConflict({
      label: info.name || label,
      meta: info.gone ? '' : [info.ownerName, info.at].filter(Boolean).join(' · '),
      rev,
      gone: info.gone,
      intent,
    });
    setViewHint('');
    loadSharedViews();
  };

  const sharedViewPayload = (view: ${entity}View) => ({
    name: view.name,
    search: view.search,
    pinned: view.pinned,
  });

  const publishView = async (id: string) => {
    const view = views.find((item) => item.id === id);
    if (!view) return;
    const known = sharedViews.find((item) => item.id === id);
    const outcome = await writeSharedView(
      VIEWS_KEY,
      ${n.entity.toUpperCase()}_VIEW_PREF_VERSION,
      id,
      sharedViewPayload(view),
      known?.rev ?? 0,
    );
    if (outcome.ok) {
      setSharedConflict(null);
      setViewHint(t('${n.fileBase}.ui.sharedOn'));
      loadSharedViews();
      return;
    }
    if (outcome.conflict) {
      raiseSharedConflict(id, view.name, outcome.conflict.rev, outcome.conflict.row, 'publish');
      return;
    }
    setViewHint(t('${n.fileBase}.ui.sharedFail'));
  };

  const unpublishView = async (id: string) => {
    const known = sharedViews.find((item) => item.id === id);
    const outcome = await deleteSharedView(VIEWS_KEY, id, known?.rev ?? 0);
    if (outcome.ok) {
      setSharedConflict(null);
      setViewHint(t('${n.fileBase}.ui.sharedOff'));
      loadSharedViews();
      return;
    }
    if (outcome.conflict) {
      raiseSharedConflict(
        id,
        known?.name ?? '',
        outcome.conflict.rev,
        outcome.conflict.row,
        'unpublish',
      );
      return;
    }
    setViewHint(t('${n.fileBase}.ui.sharedFail'));
  };

  /**
   * 撞车之后仍然照我的意思办：拿 409 给的 rev 再发一次。
   * 这是明确的二次决定 —— 发布撞车就是「用我这版覆盖」，撤回撞车就是「照样撤掉」。
   */
  const keepMySharedVersion = async () => {
    const view = views.find((item) => item.id === sharedConflictId);
    if (!sharedConflictId || !view) {
      setSharedConflict(null);
      return;
    }
    const intent = sharedConflict?.intent ?? 'publish';
    const rev = sharedConflict?.rev ?? 0;
    setSharedConflictBusy(true);
    const outcome =
      intent === 'unpublish'
        ? await deleteSharedView(VIEWS_KEY, sharedConflictId, rev)
        : await writeSharedView(
            VIEWS_KEY,
            ${n.entity.toUpperCase()}_VIEW_PREF_VERSION,
            sharedConflictId,
            sharedViewPayload(view),
            rev,
          );
    setSharedConflictBusy(false);
    if (outcome.ok) {
      setSharedConflict(null);
      setViewHint(
        t(\`${n.fileBase}.ui.\${intent === 'unpublish' ? 'sharedOff' : 'sharedOn'}\`),
      );
      loadSharedViews();
      return;
    }
    if (outcome.conflict) {
      raiseSharedConflict(
        sharedConflictId,
        view.name,
        outcome.conflict.rev,
        outcome.conflict.row,
        intent,
      );
      return;
    }
    setViewHint(t('${n.fileBase}.ui.sharedFail'));
  };

  /** 放弃：不写，收起提示条，屏幕上是刚刷下来的他那版 */
  const dropSharedConflict = () => {
    setSharedConflict(null);
    setViewHint(t('${n.fileBase}.ui.viewCasDropped'));
  };

  const toggleColumn = (key: string) => {
    const hiding = !hiddenColumns.includes(key);
    if (hiding && visibleColumns.length <= 1) return;
    const next = hiding
      ? [...hiddenColumns, key]
      : hiddenColumns.filter((item) => item !== key);
    setHiddenColumns(next);
    writePersisted(columnStorage, COLUMN_STORAGE_KEY, 1, next);
    rememberView({ hidden: next, order: columnOrder, widths: columnWidths, group: groupBy });
  };

  const moveColumn = (key: string, offset: -1 | 1) => {
    // 换的是「看得见的邻居」：藏起来的列不参与调序，否则点了箭头画面不动
    const visibleKeys = columnOrder.filter((item) => !hiddenColumns.includes(item));
    const from = visibleKeys.indexOf(key);
    const target = visibleKeys[from + offset];
    if (from < 0 || !target) return;
    const next = [...columnOrder];
    next[next.indexOf(key)] = target;
    next[next.indexOf(target)] = key;
    setColumnOrder(next);
    writePersisted(columnStorage, COLUMN_ORDER_KEY, 1, next);
    rememberView({ hidden: hiddenColumns, order: next, widths: columnWidths, group: groupBy });
  };

  const resizeColumn = (key: string, width: number) => {
    const next = { ...columnWidths, [key]: width };
    setColumnWidths(next);
    writePersisted(columnStorage, COLUMN_WIDTH_KEY, 1, next);
    rememberView({ hidden: hiddenColumns, order: columnOrder, widths: next, group: groupBy });
  };

  /*
   * 多选与导出：勾选状态留在页面（列表组件只回传主键），跨页也能攒；
   * 批量删除按主键走一次请求（本页以外的选中行同样生效），导出直接借列定义的表头与取值函数；
   * 改筛选条件会清空选择——选中的行已经不在结果里，留着只会删错人。
   */
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const batchActions: ListBatchAction[] = canWrite
    ? [
        {
          key: 'delete',
          label: t('${n.fileBase}.ui.batchDelete'),
          theme: 'danger',
          variant: 'outline',
          confirm: (count) => t('${n.fileBase}.ui.batchDeleteConfirm', { count }),
        },
        // 只开放枚举字段：一次批量把人名、工时也改掉，后果比改错状态严重
        {
          key: 'batch-edit',
          label: t('${n.fileBase}.ui.batchEdit'),
          variant: 'outline',
        },
      ]
    : [];

  const onBatchAction = async (key: string, picked: ${entity}Item[], keys: string[]) => {
    if (!canWrite) return;
    if (key !== 'delete' && key !== 'batch-edit') return;
    // 勾选跨页也能攒，所以按主键办；一次批量请求，后端没有批量接口时 store 自己退回逐条
    const ids = keys.length > 0 ? [...keys] : picked.map((row) => row.id);
    if (key === 'batch-edit') {
      setBatchTargets(ids);
      setBatchError('');
      // 清单要在这里重置：这两个函数定义在下面，事件发生时早就初始化好了
      resetBatchDrafts();
      setBatchVisible(true);
      return;
    }
    const ok = await store.remove${entity}s(ids);
    if (ok) {
      setSelectedKeys([]);
      // 批量删除一次动好几条：改完立刻报条数，人不用回表里数少了几个
      pushToast(t(${q(`${n.fileBase}.ui.batchDeleted`)}, { count: ids.length }));
    }
  };

  /*
   * 批量改：只开放枚举字段，一次能挑好几个字段各给一个值，落库仍然是一次 PATCH；
   * 成功才清空勾选，失败把错误留在弹层里，方便改完重试。
   */
  const [batchVisible, setBatchVisible] = useState(false);
  const [batchSaving, setBatchSaving] = useState(false);
  const [batchError, setBatchError] = useState('');
  const [batchTargets, setBatchTargets] = useState<string[]>([]);
  const batchFields = [
${batchFieldsCode}
  ];

  // 「改动清单」：一行一个字段 + 一个值，默认一行，还能再加 —— 同一批里「优先级和状态一起改」
  // 是真需求，逼人开两次弹层只会让第二次忘掉第一次的勾选。
  interface BatchDraft {
    key: string;
    value: string;
  }

  const [batchDrafts, setBatchDrafts] = useState<BatchDraft[]>([]);

  const batchFieldOf = (key: string) => batchFields.find((item) => item.key === key);

  // 字段名与取值文案都从这里取，切语言时整块跟着换
  const batchFieldLabel = (key: string): string => batchFieldOf(key)?.label ?? key;

  const batchChoicesOf = (key: string): string[] =>
    batchFieldOf(key)?.options.map((option) => option.value) ?? [];

  const batchTextOf = (key: string) => batchFieldOf(key)?.text ?? ((value: string) => value);

  // 打开弹层时重置成「第一个字段 + 它的第一档」：上一次改到一半的残留不该跟着进来
  const resetBatchDrafts = () => {
    const first = batchFields[0];
    setBatchDrafts(first ? [{ key: first.key, value: batchChoicesOf(first.key)[0] ?? '' }] : []);
  };

  // 这一行能选哪些字段：没被别的行占用的（同一个字段在一批里改两个值没有意义）
  const batchDraftFieldKeys = (index: number): string[] => {
    const taken = new Set(
      batchDrafts.filter((_, at) => at !== index).map((draft) => draft.key),
    );
    return batchFields.filter((field) => !taken.has(field.key)).map((field) => field.key);
  };

  const batchDraftChoices = (index: number): string[] =>
    batchChoicesOf(batchDrafts[index]?.key ?? '');

  const batchDraftText = (index: number) => batchTextOf(batchDrafts[index]?.key ?? '');

  // 换字段就把值落到那一档的第一项：不然「改成」还挂着上一个字段的值，看着像已选好
  const pickBatchDraftField = (index: number, key: string) => {
    setBatchDrafts((drafts) =>
      drafts.map((draft, at) =>
        at === index ? { key, value: batchChoicesOf(key)[0] ?? '' } : draft,
      ),
    );
  };

  const pickBatchDraftValue = (index: number, value: string) => {
    setBatchDrafts((drafts) =>
      drafts.map((draft, at) => (at === index ? { ...draft, value } : draft)),
    );
  };

  const addBatchDraft = () => {
    setBatchDrafts((drafts) => {
      const taken = new Set(drafts.map((draft) => draft.key));
      const next = batchFields.find((field) => !taken.has(field.key));
      return next ? [...drafts, { key: next.key, value: batchChoicesOf(next.key)[0] ?? '' }] : drafts;
    });
  };

  const removeBatchDraft = (index: number) => {
    // 至少留一行：清单空了，这个弹层就没有可确认的东西了
    setBatchDrafts((drafts) => (drafts.length > 1 ? drafts.filter((_, at) => at !== index) : drafts));
  };

  /*
   * 撤回这一批：把每条改回它原来的取值。抄旧值必须发生在发请求之前，
   * 而且只有「本页看得见的那几条」抄得到 —— 跨页选中的行不在手上。
   */
  interface BatchUndoRow {
    id: string;
    updatedAt: string;
    patch: Record<string, string>;
  }

  // 一批待撤回的改动：改了哪几个字段、每条原来的值是什么
  interface BatchUndoState {
    changes: BatchDraft[];
    /** 服务端那张操作单的编号：有它就让服务端去退，换台电脑也撤得动 */
    batchId?: string;
    rows: BatchUndoRow[];
  }

  /*
   * 撤回窗口跟着标签页走：刷新之后还该撤得动，关掉这一页就该忘掉。
   * 落 sessionStorage 而不是 localStorage ——「半小时后回来还能撤」不是这里的承诺；
   * 也不跨标签页共享，一个窗口里撤的东西不该从另一个窗口点。
   */
  const BATCH_UNDO_KEY = 'tds-batch-undo:${n.fileBase}';
  const BATCH_UNDO_VERSION = 1;

  const undoWindow = (): KeyValueStorage | null => {
    try {
      return typeof window === 'undefined' ? null : window.sessionStorage;
    } catch {
      // 隐私模式禁用了 storage：没有窗口就等于不提供撤回，不影响改
      return null;
    }
  };

  // 读回来的东西要验一遍结构：手改过的、老版本的，一律当没存过
  const isBatchUndoState = (value: unknown): value is BatchUndoState => {
    if (typeof value !== 'object' || value === null) return false;
    const state = value as Record<string, unknown>;
    if (!Array.isArray(state.changes) || !Array.isArray(state.rows)) return false;
    if (state.changes.length === 0 || state.rows.length === 0) return false;
    if (state.batchId !== undefined && typeof state.batchId !== 'string') return false;
    return state.rows.every((row) => {
      if (typeof row !== 'object' || row === null) return false;
      const one = row as Record<string, unknown>;
      return (
        typeof one.id === 'string' &&
        typeof one.updatedAt === 'string' &&
        typeof one.patch === 'object' &&
        one.patch !== null
      );
    });
  };

  const [batchUndo, setBatchUndo] = useState<BatchUndoState | null>(() =>
    readPersisted(undoWindow(), BATCH_UNDO_KEY, BATCH_UNDO_VERSION, isBatchUndoState),
  );

  // 一改就落盘、一撤或一点「知道了」就擦掉：窗口期里刷新不会把「还能撤」弄丢
  const rememberBatchUndo = (next: BatchUndoState | null) => {
    setBatchUndo(next);
    if (next) writePersisted(undoWindow(), BATCH_UNDO_KEY, BATCH_UNDO_VERSION, next);
    else clearPersisted(undoWindow(), BATCH_UNDO_KEY);
  };

  const [batchUndoing, setBatchUndoing] = useState(false);

  const undoRowsFor = (ids: string[], changes: BatchDraft[]): BatchUndoRow[] => {
    const out: BatchUndoRow[] = [];
    for (const row of snapshot.result.rows) {
      if (!ids.includes(row.id)) continue;
      const patch: Record<string, string> = {};
      for (const change of changes) {
        patch[change.key] = String((row as unknown as Record<string, unknown>)[change.key] ?? '');
      }
      out.push({ id: row.id, updatedAt: row.updatedAt, patch });
    }
    return out;
  };

  // 标题跟着清单走：一个字段就说字段名，好几个就说条数
  const batchHeaderText =
    batchDrafts.length === 1
      ? t(${q(`${n.fileBase}.ui.batchHeader`)}, { label: batchFieldLabel(batchDrafts[0]?.key ?? '') })
      : t(${q(`${n.fileBase}.ui.batchHeaderMany`)}, { count: batchDrafts.length });

  const applyBatchPatch = async () => {
    // 有任何一行没选值就整批不动：改一半比不改更难查
    if (batchDrafts.length === 0 || batchDrafts.some((draft) => draft.value === '')) {
      setBatchError(t(${q(`${n.fileBase}.ui.batchPickValue`)}));
      return;
    }
    const patch: Record<string, string> = {};
    for (const draft of batchDrafts) patch[draft.key] = draft.value;
    // 改之前把每条这一版的旧值抄下来：本地没有服务端回执时还得靠它
    const snapshotRows = undoRowsFor(batchTargets, batchDrafts);
    setBatchSaving(true);
    setBatchError('');
    const ok = await store.patch${entity}s(batchTargets, patch as ${entity}BatchPatch);
    // 服务端把「谁改的、每条改前改后」记成一张操作单，改完立刻取走：有它就能跨设备撤
    const receipt = take${entity}Batch();
    setBatchSaving(false);
    if (!ok) {
      setBatchError(store.get().error ?? t(${q(`${n.fileBase}.ui.batchFailed`)}));
      return;
    }
    setBatchVisible(false);
    setSelectedKeys([]);
    // 优先用服务端的操作单；老后端不回执、或跨页选中的行本地抄不到旧值，就退回老规矩
    rememberBatchUndo(
      receipt
        ? {
            batchId: receipt.id,
            changes: receipt.changes.map((change) => ({ key: change.key, value: change.value })),
            rows: receipt.rows.map((row) => ({
              id: row.id,
              updatedAt: row.updatedAt,
              patch: row.before,
            })),
          }
        : snapshotRows.length === batchTargets.length
          ? { changes: batchDrafts.map((draft) => ({ ...draft })), rows: snapshotRows }
          : null,
    );
    pushToast(t(${q(`${n.fileBase}.ui.batchUpdated`)}, { count: batchTargets.length }));
  };

  /*
   * 批量改的撤回：刚改完的那一批，可以整批退回去。
   * 服务端给了操作单（batchId）就交给服务端逐行比对；
   * 没有的话退回逐条单条 PATCH 带版本号的老路 —— 期间被人改过的那条会被 409 拦住。
   */
  const undoBatch = async () => {
    if (!batchUndo || batchUndoing) return;
    setBatchUndoing(true);
    if (batchUndo.batchId) {
      try {
        const result = await undo${entity}Batch(batchUndo.batchId);
        setBatchUndoing(false);
        rememberBatchUndo(null);
        await store.refresh();
        pushToast(
          result.skipped === 0
            ? t(${q(`${n.fileBase}.ui.batchUndoDone`)}, { count: result.reverted })
            : t(${q(`${n.fileBase}.ui.batchUndoPartial`)}, {
                done: result.reverted,
                skipped: result.skipped,
              }),
        );
      } catch (error) {
        setBatchUndoing(false);
        // 单子过期、已经被撤过、或者网络断：回执留着，人点「知道了」就行，别悄悄清掉
        pushToast(
          t(${q(`${n.fileBase}.ui.batchUndoFailed`)}, {
            reason: error instanceof Error ? error.message : String(error),
          }),
        );
      }
      return;
    }
    let done = 0;
    let skipped = 0;
    for (const row of batchUndo.rows) {
      // 逐条问一下现在这一版是哪个：批量改完的行可能已经不在当前筛选里（状态一改就走了），
      // 拿不到最新版本就没法安全地退，只能跳过
      let now: ${entity}Item | null = null;
      try {
        now = await get${entity}(row.id);
      } catch {
        now = null;
      }
      // 只看我们改过的那几个字段：还等于我们改成的值，才说明这段时间没人动过它
      const untouched =
        now !== null &&
        batchUndo.changes.every(
          (change) =>
            String((now as unknown as Record<string, unknown>)[change.key] ?? '') === change.value,
        );
      if (!now || !untouched) {
        // 别人改过、或这条已经不在了：不动它，别把别人的改动盖回去
        skipped += 1;
        continue;
      }
      try {
        await patch${entity}(row.id, row.patch as ${entity}Patch, now.updatedAt);
        done += 1;
      } catch {
        skipped += 1;
      }
    }
    setBatchUndoing(false);
    // 撤完了就把窗口关掉：这批已经退回去，再点一次没有意义
    rememberBatchUndo(null);
    await store.refresh();
    pushToast(
      skipped === 0
        ? t(${q(`${n.fileBase}.ui.batchUndoDone`)}, { count: done })
        : t(${q(`${n.fileBase}.ui.batchUndoPartial`)}, { done, skipped }),
    );
  };

  /*
   * 换台电脑、关过标签页再进来：本地没有回执，但服务端还记着我刚改的那一批。
   * 只补回执，不自动改数据 —— 撤不撤还是人点。
   */
  const restoreBatchUndo = async () => {
    if (batchUndo || !hasApiBackend()) return;
    const receipt = await latest${entity}Batch();
    if (!receipt) return;
    rememberBatchUndo({
      batchId: receipt.id,
      changes: receipt.changes.map((change) => ({ key: change.key, value: change.value })),
      rows: receipt.rows.map((row) => ({
        id: row.id,
        updatedAt: row.updatedAt,
        patch: row.before,
      })),
    });
  };

  // 只在进页面时问一次：之后是本页自己改的，服务端的答案反而更旧。
  // 放到定时器里再问：effect 里同步触发一轮请求会让「仅初始化」的意图看起来像首屏依赖
  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    const timer = setTimeout(() => {
      void restoreBatchUndo();
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  // 清单里的几行拼成一句人话：字段名与取值都走字典，切语言时这句也跟着变
  const batchUndoSummary = (batchUndo?.changes ?? [])
    .map((change) => batchFieldLabel(change.key) + ' ' + batchTextOf(change.key)(change.value))
    .join('、');

  /*
   * 操作单历史：右抽屉里列出「我刚改过什么」——哪一批、改了几条、把哪几列改成了什么、
   * 还能不能退。回执只讲「刚改的那一批」，回执关掉之后就靠这里翻。
   * 数据每次都现拉：单子会过期、会被别处撤掉，缓存一份只会让人对着旧状态点。
   */
  const [batchHistoryOpen, setBatchHistoryOpen] = useState(false);
  const [batchHistoryLoading, setBatchHistoryLoading] = useState(false);
  const [batchHistoryRows, setBatchHistoryRows] = useState<${entity}BatchSummary[]>([]);
  const [batchHistoryUndoing, setBatchHistoryUndoing] = useState('');

  // 抽屉里的文案全走字典：组件本身不认语言，切语言时这边重新求值。
  // 不做 memo：几十个字的对象，每次渲染重建的成本远小于「依赖里全是每次重建的函数」带来的麻烦
  const batchHistoryTexts = {
    title: t('${n.fileBase}.ui.batchHistoryTitle'),
    hint: t('${n.fileBase}.ui.batchHistoryHint'),
    empty: t('${n.fileBase}.ui.batchHistoryEmpty'),
    close: t('${n.fileBase}.ui.batchHistoryClose'),
    undo: t('${n.fileBase}.ui.batchUndo'),
    undoing: t('${n.fileBase}.ui.batchUndoing'),
    reverted: t('${n.fileBase}.ui.batchHistoryReverted'),
    expired: t('${n.fileBase}.ui.batchHistoryExpired'),
    count: t('${n.fileBase}.ui.batchHistoryCount'),
  };

  const loadBatchHistory = async () => {
    setBatchHistoryLoading(true);
    setBatchHistoryRows(await fetch${entity}Batches());
    setBatchHistoryLoading(false);
  };

  const openBatchHistory = async () => {
    setBatchHistoryOpen(true);
    await loadBatchHistory();
  };

  // 一行一张单子：字段名与取值都翻成人话，与回执条同一套写法。
  // 也不做 memo：一行最多十张单子，重建这点开销不值得让依赖里塞两个每次渲染都变的函数
  const batchHistoryEntries: BatchHistoryEntry[] = batchHistoryRows.map((one) => ({
    id: one.id,
    createdAt: one.createdAt,
    count: one.count,
    changes: one.changes.map((change) => ({
      label: batchFieldLabel(change.key),
      value: batchTextOf(change.key)(change.value),
    })),
    rowIds: one.rowIds,
    reverted: one.reverted,
    expired: one.expired,
  }));

  /** 从历史里撤一张：与回执条那条走同一个接口，撤完把列表和抽屉一起刷新 */
  const undoBatchFromHistory = async (id: string) => {
    if (batchHistoryUndoing !== '') return;
    setBatchHistoryUndoing(id);
    try {
      const result = await undo${entity}Batch(id);
      // 撤的就是回执条上那一批：回执也该收起来了，别让人再点一次
      if (batchUndo?.batchId === id) rememberBatchUndo(null);
      await store.refresh();
      await loadBatchHistory();
      pushToast(
        result.skipped === 0
          ? t('${n.fileBase}.ui.batchUndoDone', { count: result.reverted })
          : t('${n.fileBase}.ui.batchUndoPartial', {
              done: result.reverted,
              skipped: result.skipped,
            }),
      );
    } catch (error) {
      // 单子过期、已经被撤过、或网络断：抽屉留着，人看得到原因
      pushToast(
        t('${n.fileBase}.ui.batchUndoFailed', {
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    } finally {
      setBatchHistoryUndoing('');
    }
  };

  /*
   * 整屏预置：与 Vue 端同一套约定 —— 打的是 location.search，不是站内链接。
   * 粘贴侧把整段查询串交给路由，页面本来就从 URL 读状态。
   */
  const [presetVisible, setPresetVisible] = useState(false);
  const [presetText, setPresetText] = useState('');
  const [presetError, setPresetError] = useState('');

  const copyScreenPreset = async () => {
    const preset = buildScreenPreset(window.location.search);
    if (!preset) {
      pushToast(t(${q(`${n.fileBase}.ui.presetEmpty`)}));
      return;
    }
    const text = serializeScreenPreset(preset);
    if (await copyText(text)) {
      pushToast(t(${q(`${n.fileBase}.ui.presetCopied`)}));
      return;
    }
    // 剪贴板不可用（内网 http、权限被拒、远程桌面）：把这一段摆出来让人自己选走
    setPresetText(text);
    setPresetError('');
    setPresetVisible(true);
  };

  const openPresetPaste = () => {
    setPresetText('');
    setPresetError('');
    setPresetVisible(true);
  };

  const applyScreenPreset = () => {
    const preset = parseScreenPreset(presetText);
    if (!preset) {
      setPresetError(t(${q(`${n.fileBase}.ui.presetInvalid`)}));
      return;
    }
    setPresetVisible(false);
    // 直接拼串：重复键（多选筛选）原样保留，交给页面自己的 URL 解析；只给查询串，路径保持不动
    navigate(\`?\${preset.query}\`);
    pushToast(t(${q(`${n.fileBase}.ui.presetApplied`)}));
  };

  // 导出的是「当前筛选下的全部」：本地直接筛，远端由 store 按 100 条翻页拉全
  const [exportHint, setExportHint] = useState('');
  // 后台任务慢，得让人看得见它在动、也能停下
  const [exporting, setExporting] = useState(false);
  // 取消是轮询那一层要立刻读到的旗子：state 要等下一次 render，用 ref 才是按下就生效
  const exportCancelled = useRef(false);

  const cancelExport = () => {
    // 真正的 DELETE 由正在轮询的这次导出顺手发，页面不用两处都管任务 id
    exportCancelled.current = true;
    setExportHint('正在取消…');
  };

  const runExport = async () => {
    // 后台任务要等一会儿才出文件：先给一句「正在导出」，不然点了像没反应
    setExportHint('正在导出…');
    // 有后端就先让后端出文件：列与顺序跟着屏幕走，选中行也一起交过去
    const columns = visibleColumns.map((column) => ({ key: column.key, label: column.label }));
    // 页面追加的派生列服务端不认识：只要屏幕上还留着这种列，就整份留在本地拼
    const allServerKnown = visibleColumns.every((column) => SPEC_COLUMN_KEYS.has(column.key));
    if (allServerKnown && hasApiBackend()) {
      const text = await store.exportCsv(columns, selectedKeys, {
        onProgress: (progress) => {
          setExportHint(\`正在导出… \${progress.processed} / \${progress.total}\`);
        },
        shouldCancel: () => exportCancelled.current,
      });
      if (text) {
        setExportHint('');
        downloadCsv(\`${n.fileBase}-\${csvStamp()}.csv\`, text);
        return;
      }
      // 人按了取消，任务也让服务端停了：这时候悄悄退到本地拼一份，等于取消没生效
      if (exportCancelled.current) {
        setExportHint('已取消导出');
        return;
      }
    }
    let rows: ${entity}Item[];
    try {
      rows = await store.exportRows();
    } catch (cause) {
      setExportHint(cause instanceof Error ? cause.message : '导出失败，请稍后重试');
      return;
    }
    // 本地这条路没在等后台，先把「正在导出」收掉，后面的提示按实际情况写
    setExportHint('');
    // 服务端导出不分页、也不受前端上限约束；只有本地分页兜底时才可能截断
    if (!hasApiBackend() && rows.length >= ${n.entity.toUpperCase()}_EXPORT_LIMIT) {
      setExportHint('超过 2000 条，只导出了前 2000 条，请缩小筛选范围');
    }
    // 派生列（手写层加的「工时档」这种）服务端不认识，文件只能在本地拼：得说清楚是谁出的
    const localOnly = visibleColumns.filter((column) => !SPEC_COLUMN_KEYS.has(column.key));
    if (hasApiBackend() && localOnly.length > 0) {
      setExportHint(\`「\${localOnly.map((column) => column.label).join('、')}」服务端算不了，这份文件由本地拼出\`);
    }
    const picked =
      selectedKeys.length > 0 ? rows.filter((row) => selectedKeys.includes(row.id)) : rows;
    // 导出只按「看得见的列」走：藏起来又出现在文件里，用户会以为导错了表
    const header = visibleColumns.map((column) => column.label);
    const body = picked.map((row) =>
      visibleColumns.map((column) =>
        column.tag
          ? column.tag(row).text
          : column.text
            ? column.text(row)
            : String((row as unknown as Record<string, unknown>)[column.key] ?? ''),
      ),
    );
    downloadCsv(\`${n.fileBase}-\${csvStamp()}.csv\`, toCsv([header, ...body]));
  };

  const exportCsv = async () => {
    setExporting(true);
    exportCancelled.current = false;
    try {
      await runExport();
    } finally {
      setExporting(false);
    }
  };
${importScript}
  const [dialogVisible, setDialogVisible] = useState(false);
  const [editing, setEditing] = useState<${entity}Item | null>(null);
  // 重名检查要排除自己：弹层拿到的名字列表里不该有正在编辑的这条
  const dialogNames = store.names(editing?.id ?? '');
  const relationOptions${relations.length > 0 ? `: Record<string, FormSelectOption[]>` : ''} = {
${relations.map((field) => `    ${field.key}: ${field.key}Options,`).join('\n')}
  };
  // 远端写失败时弹层不关：草稿还在，提示在上方，改完可以直接重试
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  // 撞过 409 的那份草稿（覆盖保存用）；不是同一条的冲突不算
  const [pendingInput, setPendingInput] = useState<${entity}Input | null>(null);

  const openCreate = () => {
    if (!canWrite) return;
    setEditing(null);
    setPendingInput(null);
    setSaveError('');
    setDialogVisible(true);
  };

  const openEdit = (row: ${entity}Item) => {
    setEditing(row);
    setPendingInput(null);
    setSaveError('');
    setDialogVisible(true);
  };

  const closeDialog = () => {
    setDialogVisible(false);
    setEditing(null);
    setPendingInput(null);
    setSaveError('');
  };

  const onFilter = (key: string, value: string) => {
    // 换条件等于换结果集，之前的勾选不再对应眼前的行
    setSelectedKeys([]);
    if (key === 'keyword') store.setKeyword(value);
${enumFields
  .map((field) =>
    field.filterMultiple
      ? `    else if (key === ${q(field.key)}) store.set${cap(field.key)}(value);`
      : `    else if (key === ${q(field.key)}) store.set${cap(field.key)}(value as ${enumFilterTypeName(n, field)});`,
  )
  .join('\n')}
${rangeFields
  .map(
    (field) =>
      `    // 区间只改了一头：另一头从当前状态里原样带上，别把已经填好的那端冲掉\n    else if (key === ${q(`${field.key}From`)})\n      store.set${cap(field.key)}Range(value, store.get().filter.${field.key}To);\n    else if (key === ${q(`${field.key}To`)})\n      store.set${cap(field.key)}Range(store.get().filter.${field.key}From, value);`,
  )
  .join('\n')}
${overdueField ? `    // 逾期不是字段等值：交给 store 自己认 '1'，脏值在那一层就被挡掉\n    else if (key === 'overdue') store.setOverdue(value);` : ''}
  };

  const onFilterReset = () => {
    setSelectedKeys([]);
    store.reset();
  };

  // 概览条与筛选是同一个状态：点「处理中」那格等于把状态筛成处理中，再点一次退回全部
  const onStatSelect = (statusKey: string) => {
${statSelectOn(n, '    ')}
    onFilter(${q(n.statusField)}, on ? ${ALL} : statusKey);
  };

  const onAction = async (key: string, row: ${entity}Item) => {
    if (!canWrite) return;
    if (key === 'edit') openEdit(row);
    else if (key === 'delete') {
      const ok = await store.remove${entity}(row.id);
      // 删掉的行不该继续占着勾选，否则批量栏的条数与实际不符
      if (ok) {
        setSelectedKeys((keys) => keys.filter((id) => id !== row.id));
        // 删除不可逆，成没成得当面说清：名字取这一行的名称字段
        pushToast(
          t(${q(`${n.fileBase}.ui.deleted`)}, { name: String(row.${n.nameField} ?? '') }),
        );
      }
    }
  };

  const save = async (input: ${entity}Input, force = false) => {
    if (saving) return;

    setSaving(true);
    setSaveError('');
    const target = editing;
    const result = target
      ? force
        ? await store.update${entity}(target.id, pendingInput ?? input, { force: true })
        : await store.update${entity}(target.id, input)
      : await store.add${entity}(input);
    setSaving(false);

    if (!result) {
      // 409：store 记下了是哪条冲突；把草稿留着，等人决定要不要覆盖
      const conflict = store.get().conflict;
      if (target && conflict && conflict.id === target.id) {
        setPendingInput(force ? (pendingInput ?? input) : input);
        setSaveError(t(${q(`${n.fileBase}.ui.conflictHint`)}));
        return;
      }
      // 422 逐字段都标在输入框下面了，顶部就别再来一句笼统的「保存失败」
      const state = store.get();
      setSaveError(
        state.error || (Object.keys(state.fieldErrors).length > 0 ? '' : t(${q(`${n.fileBase}.ui.saveFailed`)})),
      );
      return;
    }
    // 成功也得回一句：弹层一关就什么都不说，人分不清是成了还是悄悄失败了
    pushToast(
      t(target ? ${q(`${n.fileBase}.ui.saved`)} : ${q(`${n.fileBase}.ui.created`)}, {
        name: String(input.${n.nameField} ?? ''),
      }),
    );
    closeDialog();
  };

  // 「仍然保存我的」：用的是撞冲突时的草稿，不是弹层里可能被改过的那份
  const saveAnyway = (input: ${entity}Input) => {
    void save(pendingInput ?? input, true);
  };

  return (
    <>
      <ListPage
        title={t('${n.fileBase}.title')}
        subtitle={t('${n.fileBase}.subtitle')}
        stats={stats}
        statsTitle={t('${n.fileBase}.ui.overview')}
        statActive={${statActiveExpr(n)}}
        onStatSelect={onStatSelect}
        query={filters}
        queryTitle={t('${n.fileBase}.ui.filters')}
        filterResetLabel={t('${n.fileBase}.ui.resetFilters')}
        listTitle={t('${n.fileBase}.listTitle')}
        columns={allColumns}
        summaryRow={summaryRow}
        rows={snapshot.result.rows}
        rowKey={(row) => row.id}
        actions={allActions}
        page={snapshot.page}
        pageSize={snapshot.pageSize}
        pageSizeOptions={${n.entity.toUpperCase()}_PAGE_SIZE_OPTIONS}
        total={snapshot.result.total}
        status={snapshot.status}
        error={snapshot.error}
        errorLinks={snapshot.errorLinks}
        onErrorLink={(link) => navigate(link.href)}
        emptyText={t('${n.fileBase}.emptyText')}
        rowClickable
        conflictKeys={snapshot.conflictIds}
        savingKeys={snapshot.savingIds}
        selectable
        selectedKeys={selectedKeys}
        batchActions={batchActions}
        sorts={snapshot.sort}
        hiddenColumns={hiddenColumns}
        columnOrder={columnOrder}
        columnWidths={columnWidths}
        columnHint={columnHint}
        onShare={shareView}
        texts={listTexts}
        cellEditing={cellEditing}
        cellSaving={cellSaving}
        cellError={cellError}
        groupBy={groupBy}
        collapsedGroups={collapsedGroups}
        onCellEdit={openCellEdit}
        onCellCommit={commitCellEdit}
        onCellCancel={cancelCellEdit}
        onGroupToggle={toggleGroup}
        onSortChange={(key, additive) => store.setSort(key as ${entity}SortKey, additive)}
        onColumnToggle={toggleColumn}
        onColumnMove={moveColumn}
        onColumnResize={resizeColumn}
        onColumnReset={resetColumnView}
        onSelectionChange={(keys) => setSelectedKeys(keys)}
        onBatchAction={onBatchAction}
        onRowClick={(row) => navigate('/${n.fileBase}/' + row.id + backTo('/${n.fileBase}'))}
        onFilterChange={onFilter}
        onFilterReset={onFilterReset}
        onPageChange={(page) => store.setPage(page)}
        onPageSizeChange={(size) => store.setPageSize(size)}
        onRetry={() => void store.refresh()}
        onAction={onAction}
        headerActions={
          <>
            {canWrite ? (
              <Button theme="primary" onClick={openCreate}>
                {t('${n.fileBase}.ui.create')}
              </Button>
            ) : null}
            <Button variant="outline" loading={exporting} onClick={exportCsv}>
              {t('${n.fileBase}.ui.export')}
            </Button>
            {canWrite ? (
              <Button variant="outline" onClick={openImport}>
                {t('${n.fileBase}.ui.import')}
              </Button>
            ) : null}
            {exporting ? (
              <Button variant="text" size="small" onClick={cancelExport}>
                {t('${n.fileBase}.ui.cancelExport')}
              </Button>
            ) : null}
            {exportHint ? <span className="tds-hint">{exportHint}</span> : null}
          </>
        }
        toolbar={
          <>
            <SavedViews
              views={views}
              sharedViews={sharedViews}
              activeId={activeView?.id ?? ''}
              activeSharedId={activeSharedView?.id ?? ''}
              defaultName={defaultViewName}
              placeholder={t('${n.fileBase}.ui.viewPlaceholder')}
              saveLabel={t('${n.fileBase}.ui.saveView')}
              renameLabel={t('${n.fileBase}.ui.renameView')}
              pinLabel={t('${n.fileBase}.ui.pinView')}
              unpinLabel={t('${n.fileBase}.ui.unpinView')}
              moveUpLabel={t('${n.fileBase}.ui.moveUp')}
              moveDownLabel={t('${n.fileBase}.ui.moveDown')}
              deleteLabel={t('${n.fileBase}.ui.deleteView')}
              shareLabel={t('${n.fileBase}.ui.shareView')}
              unshareLabel={t('${n.fileBase}.ui.unshareView')}
              sharedHint={sharedHintText}
              hint={viewHint}
              onApply={applyView}
              onSave={saveView}
              onRename={renameView}
              onPin={pinView}
              onMove={moveView}
              onRemove={removeView}
              onPublish={publishView}
              onUnpublish={unpublishView}
            />

            {/* 分组：按哪一列把这一屏切成几块。它跟列设置一起进链接，分享出去也是同一屏 */}
            <label className="tds-group-picker">
              <span className="tds-group-picker-label">{t('${n.fileBase}.ui.groupBy')}</span>
              <select
                className="tds-group-picker-select"
                value={groupBy}
                onChange={(event) => setGroup(event.target.value)}
              >
                <option value="">{t('${n.fileBase}.ui.groupNone')}</option>
                {groupableColumns.map((column) => (
                  <option key={column.key} value={column.key}>
                    {column.label}
                  </option>
                ))}
              </select>
            </label>

            {/* 整屏预置：把这一屏发给同事，或套用同事发来的那一段 */}
            <div className="tds-preset">
              <button
                type="button"
                className="tds-preset-btn"
                onClick={() => void copyScreenPreset()}
              >
                {t('${n.fileBase}.ui.presetCopy')}
              </button>
              <button type="button" className="tds-preset-btn" onClick={openPresetPaste}>
                {t('${n.fileBase}.ui.presetPaste')}
              </button>
              {/* 操作单历史：回执关掉之后，改过什么还从这里翻得到 */}
              <button type="button" className="tds-preset-btn" onClick={() => void openBatchHistory()}>
                {t('${n.fileBase}.ui.batchHistory')}
              </button>
            </div>
          </>
        }${scopeProp}
        notice={
          batchUndo ? (
            <>
              <span className="tds-notice__text">
                {t(${q(`${n.fileBase}.ui.batchUndoText`)}, {
                  count: batchUndo.rows.length,
                  summary: batchUndoSummary,
                })}
              </span>
              <button
                type="button"
                className="tds-notice__action"
                disabled={batchUndoing}
                onClick={() => void undoBatch()}
              >
                {batchUndoing ? t(${q(`${n.fileBase}.ui.batchUndoing`)}) : t(${q(`${n.fileBase}.ui.batchUndo`)})}
              </button>
              <button
                type="button"
                className="tds-notice__dismiss"
                onClick={() => rememberBatchUndo(null)}
              >
                {t(${q(`${n.fileBase}.ui.batchUndoDismiss`)})}
              </button>
            </>
          ) : undefined
        }
        above={
          /* 共享视图撞车：一条要人做选择的提示，不是飘一下就没的 toast */
          <ConflictNotice
            conflict={sharedConflict}
            texts={sharedConflictTexts}
            busy={sharedConflictBusy}
            onKeepMine={keepMySharedVersion}
            onDiscard={dropSharedConflict}
          />
        }
      />

      <${entity}FormDialog
        visible={dialogVisible}
        item={editing}
        names={dialogNames}
        relationOptions={relationOptions}${searchableRelations(fields).length > 0 ? '\n        relationSearches={relationSearches}' : ''}${cascadeRelations(fields).length > 0 ? '\n        relationCascades={relationCascades}' : ''}
        submitting={saving}
        error={saveError}
        fieldErrors={snapshot.fieldErrors}
        secondary={pendingInput ? { label: t(${q(`${n.fileBase}.ui.forceSave`)}), note: t(${q(`${n.fileBase}.ui.forceSaveNote`)}) } : undefined}
        hint=${JSON.stringify(hintText)}
        onSubmit={save}
        onSecondary={saveAnyway}
        onCancel={closeDialog}
      />

      <Dialog
        visible={batchVisible}
        header={batchHeaderText}
        width={560}
        confirmBtn={{ content: t('${n.fileBase}.ui.batchConfirm'), loading: batchSaving }}
        onConfirm={applyBatchPatch}
        onClose={() => setBatchVisible(false)}
      >
        <p className="tds-hint">
          {t('${n.fileBase}.ui.batchHint', { count: batchTargets.length })}
        </p>
        {/* 改动清单：列头说清两列是什么，每行一对「字段 + 值」；只有一个枚举字段时字段列不出现 */}
        <div className="tds-batch-rows">
          <div className="tds-batch-row is-head" aria-hidden="true">
            <span className="tds-batch-cell is-field">
              {batchFields.length > 1 ? t('${n.fileBase}.ui.batchField') : ''}
            </span>
            <span className="tds-batch-cell is-value">{t('${n.fileBase}.ui.batchValue')}</span>
            {batchDrafts.length > 1 ? <span className="tds-batch-remove" /> : null}
          </div>
          {batchDrafts.map((draft, index) => (
            <div className="tds-batch-row" key={index}>
              {batchFields.length > 1 ? (
                <div className="tds-batch-cell is-field">
                  <TagPicker
                    label=""
                    options={batchDraftFieldKeys(index)}
                    selected={draft.key}
                    text={(value) => batchFieldLabel(value)}
                    inline
                    onPick={(value) => pickBatchDraftField(index, value)}
                  />
                </div>
              ) : null}
              <div className="tds-batch-cell is-value">
                <TagPicker
                  label=""
                  options={batchDraftChoices(index)}
                  selected={draft.value}
                  text={batchDraftText(index)}
                  inline
                  onPick={(value) => pickBatchDraftValue(index, value)}
                />
              </div>
              {batchDrafts.length > 1 ? (
                <button
                  type="button"
                  className="tds-batch-remove"
                  onClick={() => removeBatchDraft(index)}
                >
                  {t('${n.fileBase}.ui.batchRemove')}
                </button>
              ) : null}
            </div>
          ))}
        </div>
        {batchDrafts.length < batchFields.length ? (
          <button type="button" className="tds-batch-add" onClick={addBatchDraft}>
            {t('${n.fileBase}.ui.batchAdd')}
          </button>
        ) : null}
        {batchError ? (
          <p className="tds-field-error" role="alert">
            {batchError}
          </p>
        ) : null}
      </Dialog>
${importDialog}
      {/* 整屏预置：贴一段同事发来的文本，套用到这一屏 */}
      <Dialog
        visible={presetVisible}
        header={t('${n.fileBase}.ui.presetTitle')}
        footer={null}
        width="560px"
        onClose={() => setPresetVisible(false)}
      >
        <div className="tds-preset-panel">
          <p className="tds-preset-hint">{t('${n.fileBase}.ui.presetHint')}</p>
          <textarea
            className="tds-preset-input"
            rows={5}
            spellCheck={false}
            value={presetText}
            placeholder={t('${n.fileBase}.ui.presetPlaceholder')}
            onChange={(event) => setPresetText(event.target.value)}
          />
          {presetError ? (
            <p className="tds-field-error" role="alert">
              {presetError}
            </p>
          ) : null}
          <div className="tds-preset-footer">
            <Button variant="outline" onClick={() => setPresetVisible(false)}>
              {t('${n.fileBase}.ui.cancel')}
            </Button>
            <Button theme="primary" onClick={applyScreenPreset}>
              {t('${n.fileBase}.ui.presetApply')}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* 操作单历史：回执关掉之后，改过什么还从这里翻得到 */}
      <BatchHistoryDrawer
        open={batchHistoryOpen}
        rows={batchHistoryEntries}
        loading={batchHistoryLoading}
        undoingId={batchHistoryUndoing}
        texts={batchHistoryTexts}
        onClose={() => setBatchHistoryOpen(false)}
        onUndo={(id) => void undoBatchFromHistory(id)}
      />

      {/* 写操作的回执容器：保存 / 删除 / 批量改完都在这里出声音 */}
      <Toasts />
    </>
  );
}
`;
}

/* -------------------------------- 详情页 -------------------------------- */

/** 字段值怎么取：数字带千分位、枚举取文案、关联取名称，其余原样；有读权限就包一层判断 */
function fieldValueExpr(n, field, receiver, authExpr) {
  const key = (suffix) => `t(${q(`${n.fileBase}.${suffix}`)})`;
  let expr;
  if (field.type === 'number') expr = `${receiver}.${field.key}.toLocaleString('zh-CN')`;
  else if (field.type === 'relation') expr = `${field.key}Label(${receiver}.${field.key})`;
  else if (field.type === 'enum') expr = `${field.key}Text(${receiver}.${field.key})`;
  else expr = `${receiver}.${field.key}`;
  // 读权限：没权限的人看到的是「无权查看」，不是空白，也不是把原值摆在那儿
  if (field.access?.read && authExpr) {
    expr = `(${authExpr} && allows(${authExpr}, ${q(field.access.read)}) ? ${expr} : ${key('ui.notAllowed')})`;
  }
  return expr;
}

/** 详情页里一行怎么取值：数字带千分位、枚举取文案、关联取名称、备注占整行 */
function detailFieldEntries(n, receiver, authExpr, viaExpr) {
  const { fields, statusField, detailFacts } = n;
  // 没条件的事实进了页头就永远在那儿，字段区不必再留一份；
  // 有条件的事实留着 —— 条件不成立时它得有个地方待着，否则「客户待签约」的工单
  // 打开来连截止日期都看不见了。两处用的是同一个条件，同一屏只会出现一次
  const onlyInHero = detailFacts.filter((item) => !item.when).map((item) => item.key);
  const conditional = detailFacts.filter((item) => item.when);
  const key = (suffix) => `t(${q(`${n.fileBase}.${suffix}`)})`;
  // 编号、状态、更新时间由页头负责（胶囊 + 元信息行），字段区不再列一遍 ——
  // 同一句话在一屏里出现两次，读的人会以为它们不是同一件事
  const rows = [];
  for (const field of fields) {
    if (field.key === statusField || onlyInHero.includes(field.key)) continue;
    const entry = { key: field.key, labelExpr: key(`field.${field.key}`) };
    entry.value = fieldValueExpr(n, field, receiver, authExpr);
    // 单选关联就是一条能过去的路：值非空才给 href，空值还是那个「—」
    if (field.type === 'relation' && !field.multiple) {
      const id = `${receiver}.${field.key}`;
      entry.href = `${id} ? ${q(`/${field.related.key}/`)} + encodeURIComponent(String(${id})) : undefined`;
    }
    if (field.type === 'textarea') entry.wide = true;
    // 附件：字段值是一段 JSON 串，直接摆出来没人看得懂 —— 解析成文件行交给详情页，
    // 空的时候给一句「无附件」。这一格必然占整行：文件行挤在半格里，名字全被截断
    if (field.type === 'attachment') {
      const gate =
        field.access?.read && authExpr
          ? `${authExpr} && allows(${authExpr}, ${q(field.access.read)})`
          : '';
      entry.value = `''`;
      entry.attachments = gate
        ? `(${gate} ? parseAttachments(${receiver}.${field.key}) : [])`
        : `parseAttachments(${receiver}.${field.key})`;
      entry.attachmentsEmpty = gate
        ? `(${gate} ? ${key('ui.noAttachment')} : ${key('ui.notAllowed')})`
        : key('ui.noAttachment');
      entry.wide = true;
    }
    const fact = conditional.find((item) => item.key === field.key);
    if (fact) entry.cond = factConditionTs(fact.when, fields, receiver, viaExpr);
    rows.push(entry);
  }
  return rows;
}

/** 页头事实的显示条件：只读手里这一条记录（字段拿的是值，不是表单里的字符串），
 *  数字直接比，其余一律按文本比 —— 与「字段区取值」是同一份数据，不另立一套 */
function factConditionTs(when, fields, receiver, viaExpr) {
  if (when.kind === 'all' || when.kind === 'any') {
    const joiner = when.kind === 'all' ? ' && ' : ' || ';
    return `(${when.items
      .map((item) => factConditionTs(item, fields, receiver, viaExpr))
      .join(joiner)})`;
  }
  // 跨实体叶子：判的是取回来的那条关联记录（可能还没到，null 就算条件不成立）
  if (when.via !== undefined) {
    const expr = viaExpr(when.via);
    // 多选关联：先筛出「这条记录点到的、也确实取回来了的那几家」，再按 match 判
    // 任一命中 / 全部命中；一家都没取回来时 any 不成立，all 也不成立（与 rules 同一套说法）
    if (when.multiple) {
      const inner = viaLeafTs(when, 'one');
      return when.match === 'all'
        ? `(${expr}.length > 0 && ${expr}.every((one) => ${inner}))`
        : `${expr}.some((one) => ${inner})`;
    }
    return viaLeafTs(when, expr);
  }
  const field = fields.find((item) => item.key === when.field);
  const value = `${receiver}.${when.field}`;
  const text = `String(${value} ?? '').trim()`;
  const { op } = when;
  if (op === 'in') return `${JSON.stringify(when.value)}.includes(${value})`;
  if (op === 'eq') {
    if (field.type === 'number') return `${value} === ${when.value}`;
    return `${text} === ${q(when.value)}`;
  }
  if (['gt', 'gte', 'lt', 'lte'].includes(op)) {
    const symbol = { gt: '>', gte: '>=', lt: '<', lte: '<=' }[op];
    return `Number(${value}) ${symbol} ${when.value}`;
  }
  if (op === 'notEmpty') return `${text} !== ''`;
  return `${text} === ''`;
}

/** 「这一格现在是不是生效中」：状态筛选单选时比字符串，多选（spec 里 filterMultiple）时数组 includes。
 *  概览条只回传一个状态值，多选筛选就把「当前是否包含它」当成点亮条件 */
function statSelectOn(n, indent) {
  const field = n.fields.find((item) => item.key === n.statusField);
  const current = `store.get().filter.${n.statusField}`;
  if (field.filterMultiple)
    return `${indent}const on = (${current} as readonly string[]).includes(statusKey);`;
  return `${indent}const on = (${current} as string) === statusKey;`;
}

/** 传给概览条的「当前生效值」：多选筛选只有正好选中一个状态时才点亮那一格，其余一律不高亮 */
function statActiveExpr(n) {
  const field = n.fields.find((item) => item.key === n.statusField);
  const current = `snapshot.filter.${n.statusField}`;
  if (field.filterMultiple) return `${current}.length === 1 ? ${current}[0] : ''`;
  return current;
}

/** 页头那排关键事实：spec.detailFacts 点名谁，就按字段本来那套取值规则出「标签 + 值」。
 *  带 when 的事实会包成一句条件展开（`...(cond ? [{...}] : [])`），条件写在渲染处。
 *  viaExpr 把「关联记录键」翻成两端各自的表达式（Vue 带 .value，React 不带）。
 *  as 让值说人话：'daysFromToday' → 「2026-12-02 · 逾期 20 天」，
 *  { percentOf } → 「1,200,000 · 占额 60%」——人不用自己拿两个数去除 */
function detailFactEntries(n, receiver, authExpr, viaExpr) {
  const key = (suffix) => `t(${q(`${n.fileBase}.${suffix}`)})`;
  return n.detailFacts.map((entry) => {
    const field = n.fields.find((item) => item.key === entry.key);
    // 读权限先过：没权限的人看到的仍是「无权查看」，不是一句人话加半个数
    const gate = (expr, gateFields) => {
      const gated = gateFields.filter((item) => item.access?.read);
      if (gated.length === 0 || !authExpr) return expr;
      const checks = gated
        .map((item) => `allows(${authExpr}, ${q(item.access.read)})`)
        .join(' && ');
      return `(${authExpr} && ${checks} ? ${expr} : ${key('ui.notAllowed')})`;
    };
    let value = fieldValueExpr(n, field, receiver, authExpr);
    if (entry.as?.kind === 'daysFromToday') {
      value = gate(`dateWithDelta(${receiver}.${field.key}, t)`, [field]);
    } else if (entry.as?.kind === 'percentOf') {
      const whole = n.fields.find((item) => item.key === entry.as.of);
      value = gate(`amountWithRatio(${receiver}.${field.key}, ${receiver}.${whole.key}, t)`, [
        field,
        whole,
      ]);
    }
    return {
      key: entry.key,
      labelExpr: key(`field.${field.key}`),
      value,
      cond: entry.when ? factConditionTs(entry.when, n.fields, receiver, viaExpr) : '',
    };
  });
}

/** 有事实用「离今天多远」的写法时，详情页要从 shared 引 dateWithDelta */
function factNeedsDelta(n) {
  return n.detailFacts.some((entry) => entry.as?.kind === 'daysFromToday');
}

/** 有事实用「占总数的多少」时，详情页要从 shared 引 amountWithRatio */
function factNeedsRatio(n) {
  return n.detailFacts.some((entry) => entry.as?.kind === 'percentOf');
}

/** 事实里「取回来的关联记录」叫什么：关联字段常叫 customerId / ccCustomerIds，
 *  抹掉尾部的 Id、Ids 才好读（factCustomer / factCcCustomer） */
function factVarName(key) {
  return `fact${cap(key.replace(/Ids?$/, ''))}`;
}

/** 页头事实里「关联记录」的取值写法：Vue 的 ref 要带 .value，React 的变量不用。
 *  单选顺手带上 id 校验：换了一条记录、新记录还没取回来时，上一条不能拿去判条件。
 *  多选是数组，按「当前记录点到的编号」过滤一遍，旧记录同样对不上 */
function factViaExpr(key, vue, multiple = false) {
  const ref = factVarName(key);
  const receiver = vue ? 'item.value' : 'item';
  const value = vue ? `${ref}.value` : ref;
  if (multiple)
    return `(${value} ?? []).filter((one) => (${receiver}?.${key} ?? '').split(',').includes(one.id))`;
  return `(${value}?.id === ${receiver}?.${key} ? ${value} : null)`;
}

/** 把一条事实写成对象字面量；有条件的包成数组展开，前后两端共用这一份拼法 */
function detailFactItem(row, indent) {
  const literal = `{ label: ${row.labelExpr}, value: ${row.value} }`;
  return row.cond ? `${indent}...(${row.cond} ? [${literal}] : []),` : `${indent}${literal},`;
}

function detailFieldLiteral(row, indent = '    ') {
  const bits = [`key: ${q(row.key)}`, `label: ${row.labelExpr}`, `value: ${row.value}`];
  if (row.tag) bits.push(`tag: ${row.tag}`);
  if (row.href) bits.push(`href: ${row.href}`);
  if (row.attachments) bits.push(`attachments: ${row.attachments}`);
  if (row.attachmentsEmpty) bits.push(`attachmentsEmpty: ${row.attachmentsEmpty}`);
  if (row.wide) bits.push('wide: true');
  // 有条件的事实：页头出现时这里让位（两边同一句话，一屏只说一次）
  if (row.cond) return `${indent}...(${row.cond} ? [] : [{ ${bits.join(', ')} }]),`;
  return `${indent}{ ${bits.join(', ')} },`;
}

/** 详情页的枚举文案：与列表页同一套键，`<字段>Text(值)` 查 enum.<字段>.<值> */
function detailEnumTextBlock(n, indent = '') {
  const list = n.fields.filter((field) => field.type === 'enum');
  if (list.length === 0) return '';
  const body = list
    .map(
      (field) =>
        `${indent}const ${field.key}Text = (value: ${enumTypeName(n, field)}) => t(\`${n.fileBase}.enum.${field.key}.\${value}\`);`,
    )
    .join('\n');
  return `${indent}// 详情页的枚举展示也走字典：键与列表页的枚举单元格是同一批
${body}
`;
}

/** 详情页里有没有分段：spec 里至少一个字段写了 section 才算（与弹层同一份声明） */
function detailSectionMap(n) {
  // 状态在页头胶囊里、无条件的关键事实在页头那排小胶囊里，字段区不再出现，段表里也不登记它们。
  // 有条件的事实例外：它们会随着记录落回字段区，得留在段里
  const onlyInHero = n.detailFacts.filter((item) => !item.when).map((item) => item.key);
  const titled = n.fields.filter(
    (field) => field.section && field.key !== n.statusField && !onlyInHero.includes(field.key),
  );
  if (titled.length === 0) return '';
  const rows = titled.map((field) => `  ${field.key}: ${q(field.section)},`);
  return `/** 详情分段：字段键 → 段标题（编号 / 状态 / 更新时间归页头，不在这里） */
const DETAIL_SECTION: Readonly<Record<string, string>> = {
${rows.join('\n')}
};

`;
}

/** 详情页分段的运行期分组：段标题顺序＝字段第一次出现的顺序，没写 section 的落在无标题那一段 */
function detailSectionBlock(n, { source, computed }) {
  const loop = `  const order: string[] = [];
  const buckets = new Map<string, DetailField[]>();
  for (const field of ${source}) {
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
    const label = title === '' ? '' : t(\`${n.fileBase}.section.\${title}\`);
    const redundant = label !== '' && label === fields[0]?.label;
    return { title: redundant ? '' : label, fields };
  });`;
  return computed
    ? `// 分段：段标题与顺序都由 spec 定；页面追加的字段（没有 section）落在无标题那段
const detailSections = computed(() => {
${loop}
});
`
    : `// 分段：段标题与顺序都由 spec 定；页面追加的字段（没有 section）落在无标题那段
const detailSections = (() => {
${loop}
})();
`;
}

/* ------------------------------ 反向区（详情页下面的「别处记录」） ------------------------------ */

/** 反向区一行的映射代码：标题、去哪、右侧那半句、状态胶囊（两端同一套字段，只是语法不同） */
function relatedRowExpr(reverse, rowVar) {
  const parts = [
    `key: ${rowVar}.id`,
    `title: ${rowVar}.${reverse.nameField}`,
    `href: \`/${reverse.fileBase}/\${encodeURIComponent(${rowVar}.id)}\``,
  ];
  if (reverse.metaField) parts.push(`meta: ${rowVar}.${reverse.metaField}`);
  if (reverse.statusField)
    parts.push(
      `tag: { text: t(\`${reverse.fileBase}.enum.${reverse.statusField}.\${${rowVar}.${reverse.statusField}}\`), theme: ${lowerFirst(reverse.entity)}${cap(reverse.statusField)}Theme(${rowVar}.${reverse.statusField}) },`,
    );
  return parts.join(',\n      ');
}

/** 「看全部」跳哪儿：带上隐藏筛选的那个键，列表页认它 */
function relatedMoreHref(reverse) {
  return `/${reverse.fileBase}?${reverse.field}=`;
}

/** Vue 详情页的反向区：三块代码（import 追加、script、模板），没声明 reverses 就都是空串 */
function vueRelatedBlock(n) {
  const list = n.reverses ?? [];
  if (list.length === 0) return { imports: '', script: '', template: '' };
  const imports = `  RelatedList,\n`;
  const domainImports = list
    .map((reverse) => {
      const themeFn = reverse.statusField
        ? `\n  ${lowerFirst(reverse.entity)}${cap(reverse.statusField)}Theme,`
        : '';
      return `  ${reverse.defaultFilter},\n  ${reverse.apiFn},\n  ${reverse.readPermission},${themeFn}\n  type ${reverse.entity}Item,`;
    })
    .join('\n');
  const scripts = list
    .map((reverse) => {
      const capKey = cap(reverse.key);
      const sort = reverse.metaField ? `\n      sorts: '${reverse.metaField}:asc',` : '';
      return `
// 反向区「${reverse.title}」：只取 ${reverse.limit} 条，多了用「看全部」引到那边已经筛好的列表
const related${capKey}Rows = ref<RelatedRow[]>([]);
const related${capKey}Total = ref(0);
const related${capKey}Loading = ref(false);
const related${capKey}Error = ref('');

async function loadRelated${capKey}() {
  const current = item.value;
  related${capKey}Error.value = '';
  if (!current) {
    related${capKey}Rows.value = [];
    related${capKey}Total.value = 0;
    return;
  }
  // 没读权限就不问：宁可这一块空着，也别让人看见一行「无权查看」
  if (!allows(auth.value, ${reverse.readPermission})) {
    related${capKey}Rows.value = [];
    related${capKey}Total.value = 0;
    return;
  }
  related${capKey}Loading.value = true;
  try {
    const page = await ${reverse.apiFn}({
      ...${reverse.defaultFilter},
      ${reverse.field}: current.id,
      page: 1,
      pageSize: ${reverse.limit},${sort}
    });
    related${capKey}Rows.value = page.rows.map((row: ${reverse.entity}Item) => ({
      ${relatedRowExpr(reverse, 'row')}
    }));
    related${capKey}Total.value = page.total;
  } catch (err) {
    // 主体已经画出来了，这一块取不到就只在这里说一句，别把整页翻成错误态
    related${capKey}Error.value =
      err instanceof Error ? err.message : t(${q(`${n.fileBase}.ui.relatedFailed`)});
  } finally {
    related${capKey}Loading.value = false;
  }
}
`;
    })
    .join('');
  const template = list
    .map((reverse) => {
      const capKey = cap(reverse.key);
      return `
  <RelatedList
    :title="t('${n.fileBase}.ui.reverse.${reverse.key}.title')"
    :rows="related${capKey}Rows"
    :total="related${capKey}Total"
    :loading="related${capKey}Loading"
    :error="related${capKey}Error"
    :empty-text="t('${n.fileBase}.ui.reverse.${reverse.key}.empty')"
    :more-label="t('${n.fileBase}.ui.relatedMore', { count: related${capKey}Total })"
    @follow="follow"
    @more="router.push(${q(relatedMoreHref(reverse))} + encodeURIComponent(item?.id ?? ''))"
  />
`;
    })
    .join('');
  return { imports, domainImports, script: scripts, template };
}

/** React 详情页的反向区：同一套数据，写法换成 useState / useEffect */
function reactRelatedBlock(n) {
  const list = n.reverses ?? [];
  if (list.length === 0) return { imports: '', script: '', template: '' };
  const imports = `  RelatedList,\n`;
  const domainImports = list
    .map((reverse) => {
      const themeFn = reverse.statusField
        ? `\n  ${lowerFirst(reverse.entity)}${cap(reverse.statusField)}Theme,`
        : '';
      return `  ${reverse.defaultFilter},\n  ${reverse.apiFn},\n  ${reverse.readPermission},${themeFn}\n  type ${reverse.entity}Item,`;
    })
    .join('\n');
  const scripts = list
    .map((reverse) => {
      const capKey = cap(reverse.key);
      const sort = reverse.metaField ? `,\n        sorts: '${reverse.metaField}:asc'` : '';
      return `
  // 反向区「${reverse.title}」：只取 ${reverse.limit} 条，多了用「看全部」引到那边已经筛好的列表
  const [related${capKey}Rows, setRelated${capKey}Rows] = useState<RelatedRow[]>([]);
  const [related${capKey}Total, setRelated${capKey}Total] = useState(0);
  const [related${capKey}Loading, setRelated${capKey}Loading] = useState(false);
  const [related${capKey}Error, setRelated${capKey}Error] = useState('');
  const related${capKey}Id = item?.id ?? '';
  // 依赖里放布尔：auth 对象每次渲染都是新的，直接放进依赖会一直重取
  const canReadRelated${capKey} = allows(auth, ${reverse.readPermission});

  useEffect(() => {
    let alive = true;
    // 没读权限就不问：宁可这一块空着，也别让人看见一行「无权查看」
    if (!related${capKey}Id || !canReadRelated${capKey}) {
      // effect 里不直接 setState：换一条记录时用一次微任务把上一块清掉，界面上看不出差别
      queueMicrotask(() => {
        if (!alive) return;
        setRelated${capKey}Error('');
        setRelated${capKey}Rows([]);
        setRelated${capKey}Total(0);
      });
      return () => {
        alive = false;
      };
    }
    queueMicrotask(() => {
      if (alive) setRelated${capKey}Loading(true);
    });
    void ${reverse.apiFn}({
      ...${reverse.defaultFilter},
      ${reverse.field}: related${capKey}Id,
      page: 1,
      pageSize: ${reverse.limit}${sort},
    })
      .then((page) => {
        if (!alive) return;
        setRelated${capKey}Error('');
        setRelated${capKey}Rows(
          page.rows.map((row: ${reverse.entity}Item) => ({
            ${relatedRowExpr(reverse, 'row').replace(/\n\s{4}/g, '\n            ')}
          })),
        );
        setRelated${capKey}Total(page.total);
      })
      .catch((err: unknown) => {
        // 主体已经画出来了，这一块取不到就只在这里说一句，别把整页翻成错误态
        if (!alive) return;
        setRelated${capKey}Error(
          err instanceof Error ? err.message : t(${q(`${n.fileBase}.ui.relatedFailed`)}),
        );
      })
      .finally(() => {
        if (alive) setRelated${capKey}Loading(false);
      });
    return () => {
      alive = false;
    };
  }, [related${capKey}Id, canReadRelated${capKey}, reloadToken, t]);
`;
    })
    .join('');
  const template = list
    .map((reverse) => {
      const capKey = cap(reverse.key);
      return `
      <RelatedList
        title={t('${n.fileBase}.ui.reverse.${reverse.key}.title')}
        rows={related${capKey}Rows}
        total={related${capKey}Total}
        loading={related${capKey}Loading}
        error={related${capKey}Error}
        emptyText={t('${n.fileBase}.ui.reverse.${reverse.key}.empty')}
        moreLabel={t('${n.fileBase}.ui.relatedMore', { count: related${capKey}Total })}
        onFollow={navigate}
        onMore={() => navigate(${q(relatedMoreHref(reverse))} + encodeURIComponent(related${capKey}Id))}
      />
`;
    })
    .join('');
  return { imports, domainImports, script: scripts, template };
}

/**
 * 处理记录的展示逻辑：字段名与取值都要说人话。
 * 两端共用同一份映射口径（枚举查字典、长文本截断、空值说「—」），只是写法不同。
 */
function activityLabelFns(n, { indent = '  ' } = {}) {
  const enumCases = n.groups.enumFields
    .map(
      (field) =>
        `${indent}  case ${q(field.key)}:\n${indent}    return ${field.key}Text(text as ${enumTypeName(n, field)});`,
    )
    .join('\n');
  return `// 处理记录里的值：枚举查字典、长文本（备注这类）截一下，空值统一说「—」。
// 服务端记的是原始值，怎么念给用户听是前端的事，两端同一份口径
function activityValueLabel(field: string, value: string): string {
  if (value === '') return t(${q(`${n.fileBase}.ui.emptyCell`)});
  const text = value.length > 40 ? \`\${value.slice(0, 40)}…\` : value;
  switch (field) {
${enumCases ? `${enumCases}\n` : ''}    default:
      return text;
  }
}

// 字段名走列名字典；万一服务端新加了字段、前端字典还没跟上，就显示 key 本身，别把这条流水藏掉
function activityFieldLabel(field: string): string {
  const key = \`${n.fileBase}.field.\${field}\`;
  const label = t(key);
  return label === key ? field : label;
}
`;
}

/** 处理记录：数据跟着主体取，一条流水 = 谁 + 把哪个字段 + 从什么 + 改成什么 + 什么时候 */
function activityItemsExpr(n, { indent = '  ' } = {}) {
  return `${indent}  id: row.id,
${indent}  // 原始时间，给 <time datetime> 用
${indent}  raw: row.at,
${indent}  // 列表上只显示 MM-DD HH:mm：年份在这种「最近发生」的流水里没信息量
${indent}  at: row.at.slice(5, 16),
${indent}  // 撤回要改回的是「这条之前的那个值」：字段名与旧值原样交给撤回函数
${indent}  field: row.field,
${indent}  from: row.from,
${indent}  // 导出要分开的三样：谁改的、改前、改后（句子里是拼好的，文件里要各占一列）
${indent}  actor: row.actor || t(${q(`${n.fileBase}.ui.activityAnonymous`)}),
${indent}  fromText: activityValueLabel(row.field, row.from),
${indent}  toText: activityValueLabel(row.field, row.to),
${indent}  revertable: canRevert(row),
${indent}  text: t(${q(`${n.fileBase}.ui.activityLine`)}, {
${indent}    actor: row.actor || t(${q(`${n.fileBase}.ui.activityAnonymous`)}),
${indent}    field: activityFieldLabel(row.field),
${indent}    from: activityValueLabel(row.field, row.from),
${indent}    to: activityValueLabel(row.field, row.to),
${indent}  }),`;
}

/**
 * 撤回一条流水的那几段：能不能撤、怎么把字符串还原成字段类型、撤了之后怎么办。
 * 两端同一份判断口径 —— 「这条之后又被人改过」就不给撤，否则撤回会把别人的改动一起盖掉。
 */
function activityRevertFns(
  n,
  { recordType = `${n.entity}Activity`, itemExpr = 'item.value' } = {},
) {
  const numericKeys = n.groups.numberFields.map((field) => field.key);
  const asNumberCases = numericKeys.map((key) => `    case ${q(key)}:`).join('\n');
  const coerceBody = numericKeys.length
    ? `  switch (field) {
${asNumberCases}
      // 流水里记的是字符串，落库要还原成数字，否则 12 会被当成 \`'12'\` 写回去
      return Number(value);
    default:
      return value;
  }`
    : '  return value;';
  return `// 这条流水说的是哪个字段，现在等于什么：只在「值没再被人动过」时才允许撤回
function currentValueOf(field: string): string {
  const data = ${itemExpr} as unknown as Record<string, unknown> | null;
  return String(data?.[field] ?? '');
}

// 撤回的前提：这条之前有值（新建那条 from 是空串，没得回）、现在仍是它改成的那个值。
// 中间被人再改过就不给撤 —— 撤回去等于把别人后来的改动一起抹掉
function canRevert(row: ${recordType}): boolean {
  return row.from !== '' && row.to !== row.from && currentValueOf(row.field) === row.to;
}

// 流水里的值一律是字符串，写回时按字段本来的类型还原
function activityPatchValue(field: string, value: string): string | number {
${coerceBody}
}
`;
}

function vueDetailSource(n) {
  const { entity } = n;
  const relations = n.groups.relationFields;
  const enumFields = n.groups.enumFields;
  const factRelations = n.factRelations ?? [];
  // 这条关联是不是多选：多选要取回好几家、条件按 match 判（单选只有一个）
  const factRelMultiple = (key) => Boolean(factRelations.find((rel) => rel.key === key)?.multiple);
  const statusTheme = `${lowerFirst(entity)}${cap(n.statusField)}Theme`;
  // 反向区：spec 里声明了 reverses 才有那几块，没声明的业务一行都不多
  const related = vueRelatedBlock(n);
  const hasReverse = (n.reverses ?? []).length > 0;
  // 关联字段或字段级读权限都要 allows + 登录态：两处都不需要时才只引 safeBackTarget
  const gatedReads = n.fields.filter((field) => field.access?.read);
  const authNeeded =
    relations.length > 0 || gatedReads.length > 0 || factRelations.length > 0 || hasReverse;
  // 摘要里有人话日期（as: 'daysFromToday'）才把 dateWithDelta 引进来，其余页面不多一行 import
  const sharedNames = ['isHttpError', 'readFieldErrors', 'safeBackTarget'];
  // 处理记录能导出：详情页要用到 CSV 那三件（转义、写文件、文件名时间戳）
  if (n.activity) sharedNames.push('csvStamp', 'downloadCsv', 'toCsv');
  if (authNeeded) sharedNames.push('allows');
  if (factNeedsDelta(n)) sharedNames.push('dateWithDelta');
  if (factNeedsRatio(n)) sharedNames.push('amountWithRatio');
  // 附件字段的值是一段 JSON 串：详情里得解析成文件行才摆得出来
  if (n.groups.attachmentFields.length > 0) sharedNames.push('parseAttachments');
  sharedNames.sort();
  const authImportLine = `import { ${sharedNames.join(', ')} } from '@tdesignui/shared';\n${
    authNeeded ? "import { useAuth } from '../useAuth';\n" : ''
  }`;
  // 有关联字段时 relationBlock 里已经建了 auth，只有「纯读权限 / 只判关联记录」的业务需要自己建一份
  const authHook =
    relations.length === 0 && (gatedReads.length > 0 || factRelations.length > 0)
      ? 'const auth = useAuth();\n\n'
      : '';
  const relationImports = relationImportLines(relations, n.fields, factRelations);
  // 事实要判关联记录（when.via）时：先占一个位置放取回来的那条记录，再写取它的函数与触发条件
  // 多选关联（抄送好几位客户）占的是一个数组：一家一个元素，取不到的就不在数组里
  const factStateBlock =
    factRelations.length > 0
      ? `// 页头事实里有 when.via：要判的是关联记录上的字段，那条记录得单独取一趟
${factRelations
  .map((rel) =>
    rel.multiple
      ? `const ${factVarName(rel.key)} = ref<${rel.entity}Item[]>([]);`
      : `const ${factVarName(rel.key)} = ref<${rel.entity}Item | null>(null);`,
  )
  .join('\n')}

`
      : '';
  const factLoadBlock =
    factRelations.length > 0
      ? `
// 取页头事实要判的那几条关联记录。取不到（没读权限 / 已被删）就当条件不成立：
// 页头说的是「要不要现在处理」，判不准的时候不如不出现
async function loadFactRecords() {
${factRelations
  .map((rel) => {
    const name = factVarName(rel.key);
    const empty = rel.multiple ? '[]' : 'null';
    const load = rel.multiple
      ? `    // 多选关联：点到的几家一起取，一家都没成功也只是一只空数组
    const rows = await Promise.all(
      ${name}Key.split(',').map((id) => ${rel.getFn}(id).catch(() => null)),
    );
    ${name}.value = rows.filter((row): row is ${rel.entity}Item => row !== null);`
      : `    try {
      ${name}.value = await ${rel.getFn}(${name}Key);
    } catch {
      ${name}.value = ${empty};
    }`;
    return `  const ${name}Key = item.value?.${rel.key} ?? '';
  if (${name}Key === '' || !allows(auth.value, ${rel.readPermission})) {
    ${name}.value = ${empty};
  } else {
${load}
  }`;
  })
  .join('\n')}
}

// 换了一条记录、或者刚刷新过权限，都要重新取：能不能读也跟着权限变
watch(
  () =>
    [
${factRelations.map((rel) => `      item.value?.${rel.key} ?? '',`).join('\n')}
      auth.value.user?.permissions.join('|') ?? '',
    ].join('|'),
  () => void loadFactRecords(),
);
`
      : '';
  const relationState = relations
    .map(
      (field) => `const ${field.key}Options = ref<FormSelectOption[]>([]);
${relationLabelLines(field, `${field.key}Options.value`, '', n)}`,
    )
    .join('\n\n');
  const relationLoad = relationGroups(relations)
    .map((group) => {
      const assigns = group.fields
        .map(
          (field) =>
            `${field.key}Options.value = page.rows.map((row) => ({ value: row.id, label: row.${group.related.nameField} }));`,
        )
        .join('\n    ');
      return `  if (allows(auth.value, ${group.related.readPermission})) {
    const page = await ${group.related.apiFn}({ ...${group.related.defaultFilter}, page: 1, pageSize: 100 });
    ${assigns}
  }`;
    })
    .join('\n');
  const relationBlock =
    relations.length > 0
      ? `
// 关联字段的名称：与列表页同一套降级策略，没有读权限就显示编号
${relationState}

const auth = useAuth();
onMounted(async () => {
${relationLoad}
});

// 弹层里的下拉：详情页也要给候选项，否则编辑时只有编号、没有可选项
const relationOptions = computed<Record<string, FormSelectOption[]>>(() => ({
${relations.map((field) => `  ${field.key}: ${field.key}Options.value,`).join('\n')}
}));
`
      : '';
  const relationSearchBlock = vueRelationSearchBlock(n);
  // 详情页的编辑弹层也要拿到候选项与搜索：没有关联字段的业务不传，弹层自己会用空对象兜底
  const relationDialogProps =
    relations.length > 0
      ? `\n    :relation-options="relationOptions"${searchableRelations(n.fields).length > 0 ? '\n    :relation-searches="relationSearches"' : ''}${cascadeRelations(n.fields).length > 0 ? '\n    :relation-cascades="relationCascades"' : ''}`
      : '';

  const relationCascadeBlock = vueRelationCascadeBlock(n.fields);

  const relatedRefresh = (n.reverses ?? [])
    .map((reverse) => `  void loadRelated${cap(reverse.key)}();`)
    .join('\n');

  // 处理记录：详情页一条时间线。数据是只读的，取不到就这一块降级，绝不挡住主体
  const activityScript = n.activity
    ? `
/*
 * 处理记录：谁在什么时候把哪个字段从什么改成了什么。
 * 平时只读；每条流水能撤回一条（改回它之前的取值），撤回本身也会变成一条新流水。
 */
const activityRows = ref<${entity}Activity[]>([]);
const activityStatus = ref<'loading' | 'ready' | 'error'>('loading');
// 正在撤回的那条：按钮置灰用，也顺手挡住连点发出的第二个请求
const revertingId = ref('');
const activityError = ref('');

async function loadActivity(id: string) {
  if (id === '') {
    activityRows.value = [];
    activityStatus.value = 'ready';
    return;
  }
  activityStatus.value = 'loading';
  try {
    // 只留最近几条：这块讲「最近发生了什么」，再往前翻是审计日志的事
    activityRows.value = (await fetch${entity}Activity(id)).slice(
      0,
      ${entity.toUpperCase()}_ACTIVITY_LIMIT,
    );
    activityStatus.value = 'ready';
  } catch {
    activityRows.value = [];
    activityStatus.value = 'error';
  }
}

// 换记录、或者刚保存过（updatedAt 变了）都要重取：改完就该立刻看见自己那条流水
watch(
  () => [item.value?.id ?? '', item.value?.updatedAt ?? ''].join('|'),
  () => void loadActivity(item.value?.id ?? ''),
);

${activityLabelFns(n)}${activityRevertFns(n)}
// 撤回：把这条改回它之前的取值。写回本身也是一次改动 —— 服务端会再记一条流水，
// 所以「撤回过」也看得见，历史里不留一个无声的空洞
async function revertEntry(entry: { id: string; field: string; from: string }) {
  const data = item.value;
  if (!data || revertingId.value !== '') return;
  revertingId.value = entry.id;
  activityError.value = '';
  try {
    // 带上打开这条时的版本号：中途别人又改过，后端 409 拦下来，而不是把我这份盖上去
    await patch${entity}(
      data.id,
      { [entry.field]: activityPatchValue(entry.field, entry.from) } as ${entity}Patch,
      data.updatedAt,
    );
    pushToast(t('${n.fileBase}.ui.reverted', { field: activityFieldLabel(entry.field) }));
    // 重新拉这一条：值回来了，流水里也多出「改回去」那一条
    await load();
  } catch (err) {
    activityError.value = err instanceof Error ? err.message : t('${n.fileBase}.ui.revertFailed');
  } finally {
    revertingId.value = '';
  }
}

// 一条流水拼成一句话：字段名与取值都查字典，切语言时会跟着重算
const activityItems = computed(() =>
  activityRows.value.map((row) => ({
${activityItemsExpr(n, { indent: '    ' })}
  })),
);

/*
 * 按字段筛流水：一条单子被改过十来次之后，「工时到底被谁动过」在时间线里根本捞不出来。
 * 选项只列真的出现过记录的字段 —— 从没被改过的字段摆在筛选项里只是噪音。
 */
const activityFieldFilter = ref<string>('all');
const activityFieldOptions = computed<string[]>(() => {
  const seen: string[] = [];
  for (const row of activityRows.value) {
    if (!seen.includes(row.field)) seen.push(row.field);
  }
  return ['all', ...seen];
});
const activityFieldText = (value: string) =>
  value === 'all' ? t(${q(`${n.fileBase}.ui.activityAllFields`)}) : activityFieldLabel(value);
// 筛出来的那几条：按钮与时间不变，只是换了一种看法
const activityVisible = computed(() =>
  activityFieldFilter.value === 'all'
    ? activityItems.value
    : activityItems.value.filter((entry) => entry.field === activityFieldFilter.value),
);

/*
 * 导出一份处理记录：要复盘「这单被谁来回拨过」的时候，屏幕上只能看，带不走。
 * 导的是「现在筛出来的那几条」—— 屏幕上看到什么，文件里就是什么；
 * 时间用原始值，导出不该丢年份与秒。
 */
function exportActivity() {
  const rows = activityVisible.value;
  if (rows.length === 0) return;
  const header = [
    t(${q(`${n.fileBase}.activity.colAt`)}),
    t(${q(`${n.fileBase}.activity.colActor`)}),
    t(${q(`${n.fileBase}.activity.colField`)}),
    t(${q(`${n.fileBase}.activity.colFrom`)}),
    t(${q(`${n.fileBase}.activity.colTo`)}),
  ];
  const body = rows.map((entry) => [
    entry.raw,
    entry.actor,
    activityFieldLabel(entry.field),
    entry.fromText,
    entry.toText,
  ]);
  downloadCsv(
    \`${n.fileBase}-activity-\${item.value?.id ?? 'unknown'}-\${csvStamp()}.csv\`,
    toCsv([header, ...body]),
  );
}

`
    : '';

  // 模板里的那一块：标题 + 条数 + 一行按字段筛，然后一行一条；能撤的那条右侧挂一个「撤回」
  const activityTemplate = n.activity
    ? `  <!-- 处理记录：一行一条，最近的在最上；能撤回的那条右侧挂按钮，其余只有一句话 -->
  <section class="tds-activity" aria-labelledby="tds-activity-title">
    <header class="tds-activity-head">
      <h2 id="tds-activity-title" class="tds-activity-title">
        {{ t('${n.fileBase}.activity.title') }}
      </h2>
      <span v-if="activityStatus === 'ready'" class="tds-activity-count">
        {{ t('${n.fileBase}.ui.activityCount', { count: activityVisible.length }) }}
      </span>
      <!-- 导出这一屏：复盘要带走一份，屏幕上只能看 -->
      <button
        v-if="activityStatus === 'ready' && activityVisible.length > 0"
        type="button"
        class="tds-activity-export"
        @click="exportActivity"
      >
        {{ t('${n.fileBase}.ui.activityExport') }}
      </button>
    </header>
    <!-- 只有一个字段被改过时没有可筛的东西：那一行不出现，省得摆一排只有一个选项 -->
    <TagPicker
      v-if="activityFieldOptions.length > 2"
      :label="''"
      :options="activityFieldOptions"
      :selected="activityFieldFilter"
      :text="activityFieldText"
      inline
      @pick="(value) => (activityFieldFilter = value)"
    />
    <p v-if="activityStatus === 'loading'" class="tds-activity-note">
      {{ t('${n.fileBase}.ui.loading') }}
    </p>
    <p v-else-if="activityStatus === 'error'" class="tds-activity-note">
      {{ t('${n.fileBase}.ui.activityFailed') }}
    </p>
    <p v-else-if="activityVisible.length === 0" class="tds-activity-note">
      {{
        activityFieldFilter === 'all'
          ? t('${n.fileBase}.ui.activityEmpty')
          : t('${n.fileBase}.ui.activityFilterEmpty')
      }}
    </p>
    <ol v-else class="tds-activity-list">
      <li v-for="entry in activityVisible" :key="entry.id" class="tds-activity-item">
        <span class="tds-activity-dot" aria-hidden="true" />
        <p class="tds-activity-line">{{ entry.text }}</p>
        <button
          v-if="entry.revertable"
          type="button"
          class="tds-activity-revert"
          :title="t('${n.fileBase}.ui.revertHint')"
          :disabled="revertingId === entry.id"
          @click="revertEntry(entry)"
        >
          {{ revertingId === entry.id ? t('${n.fileBase}.ui.reverting') : t('${n.fileBase}.ui.revert') }}
        </button>
        <time class="tds-activity-time" :datetime="entry.raw">{{ entry.at }}</time>
      </li>
    </ol>
    <p v-if="activityError" class="tds-activity-note is-error" role="alert">
      {{ activityError }}
    </p>
  </section>
`
    : '';

  return `<script lang="ts" setup>
import { DetailPage,${n.activity ? ' TagPicker,' : ''}${hasReverse ? ' RelatedList,' : ''} Toasts, pushToast } from '@tdesignui/ui-kit/vue';
import ${entity}FormDialog from '../components/gen/${entity}FormDialog.vue';
import { useI18n } from '../i18n';
import type {
  DetailField,${n.detailFacts.length > 0 ? '\n  HeroFact,' : ''}${relations.length > 0 ? '\n  FormSelectOption,' : ''}${searchableRelations(n.fields).length > 0 ? '\n  FormSelectSearch,' : ''}${cascadeRelations(n.fields).length > 0 ? '\n  FormSelectCascade,' : ''}${hasReverse ? '\n  RelatedRow,' : ''}
} from '@tdesignui/ui-kit/contract';
import {
  DEFAULT_${entity.toUpperCase()}_FILTER,
  ${lowerFirst(entity)}QueryFromSearch,
  fetch${entity}s,
  get${entity},
${n.activity ? `  fetch${entity}Activity,\n  patch${entity},\n` : ''}  update${entity},
  type ${entity}Input,
${n.activity ? `  type ${entity}Activity,\n  type ${entity}Patch,\n  ${entity.toUpperCase()}_ACTIVITY_LIMIT,\n` : ''}  ${statusTheme},
  ${enumFields.map((field) => `type ${enumTypeName(n, field)}`).join(',\n  ')},
${relations.length > 0 || factRelations.length > 0 ? `${relationImports}\n` : ''}${hasReverse ? `${related.domainImports}\n` : ''}  type ${entity}Item,
} from '@tdesignui/demo-domain';
${authImportLine}import { useRoute, useRouter } from 'vue-router';

${detailSectionMap(n)}// 详情按路由参数取一条：配了后端走 GET /${n.fileBase}/:id，没配就从样例里找
const route = useRoute();
const router = useRouter();
// 详情页的标题与按钮文案也走字典，切语言时跟着换
const { t } = useI18n();
${detailEnumTextBlock(n)}const item = ref<${entity}Item | null>(null);
const status = ref<'loading' | 'ready' | 'missing' | 'error'>('loading');
const error = ref('');
// 上下条要用的相邻记录（编号 + 名字）：详情页没有列表 store，取一次放这儿
const siblings = ref<readonly { id: string; label: string }[]>([]);

// 页头：状态胶囊 + 元信息（编号 · 更新时间）。数据还没回来就不传，别先闪一个空胶囊
const heroBadge = computed(() =>
  item.value
    ? { label: ${n.statusField}Text(item.value.${n.statusField}), theme: ${statusTheme}(item.value.${n.statusField}) }
    : undefined,
);
const heroMeta = computed(() =>
  item.value
    ? [
        { label: t('${n.fileBase}.ui.id'), value: item.value.id },
        { label: t('${n.fileBase}.ui.updatedAtFull'), value: item.value.updatedAt },
      ]
    : [],
);
${factStateBlock}${
    n.detailFacts.length > 0
      ? `// 页头关键事实：${n.detailFacts.map((item) => (item.when ? `${item.key}（有条件）` : item.key)).join(' / ')} 这些决定「要不要现在处理」的数字，从字段区提到标题下面
const heroFacts = computed<HeroFact[]>(() =>
  item.value
    ? [
${detailFactEntries(
  n,
  'item.value',
  n.fields.some((field) => field.access?.read) ? 'auth.value' : '',
  factRelations.length > 0 ? (key) => factViaExpr(key, true, factRelMultiple(key)) : undefined,
)
  .map((row) => detailFactItem(row, '        '))
  .join('\n')}
      ]
    : [],
);
`
      : ''
  }

async function load() {
  status.value = 'loading';
  error.value = '';
  try {
    item.value = await get${entity}(String(route.params.id ?? ''));
    status.value = item.value ? 'ready' : 'missing';
  } catch (err) {
    error.value = err instanceof Error ? err.message : t(${q(`${n.fileBase}.ui.loadFailed`)});
    status.value = 'error';
  }
  // 相邻记录和主体并行取：拿到就用，拿不到只是少一条上下条，详情照常看
  if (item.value) void loadSiblings();
}

/*
 * 上下条的顺序：跟着「进来前那一屏」的筛选与排序走 —— 列表按状态筛过、按截止日期排过，
 * 这里就按同一套编号；一律用默认筛选的话，从「处理中」那屏点进来，点「下一条」会跳到别屏的单子。
 * 没带 from（直接敲地址、站内链接）就退回默认筛选。失败就整块不出现，详情照常看。
 */
async function loadSiblings() {
  const from = typeof route.query.from === 'string' ? route.query.from : '';
  try {
    const page = await fetch${entity}s(${lowerFirst(entity)}QueryFromSearch(from));
    siblings.value = page.rows.map((row) => ({
      id: row.id,
      label: String(row.${n.nameField} ?? ''),
    }));
  } catch {
    siblings.value = [];
  }
}

/*
 * 上一条 / 下一条：href 带着列表传来的 from，
 * 这样从筛过的列表点进来，看完几条再「返回列表」还是原来那一屏。
 */
const neighbors = computed(() => {
  const data = item.value;
  if (!data) return undefined;
  const index = siblings.value.findIndex((row) => row.id === data.id);
  if (index < 0) return undefined;
  const from = typeof route.query.from === 'string' ? route.query.from : '';
  const hrefOf = (id: string) =>
    \`/${n.fileBase}/\${id}\${from ? \`?from=\${encodeURIComponent(from)}\` : ''}\`;
  const pick = (offset: number) => {
    const row = siblings.value[index + offset];
    return row ? { label: row.label, href: hrefOf(row.id), hint: row.id } : undefined;
  };
  return {
    prev: pick(-1),
    next: pick(1),
    position: t(${q(`${n.fileBase}.ui.positionIn`)}, {
      index: index + 1,
      total: siblings.value.length,
    }),
    // 到头那一侧留个方向词，只画灰箭头会被读成破折号
    labels: {
      prev: t(${q(`${n.fileBase}.ui.prevItem`)}),
      next: t(${q(`${n.fileBase}.ui.nextItem`)}),
    },
  };
});

// 同一路由只换 :id（上下条、站内链接）时组件不会重新挂载，盯一下参数再取一次
watch(
  () => String(route.params.id ?? ''),
  () => void load(),
);

${
  hasReverse
    ? `// 反向区跟着主体走：主体先在、这一块后到，取的过程中不挡住详情本身
onMounted(async () => {
  await load();
${relatedRefresh}
});
`
    : 'onMounted(load);\n'
}${relationBlock}${related.script}${relationSearchBlock}${relationCascadeBlock}${authHook}${factLoadBlock}${
    gatedReads.length > 0
      ? `// 权限变了（多半是刚点「刷新权限」）：重新取这一条，新字段才会出现在回包里
// 旧的 item 里没有这个键，光把列放开只会显示空白
watch(
  () => auth.value.user?.permissions.join('|') ?? '',
  () => void load(),
);
`
      : ''
  }${activityScript}const fields = computed<DetailField[]>(() => {
  const data = item.value;
  if (!data) return [];
  return [
${detailFieldEntries(
  n,
  'data',
  n.fields.some((field) => field.access?.read) ? 'auth.value' : '',
  factRelations.length > 0 ? (key) => factViaExpr(key, true, factRelMultiple(key)) : undefined,
)
  .map((row) => detailFieldLiteral(row))
  .join('\n')}
  ];
});

/*
 * 手写层扩展点：追加字段排在生成字段之后，只读展示。
 */
const props = defineProps<{ extraFields?: DetailField[] }>();
const allFields = computed(() => [...fields.value, ...(props.extraFields ?? [])]);

${n.fields.some((field) => field.section) ? detailSectionBlock(n, { source: 'allFields.value', computed: true }) : ''}// 从筛选后的列表点进来时带着 ?from=<列表地址>，返回就原样回去；手改的怪值回落到列表首页
function back() {
  void router.push(safeBackTarget(route.query.from, '/${n.fileBase}'));
}

// 关联字段给的是站内路径（如 /customers/C-1001），照原样推过去
function follow(href: string) {
  void router.push(href);
}

/*
 * 编辑：与列表页共用同一个弹层（生成的 ${entity}FormDialog），字段和校验都没有第二份。
 * 保存成功就重新拉这一条，页面上看到的是服务端回来的值，不是本地草稿。
 */
const dialogVisible = ref(false);
const saving = ref(false);
const saveError = ref('');
// 服务端 422 的字段级错误：详情页没有列表 store，自己留一份给弹层
const saveFieldErrors = ref<Record<string, string>>({});
// 撞过 409 的那份草稿：弹层刷新成服务端的值之后，覆盖保存仍然用这一份
const pendingInput = ref<${entity}Input | null>(null);
// 弹层回填用的是「打开那一刻」的这条记录：409 之后详情会刷新，但草稿不能被冲掉
const editBase = ref<${entity}Item | null>(null);
const FORCE_ACTION = computed(() => ({
  label: t(${q(`${n.fileBase}.ui.forceSave`)}),
  note: t(${q(`${n.fileBase}.ui.forceSaveNote`)}),
}));
const forceAction = computed(() => (pendingInput.value ? FORCE_ACTION.value : undefined));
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
    const page = await fetch${entity}s({
      ...DEFAULT_${entity.toUpperCase()}_FILTER,
      page: 1,
      pageSize: 200,
    });
    dialogNames.value = page.rows
      .filter((row) => row.id !== current?.id)
      .map((row) => row.${n.nameField});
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

async function save(input: ${entity}Input, force = false) {
  const current = item.value;
  if (!current || saving.value) return;
  saving.value = true;
  saveError.value = '';
  saveFieldErrors.value = {};
  try {
    // force 时不要版本号：这是人已经看过冲突、明确要覆盖对方的改动
    const updated = await update${entity}(
      current.id,
      input,
      force ? undefined : current.updatedAt,
      force,
    );
    if (!updated) {
      saveError.value = t(${q(`${n.fileBase}.ui.saveFailed`)});
      return;
    }
    // 详情页改完也要回一句：弹层关上就什么都没说，人不敢确定已经落库
    pushToast(
      t(${q(`${n.fileBase}.ui.saved`)}, { name: String(input.${n.nameField} ?? '') }),
    );
    closeDialog();
    await load();
${relatedRefresh ? `${relatedRefresh}\n` : ''}  } catch (err) {
    // 409：打开这一条之后别人先改了——不拿草稿盖别人，但草稿留着，让人自己决定要不要覆盖
    if (isHttpError(err) && err.status === 409 && !force) {
      pendingInput.value = input;
      saveError.value = t(${q(`${n.fileBase}.ui.conflictHint`)});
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
          : t(${q(`${n.fileBase}.ui.saveFailed`)});
  } finally {
    saving.value = false;
  }
}

// 「仍然保存我的」：用的是撞冲突时的草稿，不是刷新后弹层里看到的那份
function saveAnyway(input: ${entity}Input) {
  void save(pendingInput.value ?? input, true);
}
</script>

<template>
  <DetailPage
    :title="t('${n.fileBase}.detailTitle')"
    :subtitle="t('${n.fileBase}.detailSubtitle')"
    :badge="heroBadge"
    :meta="heroMeta"${n.detailFacts.length > 0 ? '\n    :facts="heroFacts"' : ''}
    :back-label="t('${n.fileBase}.backLabel')"
    :action-label="t('${n.fileBase}.editLabel')"
    :fields="allFields"${n.fields.some((field) => field.section) ? '\n    :sections="detailSections"' : ''}
    :neighbors="neighbors"
    :status="status"
    :error="error"
    @back="back"
    @action="openEdit"
    @follow="follow"
  />
${activityTemplate}${related.template}
  <${entity}FormDialog
    :visible="dialogVisible"
    :item="editBase"
    :names="dialogNames"${relationDialogProps}
    :submitting="saving"
    :error="saveError"
    :field-errors="saveFieldErrors"
    :secondary="forceAction"
    :hint="t(${q(`${n.fileBase}.ui.reloadHint`)})"
    @submit="save"
    @secondary="saveAnyway"
    @cancel="closeDialog"
  />

  <!-- 详情页保存成功也回一句，和列表页同一个队列 -->
  <Toasts />
</template>
`;
}

/** 弹层里的字段声明：草稿、错误、关联候选项三项由调用方给表达式，两端共用同一份映射规则 */
function dialogFieldLiterals(
  n,
  { draft, shown, relationOptions, relationCascades, relationSearches, authExpr },
) {
  const keyT = (suffix) => `t(${q(`${n.fileBase}.${suffix}`)})`;
  return n.fields
    .map((field) => {
      // 字段级写权限：有权限才给改，没权限控件禁用、值原样带回（后端仍会拦）
      const accessLine = field.access?.write
        ? `\n    readonly: !allows(${authExpr}, ${q(field.access.write)}),`
        : '';
      const labelLine = `    label: ${keyT(`field.${field.key}`)},`;
      if (field.type === 'relation') {
        // 声明了 search 的关联字段：把页面给的搜索函数透进去，组件按关键字去问
        const searchLine = field.search ? `\n    search: ${relationSearches}.${field.key},` : '';
        // 多选：组件把值当逗号分隔的编号串拆开，一次能挂多个
        const multipleLine = field.multiple ? '\n    multiple: true,' : '';
        // 级联：候选优先用按主字段重算出来的那份，还没算完才退回页面给的初始候选
        const optionsLine = field.dependsOn
          ? `\n    options: ${relationCascades}.${field.key} ?? ${relationOptions}.${field.key} ?? [],`
          : `\n    options: ${relationOptions}.${field.key} ?? [],`;
        // 没写文案的关联字段用通用两句，字段名当 {label} 填进去
        const placeholderLine = field.placeholder
          ? keyT(`form.${field.key}.placeholder`)
          : `t(${q(`${n.fileBase}.ui.relationPick`)}, { label: ${keyT(`field.${field.key}`)} })`;
        const hintLine = field.hint
          ? keyT(`form.${field.key}.hint`)
          : `t(${q(`${n.fileBase}.ui.relationHint`)}, { label: ${keyT(`field.${field.key}`)} })`;
        return `  {
    key: ${q(field.key)},
    type: 'select',
${labelLine}
    value: ${draft}.${field.key},${optionsLine}${searchLine}${multipleLine}
    placeholder: ${placeholderLine},
    hint: ${hintLine},${accessLine}
    error: ${shown}.${field.key},
  },`;
      }
      if (field.type === 'attachment') {
        // 附件：值是一段 JSON 串，控件自己解析/序列化；上传动作从这里注入 ——
        // 组件不认识接口，走哪个路径、上限多少都是 spec 说了算
        const hintLine = field.hint ? keyT(`form.${field.key}.hint`) : `''`;
        const acceptLine = field.accept ? `\n    accept: ${q(field.accept)},` : '';
        const countLine = field.maxCount ? `\n    maxCount: ${field.maxCount},` : '';
        const sizeLine = field.maxSize ? `\n    maxSize: ${field.maxSize},` : '';
        return `  {
    key: ${q(field.key)},
    type: 'attachment',
${labelLine}
    value: ${draft}.${field.key},${acceptLine}${countLine}${sizeLine}
    upload: (file) =>
      uploadFile(file, { path: ${q(field.uploadPath ?? '/upload')}${field.accept ? `, accept: ${q(field.accept)}` : ''}${field.maxSize ? `, maxSize: ${field.maxSize}` : ''} }),
    hint: ${hintLine},${accessLine}
    error: ${shown}.${field.key},
  },`;
      }
      if (field.type !== 'enum') {
        const inputType = field.type === 'text' ? '' : `    inputType: ${q(field.type)},`;
        const placeholderLine = field.placeholder ? keyT(`form.${field.key}.placeholder`) : `''`;
        const hintLine = field.hint ? keyT(`form.${field.key}.hint`) : `''`;
        return `  {
    key: ${q(field.key)},
    type: 'input',
${inputType}
${labelLine}
    value: ${draft}.${field.key},
    placeholder: ${placeholderLine},
    hint: ${hintLine},${accessLine}
    error: ${shown}.${field.key},
  },`;
      }
      return `  {
    key: ${q(field.key)},
    type: 'tags',
${labelLine}
    options: ${enumConstName(n, field)}.map((option) => option.value),
    value: ${draft}.${field.key},
    text: (value) => t(\`${n.fileBase}.enum.${field.key}.\${value}\`),${accessLine}
    error: ${shown}.${field.key},
  },`;
    })
    .join('\n');
}

/** 弹层里有没有分段：spec 里至少一个字段写了 section 才算 */
function hasFormSections(n) {
  return n.fields.some((field) => field.section);
}

/** 段标题表：字段键 → 标题（spec 里写了 section 才有）；没写的字段不出现在这张表里 */
function formSectionMap(n) {
  const lines = n.fields
    .filter((field) => field.section)
    .map((field) => `  ${field.key}: ${q(field.section)},`);
  return lines.length > 0
    ? `/** 分段：spec 里每个字段声明的 section；没列在这里的字段落在无标题的那一段 */\nconst FORM_SECTION: Readonly<Record<string, string>> = {\n${lines.join('\n')}\n};\n`
    : '';
}

/**
 * 分段派生：按字段在表单里的顺序走，相邻同段的收进一组（顺序即首次出现顺序）。
 * 两端只有外层容器不同：Vue 用 computed，React 用立即执行——循环体共用这几行。
 */
function formSectionBlock(n, { source, computed }) {
  const loop = `  // 顺序＝字段第一次出现的顺序；没写 section 的落在无标题那一段
  const groups: { title: string; fields: FormField[] }[] = [];
  for (const field of ${source}) {
    const title = FORM_SECTION[field.key] ?? '';
    const found = groups.find((group) => group.title === title);
    if (found) found.fields.push(field);
    else groups.push({ title, fields: [field] });
  }
  // 段标题也走字典：spec 里的段名是键的一部分，切语言时同一段整块换掉。
  // 段标题跟段里第一个字段同名时（如「处理备注」段下的「处理备注」字段），标题只是把同一句话说两遍，省掉
  return groups.map((group) => {
    const title = group.title === '' ? '' : t(\`${n.fileBase}.section.\${group.title}\`);
    const redundant = title !== '' && title === group.fields[0]?.label;
    return { title: redundant ? '' : title, fields: group.fields };
  });`;
  return computed
    ? `\n// 分段：给 FormSection 的 sections，标题与顺序都由 spec 定
const formSections = computed(() => {
${loop}
});
`
    : `\n// 分段：给 FormSection 的 sections，标题与顺序都由 spec 定
const formSections = (() => {
${loop}
})();
`;
}

/** 跨实体规则：弹层要先取回关联记录上那几列，才能判「客户是不是战略客户」这类条件 */
function ruleRelationTable(n) {
  return (n.ruleRelations ?? [])
    .map(
      (item) =>
        `  { key: ${q(item.key)}, multiple: ${Boolean(item.multiple)}, get: ${item.getFn}, fields: [${item.fields
          .map((field) => q(field))
          .join(', ')}] },`,
    )
    .join('\n');
}

/** 弹层要多引的领域导出：取一条的函数 + 关联字段的类型 */
function ruleRelationImports(n) {
  const list = n.ruleRelations ?? [];
  if (list.length === 0) return '';
  return `${[...new Set(list.map((item) => item.getFn))].map((name) => `${name},`).join('\n  ')}
  type ${n.entity}RelatedFacts,`;
}

function vueRuleFactsBlock(n) {
  const { entity } = n;
  if (!n.ruleRelations?.length) return '';
  return `
// 跨实体规则：条件要看关联记录上的那几列。选中记录变了就取回来（按 id 缓存，不重复请求）；
// 取不到（没读权限 / 接口挂了）这条规则本地不判——服务端仍会拦，422 会回填到字段上。
const RULE_RELATIONS = [
${ruleRelationTable(n)}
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

async function resolveRuleFacts(value: ${entity}Draft): Promise<${entity}RelatedFacts> {
  const facts: ${entity}RelatedFacts = {};
  for (const relation of RULE_RELATIONS) {
    const raw = String(value[relation.key] ?? '').trim();
    if (raw === '') continue;
    // 单选就是那一份；多选是逗号分隔的编号串，逐个取回来拼成「编号 → 那几列」
    const ids = relation.multiple
      ? raw.split(',').map((id) => id.trim()).filter((id) => id !== '')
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
  errors.value = validate${entity}Draft(draft.value, props.names, facts${n.fields.some((field) => field.access?.read) ? ', invisible.value' : ''}, t);
}
`;
}

function reactRuleFactsBlock(n) {
  const { entity } = n;
  if (!n.ruleRelations?.length) return '';
  return `
  // 跨实体规则：条件要看关联记录上的那几列。选中记录变了就取回来（按 id 缓存，不重复请求）；
  // 取不到（没读权限 / 接口挂了）这条规则本地不判——服务端仍会拦，422 会回填到字段上。
  const RULE_RELATIONS = [
${ruleRelationTable(n)}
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

  const resolveRuleFacts = async (value: ${entity}Draft): Promise<${entity}RelatedFacts> => {
    const facts: ${entity}RelatedFacts = {};
    for (const relation of RULE_RELATIONS) {
      const raw = String(value[relation.key] ?? '').trim();
      if (raw === '') continue;
      // 单选就是那一份；多选是逗号分隔的编号串，逐个取回来拼成「编号 → 那几列」
      const ids = relation.multiple
        ? raw.split(',').map((id) => id.trim()).filter((id) => id !== '')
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
  const revalidate = async (next: ${entity}Draft) => {
    const mine = ++ruleFactsSeq.current;
    const facts = await resolveRuleFacts(next);
    if (mine !== ruleFactsSeq.current) return;
    setErrors(validate${entity}Draft(next, names, facts${n.fields.some((field) => field.access?.read) ? ', invisible' : ''}, t));
  };
`;
}

function vueFormDialogSource(n) {
  const { entity } = n;
  const enumFields = n.groups.enumFields;
  // 有跨实体规则时弹层要先取关联记录，校验也变成异步（取回来再判）
  const ruleImports = ruleRelationImports(n);
  const hasRuleFacts = (n.ruleRelations ?? []).length > 0;
  // 只有真声明了字段级写权限才引权限工具与登录态，否则生成物里就是一堆没用到的 import
  const gated = n.fields.filter((field) => field.access?.write);
  // 读权限门后的字段：弹层里连控件都不该出现——值根本没拿到，必填还会把保存卡死
  const readGated = n.fields.filter((field) => field.access?.read);
  const needsAuth = gated.length > 0 || readGated.length > 0;
  // 附件字段的上传动作从这里注入：接口地址与上限由 spec 定，控件只管调用
  const hasAttachment = n.groups.attachmentFields.length > 0;
  const sharedImports = [
    ...(needsAuth ? ['allows'] : []),
    ...(hasAttachment ? ['uploadFile'] : []),
  ].sort();
  const authImport =
    sharedImports.length > 0
      ? `import { ${sharedImports.join(', ')} } from '@tdesignui/shared';
${needsAuth ? `import { useAuth } from '../../useAuth';\n` : ''}`
      : '';
  const authHook = needsAuth ? `const auth = useAuth();\n` : '';
  // 调 validate / toInput 时多带的一个参数：哪些字段这个账号看不见
  const hiddenArg = readGated.length > 0 ? ', invisible.value' : '';
  // 没有关联字段也要给 relationOptions 留位：页面统一传，弹层不用分支
  const relationProp = `    /** 关联字段候选项：由页面按读权限加载后传进来，弹层不自己发请求 */
    relationOptions?: Record<string, readonly FormSelectOption[]>;
`;
  // 声明了 search 的关联字段才会多一个 prop：弹层不自己发请求，搜索函数也由页面给
  const searchProp =
    searchableRelations(n.fields).length > 0
      ? `    /** 关联字段的远程搜索：页面按读权限给，没给就退回静态下拉 */
    relationSearches?: Record<string, FormSelectSearch>;
`
      : '';
  const searchDefault =
    searchableRelations(n.fields).length > 0 ? '    relationSearches: () => ({}),\n' : '';
  const searchType = searchableRelations(n.fields).length > 0 ? ', FormSelectSearch' : '';
  // 级联：弹层拿「页面按权限给的 load」自己重算候选，并在主字段变了之后清掉失效的选中项
  const cascaded = cascadeRelations(n.fields);
  const cascadeProp =
    cascaded.length > 0
      ? `    /** 级联候选：页面按读权限给，弹层按依赖字段的值重算 */
    relationCascades?: Record<string, FormSelectCascade>;
`
      : '';
  const cascadeDefault = cascaded.length > 0 ? '    relationCascades: () => ({}),\n' : '';
  const cascadeType = cascaded.length > 0 ? ', FormSelectCascade' : '';
  const dependsOnKeys = [...new Set(cascaded.map((field) => field.dependsOn.field))];
  const cascadeTable = cascaded
    .map((field) => `  { key: ${q(field.key)}, multiple: ${Boolean(field.multiple)} },`)
    .join('\n');
  const cascadeBlock =
    cascaded.length > 0
      ? `
// 级联候选：主字段变了就重新问一遍；之前选中、但已经不在候选里的编号要清掉，
// 否则会把「这家客户已经不适用」的旧值原样存回去
const cascadeOptions = ref<Record<string, readonly FormSelectOption[]>>({});
const CASCADED_FIELDS = [
${cascadeTable}
] as const;
let cascadeSeq = 0;
watch(
  () => [${dependsOnKeys.map((key) => `draft.value.${key}`).join(', ')}] as const,
  async () => {
    const mine = ++cascadeSeq;
    for (const item of CASCADED_FIELDS) {
      const cascade = props.relationCascades[item.key];
      if (!cascade) continue;
      const parent = String(draft.value[cascade.dependsOn as keyof ${entity}Draft] ?? '');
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
`
      : '';
  return `<script lang="ts" setup>
import { Dialog } from 'tdesign-vue-next';
import { FormSection } from '@tdesignui/ui-kit/vue';
import type { FormField, FormSecondaryAction, FormSelectOption${searchType}${cascadeType} } from '@tdesignui/ui-kit/contract';
import {
  ${enumFields.map((field) => enumConstName(n, field)).join(',\n  ')},
  createEmpty${entity}Draft,
${readGated.length > 0 ? `  invisible${entity}Fields,\n` : ''}  is${entity}DraftValid,
  to${entity}Draft,
  to${entity}Input,
  validate${entity}Draft,${ruleImports ? `\n  ${ruleImports}` : ''}
  type ${entity}Draft,
  type ${entity}DraftErrors,
  type ${entity}Input,
  type ${entity}Item,
} from '@tdesignui/demo-domain';
${authImport}import { useI18n } from '../../i18n';
${formSectionMap(n)}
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
  datePlaceholder: t('${n.fileBase}.ui.datePlaceholder'),
  selectPlaceholder: t('${n.fileBase}.ui.selectPlaceholder'),
}));
${authHook}
const props = withDefaults(
  defineProps<{
    visible: boolean;
    /** 传了就按编辑回填，不传 / null 是新建 */
    item?: ${entity}Item | null;
    /** 重名检查已占用的名称：编辑时调用方要排除自己 */
    names?: readonly string[];
${relationProp}${searchProp}${cascadeProp}    submitting?: boolean;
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
${searchDefault}${cascadeDefault}    submitting: false,
    error: '',
    hint: '',
    fieldErrors: () => ({}),
    secondary: undefined,
  },
);

const emit = defineEmits<{
  submit: [input: ${entity}Input];
  cancel: [];
  secondary: [input: ${entity}Input];
}>();

const draft = ref<${entity}Draft>(createEmpty${entity}Draft());
const errors = ref<${entity}DraftErrors>({});
// 服务端说「这个字段不合格」的那几条：改哪个字段就把哪个撤掉，不用等下一次保存
const dismissedServerErrors = ref<Set<string>>(new Set());
const serverErrors = computed<Record<string, string>>(() =>
  Object.fromEntries(
    Object.entries(props.fieldErrors ?? {}).filter(([key]) => !dismissedServerErrors.value.has(key)),
  ),
);
// 没点过保存之前不标红：一打开就满屏错误很吓人
const attempted = ref(false);
const shown = computed(() => (attempted.value ? { ...serverErrors.value, ...errors.value } : {}));
${
  readGated.length > 0
    ? `// 看不见的字段（缺读权限）：值根本没拿到，表单里连空输入框都不该有——必填还会把保存卡死
const invisible = computed(() => invisible${entity}Fields((permission) => allows(auth.value, permission)));
`
    : ''
}
// 每次打开（或换成另一条）都重建草稿：上一次输了一半的内容不该带到别的记录上
watch(
  () => [props.visible, props.item] as const,
  () => {
    if (!props.visible) return;
    draft.value = props.item ? to${entity}Draft(props.item) : createEmpty${entity}Draft();
    errors.value = {};
    dismissedServerErrors.value = new Set();
    attempted.value = false;
  },
  { immediate: true },
);
${cascadeBlock}${vueRuleFactsBlock(n)}
const headerText = computed(() =>
  props.item
    ? t(${q(`${n.fileBase}.ui.editTitle`)}, { id: props.item.id })
    : t(${q(`${n.fileBase}.ui.create`)}),
);

const formFields = computed<FormField[]>(() =>
  ([
${dialogFieldLiterals(n, {
  draft: 'draft.value',
  shown: 'shown.value',
  relationOptions: 'props.relationOptions',
  relationCascades: 'cascadeOptions.value',
  relationSearches: 'props.relationSearches',
  authExpr: 'auth.value',
})}
  ] as FormField[])${readGated.length > 0 ? `.filter((field) => !invisible.value.includes(field.key as keyof ${entity}Draft))` : ''},
);
${hasFormSections(n) ? formSectionBlock(n, { source: 'formFields.value', computed: true }) : ''}

function onFieldChange(key: string, value: string) {
  draft.value = { ...draft.value, [key]: value } as ${entity}Draft;
  // 这个字段改了，服务端上一条针对它的意见就作废
  if (!dismissedServerErrors.value.has(key)) {
    dismissedServerErrors.value = new Set([...dismissedServerErrors.value, key]);
  }
  if (attempted.value)
    ${hasRuleFacts ? 'void revalidate();' : `errors.value = validate${entity}Draft(draft.value, props.names${hiddenArg}, t);`}
}

${hasRuleFacts ? 'async function submit() {' : 'function submit() {'}
  attempted.value = true;
  // 新一次保存从头算：上次失败后改过的字段，这次服务端再说什么就照单全收
  dismissedServerErrors.value = new Set();
  ${
    hasRuleFacts
      ? `const facts = await resolveRuleFacts(draft.value);
  errors.value = validate${entity}Draft(draft.value, props.names, facts${hiddenArg}, t);`
      : `errors.value = validate${entity}Draft(draft.value, props.names${hiddenArg}, t);`
  }
  if (!is${entity}DraftValid(errors.value)) return;
  emit('submit', to${entity}Input(draft.value${hiddenArg}));
}

// 备用动作与保存走同一套校验：草稿不合法就别往服务端送
${hasRuleFacts ? 'async function submitSecondary() {' : 'function submitSecondary() {'}
  attempted.value = true;
  dismissedServerErrors.value = new Set();
  ${
    hasRuleFacts
      ? `const facts = await resolveRuleFacts(draft.value);
  errors.value = validate${entity}Draft(draft.value, props.names, facts${hiddenArg}, t);`
      : `errors.value = validate${entity}Draft(draft.value, props.names${hiddenArg}, t);`
  }
  if (!is${entity}DraftValid(errors.value)) return;
  emit('secondary', to${entity}Input(draft.value${hiddenArg}));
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
      :fields="formFields"${hasFormSections(n) ? '\n      :sections="formSections"' : ''}
      :columns="2"
      :error="props.error"
      :submitting="props.submitting"
      :hint="props.hint"
      :secondary="props.secondary"
      :texts="formTexts"
      :submit-label="t('${n.fileBase}.ui.save')"
      :cancel-label="t('${n.fileBase}.ui.cancel')"
      @change="onFieldChange"
      @submit="submit"
      @secondary="submitSecondary"
      @cancel="emit('cancel')"
    />
  </Dialog>
</template>
`;
}

function reactFormDialogSource(n) {
  const { entity } = n;
  const relations = n.groups.relationFields;
  const enumFields = n.groups.enumFields;
  // 有跨实体规则时弹层要先取关联记录，校验也变成异步（取回来再判）
  const ruleImports = ruleRelationImports(n);
  const hasRuleFacts = (n.ruleRelations ?? []).length > 0;
  // 没有关联字段就别解构 relationOptions：用不到的变量 lint 会报
  const relationDestructure = relations.length > 0 ? '  relationOptions = {},\n' : '';
  // 只有真声明了字段级写权限才引权限工具与登录态
  const gated = n.fields.filter((field) => field.access?.write);
  // 读权限门后的字段：弹层里连控件都不该出现——值根本没拿到，必填还会把保存卡死
  const readGated = n.fields.filter((field) => field.access?.read);
  const needsAuth = gated.length > 0 || readGated.length > 0;
  // 附件字段的上传动作从这里注入：接口地址与上限由 spec 定，控件只管调用
  const hasAttachment = n.groups.attachmentFields.length > 0;
  const sharedImports = [
    ...(needsAuth ? ['allows'] : []),
    ...(hasAttachment ? ['uploadFile'] : []),
  ].sort();
  const authImport =
    sharedImports.length > 0
      ? `import { ${sharedImports.join(', ')} } from '@tdesignui/shared';
${needsAuth ? `import { useAuth } from '../../useAuth';\n` : ''}`
      : '';
  const authHook = needsAuth ? `  const auth = useAuth();\n` : '';
  // 调 validate / toInput 时多带的一个参数：哪些字段这个账号看不见
  const hiddenArg = readGated.length > 0 ? ', invisible' : '';
  // 声明了 search 的关联字段才会多一个 prop：搜索函数由页面给（权限也在那边判）
  const hasSearch = searchableRelations(n.fields).length > 0;
  const searchProp = hasSearch
    ? `  /** 关联字段的远程搜索：页面按读权限给，没给就退回静态下拉 */
  relationSearches?: Record<string, FormSelectSearch>;
`
    : '';
  const searchDestructure = hasSearch ? '  relationSearches = {},\n' : '';
  const searchType = hasSearch ? ', FormSelectSearch' : '';
  // 级联：弹层拿「页面按权限给的 load」自己重算候选，并在主字段变了之后清掉失效的选中项
  const cascaded = cascadeRelations(n.fields);
  const cascadeDestructure = cascaded.length > 0 ? '  relationCascades = {},\n' : '';
  const cascadeProp =
    cascaded.length > 0
      ? `  /** 级联候选：页面按读权限给，弹层按依赖字段的值重算 */
  relationCascades?: Record<string, FormSelectCascade>;
`
      : '';
  const cascadeType = cascaded.length > 0 ? ', FormSelectCascade' : '';
  const dependsOnKeys = [...new Set(cascaded.map((field) => field.dependsOn.field))];
  const cascadeTable = cascaded
    .map((field) => `  { key: ${q(field.key)}, multiple: ${Boolean(field.multiple)} },`)
    .join('\n');
  // 常量放在组件外：放进组件里每次渲染都是新数组，exhaustive-deps 会一直报
  const cascadeTableDecl =
    cascaded.length > 0
      ? `/** 声明了 dependsOn 的字段：主字段变了按这个清单重算候选 */\nconst CASCADED_FIELDS = [\n${cascadeTable}\n] as const;\n\n`
      : '';
  const cascadeBlock =
    cascaded.length > 0
      ? `  // 级联候选：主字段变了就重新问一遍；之前选中、但已经不在候选里的编号要清掉
  const cascadeParent = draft.${dependsOnKeys[0]};
  const cascadeSeq = useRef(0);
  const [cascadeOptions, setCascadeOptions] = useState<
    Record<string, readonly FormSelectOption[]>
  >({});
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

`
      : '';
  // useRef 只给级联的请求序号 / 跨实体规则缓存用；都没用上就别引，不然 lint 报未使用
  const reactImports = [
    'useEffect',
    'useState',
    cascaded.length > 0 || hasRuleFacts ? 'useRef' : '',
  ]
    .filter(Boolean)
    .join(', ');
  return `import { ${reactImports} } from 'react';
import { Dialog } from 'tdesign-react';
import { FormSection } from '@tdesignui/ui-kit/react';
import type { FormField, FormSecondaryAction, FormSelectOption${searchType}${cascadeType} } from '@tdesignui/ui-kit/contract';
import {
  ${enumFields.map((field) => enumConstName(n, field)).join(',\n  ')},
  createEmpty${entity}Draft,
${readGated.length > 0 ? `  invisible${entity}Fields,\n` : ''}  is${entity}DraftValid,
  to${entity}Draft,
  to${entity}Input,
  validate${entity}Draft,${ruleImports ? `\n  ${ruleImports}` : ''}
  type ${entity}Draft,
  type ${entity}DraftErrors,
  type ${entity}Input,
  type ${entity}Item,
} from '@tdesignui/demo-domain';
${authImport}import { useI18n } from '../../i18n';
${cascadeTableDecl}${formSectionMap(n)}export interface ${entity}FormDialogProps {
  visible: boolean;
  /** 传了就按编辑回填，不传 / null 是新建 */
  item?: ${entity}Item | null;
  /** 重名检查已占用的名称：编辑时调用方要排除自己 */
  names?: readonly string[];
  /** 关联字段候选项：由页面按读权限加载后传进来，弹层不自己发请求 */
  relationOptions?: Record<string, readonly FormSelectOption[]>;
${searchProp}${cascadeProp}  submitting?: boolean;
  error?: string;
  hint?: string;
  /** 服务端 422 的字段级错误：标在对应输入框上，改动那个字段就撤掉 */
  fieldErrors?: Record<string, string>;
  /** 备用动作（如 409 后「仍然保存我的」）：页面给不给决定渲不渲染 */
  secondary?: FormSecondaryAction;
  onSubmit: (input: ${entity}Input) => void;
  onCancel: () => void;
  onSecondary?: (input: ${entity}Input) => void;
}

/*
 * 新建 / 编辑共用这一个弹层：列表页与详情页各挂一次。
 * 字段、校验、文案只有这一份；页面只负责「什么时候打开、保存成功后干什么」。
 */
export function ${entity}FormDialog({
  visible,
  item = null,
  names = [],
${relationDestructure}${searchDestructure}${cascadeDestructure}  submitting = false,
  error = '',
  hint = '',
  fieldErrors = {},
  secondary,
  onSubmit,
  onCancel,
  onSecondary,
}: ${entity}FormDialogProps) {
  // 弹层内部的文案也走字典：字段名、占位、说明、段标题、枚举标签都在 messages 里
  const { t } = useI18n();
  // 控件自带的空占位也走字典：字段没写 placeholder 时，日期框、下拉框用的是这两句
  const formTexts = {
    datePlaceholder: t('${n.fileBase}.ui.datePlaceholder'),
    selectPlaceholder: t('${n.fileBase}.ui.selectPlaceholder'),
  };
${authHook}  const [draft, setDraft] = useState<${entity}Draft>(createEmpty${entity}Draft);
  const [errors, setErrors] = useState<${entity}DraftErrors>({});
  const [attempted, setAttempted] = useState(false);
  // 服务端 422 的字段级错误：改哪个字段就把哪个从「已撤掉」里划掉
  const [dismissed, setDismissed] = useState<readonly string[]>([]);
  const serverErrors = Object.fromEntries(
    Object.entries(fieldErrors).filter(([key]) => !dismissed.includes(key)),
  );
  // 没点过保存之前不标红：一打开就满屏错误很吓人
  const shown = attempted ? { ...serverErrors, ...errors } : {};
${
  readGated.length > 0
    ? `  // 看不见的字段（缺读权限）：值根本没拿到，表单里连空输入框都不该有——必填还会把保存卡死
  const invisible = invisible${entity}Fields((permission) => allows(auth, permission));
`
    : ''
}

  // 每次打开（或换成另一条）都重建草稿：上一次输了一半的内容不该带到别的记录上
  useEffect(() => {
    if (!visible) return;
    // 打开瞬间对齐到入参：这是「属性 → 表单草稿」的同步，不是渲染派生
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(item ? to${entity}Draft(item) : createEmpty${entity}Draft());
    setErrors({});
    setAttempted(false);
    setDismissed([]);
  }, [visible, item]);
${cascadeBlock}${reactRuleFactsBlock(n)}
  const formFields: FormField[] = (
    [
${dialogFieldLiterals(n, {
  draft: 'draft',
  shown: 'shown',
  relationOptions: 'relationOptions',
  relationCascades: 'cascadeOptions',
  relationSearches: 'relationSearches',
  authExpr: 'auth',
})}
    ] as FormField[]
  )${readGated.length > 0 ? `.filter((field) => !invisible.includes(field.key as keyof ${entity}Draft))` : ''};

${hasFormSections(n) ? formSectionBlock(n, { source: 'formFields', computed: false }) : ''}
  const onFieldChange = (key: string, value: string) => {
    const next = { ...draft, [key]: value } as ${entity}Draft;
    setDraft(next);
    // 这个字段改了，服务端上一条针对它的意见就作废
    setDismissed((prev) => (prev.includes(key) ? prev : [...prev, key]));
    if (attempted)
      ${hasRuleFacts ? 'void revalidate(next);' : `setErrors(validate${entity}Draft(next, names${hiddenArg}, t));`}
  };

  ${hasRuleFacts ? 'const submit = async () => {' : 'const submit = () => {'}
    setAttempted(true);
    // 新一次保存从头算：上次失败后改过的字段，这次服务端再说什么就照单全收
    setDismissed([]);
    ${hasRuleFacts ? 'const facts = await resolveRuleFacts(draft);' : ''}
    const nextErrors = validate${entity}Draft(draft, names${hasRuleFacts ? ', facts' : ''}${hiddenArg}, t);
    setErrors(nextErrors);
    if (!is${entity}DraftValid(nextErrors)) return;
    onSubmit(to${entity}Input(draft${hiddenArg}));
  };

  // 备用动作与保存走同一套校验：草稿不合法就别往服务端送
  ${hasRuleFacts ? 'const submitSecondary = async () => {' : 'const submitSecondary = () => {'}
    setAttempted(true);
    setDismissed([]);
    ${hasRuleFacts ? 'const facts = await resolveRuleFacts(draft);' : ''}
    const nextErrors = validate${entity}Draft(draft, names${hasRuleFacts ? ', facts' : ''}${hiddenArg}, t);
    setErrors(nextErrors);
    if (!is${entity}DraftValid(nextErrors)) return;
    onSecondary?.(to${entity}Input(draft${hiddenArg}));
  };

  if (!visible) return null;

  return (
    <Dialog
      visible
      header={item ? t(${q(`${n.fileBase}.ui.editTitle`)}, { id: item.id }) : t(${q(`${n.fileBase}.ui.create`)})}
      footer={false}
      width="760px"
      onClose={onCancel}
    >
      <FormSection
        fields={formFields}${hasFormSections(n) ? '\n        sections={formSections}' : ''}
        columns={2}
        error={error}
        submitting={submitting}
        hint={hint}
        secondary={secondary}
        texts={formTexts}
        submitLabel={t('${n.fileBase}.ui.save')}
        cancelLabel={t('${n.fileBase}.ui.cancel')}
        onChange={onFieldChange}
        onSubmit={submit}
        onSecondary={submitSecondary}
        onCancel={onCancel}
      />
    </Dialog>
  );
}
`;
}

function reactDetailSource(n) {
  const { entity, entityLabel } = n;
  const relations = n.groups.relationFields;
  const enumFields = n.groups.enumFields;
  const factRelations = n.factRelations ?? [];
  // 这条关联是不是多选：多选要取回好几家、条件按 match 判（单选只有一个）
  const factRelMultiple = (key) => Boolean(factRelations.find((rel) => rel.key === key)?.multiple);
  const statusTheme = `${lowerFirst(entity)}${cap(n.statusField)}Theme`;
  // 反向区：spec 里声明了 reverses 才有那几块，没声明的业务一行都不多
  const related = reactRelatedBlock(n);
  const hasReverse = (n.reverses ?? []).length > 0;
  const gatedReads = n.fields.filter((field) => field.access?.read);
  const authNeeded =
    relations.length > 0 || gatedReads.length > 0 || factRelations.length > 0 || hasReverse;
  const sharedNames = ['isHttpError', 'readFieldErrors', 'safeBackTarget'];
  // 处理记录能导出：详情页要用到 CSV 那三件（转义、写文件、文件名时间戳）
  if (n.activity) sharedNames.push('csvStamp', 'downloadCsv', 'toCsv');
  if (authNeeded) sharedNames.push('allows');
  if (factNeedsDelta(n)) sharedNames.push('dateWithDelta');
  if (factNeedsRatio(n)) sharedNames.push('amountWithRatio');
  // 附件字段的值是一段 JSON 串：详情里得解析成文件行才摆得出来
  if (n.groups.attachmentFields.length > 0) sharedNames.push('parseAttachments');
  sharedNames.sort();
  const authImportLine = `import { ${sharedNames.join(', ')} } from '@tdesignui/shared';\n${
    authNeeded ? "import { useAuth } from '../useAuth';\n" : ''
  }`;
  const authHook =
    relations.length === 0 && (gatedReads.length > 0 || factRelations.length > 0 || hasReverse)
      ? '  const auth = useAuth();\n'
      : '';
  const relationImports = relationImportLines(relations, n.fields, factRelations);
  const relationState = relations
    .map(
      (
        field,
      ) => `  const [${field.key}Options, set${cap(field.key)}Options] = useState<FormSelectOption[]>([]);
${relationLabelLines(field, `${field.key}Options`, '  ', n)}`,
    )
    .join('\n');
  const relationPermission = relations
    .map(
      (field) =>
        `  const canRead${cap(field.key)} = allows(auth, ${field.related.readPermission});`,
    )
    .join('\n');
  const relationLoad = relationGroups(relations)
    .map((group) => {
      const guards = group.fields.map((field) => `canRead${cap(field.key)}`).join(' || ');
      const assigns = group.fields
        .map((field) => `if (canRead${cap(field.key)}) set${cap(field.key)}Options(options);`)
        .join('\n        ');
      return `    if (${guards}) {
      void ${group.related.apiFn}({ ...${group.related.defaultFilter}, page: 1, pageSize: 100 }).then((page) => {
        const options = page.rows.map((row) => ({ value: row.id, label: row.${group.related.nameField} }));
        if (!alive) return;
        ${assigns}
      });
    }`;
    })
    .join('\n');
  const relationBlock =
    relations.length > 0
      ? `
  // 关联字段的名称：与列表页同一套降级策略，没有读权限就显示编号
  const auth = useAuth();
${relationState}
${relationPermission}
  useEffect(() => {
    let alive = true;
${relationLoad}
    return () => {
      alive = false;
    };
  }, [${relations.map((field) => `canRead${cap(field.key)}`).join(', ')}]);

  // 弹层里的下拉：详情页也要给候选项，否则编辑时只有编号、没有可选项
  const relationOptions: Record<string, FormSelectOption[]> = {
${relations.map((field) => `    ${field.key}: ${field.key}Options,`).join('\n')}
  };
`
      : '';
  const relationSearchBlock = reactRelationSearchBlock(n);
  const relationCascadeBlock = reactRelationCascadeBlock(n.fields);
  // 事实要判关联记录（when.via）时：先占位置放取回来的那条记录，再写取它的 effect
  // 多选关联（抄送好几位客户）占的是一个数组：一家一个元素，取不到的就不在数组里
  const factStateBlock =
    factRelations.length > 0
      ? `  // 页头事实里有 when.via：要判的是关联记录上的字段，那条记录得单独取一趟
${factRelations
  .map((rel) =>
    rel.multiple
      ? `  const [${factVarName(rel.key)}, set${cap(factVarName(rel.key))}] = useState<${rel.entity}Item[]>([]);`
      : `  const [${factVarName(rel.key)}, set${cap(factVarName(rel.key))}] = useState<${rel.entity}Item | null>(null);`,
  )
  .join('\n')}
`
      : '';
  const factLoadBlock =
    factRelations.length > 0
      ? `
${factRelations
  .map(
    (rel) => `  const ${factVarName(rel.key)}Key = item?.${rel.key} ?? '';
  const canRead${cap(factVarName(rel.key))} = allows(auth, ${rel.readPermission});`,
  )
  .join('\n')}
  // 取页头事实要判的那几条关联记录。取不到（没读权限 / 已被删）就当条件不成立：
  // 页头说的是「要不要现在处理」，判不准的时候不如不出现。
  // 没有 id / 没权限时什么都不做：条件表达式自己会拿 id 比对，旧记录对不上就是 null
  useEffect(() => {
    let alive = true;
${factRelations
  .map((rel) => {
    const name = factVarName(rel.key);
    const eager = `canRead${cap(name)}`;
    const load = rel.multiple
      ? `      // 多选关联：点到的几家一起取，一家都没成功也只是一只空数组
      void Promise.all(${name}Key.split(',').map((id) => ${rel.getFn}(id).catch(() => null)))
        .then((rows) => {
          if (alive) set${cap(name)}(rows.filter((row): row is ${rel.entity}Item => row !== null));
        })
        .catch(() => {
          if (alive) set${cap(name)}([]);
        });`
      : `      void ${rel.getFn}(${name}Key)
        .then((next) => {
          if (alive) set${cap(name)}(next);
        })
        .catch(() => {
          if (alive) set${cap(name)}(null);
        });`;
    return `    if (${name}Key !== '' && ${eager}) {
${load}
    }`;
  })
  .join('\n')}
    return () => {
      alive = false;
    };
  }, [${factRelations
    .map((rel) => `${factVarName(rel.key)}Key, canRead${cap(factVarName(rel.key))}`)
    .join(', ')}]);
`
      : '';
  // 详情页的编辑弹层也要拿到候选项与搜索：没有关联字段的业务不传，弹层自己会用空对象兜底
  const relationDialogProps =
    relations.length > 0
      ? `\n        relationOptions={relationOptions}${searchableRelations(n.fields).length > 0 ? '\n        relationSearches={relationSearches}' : ''}${cascadeRelations(n.fields).length > 0 ? '\n        relationCascades={relationCascades}' : ''}`
      : '';

  // 处理记录：详情页一条时间线。数据是只读的，取不到就这一块降级，绝不挡住主体
  const activityScript = n.activity
    ? `  /*
   * 处理记录：谁在什么时候把哪个字段从什么改成了什么。
   * 平时只读；每条流水能撤回一条（改回它之前的取值），撤回本身也会变成一条新流水。
   */
  const [activityRows, setActivityRows] = useState<${entity}Activity[]>([]);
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
    void fetch${entity}Activity(id)
      .then((rows) => {
        if (!alive) return;
        // 只留最近几条：这块讲「最近发生了什么」，再往前翻是审计日志的事
        setActivityRows(rows.slice(0, ${entity.toUpperCase()}_ACTIVITY_LIMIT));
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

${activityLabelFns(n, { indent: '  ' })}${activityRevertFns(n, { itemExpr: 'item' })}
  // 撤回：把这条改回它之前的取值。写回本身也是一次改动 —— 服务端会再记一条流水，
  // 所以「撤回过」也看得见，历史里不留一个无声的空洞
  const revertEntry = async (entry: { id: string; field: string; from: string }) => {
    if (!item || revertingId !== '') return;
    setRevertingId(entry.id);
    setActivityError('');
    try {
      // 带上打开这条时的版本号：中途别人又改过，后端 409 拦下来，而不是把我这份盖上去
      await patch${entity}(
        item.id,
        { [entry.field]: activityPatchValue(entry.field, entry.from) } as ${entity}Patch,
        item.updatedAt,
      );
      pushToast(t('${n.fileBase}.ui.reverted', { field: activityFieldLabel(entry.field) }));
      // 重新拉这一条：值回来了，流水里也多出「改回去」那一条
      setReloadToken((token) => token + 1);
    } catch (err) {
      setActivityError(err instanceof Error ? err.message : t('${n.fileBase}.ui.revertFailed'));
    } finally {
      setRevertingId('');
    }
  };

  // 一条流水拼成一句话：字段名与取值都查字典，切语言时跟着重算
  const activityItems = activityRows.map((row) => ({
${activityItemsExpr(n, { indent: '    ' })}
  }));

  /*
   * 按字段筛流水：一条单子被改过十来次之后，「工时到底被谁动过」在时间线里根本捞不出来。
   * 选项只列真的出现过记录的字段 —— 从没被改过的字段摆在筛选项里只是噪音。
   */
  const [activityFieldFilter, setActivityFieldFilter] = useState<string>('all');
  const activityFieldOptions = ['all', ...new Set(activityRows.map((row) => row.field))];
  const activityFieldText = (value: string) =>
    value === 'all' ? t(${q(`${n.fileBase}.ui.activityAllFields`)}) : activityFieldLabel(value);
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
      t(${q(`${n.fileBase}.activity.colAt`)}),
      t(${q(`${n.fileBase}.activity.colActor`)}),
      t(${q(`${n.fileBase}.activity.colField`)}),
      t(${q(`${n.fileBase}.activity.colFrom`)}),
      t(${q(`${n.fileBase}.activity.colTo`)}),
    ];
    const body = activityVisible.map((entry) => [
      entry.raw,
      entry.actor,
      activityFieldLabel(entry.field),
      entry.fromText,
      entry.toText,
    ]);
    downloadCsv(
      \`${n.fileBase}-activity-\${item?.id ?? 'unknown'}-\${csvStamp()}.csv\`,
      toCsv([header, ...body]),
    );
  };

`
    : '';

  // 模板里的那一块：标题 + 条数 + 一行按字段筛，然后一行一条；能撤的那条右侧挂一个「撤回」
  const activityTemplate = n.activity
    ? `      {/* 处理记录：一行一条，最近的在最上；能撤回的那条右侧挂按钮，其余只有一句话 */}
      <section className="tds-activity" aria-labelledby="tds-activity-title">
        <header className="tds-activity-head">
          <h2 id="tds-activity-title" className="tds-activity-title">
            {t('${n.fileBase}.activity.title')}
          </h2>
          {activityStatus === 'ready' ? (
            <span className="tds-activity-count">
              {t('${n.fileBase}.ui.activityCount', { count: activityVisible.length })}
            </span>
          ) : null}
          {/* 导出这一屏：复盘要带走一份，屏幕上只能看 */}
          {activityStatus === 'ready' && activityVisible.length > 0 ? (
            <button type="button" className="tds-activity-export" onClick={exportActivity}>
              {t('${n.fileBase}.ui.activityExport')}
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
          <p className="tds-activity-note">{t('${n.fileBase}.ui.loading')}</p>
        ) : activityStatus === 'error' ? (
          <p className="tds-activity-note">{t('${n.fileBase}.ui.activityFailed')}</p>
        ) : activityVisible.length === 0 ? (
          <p className="tds-activity-note">
            {activityFieldFilter === 'all'
              ? t('${n.fileBase}.ui.activityEmpty')
              : t('${n.fileBase}.ui.activityFilterEmpty')}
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
                    title={t('${n.fileBase}.ui.revertHint')}
                    disabled={revertingId === entry.id}
                    onClick={() => void revertEntry(entry)}
                  >
                    {revertingId === entry.id
                      ? t('${n.fileBase}.ui.reverting')
                      : t('${n.fileBase}.ui.revert')}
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
`
    : '';

  return `import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DetailPage,${n.activity ? ' TagPicker,' : ''}${hasReverse ? ' RelatedList,' : ''} Toasts, pushToast } from '@tdesignui/ui-kit/react';
import { ${entity}FormDialog } from '../components/gen/${entity}FormDialog';
import { useI18n } from '../i18n';
import type {
  DetailField,${relations.length > 0 ? '\n  FormSelectOption,' : ''}${searchableRelations(n.fields).length > 0 ? '\n  FormSelectSearch,' : ''}${cascadeRelations(n.fields).length > 0 ? '\n  FormSelectCascade,' : ''}${hasReverse ? '\n  RelatedRow,' : ''}
  DetailStatus,
  HeroBadge,
  HeroFact,
  HeroMeta,
} from '@tdesignui/ui-kit/contract';
import {
  DEFAULT_${entity.toUpperCase()}_FILTER,
  ${lowerFirst(entity)}QueryFromSearch,
  fetch${entity}s,
  get${entity},
${n.activity ? `  fetch${entity}Activity,\n  patch${entity},\n` : ''}  update${entity},
  type ${entity}Input,
${n.activity ? `  type ${entity}Activity,\n  type ${entity}Patch,\n  ${entity.toUpperCase()}_ACTIVITY_LIMIT,\n` : ''}  ${statusTheme},
  ${enumFields.map((field) => `type ${enumTypeName(n, field)}`).join(',\n  ')},
${relations.length > 0 || factRelations.length > 0 ? `${relationImports}\n` : ''}${hasReverse ? `${related.domainImports}\n` : ''}  type ${entity}Item,
} from '@tdesignui/demo-domain';
${authImportLine}${detailSectionMap(n)}/** ${entityLabel}详情：字段只读展示，编辑走与列表页同一个弹层；数据来自 get${entity}（后端或样例），404 落到「不存在」 */
export interface ${n.entity}DetailPageProps {
  /** 手写层扩展点：追加到生成字段之后，只读展示 */
  extraFields?: DetailField[];
}

export default function ${n.entity}DetailPage({
  extraFields = [],
}: ${n.entity}DetailPageProps) {
  // 详情页的标题与按钮文案也走字典，切语言时跟着换
  const { t } = useI18n();
${detailEnumTextBlock(n, '  ')}  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [item, setItem] = useState<${entity}Item | null>(null);
  const [status, setStatus] = useState<DetailStatus>('loading');
  const [error, setError] = useState('');
  // 上下条要用的相邻记录（编号 + 名字）：详情页没有列表 store，取一次放这儿
  const [siblings, setSiblings] = useState<readonly { id: string; label: string }[]>([]);
  // 保存成功后加一，让下面的加载 effect 重新取这一条
  const [reloadToken, setReloadToken] = useState(0);
${relationBlock}${relationSearchBlock}${relationCascadeBlock}${authHook}${related.script}${
    gatedReads.length > 0
      ? `  // 权限变了（多半是刚点「刷新权限」）：重新取这一条，新字段才会出现在回包里
  const permissionSig = auth.user?.permissions.join('|') ?? '';
`
      : ''
  }  useEffect(() => {
    let alive = true;
    void get${entity}(id)
      .then((next) => {
        if (!alive) return;
        setItem(next);
        setStatus(next ? 'ready' : 'missing');
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : t(${q(`${n.fileBase}.ui.loadFailed`)}));
        setStatus('error');
      });
    return () => {
      alive = false;
    };
    // t 是随语言换的 useCallback：放进依赖会在切语言时重取一遍，只为一句错误文案不值当
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, reloadToken${gatedReads.length > 0 ? ', permissionSig' : ''}]);
  /*
   * 相邻记录：与主体并行取，拿到就用；拿不到只是少一条上下条，详情照常看。
   * 顺序跟着「进来前那一屏」的筛选与排序走 —— 列表按状态筛过、按截止日期排过，这里就按同一套编号；
   * 一律用默认筛选的话，从「处理中」那屏点进来点「下一条」会跳到别屏的单子。没带 from 就退回默认筛选。
   */
  // 查询串取成字符串进依赖：直接放 searchParams 每次渲染都是新对象，会一直重取
  const fromSearch = searchParams.get('from') ?? '';
  useEffect(() => {
    let alive = true;
    void fetch${entity}s(${lowerFirst(entity)}QueryFromSearch(fromSearch))
      .then((page) => {
        if (!alive) return;
        setSiblings(
          page.rows.map((row) => ({ id: row.id, label: String(row.${n.nameField} ?? '') })),
        );
      })
      .catch(() => {
        if (alive) setSiblings([]);
      });
    return () => {
      alive = false;
    };
  }, [id, reloadToken, fromSearch]);
${factStateBlock}${factLoadBlock}
  /*
   * 编辑：与列表页共用同一个弹层（生成的 ${entity}FormDialog），字段和校验都没有第二份。
   * 保存成功就重新取这一条，页面上看到的是服务端回来的值，不是本地草稿。
   */
  const [dialogVisible, setDialogVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  // 服务端 422 的字段级错误：详情页没有列表 store，自己留一份给弹层
  const [saveFieldErrors, setSaveFieldErrors] = useState<Record<string, string>>({});
  // 撞过 409 的那份草稿：弹层刷新成服务端的值之后，覆盖保存仍然用这一份
  const [pendingInput, setPendingInput] = useState<${entity}Input | null>(null);
  // 弹层回填用的是「打开那一刻」的这条记录：409 之后详情会刷新，但草稿不能被冲掉
  const [editBase, setEditBase] = useState<${entity}Item | null>(null);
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
    void fetch${entity}s({ ...DEFAULT_${entity.toUpperCase()}_FILTER, page: 1, pageSize: 200 })
      .then((page) => {
        setDialogNames(
          page.rows.filter((row) => row.id !== item?.id).map((row) => row.${n.nameField}),
        );
      })
      // 拉不到名单就不拦重名：宁可放过，也别让人连编辑都打不开
      .catch(() => setDialogNames([]));
  };

  const save = async (input: ${entity}Input, force = false) => {
    const current = item;
    if (!current || saving) return;
    setSaving(true);
    setSaveError('');
    setSaveFieldErrors({});
    try {
      // force 时不要版本号：这是人已经看过冲突、明确要覆盖对方的改动
      const updated = await update${entity}(
        current.id,
        input,
        force ? undefined : current.updatedAt,
        force,
      );
      if (!updated) {
        setSaveError(t(${q(`${n.fileBase}.ui.saveFailed`)}));
        return;
      }
      closeDialog();
      setReloadToken((token) => token + 1);
      // 详情页改完也要回一句：弹层关上就什么都没说，人不敢确定已经落库
      pushToast(
        t(${q(`${n.fileBase}.ui.saved`)}, { name: String(input.${n.nameField} ?? '') }),
      );
    } catch (err) {
      // 409：打开这一条之后别人先改了——不拿草稿盖别人，但草稿留着，让人自己决定要不要覆盖
      if (isHttpError(err) && err.status === 409 && !force) {
        setPendingInput(input);
        setSaveError(t(${q(`${n.fileBase}.ui.conflictHint`)}));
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
            : t(${q(`${n.fileBase}.ui.saveFailed`)}),
      );
    } finally {
      setSaving(false);
    }
  };

  // 「仍然保存我的」：用的是撞冲突时的草稿，不是刷新后弹层里看到的那份
  const saveAnyway = (input: ${entity}Input) => {
    void save(pendingInput ?? input, true);
  };

${activityScript}  const fields: DetailField[] = item
    ? [
${detailFieldEntries(
  n,
  'item',
  gatedReads.length > 0 ? 'auth' : '',
  factRelations.length > 0 ? (key) => factViaExpr(key, false, factRelMultiple(key)) : undefined,
)
  .map((row) => detailFieldLiteral(row, '        '))
  .join('\n')}
      ]
    : [];

  // 手写层扩展：追加字段排在生成字段之后
  const allFields = [...fields, ...extraFields];

${n.fields.some((field) => field.section) ? detailSectionBlock(n, { source: 'allFields', computed: false }) : ''}  // 页头：状态胶囊 + 元信息（编号 · 更新时间）。数据还没回来就不传，别先闪一个空胶囊
  const heroBadge: HeroBadge | undefined = item
    ? { label: ${n.statusField}Text(item.${n.statusField}), theme: ${statusTheme}(item.${n.statusField}) }
    : undefined;
  const heroMeta: HeroMeta[] = item
    ? [
        { label: t('${n.fileBase}.ui.id'), value: item.id },
        { label: t('${n.fileBase}.ui.updatedAtFull'), value: item.updatedAt },
      ]
    : [];
${
  n.detailFacts.length > 0
    ? `  // 页头关键事实：${n.detailFacts.map((item) => (item.when ? `${item.key}（有条件）` : item.key)).join(' / ')} 这些决定「要不要现在处理」的数字，从字段区提到标题下面
  const heroFacts: HeroFact[] = item
    ? [
${detailFactEntries(
  n,
  'item',
  n.fields.some((field) => field.access?.read) ? 'auth' : '',
  factRelations.length > 0 ? (key) => factViaExpr(key, false, factRelMultiple(key)) : undefined,
)
  .map((row) => detailFactItem(row, '        '))
  .join('\n')}
      ]
    : [];
`
    : ''
}

  /*
   * 上一条 / 下一条：href 带着列表传来的 from，
   * 这样从筛过的列表点进来，看完几条再「返回列表」还是原来那一屏。
   */
  const from = searchParams.get('from') ?? '';
  const siblingIndex = item ? siblings.findIndex((row) => row.id === item.id) : -1;
  const neighborHref = (nextId: string) =>
    \`/${n.fileBase}/\${nextId}\${from ? \`?from=\${encodeURIComponent(from)}\` : ''}\`;
  const neighborAt = (offset: number) => {
    const row = siblingIndex < 0 ? undefined : siblings[siblingIndex + offset];
    return row ? { label: row.label, href: neighborHref(row.id), hint: row.id } : undefined;
  };
  const neighbors =
    item && siblingIndex >= 0
      ? {
          prev: neighborAt(-1),
          next: neighborAt(1),
          position: t(${q(`${n.fileBase}.ui.positionIn`)}, {
            index: siblingIndex + 1,
            total: siblings.length,
          }),
          // 到头那一侧留个方向词，只画灰箭头会被读成破折号
          labels: {
            prev: t(${q(`${n.fileBase}.ui.prevItem`)}),
            next: t(${q(`${n.fileBase}.ui.nextItem`)}),
          },
        }
      : undefined;

  return (
    <>
      <DetailPage
        title={t('${n.fileBase}.detailTitle')}
        subtitle={t('${n.fileBase}.detailSubtitle')}
        badge={heroBadge}
        meta={heroMeta}${n.detailFacts.length > 0 ? '\n        facts={heroFacts}' : ''}
        backLabel={t('${n.fileBase}.backLabel')}
        actionLabel={t('${n.fileBase}.editLabel')}
        fields={allFields}${n.fields.some((field) => field.section) ? '\n        sections={detailSections}' : ''}
        neighbors={neighbors}
        status={status}
        error={error}
        onBack={() => navigate(safeBackTarget(searchParams.get('from'), '/${n.fileBase}'))}
        onAction={openEdit}
        onFollow={(href) => navigate(href)}
      />
${activityTemplate}${related.template}
      <${entity}FormDialog
        visible={dialogVisible}
        item={editBase}
        names={dialogNames}${relationDialogProps}
        submitting={saving}
        error={saveError}
        fieldErrors={saveFieldErrors}
        secondary={pendingInput ? { label: t(${q(`${n.fileBase}.ui.forceSave`)}), note: t(${q(`${n.fileBase}.ui.forceSaveNote`)}) } : undefined}
        hint={t(${q(`${n.fileBase}.ui.reloadHint`)})}
        onSubmit={save}
        onSecondary={saveAnyway}
        onCancel={closeDialog}
      />

      {/* 详情页保存成功也回一句，和列表页同一个队列 */}
      <Toasts />
    </>
  );
}
`;
}

async function patchByMarker(file, marker, snippet, once = null) {
  const text = await readFile(file, 'utf8');
  // 生成物会被 prettier 重新折行，字面量比对会失效；调用方可以给一段折行也命中得住的「已存在判据」
  if (text.includes(once ?? snippet.trim())) return false;
  const lines = text.split('\n');
  const index = lines.findIndex((line) => line.includes(marker));
  if (index === -1) throw new Error(`找不到注入标记「${marker}」：${path.relative(rootDir, file)}`);
  lines.splice(index + 1, 0, snippet);
  await writeFile(file, lines.join('\n'), 'utf8');
  return true;
}

async function writeFormatted(file, source) {
  // prettier 3 的 format 不会自动读配置，要显式解析一次，否则生成物与仓库风格不一致
  const config = (await resolveConfig(file)) ?? {};
  const formatted = await format(source, { ...config, filepath: file });
  await writeFile(file, formatted, 'utf8');
}

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

/*
 * 生成物分层：gen:feature 只写 *.gen.*（只读，重跑时整体替换），
 * 手写层（<key>.ts / <key>-api.ts / <key>-store.ts / 页面同名文件）只在缺失时创建，
 * 之后永远不覆盖——改规则、改视图都在手写层做，生成器重跑不会动它们。
 */
function extensionSources(n, stack) {
  const list = [
    {
      file: path.join(domainDir, `${n.fileBase}.ts`),
      source: `/*
 * 手写层：gen:feature 只写 ${n.fileBase}.gen.ts，这个文件永远不会被覆盖。
 * 覆盖一条规则：import * as gen from './${n.fileBase}.gen'; 再导出同名实现（本地导出优先于 export *）。
 * 加新字段处理、改默认筛选、补业务校验，都写在这里。
 */
export * from './${n.fileBase}.gen';
`,
    },
    {
      file: path.join(domainDir, `${n.fileBase}-api.ts`),
      source: `// 手写层：生成器只写 ${n.fileBase}-api.gen.ts；要改请求形状或加接口写在这里。
export * from './${n.fileBase}-api.gen';
`,
    },
    {
      file: path.join(domainDir, `${n.fileBase}-store.ts`),
      source: `// 手写层：生成器只写 ${n.fileBase}-store.gen.ts；要换单例装配（接另一个后端、改初始查询）写在这里。
export * from './${n.fileBase}-store.gen';
`,
    },
  ];
  if (stack !== 'react') {
    list.push(
      {
        file: path.join(rootDir, 'apps/vue/src/pages', `${n.pageComponent}.vue`),
        source: `<script setup lang="ts">
// 手写层：生成器只写 ${n.pageComponent}.gen.vue，这个文件永远不会被覆盖。
// 要加标题区、额外按钮、埋点，就在这里包一层；要彻底改版式，直接替换实现。
// 生成页留了扩展 props：extraColumns / extraActions（详情页是 extraFields），不改生成物也能加列、加操作。
import ${n.pageComponent}Gen from './${n.pageComponent}.gen.vue';
</script>

<template>
  <${n.pageComponent}Gen />
</template>
`,
      },
      {
        file: path.join(rootDir, 'apps/vue/src/pages', `${n.entity}DetailPage.vue`),
        source: `<script setup lang="ts">
// 手写层：生成器只写 ${n.entity}DetailPage.gen.vue；详情页要加操作区就包在这里。
import ${n.entity}DetailPageGen from './${n.entity}DetailPage.gen.vue';
</script>

<template>
  <${n.entity}DetailPageGen />
</template>
`,
      },
    );
  }
  if (stack !== 'vue') {
    list.push(
      {
        file: path.join(rootDir, 'apps/react/src/pages', `${n.pageComponent}.tsx`),
        source: `// 手写层：生成器只写 ${n.pageComponent}.gen.tsx，这个文件永远不会被覆盖。
// 要加标题区、额外按钮、埋点，就在这里包一层；要彻底改版式，直接替换实现。
export { default } from './${n.pageComponent}.gen';
`,
      },
      {
        file: path.join(rootDir, 'apps/react/src/pages', `${n.entity}DetailPage.tsx`),
        source: `// 手写层：生成器只写 ${n.entity}DetailPage.gen.tsx；详情页要加操作区就包在这里。
export { default } from './${n.entity}DetailPage.gen';
`,
      },
    );
  }
  return list;
}

/* ---------------------------------- main ---------------------------------- */

async function main() {
  const { specPath, flags } = parseArgs(process.argv.slice(2));
  const stack = flags.stack ?? 'both';
  if (!['both', 'vue', 'react'].includes(stack))
    throw new Error(`--stack 只能是 both / vue / react`);
  const spec = await loadSpec(specPath);
  await resolveRelations(spec);
  // 反向区要读别的业务的 spec：先解析再 normalize，页面模板才有得用
  spec.reverses = await resolveReverses(spec);
  const n = normalize(spec);

  const genTargets = [];
  genTargets.push({ file: path.join(domainDir, `${n.fileBase}.gen.ts`), source: domainSource(n) });
  genTargets.push({
    file: path.join(domainDir, `${n.fileBase}-api.gen.ts`),
    source: apiSource(n),
  });
  genTargets.push({
    file: path.join(domainDir, `${n.fileBase}-store.gen.ts`),
    source: storeSource(n),
  });
  genTargets.push({
    file: path.join(domainDir, `${n.fileBase}.gen.test.ts`),
    source: domainTestSource(n),
  });
  genTargets.push({
    file: path.join(domainDir, `${n.fileBase}.messages.gen.ts`),
    source: messagesSource(n),
  });
  if (stack !== 'react') {
    genTargets.push({
      file: path.join(rootDir, 'apps/vue/src/pages', `${n.pageComponent}.gen.vue`),
      source: vuePageSource(n),
    });
    genTargets.push({
      file: path.join(rootDir, 'apps/vue/src/pages', `${n.entity}DetailPage.gen.vue`),
      source: vueDetailSource(n),
    });
    genTargets.push({
      file: path.join(rootDir, 'apps/vue/src/components/gen', `${n.entity}FormDialog.vue`),
      source: vueFormDialogSource(n),
    });
  }
  if (stack !== 'vue') {
    genTargets.push({
      file: path.join(rootDir, 'apps/react/src/pages', `${n.pageComponent}.gen.tsx`),
      source: reactPageSource(n),
    });
    genTargets.push({
      file: path.join(rootDir, 'apps/react/src/pages', `${n.entity}DetailPage.gen.tsx`),
      source: reactDetailSource(n),
    });
    genTargets.push({
      file: path.join(rootDir, 'apps/react/src/components/gen', `${n.entity}FormDialog.tsx`),
      source: reactFormDialogSource(n),
    });
  }

  for (const target of genTargets) {
    if (await exists(target.file)) {
      throw new Error(`已存在，拒绝覆盖：${path.relative(rootDir, target.file)}（删掉后重跑）`);
    }
  }

  for (const target of genTargets) {
    await mkdir(path.dirname(target.file), { recursive: true });
    await writeFormatted(target.file, target.source);
    console.log(`✓ ${path.relative(rootDir, target.file)}`);
  }

  for (const target of extensionSources(n, stack)) {
    if (await exists(target.file)) {
      console.log(`· 保留手写层 ${path.relative(rootDir, target.file)}`);
      continue;
    }
    await mkdir(path.dirname(target.file), { recursive: true });
    await writeFormatted(target.file, target.source);
    console.log(`✚ 新建手写层 ${path.relative(rootDir, target.file)}`);
  }

  const patches = [
    {
      file: path.join(domainDir, 'index.ts'),
      marker: 'gen:feature exports',
      snippet: `export * from './${n.fileBase}';\nexport * from './${n.fileBase}-api';\nexport * from './${n.fileBase}-store';`,
    },
    {
      // 文案表单独一行：不并进上面那段，老仓库（已注册过三行）也能补上而不重复
      file: path.join(domainDir, 'index.ts'),
      marker: `export * from './${n.fileBase}';`,
      snippet: `export * from './${n.fileBase}.messages.gen';`,
      once: `'./${n.fileBase}.messages.gen'`,
    },
    {
      file: path.join(domainDir, 'routes.ts'),
      marker: 'gen:feature routes',
      snippet: `  { key: '${n.fileBase}', path: '/${n.fileBase}', title: '${n.title}', navLabel: '${n.navLabel}' },`,
    },
  ];
  if (stack !== 'react') {
    patches.push(
      {
        file: path.join(rootDir, 'apps/vue/src/router.ts'),
        marker: 'gen:feature imports',
        snippet: `import ${n.pageComponent} from './pages/${n.pageComponent}.vue';`,
      },
      {
        file: path.join(rootDir, 'apps/vue/src/router.ts'),
        marker: 'gen:feature detail imports',
        snippet: `import ${n.entity}DetailPage from './pages/${n.entity}DetailPage.vue';`,
      },
      {
        file: path.join(rootDir, 'apps/vue/src/router.ts'),
        marker: 'gen:feature pages',
        snippet: `  ${n.fileBase}: ${n.pageComponent},`,
      },
      {
        file: path.join(rootDir, 'apps/vue/src/router.ts'),
        marker: 'gen:feature detail routes',
        snippet: `    { path: '/${n.fileBase}/:id', name: '${n.fileBase}-detail', component: ${n.entity}DetailPage, meta: { title: '${n.entityLabel}详情' } },`,
        once: `name: '${n.fileBase}-detail'`,
      },
    );
  }
  if (stack !== 'vue') {
    patches.push(
      {
        file: path.join(rootDir, 'apps/react/src/App.tsx'),
        marker: 'gen:feature imports',
        snippet: `import ${n.pageComponent} from './pages/${n.pageComponent}';`,
      },
      {
        file: path.join(rootDir, 'apps/react/src/App.tsx'),
        marker: 'gen:feature detail imports',
        snippet: `import ${n.entity}DetailPage from './pages/${n.entity}DetailPage';`,
      },
      {
        file: path.join(rootDir, 'apps/react/src/App.tsx'),
        marker: 'gen:feature pages',
        snippet: `  ${n.fileBase}: ${n.pageComponent},`,
      },
      {
        file: path.join(rootDir, 'apps/react/src/App.tsx'),
        marker: 'gen:feature detail routes',
        snippet: `        <Route path="/${n.fileBase}/:id" element={<${n.entity}DetailPage />} />`,
      },
    );
  }

  for (const patch of patches) {
    const changed = await patchByMarker(
      patch.file,
      patch.marker,
      patch.snippet,
      patch.once ?? null,
    );
    console.log(`${changed ? '✓ 注册' : '· 已注册'} ${path.relative(rootDir, patch.file)}`);
  }

  console.log(`
下一步：
  npm run typecheck && npm test && npm run lint && npm run build:all

新业务的文案表还差一步手工登记（生成器不碰手写层）：
  在 apps/vue/src/i18n.ts 与 apps/react/src/i18n.ts 里
    import { ${n.fileBase}Messages } from '@tdesignui/demo-domain';
    registerMessages(${n.fileBase}Messages);`);
}

main().catch((error) => {
  console.error(`\n✗ ${error.message}`);
  process.exit(1);
});
