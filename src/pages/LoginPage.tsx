import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { sha3_256 } from 'js-sha3';
import { ArrowUpRight, Lock, User, Moon, Sun, ExternalLink } from 'lucide-react';
import { api, setAuthToken } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { AsciiSharkCanvas, SpectralRibbonCanvas, GlitchSweepOverlay } from '@/components/CanvasEffects';
import { ToastHost } from '@/components/ToastHost';

export const LoginPage: React.FC = () => {
  const { theme, toggleTheme, glitchPulse, setAuth, pushToast } = useAppStore();
  const navigate = useNavigate();
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [autoLogin, setAutoLogin] = useState(true);
  const [bgKind, setBgKind] = useState<'shark' | 'spectral'>('shark');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const savedAccount = localStorage.getItem('saved_account');
    const savedPassword = localStorage.getItem('saved_password');
    if (!savedAccount || !savedPassword) return;
    (async () => {
      try {
        const res = await api.login(savedAccount, savedPassword, true);
        if (res.auth_token) {
          setAuthToken(res.auth_token);
          const profile = await api.getProfile();
          setAuth(true, profile.account || savedAccount);
          navigate('/dashboard', { replace: true });
        } else {
          localStorage.removeItem('saved_account');
          localStorage.removeItem('saved_password');
        }
      } catch {
        localStorage.removeItem('saved_account');
        localStorage.removeItem('saved_password');
      }
    })();
  }, [navigate, setAuth]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account.trim() || !password) {
      pushToast('请输入用户名及密码', 'error');
      return;
    }
    setLoading(true);
    try {
      const hashed = sha3_256(password);
      const res = await api.login(account.trim(), hashed, true);
      if (res.error || !res.auth_token) {
        pushToast('用户名或密码错误', 'error');
        return;
      }
      setAuthToken(res.auth_token);
      if (autoLogin) {
        localStorage.setItem('saved_account', account.trim());
        localStorage.setItem('saved_password', hashed);
      } else {
        localStorage.removeItem('saved_account');
        localStorage.removeItem('saved_password');
      }
      const profile = await api.getProfile();
      setAuth(true, profile.account || account.trim());
      pushToast('登录成功', 'success');
      navigate('/dashboard', { replace: true });
    } catch (err: any) {
      pushToast(err.message || '登录失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={`relative min-h-screen w-full flex flex-col justify-between overflow-hidden ${
        bgKind === 'shark' ? 'm-microgrid' : ''
      }`}
      style={{ background: 'var(--bg)' }}
    >
      {bgKind === 'shark' ? (
        <AsciiSharkCanvas theme={theme} className="absolute inset-0 w-full h-full" />
      ) : (
        <SpectralRibbonCanvas
          theme={theme}
          strength={0.95}
          erodeEdge="right"
          className="absolute inset-0 w-full h-full"
        />
      )}

      {/* Top Minimal Controls */}
      <div className="relative z-10 px-6 py-4 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <img
            src="/eridanus-logo.png"
            alt="Eridanus"
            className="w-8 h-8 rounded-xl object-contain p-0.5 border"
            style={{ borderColor: 'var(--border)', background: 'var(--tile)' }}
          />
          <span className="font-semibold">Eridanus</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="m-card p-1 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setBgKind('shark')}
              className={`${bgKind === 'shark' ? 'm-btn' : 'm-btn-ghost border-0'} px-2.5 py-1`}
            >
              ASCII 游鲨
            </button>
            <button
              type="button"
              onClick={() => setBgKind('spectral')}
              className={`${bgKind === 'spectral' ? 'm-btn' : 'm-btn-ghost border-0'} px-2.5 py-1`}
            >
              光谱流光
            </button>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="m-card w-8 h-8 flex items-center justify-center cursor-pointer"
            aria-label="切换明暗"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Centered Login Card with Soft Radial Veil */}
      <div className="relative z-10 my-auto px-4 py-8 flex justify-center">
        <div
          className="w-full max-w-md p-6 rounded-3xl"
          style={{
            background: 'radial-gradient(ellipse at center, var(--veil) 42%, transparent 82%)',
          }}
        >
          <div className="m-card p-6 sm:p-7 space-y-5" style={{ backdropFilter: 'blur(14px)' }}>
            <div className="space-y-1">
              <h1 className="text-xl font-semibold tracking-tight">登录 Eridanus</h1>
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                默认初始用户名密码均为 eridanus
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
              <div className="relative">
                <User
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--muted)' }}
                />
                <input
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                  placeholder="用户名"
                  autoComplete="username"
                  className="w-full m-input pl-10 pr-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="relative">
                <Lock
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--muted)' }}
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="密码"
                  autoComplete="current-password"
                  className="w-full m-input pl-10 pr-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="flex items-center justify-between text-xs pt-0.5">
                <label className="flex items-center gap-2 cursor-pointer" style={{ color: 'var(--muted)' }}>
                  <input
                    type="checkbox"
                    checked={autoLogin}
                    onChange={(e) => setAutoLogin(e.target.checked)}
                    className="rounded"
                  />
                  <span>自动登录</span>
                </label>
                <a
                  href="https://eridanus-doc.vercel.app"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 hover:underline"
                  style={{ color: 'var(--muted)' }}
                >
                  <span>官方文档</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full m-btn py-2.5 text-sm font-medium flex items-center justify-center gap-1.5"
              >
                <span>{loading ? '正在验证…' : '进入控制台'}</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>

      <div
        className="relative z-10 px-6 py-3 flex items-center justify-between text-[11px] m-mono"
        style={{ color: 'var(--muted)' }}
      >
        <span>Eridanus WebUI Next</span>
        <span>:5007</span>
      </div>

      <GlitchSweepOverlay pulse={glitchPulse} theme={theme} />
      <ToastHost />
    </div>
  );
};
