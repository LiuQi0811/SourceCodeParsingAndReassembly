import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { isHttpError, signIn } from '@tdesignui/shared';
import { FormSection, type FormField } from '@tdesignui/ui-kit/react';
import { authStore } from '../api';
import { useI18n } from '../i18n';
import { useAuth } from '../useAuth';

/**
 * 登录页只做两件事：收账号密码、把会话写进 authStore。
 * 未登录重定向与「已登录别回登录页」都由 RequireAuth / 路由守卫处理。
 */
export default function LoginPage(): ReactNode {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const snapshot = useAuth();
  const { t } = useI18n();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // 存的是「当前语言下的这句话」：切了语言之后已经显示出来的旧错误不会跟着换，
  // 下一次校验 / 提交会用新语言重写它
  const [error, setError] = useState('');

  const fields: FormField[] = [
    {
      key: 'username',
      type: 'input',
      label: t('login.username'),
      value: username,
      placeholder: 'admin',
      hint: t('login.demoHint'),
    },
    {
      key: 'password',
      type: 'input',
      label: t('login.password'),
      value: password,
      placeholder: t('login.passwordPlaceholder'),
      inputType: 'password',
    },
  ];

  function onChange(key: string, value: string) {
    if (key === 'username') setUsername(value);
    if (key === 'password') setPassword(value);
    setError('');
  }

  async function submit() {
    if (submitting) return;
    if (!username.trim() || !password.trim()) {
      setError(t('login.missing'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await signIn(authStore, { username: username.trim(), password });
      const redirect = params.get('redirect');
      navigate(redirect || '/', { replace: true });
    } catch (cause) {
      setError(
        isHttpError(cause) && cause.status === 401
          ? t('login.rejected')
          : cause instanceof Error
            ? cause.message
            : String(cause),
      );
    } finally {
      setSubmitting(false);
    }
  }

  // 回车即提交：登录表单只有一个按钮，没必要逼用户去点
  function onSubmit(event?: FormEvent) {
    event?.preventDefault();
    void submit();
  }

  return (
    // 两栏：左边说清「这是什么」，右边只收凭证。单栏居中会让整页像没做完
    <div className="tds-login">
      <div className="tds-login-shell">
        <aside className="tds-login-brand">
          <div className="tds-login-brand-head">
            <span className="tds-login-brand-dot" aria-hidden="true" />
            <span className="tds-login-brand-name">TDesign UI</span>
          </div>
          <p className="tds-login-brand-text">{t('login.subtitle')}</p>
          <p className="tds-login-brand-foot">Vue 3 · React 19</p>
        </aside>

        <div className="tds-login-card">
          <h1 className="tds-login-title">{t('login.title')}</h1>
          {snapshot.reason ? <p className="tds-login-notice">{snapshot.reason}</p> : null}
          <form onSubmit={onSubmit}>
            <FormSection
              fields={fields}
              submitLabel={t('login.submit')}
              cancelLabel=""
              hint={t('login.hint')}
              error={error}
              submitting={submitting}
              onChange={onChange}
              onSubmit={onSubmit}
            />
          </form>
        </div>
      </div>
    </div>
  );
}
