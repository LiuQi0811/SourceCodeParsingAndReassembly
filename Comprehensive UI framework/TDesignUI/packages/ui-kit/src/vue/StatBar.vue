<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue';
import type { StatItem } from '../contract';
import { interpolatedText, nextDisplay } from '../count-up';

// 概览条：一行若干块「小标题 + 大数字」，主题色由标签前那颗小圆点点出来。
// 数字会补间：数据从接口回来时从 0 滚上去，之后筛选变了就从旧值滚到新值。
// 带 statusKey 的格子可以点：点它等于把状态筛选设成这个值，正在生效的那格常亮
const props = defineProps<{
  items: readonly StatItem[];
  activeKey?: string;
  onSelect?: (statusKey: string) => void;
}>();

const DURATION = 260;

/** 每一格当前显示到哪：首帧直接是终值，不在首屏先跳一下再动 */
const shown = ref<string[]>(props.items.map((item) => String(item.value)));
let frame = 0;

function cancel(): void {
  if (frame) {
    cancelAnimationFrame(frame);
    frame = 0;
  }
}

watch(
  () => props.items,
  (next) => {
    cancel();
    // 从「当前显示到哪」接着走，而不是从上一个 prop：中途被打断时不会跳回去
    const from = shown.value.slice();
    // 加载中的「—」不顶掉手里的数字，等真值回来再滚（见 nextDisplay 的注释）
    const target = next.map((item, index) => nextDisplay(from[index] ?? '', item.value));
    // 系统里关掉动效的人直接看结果；前后一样也不必跑一帧
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const unchanged = target.every((text, index) => from[index] === text);
    if (reduced || unchanged || typeof requestAnimationFrame !== 'function') {
      shown.value = target;
      return;
    }
    // 先把这一帧钉在起点上再排下一帧：否则会先露出一次终值再往回跳
    shown.value = target.map((text, index) => interpolatedText(from[index] ?? 0, text, 0));
    const start = performance.now();
    const tick = () => {
      // 进度用 performance.now() 自己算，不信回调参数：有些环境给的时钟原点不一样
      const progress = Math.min(1, (performance.now() - start) / DURATION);
      shown.value = target.map((text, index) => interpolatedText(from[index] ?? 0, text, progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
      else frame = 0;
    };
    frame = requestAnimationFrame(tick);
  },
  { deep: true },
);

onUnmounted(cancel);

/** 只有带 statusKey 的格子可点；点完记不记得住由调用方决定（它负责写筛选） */
function pick(item: StatItem): void {
  if (!item.statusKey) return;
  props.onSelect?.(item.statusKey);
}
</script>

<template>
  <div class="tds-statbar" :data-has-active="props.activeKey ? 'true' : undefined">
    <div
      v-for="(item, index) in props.items"
      :key="item.key"
      class="tds-stat"
      :data-theme="item.theme ?? 'default'"
      :data-variant="item.variant ?? 'light'"
      :data-clickable="item.statusKey ? 'true' : undefined"
      :data-active="item.statusKey && item.statusKey === props.activeKey ? 'true' : undefined"
      :role="item.statusKey ? 'button' : undefined"
      :tabindex="item.statusKey ? 0 : undefined"
      :aria-pressed="item.statusKey ? item.statusKey === props.activeKey : undefined"
      @click="pick(item)"
      @keydown.enter.prevent="pick(item)"
      @keydown.space.prevent="pick(item)"
    >
      <span class="tds-stat-label">{{ item.label }}</span>
      <!-- 单位前用 &nbsp;：模板里的普通空格会被编译器压缩掉，数字和单位就粘在一起了 -->
      <span class="tds-stat-value"
        >{{ shown[index] ?? item.value
        }}<span v-if="item.unit" class="tds-stat-unit">&nbsp;{{ item.unit }}</span></span
      >
    </div>
  </div>
</template>
