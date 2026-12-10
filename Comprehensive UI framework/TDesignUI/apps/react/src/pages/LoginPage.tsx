import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { isHttpError, signIn } from '@tdesignui/shared';
import { FormSection, PageHero, type FormField } from '@tdesignui/ui-kit/react';
import { authStore } from '../api';
import { useAuth } from '../useAuth';

/**
 * 登录页只做两件事：收账号密码、把会话写进 authStore。
 * 未登录重定向与「已登录别回登录页」都由 RequireAuth / 路由守卫处理。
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
      placeholder: 'admin',
      hint: '演示账号：admin / admin（可写）、editor / editor（可写工单、不能改处理备注）、clerk / clerk（能改客户、看不见授信额度）、viewer / viewer（只读）',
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

  // 回车即提交：登录表单只有一个按钮，没必要逼用户去点
  function onSubmit(event?: FormEvent) {
    event?.preventDefault();
    void submit();
  }

  return (
    <div className="tds-login">
      <PageHero
        title="登录"
        subtitle="登录后才能进入业务页面；会话存在本地，刷新不用重新输密码。"
      />
      <div className="tds-login-card">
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
  );
}
