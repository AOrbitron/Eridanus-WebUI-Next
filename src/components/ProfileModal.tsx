import React, { useState } from 'react';
import { X } from 'lucide-react';
import { api, setAuthToken } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { useNavigate } from 'react-router-dom';

export const ProfileModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { account, pushToast, setAuth } = useAppStore();
  const navigate = useNavigate();
  const [nextAccount, setNextAccount] = useState(account || 'eridanus');
  const [nextPassword, setNextPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nextAccount.trim()) {
      pushToast('账号不能为空', 'error');
      return;
    }
    if (nextPassword && nextPassword !== confirmPassword) {
      pushToast('两次输入的密码不一致', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await api.updateProfile(nextAccount.trim(), nextPassword);
      if (res.error) {
        pushToast(res.error, 'error');
      } else {
        pushToast(res.message || '账户信息已更新，请重新登录', 'success');
        setAuthToken('');
        localStorage.removeItem('saved_account');
        localStorage.removeItem('saved_password');
        setAuth(false, '');
        onClose();
        navigate('/login');
      }
    } catch (err: any) {
      pushToast(err.message || '修改失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md m-card p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">修改登录凭据</h3>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3 text-xs">
          <div className="space-y-1">
            <label className="block" style={{ color: 'var(--muted)' }}>
              新用户名
            </label>
            <input
              value={nextAccount}
              onChange={(e) => setNextAccount(e.target.value)}
              className="w-full m-input px-3 py-2 text-sm"
              required
            />
          </div>
          <div className="space-y-1">
            <label className="block" style={{ color: 'var(--muted)' }}>
              新密码（留空则保持原密码）
            </label>
            <input
              type="password"
              value={nextPassword}
              onChange={(e) => setNextPassword(e.target.value)}
              placeholder="输入新密码"
              className="w-full m-input px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="block" style={{ color: 'var(--muted)' }}>
              确认新密码
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="再次输入新密码"
              className="w-full m-input px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="m-btn-ghost px-4 py-1.5">
              取消
            </button>
            <button type="submit" disabled={saving} className="m-btn px-4 py-1.5 font-medium">
              {saving ? '保存中…' : '保存并重新登录'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
