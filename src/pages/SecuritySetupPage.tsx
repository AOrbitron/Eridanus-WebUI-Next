import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, Lock, User, LogOut, ArrowRight, Sun, Moon } from 'lucide-react';
import { api, setAuthToken } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { GlobalAmbientBackdrop, GlitchSweepOverlay } from '@/components/CanvasEffects';
import { ToastHost } from '@/components/ToastHost';

export const SecuritySetupPage: React.FC = () => {
  const { account, theme, toggleTheme, backdrop, glitchPulse, setAuth, pushToast } = useAppStore();
  const navigate = useNavigate();

  const [nextAccount, setNextAccount] = useState(account && account !== 'eridanus' ? account : '');
  const [nextPassword, setNextPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (account && account !== 'eridanus' && !nextAccount) {
      setNextAccount(account);
    }
  }, [account]);

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setAuthToken('');
    localStorage.removeItem('saved_account');
    localStorage.removeItem('saved_password');
    setAuth(false, '', false);
    navigate('/login', { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedAccount = nextAccount.trim();
    if (!trimmedAccount) {
      pushToast('请输入新的管理员用户名', 'error');
      return;
    }
    if (!nextPassword || nextPassword.length < 6) {
      pushToast('新密码长度至少为 6 位', 'error');
      return;
    }
    if (nextPassword === 'eridanus') {
      pushToast('新密码不能继续使用默认密码 eridanus', 'error');
      return;
    }
    if (nextPassword !== confirmPassword) {
      pushToast('两次输入的新密码不一致', 'error');
      return;
    }

    setSaving(true);
    try {
      const res = await api.updateProfile(trimmedAccount, nextPassword);
      if (res.error) {
        pushToast(res.error, 'error');
      } else {
        pushToast('管理员凭据已更新，请使用新账号密码重新登录', 'success');
        setAuthToken('');
        localStorage.removeItem('saved_account');
        localStorage.removeItem('saved_password');
        setAuth(false, '', false);
        navigate('/login', { replace: true });
      }
    } catch (err: any) {
      pushToast(err.message || '修改失败，请重试', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full flex flex-col justify-between overflow-hidden">
      <GlobalAmbientBackdrop backdrop={backdrop} theme={theme} />
      {/* Top Bar */}
      <div className="relative z-10 px-6 py-4 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2.5">
          <img
            src="/eridanus-logo.png"
            alt="Eridanus"
            className="w-8 h-8 rounded-xl object-contain p-0.5 border"
            style={{ borderColor: 'var(--border)', background: 'var(--tile)' }}
          />
          <span className="font-bold text-sm">Eridanus 安全引导</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="m-card w-8 h-8 flex items-center justify-center cursor-pointer"
            title={theme === 'dark' ? '切至浅色' : '切至深色'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="m-card px-3 py-1.5 inline-flex items-center gap-1.5 cursor-pointer"
            style={{ color: 'var(--muted)' }}
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>退出登录</span>
          </button>
        </div>
      </div>

      {/* Center Forced Security Card */}
      <div className="relative z-10 my-auto px-4 py-8 flex justify-center">
        <div className="w-full max-w-lg m-card p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-3.5">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
              style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}
            >
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-bold tracking-tight">请先修改默认登录凭据</h1>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                新版 WebUI 开放了 WebQQ 实时收发、数据库可视化读写、配置修改等高权限能力。检测到当前仍使用初始默认密码（<code className="m-mono">eridanus</code>），为防止端口暴露造成账号接管，必须修改凭据后方可进入控制台。
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-sm">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium" style={{ color: 'var(--muted)' }}>
                新管理员用户名（建议勿继续使用 eridanus）
              </label>
              <div className="relative">
                <User
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--muted)' }}
                />
                <input
                  required
                  value={nextAccount}
                  onChange={(e) => setNextAccount(e.target.value)}
                  placeholder="输入新的管理员用户名"
                  autoComplete="username"
                  className="w-full m-input pl-10 pr-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium" style={{ color: 'var(--muted)' }}>
                新密码（至少 6 位，禁止设为 eridanus）
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--muted)' }}
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={nextPassword}
                  onChange={(e) => setNextPassword(e.target.value)}
                  placeholder="输入高强度新密码"
                  autoComplete="new-password"
                  className="w-full m-input pl-10 pr-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium" style={{ color: 'var(--muted)' }}>
                确认新密码
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--muted)' }}
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="再次输入新密码"
                  autoComplete="new-password"
                  className="w-full m-input pl-10 pr-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full m-btn py-2.5 text-sm font-semibold flex items-center justify-center gap-1.5 mt-2"
            >
              <span>{saving ? '正在保存…' : '保存新凭据并重新登录'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>

      <div
        className="relative z-10 px-6 py-3 text-center text-[11px] m-mono"
        style={{ color: 'var(--muted)' }}
      >
        凭据将采用 SHA3-256 哈希写入本地 user_info.yaml · WebQQ 接口将在修改完成后自动解锁
      </div>

      <GlitchSweepOverlay pulse={glitchPulse} theme={theme} />
      <ToastHost />
    </div>
  );
};
