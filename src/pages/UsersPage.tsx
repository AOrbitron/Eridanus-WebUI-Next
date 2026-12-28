import React, { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  X,
  Shield,
  Sparkles,
  Brain,
  Database,
  CalendarDays,
  MapPin,
  Save,
  ChevronDown,
  ChevronRight,
  UserRound,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

function permBadge(level: number): { label: string; accent?: string } {
  if (level >= 999) return { label: `主人 · ${level}`, accent: 'var(--ok)' };
  if (level >= 10) return { label: `管理员 · ${level}`, accent: '#38bdf8' };
  if (level >= 4) return { label: `信任 · ${level}` };
  if (level >= 1) return { label: `已授权 · ${level}` };
  return { label: `普通 · ${level}` };
}

function fmtEpoch(ts?: number): string {
  if (!ts) return '';
  try {
    return new Date(ts * 1000).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const UsersPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [users, setUsers] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [searchText, setSearchText] = useState('');
  const [sortBy, setSortBy] = useState('permission');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  // "我的信息" detail drawer state
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<any>(null);
  const [impDraft, setImpDraft] = useState('');
  const [savingImp, setSavingImp] = useState(false);
  const [ragFilter, setRagFilter] = useState('');
  const [showLegacy, setShowLegacy] = useState(false);
  const [editingSlot, setEditingSlot] = useState<{
    slot_id: number;
    category: string;
    content: string;
  } | null>(null);

  // Basic user profile edit/create modal
  const [editUser, setEditUser] = useState<any>(null);
  const [isNew, setIsNew] = useState(false);
  const [batchPerm, setBatchPerm] = useState('1');

  const load = async (p = page, q = searchText) => {
    setLoading(true);
    try {
      const res = await api.getCoreUserList({
        current: p,
        pageSize,
        q: q.trim() || undefined,
        sortBy,
        sortOrder,
      });
      setUsers(res.data || []);
      setTotal(res.total || 0);
      setStats(res.stats || null);
    } catch (e: any) {
      pushToast(e.message || '加载用户档案失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(page, searchText);
  }, [page, sortBy, sortOrder]);

  const openProfileDetail = async (uid: number) => {
    setDetailLoading(true);
    setDetail({ basic: { user_id: uid } });
    setRagFilter('');
    setShowLegacy(false);
    setEditingSlot(null);
    try {
      const res = await api.getUserProfileDetail(uid);
      setDetail(res);
      setImpDraft(res.impression?.content || '');
    } catch (e: any) {
      pushToast(e.message || '查询我的信息失败', 'error');
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async () => {
    if (!detail?.basic?.user_id) return;
    await openProfileDetail(detail.basic.user_id);
    load(page, searchText);
  };

  const handleSaveImpression = async (nextContent: string) => {
    if (!detail?.basic?.user_id) return;
    setSavingImp(true);
    try {
      const res = await api.saveUserImpression(detail.basic.user_id, nextContent);
      pushToast(res.message || '用户印象已保存', 'success');
      await refreshDetail();
    } catch (e: any) {
      pushToast(e.message || '保存印象失败', 'error');
    } finally {
      setSavingImp(false);
    }
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlot || !detail?.basic?.user_id) return;
    try {
      const res = await api.saveUserSlot(
        detail.basic.user_id,
        editingSlot.slot_id,
        editingSlot.category,
        editingSlot.content,
      );
      pushToast(res.message || '槽位已更新', 'success');
      setEditingSlot(null);
      await refreshDetail();
    } catch (err: any) {
      pushToast(err.message || '保存槽位失败', 'error');
    }
  };

  const handleDeleteSlot = async (slotId: number) => {
    if (!detail?.basic?.user_id) return;
    if (!window.confirm(`确定清空记忆槽位 #${slotId}？`)) return;
    try {
      const res = await api.deleteUserSlot(detail.basic.user_id, slotId);
      pushToast(res.message || '槽位已删除', 'success');
      await refreshDetail();
    } catch (err: any) {
      pushToast(err.message || '删除失败', 'error');
    }
  };

  const handleDeleteRagFact = async (factId: number) => {
    try {
      const res = await api.deleteUserRagFact(factId);
      pushToast(res.message || '已移除该条记忆事实', 'success');
      await refreshDetail();
    } catch (err: any) {
      pushToast(err.message || '移除失败', 'error');
    }
  };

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
      const payload = {
        ...editUser,
        ai_token_record: editUser.ai_token_record ?? 0,
        user_portrait: editUser.user_portrait ?? '',
      };
      const res = isNew || !editUser.in_user_db ? await api.addUser(payload) : await api.modUser(payload);
      if (res.error) pushToast(res.error, 'error');
      else {
        pushToast(res.message || '基础信息已保存', 'success');
        setEditUser(null);
        load(page, searchText);
      }
    } catch (err: any) {
      pushToast(err.message || '保存失败', 'error');
    }
  };

  const handleBatchDelete = async () => {
    if (!selected.size) return;
    if (!window.confirm(`确定删除选中的 ${selected.size} 位用户基础档案？`)) return;
    try {
      const res = await api.delUsers(Array.from(selected));
      pushToast(res.message || '已删除', 'success');
      setSelected(new Set());
      load(page, searchText);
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
      load(page, searchText);
    } catch (e: any) {
      pushToast(e.message || '批量修改失败', 'error');
    }
  };

  const filteredRagFacts = useMemo(() => {
    const list: any[] = detail?.rag_facts || [];
    const kw = ragFilter.trim().toLowerCase();
    if (!kw) return list;
    return list.filter(
      (f) =>
        f.text.toLowerCase().includes(kw) ||
        (f.category || '').toLowerCase().includes(kw) ||
        (f.scope || '').toLowerCase().includes(kw),
    );
  }, [detail?.rag_facts, ragFilter]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="p-4 sm:p-6 max-w-[1360px] mx-auto space-y-4 text-sm">
      {/* Summary Strip */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          <div className="m-card p-4">
            <div className="text-xs" style={{ color: 'var(--muted)' }}>
              已识别用户档案
            </div>
            <div className="text-2xl font-bold m-mono mt-1">{stats.total_users}</div>
          </div>
          <div className="m-card p-4">
            <div className="text-xs" style={{ color: 'var(--muted)' }}>
              新版 Token 累计
            </div>
            <div className="text-2xl font-bold m-mono mt-1">
              {Number(stats.total_core_tokens || 0).toLocaleString()}
            </div>
            <div className="text-[11px] m-mono mt-0.5" style={{ color: 'var(--muted)' }}>
              已统计 {stats.with_tokens || 0} 位用户
            </div>
          </div>
          <div className="m-card p-4">
            <div className="text-xs" style={{ color: 'var(--muted)' }}>
              拥有 Slots 记忆槽位
            </div>
            <div className="text-2xl font-bold m-mono mt-1">{stats.with_slots}</div>
          </div>
          <div className="m-card p-4">
            <div className="text-xs" style={{ color: 'var(--muted)' }}>
              拥有 Impression 印象
            </div>
            <div className="text-2xl font-bold m-mono mt-1">{stats.with_impression}</div>
          </div>
          <div className="m-card p-4">
            <div className="text-xs" style={{ color: 'var(--muted)' }}>
              拥有 RAG 记忆事实
            </div>
            <div className="text-2xl font-bold m-mono mt-1">{stats.with_rag}</div>
          </div>
        </div>
      )}

      {/* Search & Controls */}
      <div className="m-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--muted)' }}
            />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setPage(1);
                  load(1, searchText);
                }
              }}
              placeholder="检索 QQ 号、昵称、城市或印象内容…"
              className="m-input pl-9 pr-3.5 py-2 text-xs w-64 sm:w-72"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setPage(1);
              load(1, searchText);
            }}
            className="m-btn-ghost px-3.5 py-2 text-xs"
          >
            查询
          </button>
          <select
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [sb, so] = e.target.value.split(':');
              setSortBy(sb);
              setSortOrder(so as 'asc' | 'desc');
              setPage(1);
            }}
            className="m-input px-3 py-2 text-xs"
          >
            <option value="permission:desc">按权限等级降序</option>
            <option value="tokens:desc">按 Token 消耗降序</option>
            <option value="slots_count:desc">按记忆槽位数量降序</option>
            <option value="rag_facts_count:desc">按 RAG 事实数量降序</option>
            <option value="signed_days:desc">按签到天数降序</option>
            <option value="user_id:asc">按 QQ 号升序</option>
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
              in_user_db: false,
            });
          }}
          className="m-btn px-4 py-2 text-xs font-medium inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>新建用户</span>
        </button>
      </div>

      {selected.size > 0 && (
        <div className="m-card p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span>已勾选 {selected.size} 位用户</span>
          <div className="flex items-center gap-2">
            <input
              type="number"
              value={batchPerm}
              onChange={(e) => setBatchPerm(e.target.value)}
              className="m-input px-2.5 py-1.5 w-20 m-mono text-center"
            />
            <button
              type="button"
              onClick={handleBatchPerm}
              className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>批量授权</span>
            </button>
            <button
              type="button"
              onClick={handleBatchDelete}
              className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1"
              style={{ color: 'var(--err)' }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>批量删除</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Core Reply User Table */}
      <div className="m-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b" style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}>
                <th className="px-4 py-3.5 w-9">
                  <input
                    type="checkbox"
                    checked={users.length > 0 && selected.size === users.length}
                    onChange={(e) => {
                      if (e.target.checked) setSelected(new Set(users.map((u) => Number(u.user_id))));
                      else setSelected(new Set());
                    }}
                  />
                </th>
                <th className="px-4 py-3.5 font-semibold">用户</th>
                <th className="px-4 py-3.5 font-semibold">城市 / 签到</th>
                <th className="px-4 py-3.5 font-semibold">权限</th>
                <th className="px-4 py-3.5 font-semibold">Token 消耗</th>
                <th className="px-4 py-3.5 font-semibold">记忆槽位</th>
                <th className="px-4 py-3.5 font-semibold">用户印象（Impression）</th>
                <th className="px-4 py-3.5 font-semibold">RAG 记忆</th>
                <th className="px-4 py-3.5 font-semibold text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center" style={{ color: 'var(--muted)' }}>
                    正在汇总用户档案…
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center" style={{ color: 'var(--muted)' }}>
                    未匹配到任何用户记录
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const uid = Number(u.user_id);
                  const pb = permBadge(Number(u.permission || 0));
                  return (
                    <tr
                      key={uid}
                      className="hover:bg-[var(--tile)] transition-colors cursor-pointer"
                      onClick={() => openProfileDetail(uid)}
                    >
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selected.has(uid)}
                          onChange={() => toggleSelect(uid)}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3 min-w-[170px]">
                          <img
                            src={u.avatar}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full object-cover shrink-0 border"
                            style={{ borderColor: 'var(--border)', background: 'var(--tile)' }}
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-sm truncate">
                              {u.nickname || u.card || `用户${uid}`}
                            </div>
                            <div className="text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
                              {uid}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div>{u.city || '—'}</div>
                        <div className="text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
                          签到 {u.signed_days_count || 0} 天
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className="px-2.5 py-0.5 rounded-full m-tile m-mono text-[11px]"
                          style={pb.accent ? { color: pb.accent, borderColor: pb.accent } : undefined}
                        >
                          {pb.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap m-mono">
                        {Number(u.token_total || 0) > 0 ? (
                          <div>
                            <div className="font-semibold text-xs">
                              {Number(u.token_total).toLocaleString()}
                            </div>
                            <div className="text-[10px]" style={{ color: 'var(--muted)' }}>
                              {Number(u.token_api || 0) > 0 && Number(u.token_estimated || 0) === 0
                                ? 'API 实测'
                                : Number(u.token_api || 0) > 0
                                  ? 'API+估算'
                                  : '本地估算'}{' '}
                              · {u.token_calls || 0}次
                            </div>
                          </div>
                        ) : Number(u.legacy_token_record || 0) > 0 ? (
                          <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                            旧 {Number(u.legacy_token_record).toLocaleString()}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--muted)' }}>0</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap m-mono">
                        <span
                          className="px-2.5 py-0.5 rounded-full text-[11px]"
                          style={{
                            background: u.slots_count > 0 ? 'var(--ok-soft)' : 'var(--tile)',
                            color: u.slots_count > 0 ? 'var(--ok)' : 'var(--muted)',
                          }}
                        >
                          {u.slots_count} 槽
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-[280px]">
                        {u.has_impression ? (
                          <div className="truncate text-xs">{u.impression_preview}</div>
                        ) : (
                          <span style={{ color: 'var(--muted)' }}>暂无记录</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap m-mono">
                        <span
                          className="px-2.5 py-0.5 rounded-full text-[11px]"
                          style={{
                            background: u.rag_facts_count > 0 ? 'rgba(56,189,248,0.14)' : 'var(--tile)',
                            color: u.rag_facts_count > 0 ? '#38bdf8' : 'var(--muted)',
                          }}
                        >
                          {u.rag_facts_count} 条
                        </span>
                      </td>
                      <td
                        className="px-4 py-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openProfileDetail(uid)}
                            className="m-btn px-3 py-1.5 text-xs inline-flex items-center gap-1"
                          >
                            <UserRound className="w-3.5 h-3.5" />
                            <span>我的信息</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsNew(false);
                              setEditUser({ ...u });
                            }}
                            className="m-btn-ghost px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>基础</span>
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
          className="px-4 py-3 border-t flex items-center justify-between text-xs"
          style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
        >
          <span className="m-mono">
            共 {total} 位用户 · 第 {page} / {totalPages} 页
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="m-btn-ghost px-3 py-1.5"
            >
              上一页
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="m-btn-ghost px-3 py-1.5"
            >
              下一页
            </button>
          </div>
        </div>
      </div>

      {/* "我的信息" Full Core-Reply Profile Modal */}
      {detail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(5px)' }}
          onClick={() => setDetail(null)}
        >
          <div
            className="w-full max-w-3xl m-card p-6 space-y-5 max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Identity Banner (mirrors "我的信息" card) */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b" style={{ borderColor: 'var(--border)' }}>
              <div className="flex items-center gap-4 min-w-0">
                <img
                  src={detail.basic?.avatar || `https://q1.qlogo.cn/g?b=qq&nk=${detail.basic?.user_id}&s=100`}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-2xl object-cover shrink-0 border"
                  style={{ borderColor: 'var(--border)', background: 'var(--tile)' }}
                />
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-lg font-bold truncate">
                      {detail.basic?.nickname || `用户${detail.basic?.user_id}`} 的个人信息
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full m-tile m-mono text-xs">
                      {permBadge(Number(detail.basic?.permission || 0)).label}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 flex-wrap text-xs m-mono" style={{ color: 'var(--muted)' }}>
                    <span>QQ {detail.basic?.user_id}</span>
                    {detail.basic?.city && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {detail.basic.city}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="w-3.5 h-3.5" />
                      签到 {detail.basic?.signed_days_count ?? 0} 天
                    </span>
                    {detail.basic?.registration_date && <span>注册 {detail.basic.registration_date}</span>}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="w-8 h-8 rounded-xl m-tile flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading ? (
              <div className="py-16 text-center text-sm" style={{ color: 'var(--muted)' }}>
                正在读取核心记忆体系（Slots / Impression / RAG）…
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-6 pr-1">
                {/* Section 0: Per-User Token Usage Ledger (API-first + Local Estimation) */}
                {(() => {
                  const tu = detail.token_usage || {};
                  const totalTok = Number(tu.total_tokens || 0);
                  const apiTok = Number(tu.api_tokens || 0);
                  const estTok = Number(tu.estimated_tokens || 0);
                  const legacyTok = Number(detail.basic?.legacy_token_record || 0);
                  const srcTag =
                    totalTok <= 0
                      ? '尚无新版消耗'
                      : apiTok > 0 && estTok > 0
                        ? `API 实测 ${Math.round((apiTok / totalTok) * 100)}% · 本地估算`
                        : apiTok > 0
                          ? '上游 API 精确计数'
                          : '本地算法估算';
                  return (
                    <section className="m-tile p-4 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-semibold text-sm">单用户 Token 消耗</span>
                        <span className="px-2 py-0.5 rounded-full m-card m-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                          {srcTag}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 m-mono">
                        <div className="m-card p-2.5">
                          <div className="text-[11px]" style={{ color: 'var(--muted)' }}>新版累计</div>
                          <div className="text-base font-bold mt-0.5">{totalTok.toLocaleString()}</div>
                        </div>
                        <div className="m-card p-2.5">
                          <div className="text-[11px]" style={{ color: 'var(--muted)' }}>今日消耗</div>
                          <div className="text-base font-bold mt-0.5">{Number(tu.today_tokens || 0).toLocaleString()}</div>
                        </div>
                        <div className="m-card p-2.5">
                          <div className="text-[11px]" style={{ color: 'var(--muted)' }}>输入 / 输出</div>
                          <div className="text-xs font-semibold mt-1">
                            {Number(tu.prompt_tokens || 0).toLocaleString()} / {Number(tu.completion_tokens || 0).toLocaleString()}
                          </div>
                        </div>
                        <div className="m-card p-2.5">
                          <div className="text-[11px]" style={{ color: 'var(--muted)' }}>调用次数</div>
                          <div className="text-base font-bold mt-0.5">{Number(tu.call_count || 0)} 次</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
                        <div className="flex items-center gap-2 flex-wrap">
                          {tu.last_model && <span>最近模型：{tu.last_model}</span>}
                          {(tu.by_module || []).map((m: any) => (
                            <span key={m.module} className="px-2 py-0.5 rounded-full m-card">
                              {m.module} · {Number(m.total_tokens || 0).toLocaleString()}
                            </span>
                          ))}
                        </div>
                        {legacyTok > 0 && (
                          <span>旧版 ai_llm 历史遗留：{legacyTok.toLocaleString()}</span>
                        )}
                      </div>
                    </section>
                  );
                })()}

                {/* Section 1: Slots 记忆槽位 */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4" style={{ color: 'var(--ok)' }} />
                      <h4 className="font-semibold text-sm">
                        Slots 记忆槽位 ({detail.slots?.length || 0})
                      </h4>
                      {detail.core_flags?.enable_memory_slots === false && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full m-tile" style={{ color: 'var(--warn)' }}>
                          配置未启用
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const used = new Set((detail.slots || []).map((s: any) => s.slot_id));
                        let nextId = 1;
                        while (used.has(nextId)) nextId++;
                        setEditingSlot({ slot_id: nextId, category: '核心特征', content: '' });
                      }}
                      className="m-btn-ghost px-3 py-1 text-xs inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>新增槽位</span>
                    </button>
                  </div>

                  {editingSlot && (
                    <form onSubmit={handleSaveSlot} className="m-tile p-3.5 space-y-2.5 text-xs">
                      <div className="grid grid-cols-3 gap-2.5">
                        <label className="space-y-1">
                          <span style={{ color: 'var(--muted)' }}>槽位编号</span>
                          <input
                            type="number"
                            min={1}
                            required
                            value={editingSlot.slot_id}
                            onChange={(e) =>
                              setEditingSlot({ ...editingSlot, slot_id: Number(e.target.value) })
                            }
                            className="w-full m-input px-2.5 py-1.5 m-mono"
                          />
                        </label>
                        <label className="col-span-2 space-y-1">
                          <span style={{ color: 'var(--muted)' }}>槽位分类</span>
                          <input
                            value={editingSlot.category}
                            onChange={(e) =>
                              setEditingSlot({ ...editingSlot, category: e.target.value })
                            }
                            placeholder="如：深度喜好偏好 / 重要人际社会"
                            className="w-full m-input px-2.5 py-1.5"
                          />
                        </label>
                      </div>
                      <textarea
                        rows={3}
                        required
                        value={editingSlot.content}
                        onChange={(e) => setEditingSlot({ ...editingSlot, content: e.target.value })}
                        placeholder="输入记忆槽位内容…"
                        className="w-full m-input p-2.5"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingSlot(null)}
                          className="m-btn-ghost px-3 py-1"
                        >
                          取消
                        </button>
                        <button type="submit" className="m-btn px-3.5 py-1">
                          保存槽位
                        </button>
                      </div>
                    </form>
                  )}

                  {!(detail.slots || []).length ? (
                    <div className="m-tile p-4 text-xs" style={{ color: 'var(--muted)' }}>
                      暂无记录
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {(detail.slots || []).map((s: any) => (
                        <div key={s.slot_id} className="m-tile p-3.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="m-mono font-bold px-1.5 py-0.5 rounded m-card">
                                #{s.slot_id}
                              </span>
                              <span className="font-semibold truncate">
                                {s.category || '未分类槽位'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingSlot({
                                    slot_id: s.slot_id,
                                    category: s.category || '',
                                    content: s.content || '',
                                  })
                                }
                                className="p-1 rounded hover:bg-[var(--card)] cursor-pointer"
                                title="编辑槽位"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSlot(s.slot_id)}
                                className="p-1 rounded hover:bg-[var(--card)] cursor-pointer"
                                style={{ color: 'var(--err)' }}
                                title="删除槽位"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-xs leading-relaxed whitespace-pre-wrap break-words m-0">
                            {s.content}
                          </p>
                          {s.updated_at > 0 && (
                            <div className="text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
                              更新于 {fmtEpoch(s.updated_at)}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Section 2: Impression 用户印象 */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Brain className="w-4 h-4" style={{ color: '#a855f7' }} />
                      <h4 className="font-semibold text-sm">Impression 用户印象</h4>
                      {detail.impression?.updated_at > 0 && (
                        <span className="text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
                          更新于 {fmtEpoch(detail.impression.updated_at)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      {detail.impression?.content && (
                        <button
                          type="button"
                          disabled={savingImp}
                          onClick={() => handleSaveImpression('')}
                          className="m-btn-ghost px-3 py-1"
                          style={{ color: 'var(--err)' }}
                        >
                          清空印象
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={savingImp}
                        onClick={() => handleSaveImpression(impDraft)}
                        className="m-btn px-3.5 py-1 inline-flex items-center gap-1"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{savingImp ? '保存中…' : '保存印象'}</span>
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={4}
                    value={impDraft}
                    onChange={(e) => setImpDraft(e.target.value)}
                    placeholder="暂无印象记录，可在此手动补充或微调 Bot 对该用户的主观印象…"
                    className="w-full m-input p-3.5 text-sm leading-relaxed"
                  />
                </section>

                {/* Section 3: RAG 用户记忆 */}
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Database className="w-4 h-4" style={{ color: '#38bdf8' }} />
                      <h4 className="font-semibold text-sm">
                        RAG 用户记忆事实 ({detail.rag_facts?.length || 0})
                      </h4>
                    </div>
                    {(detail.rag_facts?.length || 0) > 4 && (
                      <input
                        value={ragFilter}
                        onChange={(e) => setRagFilter(e.target.value)}
                        placeholder="过滤 RAG 事实…"
                        className="m-input px-3 py-1 text-xs w-48"
                      />
                    )}
                  </div>

                  {filteredRagFacts.length === 0 ? (
                    <div className="m-tile p-4 text-xs" style={{ color: 'var(--muted)' }}>
                      暂无 RAG 活跃记忆事实
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {filteredRagFacts.map((f: any) => (
                        <div
                          key={f.id}
                          className="m-tile px-3.5 py-2.5 flex items-start justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="text-sm leading-relaxed break-words">{f.text}</div>
                            <div className="flex items-center gap-2 text-[11px] m-mono flex-wrap" style={{ color: 'var(--muted)' }}>
                              {f.category && <span>[{f.category}]</span>}
                              {f.scope && <span>{f.scope}</span>}
                              {f.created > 0 && <span>{fmtEpoch(f.created)}</span>}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteRagFact(f.id)}
                            className="p-1.5 rounded-lg hover:bg-[var(--card)] shrink-0 cursor-pointer"
                            style={{ color: 'var(--err)' }}
                            title="移除该条记忆事实"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Collapsible Legacy ai_llm portrait (only shown if non-empty) */}
                {detail.basic?.legacy_portrait && (
                  <section className="pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                    <button
                      type="button"
                      onClick={() => setShowLegacy((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs cursor-pointer"
                      style={{ color: 'var(--muted)' }}
                    >
                      {showLegacy ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      <span>历史遗留数据（旧版 ai_llm 静态画像，仅供参考）</span>
                    </button>
                    {showLegacy && (
                      <div className="mt-2.5 m-tile p-3.5 markdown-body">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {detail.basic.legacy_portrait}
                        </ReactMarkdown>
                      </div>
                    )}
                  </section>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Basic Profile Edit / Create Modal */}
      {editUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setEditUser(null)}
        >
          <div className="w-full max-w-lg m-card p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-base">
                {isNew ? '新建用户基础档案' : `编辑基础档案 · ${editUser.user_id}`}
              </span>
              <button type="button" onClick={() => setEditUser(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveUser} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>用户 QQ 号</span>
                  <input
                    required
                    disabled={!isNew}
                    value={editUser.user_id}
                    onChange={(e) => setEditUser({ ...editUser, user_id: e.target.value })}
                    className="w-full m-input px-3 py-2 m-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>昵称</span>
                  <input
                    value={editUser.nickname || ''}
                    onChange={(e) => setEditUser({ ...editUser, nickname: e.target.value })}
                    className="w-full m-input px-3 py-2"
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>群名片</span>
                  <input
                    value={editUser.card || ''}
                    onChange={(e) => setEditUser({ ...editUser, card: e.target.value })}
                    className="w-full m-input px-3 py-2"
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>权限等级</span>
                  <input
                    type="number"
                    value={editUser.permission ?? 0}
                    onChange={(e) => setEditUser({ ...editUser, permission: Number(e.target.value) })}
                    className="w-full m-input px-3 py-2 m-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>城市</span>
                  <input
                    value={editUser.city || ''}
                    onChange={(e) => setEditUser({ ...editUser, city: e.target.value })}
                    className="w-full m-input px-3 py-2"
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>年龄</span>
                  <input
                    type="number"
                    value={editUser.age ?? 0}
                    onChange={(e) => setEditUser({ ...editUser, age: Number(e.target.value) })}
                    className="w-full m-input px-3 py-2 m-mono"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditUser(null)} className="m-btn-ghost px-4 py-2">
                  取消
                </button>
                <button type="submit" className="m-btn px-4 py-2 font-medium">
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
