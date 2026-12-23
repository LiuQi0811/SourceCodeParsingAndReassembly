import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { isHttpError, signIn } from '@tdesignui/shared';
import { FormSection, type FormField } from '@tdesignui/ui-kit/react';
import { authStore } from '../api';
import { useAuth } from '../useAuth';

/**
 * 登录页只做两件事：收账号密码、把会话写进 authStore。
 * 未登录重定向与「已登录别回登录页」都由 RequireAuth / GuestOnly 处理。
 */
export default function LoginPage(): ReactNode {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const snapshot = useAuth();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const fields: FormField[] = [
    {
      key: 'username',
      type: 'input',
      label: '账号',
      value: username,
      placeholder: '请输入账号',
    },
    {
      key: 'password',
      type: 'input',
      label: '密码',
      value: password,
      placeholder: '请输入密码',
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
      setError('账号和密码都要填');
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
          ? '账号或密码不对'
          : cause instanceof Error
            ? cause.message
            : String(cause),
      );
    } finally {
      setSubmitting(false);
    }
  }

  function onSubmit(event?: FormEvent) {
    event?.preventDefault();
    void submit();
  }

  return (
    // 两栏：左边说清「这是什么」，右边只收凭证
    <div className="tds-login">
      <div className="tds-login-shell">
        <aside className="tds-login-brand">
          <div className="tds-login-brand-head">
            <span className="tds-login-brand-dot" aria-hidden="true" />
            <span className="tds-login-brand-name">__APP_TITLE__</span>
          </div>
          <p className="tds-login-brand-text">登录后才能进入业务页面；会话存在本地，刷新不用重新输密码。</p>
          <p className="tds-login-brand-foot">React 19 · TDesign</p>
        </aside>

        <div className="tds-login-card">
          <h1 className="tds-login-title">登录</h1>
          {snapshot.reason ? <p className="tds-login-notice">{snapshot.reason}</p> : null}
          <form onSubmit={onSubmit}>
            <FormSection
              fields={fields}
              submitLabel="登录"
              cancelLabel=""
              hint="账号密码只发给 /auth/login，token 存 localStorage"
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
