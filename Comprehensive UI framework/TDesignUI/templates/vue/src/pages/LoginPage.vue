<script lang="ts" setup>
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { isHttpError, signIn } from '@tdesignui/shared';
import { FormSection, type FormField } from '@tdesignui/ui-kit/vue';
import { authStore } from '../api';
import { useAuth } from '../useAuth';

// 登录页只做两件事：收账号密码、把会话写进 authStore；登录态与跳转由路由守卫兜底
const router = useRouter();
const route = useRoute();
const snapshot = useAuth();

const username = ref('');
const password = ref('');
const submitting = ref(false);
const error = ref('');

// 被动登出（401 / 过期）的原因放在这里提示，主动进登录页时不显示
const notice = computed(() => snapshot.value.reason);

const fields = computed<FormField[]>(() => [
  {
    key: 'username',
    type: 'input',
    label: '账号',
    value: username.value,
    placeholder: '请输入账号',
  },
  {
    key: 'password',
    type: 'input',
    label: '密码',
    value: password.value,
    placeholder: '请输入密码',
    inputType: 'password',
  },
]);

function onChange(key: string, value: string) {
  if (key === 'username') username.value = value;
  if (key === 'password') password.value = value;
  error.value = '';
}

async function submit() {
  if (submitting.value) return;
  if (!username.value.trim() || !password.value.trim()) {
    error.value = '账号和密码都要填';
    return;
  }
  submitting.value = true;
  error.value = '';
  try {
    await signIn(authStore, { username: username.value.trim(), password: password.value });
    const redirect = route.query.redirect;
    await router.replace(typeof redirect === 'string' && redirect ? redirect : '/');
  } catch (cause) {
    error.value =
      isHttpError(cause) && cause.status === 401
        ? '账号或密码不对'
        : cause instanceof Error
          ? cause.message
          : String(cause);
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <!-- 两栏：左边说清「这是什么」，右边只收凭证。单栏居中会让整页像没做完 -->
  <div class="tds-login">
    <div class="tds-login-shell">
      <aside class="tds-login-brand">
        <div class="tds-login-brand-head">
          <span class="tds-login-brand-dot" aria-hidden="true"></span>
          <span class="tds-login-brand-name">__APP_TITLE__</span>
        </div>
        <p class="tds-login-brand-text">登录后才能进入业务页面；会话存在本地，刷新不用重新输密码。</p>
        <p class="tds-login-brand-foot">Vue 3 · TDesign</p>
      </aside>

      <div class="tds-login-card">
        <h1 class="tds-login-title">登录</h1>
        <p v-if="notice" class="tds-login-notice">{{ notice }}</p>
        <FormSection
          :fields="fields"
          submit-label="登录"
          cancel-label=""
          hint="账号密码只发给 /auth/login，token 存 localStorage"
          :error="error"
          :submitting="submitting"
          @change="onChange"
          @submit="submit"
        />
      </div>
    </div>
  </div>
</template>
