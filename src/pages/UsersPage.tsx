import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Search, Plus, Pencil, Trash2, Eye, X, Shield } from 'lucide-react';
import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export const UsersPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [users, setUsers] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [searchUid, setSearchUid] = useState('');
  const [sortBy, setSortBy] = useState('ai_token_record');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const [detailUser, setDetailUser] = useState<any>(null);
  const [editUser, setEditUser] = useState<any>(null);
  const [isNew, setIsNew] = useState(false);
  const [batchPerm, setBatchPerm] = useState('1');

  const load = async (p = page) => {
    setLoading(true);
    try {
      const res = await api.getUserList({
        current: p,
        pageSize,
        user_id: searchUid.trim() || undefined,
        sortBy,
        sortOrder,
      });
      setUsers(res.data || []);
      setTotal(res.total || 0);
    } catch (e: any) {
      pushToast(e.message || '加载用户列表失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(page);
  }, [page, sortBy, sortOrder]);

  const toggleSelect = (uid: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    try {
      const res = isNew ? await api.addUser(editUser) : await api.modUser(editUser);
      if (res.error) pushToast(res.error, 'error');
      else {
        pushToast(res.message || '已保存用户信息', 'success');
        setEditUser(null);
        load(page);
      }
    } catch (err: any) {
      pushToast(err.message || '保存失败', 'error');
    }
  };

  const handleBatchDelete = async () => {
    if (!selected.size) return;
    if (!window.confirm(`确定删除选中的 ${selected.size} 位用户档案？`)) return;
    try {
      const res = await api.delUsers(Array.from(selected));
      pushToast(res.message || '已删除', 'success');
      setSelected(new Set());
      load(page);
    } catch (e: any) {
      pushToast(e.message || '删除失败', 'error');
    }
  };

  const handleBatchPerm = async () => {
    if (!selected.size) return;
    try {
      const res = await api.batchModUsers(Array.from(selected), Number(batchPerm));
      pushToast(res.message || '权限已批量更新', 'success');
      setSelected(new Set());
      load(page);
    } catch (e: any) {
      pushToast(e.message || '批量修改失败', 'error');
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-4 text-xs">
      <div className="m-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
            <input
              value={searchUid}
              onChange={(e) => setSearchUid(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setPage(1);
                  load(1);
                }
              }}
              placeholder="按用户 QQ 号检索…"
              className="m-input pl-8 pr-3 py-1.5 m-mono w-48"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setPage(1);
              load(1);
            }}
            className="m-btn-ghost px-3 py-1.5"
          >
            搜索
          </button>
          <select
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [sb, so] = e.target.value.split(':');
              setSortBy(sb);
              setSortOrder(so as 'asc' | 'desc');
            }}
            className="m-input px-2.5 py-1.5"
          >
            <option value="ai_token_record:desc">Token 降序</option>
            <option value="permission:desc">权限降序</option>
            <option value="user_id:asc">用户 ID 升序</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsNew(true);
            setEditUser({
              user_id: '',
              nickname: '',
              card: '',
              sex: '0',
              age: 0,
              city: '',
              permission: 1,
              ai_token_record: 0,
              user_portrait: '',
            });
          }}
          className="m-btn px-3.5 py-1.5 font-medium inline-flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>新建用户</span>
        </button>
      </div>

      {selected.size > 0 && (
        <div className="m-card p-3 flex flex-wrap items-center justify-between gap-2">
          <span>已选择 {selected.size} 位用户</span>
          <div className="flex items-center gap-2">
            <input
              type="number"
              value={batchPerm}
              onChange={(e) => setBatchPerm(e.target.value)}
              className="m-input px-2 py-1 w-16 m-mono text-center"
            />
            <button type="button" onClick={handleBatchPerm} className="m-btn-ghost px-3 py-1 inline-flex items-center gap-1">
              <Shield className="w-3.5 h-3.5" />
              <span>批量设权限</span>
            </button>
            <button
              type="button"
              onClick={handleBatchDelete}
              className="m-btn-ghost px-3 py-1 inline-flex items-center gap-1"
              style={{ color: 'var(--err)' }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>批量删除</span>
            </button>
          </div>
        </div>
      )}

      <div className="m-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b" style={{ borderColor: 'var(--border)' }}>
                <th className="px-3 py-3 w-8">
                  <input
                    type="checkbox"
                    checked={users.length > 0 && selected.size === users.length}
                    onChange={(e) => {
                      if (e.target.checked) setSelected(new Set(users.map((u) => Number(u.user_id))));
                      else setSelected(new Set());
                    }}
                  />
                </th>
                <th className="px-3 py-3 font-semibold">用户 ID</th>
                <th className="px-3 py-3 font-semibold">昵称</th>
                <th className="px-3 py-3 font-semibold">城市</th>
                <th className="px-3 py-3 font-semibold">权限</th>
                <th className="px-3 py-3 font-semibold">Token 统计</th>
                <th className="px-3 py-3 font-semibold text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center" style={{ color: 'var(--muted)' }}>
                    加载中…
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center" style={{ color: 'var(--muted)' }}>
                    暂无用户记录
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const uid = Number(u.user_id);
                  return (
                    <tr key={uid} className="hover:bg-[var(--tile)] transition-colors">
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={selected.has(uid)}
                          onChange={() => toggleSelect(uid)}
                        />
                      </td>
                      <td className="px-3 py-2.5 m-mono font-medium">{uid}</td>
                      <td className="px-3 py-2.5">{u.nickname || u.card || '—'}</td>
                      <td className="px-3 py-2.5" style={{ color: 'var(--muted)' }}>
                        {u.city || '—'}
                      </td>
                      <td className="px-3 py-2.5 m-mono">
                        <span className="px-2 py-0.5 rounded-full m-tile">{u.permission ?? 0}</span>
                      </td>
                      <td className="px-3 py-2.5 m-mono">
                        {Number(u.ai_token_record || 0).toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailUser(u)}
                            className="m-btn-ghost px-2.5 py-1 inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            <span>画像</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsNew(false);
                              setEditUser({ ...u });
                            }}
                            className="m-btn-ghost px-2.5 py-1 inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>编辑</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div
          className="px-4 py-3 border-t flex items-center justify-between"
          style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
        >
          <span className="m-mono">
            共 {total} 位用户 · 第 {page} / {totalPages} 页
          </span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="m-btn-ghost px-3 py-1">
              上一页
            </button>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="m-btn-ghost px-3 py-1">
              下一页
            </button>
          </div>
        </div>
      </div>

      {/* Portrait Detail Modal */}
      {detailUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setDetailUser(null)}
        >
          <div
            className="w-full max-w-xl m-card p-5 space-y-4 max-h-[82vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="font-semibold text-sm">
                用户详情 · {detailUser.nickname || detailUser.user_id}
              </div>
              <button type="button" onClick={() => setDetailUser(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 m-mono">
              <div className="m-tile p-2.5">ID：{detailUser.user_id}</div>
              <div className="m-tile p-2.5">权限：{detailUser.permission}</div>
              <div className="m-tile p-2.5">城市：{detailUser.city || '—'}</div>
              <div className="m-tile p-2.5">Token：{detailUser.ai_token_record || 0}</div>
            </div>
            <div className="flex-1 overflow-y-auto m-tile p-3.5 markdown-body">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {detailUser.user_portrait || '*暂无用户画像*'}
              </ReactMarkdown>
            </div>
          </div>
        </div>
      )}

      {/* Edit / Create Modal */}
      {editUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setEditUser(null)}
        >
          <div className="w-full max-w-lg m-card p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm">{isNew ? '新建用户' : `编辑用户 ${editUser.user_id}`}</span>
              <button type="button" onClick={() => setEditUser(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveUser} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>用户 ID</span>
                  <input
                    required
                    disabled={!isNew}
                    value={editUser.user_id}
                    onChange={(e) => setEditUser({ ...editUser, user_id: e.target.value })}
                    className="w-full m-input px-3 py-1.5 m-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>昵称</span>
                  <input
                    value={editUser.nickname || ''}
                    onChange={(e) => setEditUser({ ...editUser, nickname: e.target.value })}
                    className="w-full m-input px-3 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>权限等级</span>
                  <input
                    type="number"
                    value={editUser.permission ?? 0}
                    onChange={(e) => setEditUser({ ...editUser, permission: Number(e.target.value) })}
                    className="w-full m-input px-3 py-1.5 m-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>Token 记录</span>
                  <input
                    type="number"
                    value={editUser.ai_token_record ?? 0}
                    onChange={(e) => setEditUser({ ...editUser, ai_token_record: Number(e.target.value) })}
                    className="w-full m-input px-3 py-1.5 m-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>城市</span>
                  <input
                    value={editUser.city || ''}
                    onChange={(e) => setEditUser({ ...editUser, city: e.target.value })}
                    className="w-full m-input px-3 py-1.5"
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>年龄</span>
                  <input
                    type="number"
                    value={editUser.age ?? 0}
                    onChange={(e) => setEditUser({ ...editUser, age: Number(e.target.value) })}
                    className="w-full m-input px-3 py-1.5 m-mono"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span style={{ color: 'var(--muted)' }}>用户画像（Markdown）</span>
                <textarea
                  rows={5}
                  value={editUser.user_portrait || ''}
                  onChange={(e) => setEditUser({ ...editUser, user_portrait: e.target.value })}
                  className="w-full m-input p-2.5"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditUser(null)} className="m-btn-ghost px-4 py-1.5">
                  取消
                </button>
                <button type="submit" className="m-btn px-4 py-1.5 font-medium">
                  保存
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
