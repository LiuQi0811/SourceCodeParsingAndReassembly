<script lang="ts" setup>
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { isHttpError, signIn } from '@tdesignui/shared';
import { FormSection, type FormField } from '@tdesignui/ui-kit/vue';
import { authStore } from '../api';
import { useI18n } from '../i18n';
import { useAuth } from '../useAuth';

// 登录页只做两件事：收账号密码、把会话写进 authStore；登录态与跳转由路由守卫兜底
const router = useRouter();
const route = useRoute();
const snapshot = useAuth();
const { t } = useI18n();

const username = ref('');
const password = ref('');
const submitting = ref(false);
// 存的是「当前语言下的这句话」：切了语言之后已经显示出来的旧错误不会跟着换，
// 下一次校验 / 提交会用新语言重写它
const error = ref('');

// 被动登出（401 / 过期）的原因放在这里提示，主动进登录页时不显示
const notice = computed(() => snapshot.value.reason);

const fields = computed<FormField[]>(() => [
  {
    key: 'username',
    type: 'input',
    label: t('login.username'),
    value: username.value,
    placeholder: 'admin',
    hint: t('login.demoHint'),
  },
  {
    key: 'password',
    type: 'input',
    label: t('login.password'),
    value: password.value,
    placeholder: t('login.passwordPlaceholder'),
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
    error.value = t('login.missing');
    return;
  }
  submitting.value = true;
  error.value = '';
  try {
    await signIn(authStore, {
      username: username.value.trim(),
      password: password.value,
    });
    const redirect = route.query.redirect;
    await router.replace(typeof redirect === 'string' && redirect ? redirect : '/');
  } catch (cause) {
    error.value =
      isHttpError(cause) && cause.status === 401
        ? t('login.rejected')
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
          <span class="tds-login-brand-name">TDesign UI</span>
        </div>
        <p class="tds-login-brand-text">{{ t('login.subtitle') }}</p>
        <p class="tds-login-brand-foot">Vue 3 · React 19</p>
      </aside>

      <div class="tds-login-card">
        <h1 class="tds-login-title">{{ t('login.title') }}</h1>
        <p v-if="notice" class="tds-login-notice">{{ notice }}</p>
        <FormSection
          :fields="fields"
          :submit-label="t('login.submit')"
          cancel-label=""
          :hint="t('login.hint')"
          :error="error"
          :submitting="submitting"
          @change="onChange"
          @submit="submit"
        />
      </div>
    </div>
  </div>
</template>
