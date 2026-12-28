import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  RefreshCw,
  X,
  Clock,
  Search,
  Layers,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  CheckSquare,
  Square,
  Sparkles,
  Play,
  Pause,
  Users,
  User,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

type StatusTab = 'active' | 'paused' | 'all';
type ScopeFilter = 'all' | 'group' | 'private';
type CycleFilter = 'all' | 'recurring' | 'once';
type GroupByMode = 'status' | 'target' | 'cycle' | 'none';

const RECUR_LABELS: Record<string, string> = {
  once: '单次',
  daily: '每天',
  workday: '工作日',
  weekend: '周末',
  weekly: '每周',
  interval: '定时间隔',
};

function recurLabel(r?: string): string {
  const k = String(r || 'once').toLowerCase();
  return RECUR_LABELS[k] || k;
}

export const SchedulesPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [staticTasks, setStaticTasks] = useState<any[]>([]);
  const [dynamicTasks, setDynamicTasks] = useState<any[]>([]);
  const [counts, setCounts] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

  // Dynamic filters / grouping / pagination
  const [statusTab, setStatusTab] = useState<StatusTab>('active');
  const [statusInitialized, setStatusInitialized] = useState(false);
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all');
  const [cycleFilter, setCycleFilter] = useState<CycleFilter>('all');
  const [groupBy, setGroupBy] = useState<GroupByMode>('status');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Static filter & collapse
  const [staticOpen, setStaticOpen] = useState(true);
  const [staticFilter, setStaticFilter] = useState<'all' | 'enabled' | 'disabled'>('all');

  const [form, setForm] = useState({
    description: '',
    prompt: '',
    target_type: 'group',
    target_id: '',
    time_str: '21:00',
    recur_type: 'once',
    weekdays: '',
    city: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getSchedules();
      const dyn = res.dynamic_tasks || [];
      setStaticTasks(res.static_tasks || []);
      setDynamicTasks(dyn);
      setCounts(res.counts || null);
      // 首次进入时：若存在运行中任务则默认看“运行中”，否则自动切到“全部”避免空白页
      if (!statusInitialized) {
        const activeCnt = dyn.filter((t: any) => t.status === 'active').length;
        setStatusTab(activeCnt > 0 ? 'active' : 'all');
        setStatusInitialized(true);
      }
    } catch (e: any) {
      pushToast(e.message || '加载定时计划失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [statusTab, scopeFilter, cycleFilter, search, pageSize, groupBy]);

  const computedCounts = useMemo(() => {
    if (counts) return counts;
    return {
      total: dynamicTasks.length,
      active: dynamicTasks.filter((t) => t.status === 'active').length,
      paused: dynamicTasks.filter((t) => t.status !== 'active').length,
      recurring: dynamicTasks.filter((t) => t.recur_type && t.recur_type !== 'once').length,
      once: dynamicTasks.filter((t) => (t.recur_type || 'once') === 'once').length,
      paused_once: dynamicTasks.filter((t) => t.status !== 'active' && (t.recur_type || 'once') === 'once').length,
      group: dynamicTasks.filter((t) => t.target_type === 'group').length,
      private: dynamicTasks.filter((t) => t.target_type !== 'group').length,
    };
  }, [counts, dynamicTasks]);

  const filteredDynamic = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return dynamicTasks.filter((t) => {
      if (statusTab === 'active' && t.status !== 'active') return false;
      if (statusTab === 'paused' && t.status === 'active') return false;
      if (scopeFilter === 'group' && t.target_type !== 'group') return false;
      if (scopeFilter === 'private' && t.target_type === 'group') return false;
      const isOnce = !t.recur_type || t.recur_type === 'once';
      if (cycleFilter === 'once' && !isOnce) return false;
      if (cycleFilter === 'recurring' && isOnce) return false;
      if (kw) {
        const hay = `${t.description || ''} ${t.task_id || ''} ${t.target_id || ''} ${t.time_str || ''} ${t.action_payload || ''}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [dynamicTasks, statusTab, scopeFilter, cycleFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredDynamic.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredDynamic.slice(start, start + pageSize);
  }, [filteredDynamic, safePage, pageSize]);

  const groupedPageItems = useMemo(() => {
    if (groupBy === 'none') {
      return [{ key: '__all__', label: '', activeCount: 0, items: pageItems }];
    }
    const map = new Map<string, { key: string; label: string; activeCount: number; items: any[] }>();
    for (const t of pageItems) {
      let key = '';
      let label = '';
      if (groupBy === 'status') {
        const active = t.status === 'active';
        key = active ? 'active' : 'paused';
        label = active ? '运行中任务' : '已暂停 / 历史任务';
      } else if (groupBy === 'target') {
        const isGroup = t.target_type === 'group';
        key = `${t.target_type}:${t.target_id}`;
        label = isGroup ? `群聊 ${t.target_id}` : `私聊 ${t.target_id}`;
      } else {
        const rc = String(t.recur_type || 'once').toLowerCase();
        key = rc;
        label = `${recurLabel(rc)}任务`;
      }
      let bucket = map.get(key);
      if (!bucket) {
        bucket = { key, label, activeCount: 0, items: [] };
        map.set(key, bucket);
      }
      if (t.status === 'active') bucket.activeCount += 1;
      bucket.items.push(t);
    }
    return Array.from(map.values());
  }, [pageItems, groupBy]);

  const filteredStatic = useMemo(() => {
    return staticTasks.filter((t) => {
      if (staticFilter === 'enabled') return Boolean(t.enable);
      if (staticFilter === 'disabled') return !t.enable;
      return true;
    });
  }, [staticTasks, staticFilter]);

  const staticEnabledCount = useMemo(() => staticTasks.filter((t) => t.enable).length, [staticTasks]);

  const toggleSelect = (taskId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const toggleSelectPage = () => {
    const allSelected = pageItems.length > 0 && pageItems.every((t) => selectedIds.has(t.task_id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        pageItems.forEach((t) => next.delete(t.task_id));
      } else {
        pageItems.forEach((t) => next.add(t.task_id));
      }
      return next;
    });
  };

  const toggleStatic = async (t: any) => {
    try {
      const res = await api.updateStaticSchedule({ name: t.name, enable: !t.enable });
      pushToast(res.message || '已更新', 'success');
      load();
    } catch (e: any) {
      pushToast(e.message || '更新失败', 'error');
    }
  };

  const updateStaticTime = async (t: any, nextTime: string) => {
    try {
      const res = await api.updateStaticSchedule({ name: t.name, time: nextTime });
      pushToast(res.message || '时间已保存', 'success');
      load();
    } catch (e: any) {
      pushToast(e.message || '保存失败', 'error');
    }
  };

  const toggleDynamic = async (t: any) => {
    try {
      const res = await api.toggleDynamicSchedule(t.task_id, t.status !== 'active');
      pushToast(res.message || '状态已更新', 'success');
      load();
    } catch (e: any) {
      pushToast(e.message || '更新失败', 'error');
    }
  };

  const deleteDynamic = async (taskId: string) => {
    if (!window.confirm('确定删除该动态定时任务？')) return;
    try {
      const res = await api.deleteDynamicSchedule(taskId);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
      pushToast(res.message || '已删除', 'success');
      load();
    } catch (e: any) {
      pushToast(e.message || '删除失败', 'error');
    }
  };

  const handleBatchToggle = async (active: boolean) => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    try {
      const res = await api.batchToggleDynamicSchedules(ids, active);
      pushToast(res.message || '批量状态更新完成', 'success');
      setSelectedIds(new Set());
      load();
    } catch (e: any) {
      pushToast(e.message || '批量更新失败', 'error');
    }
  };

  const handleBatchDelete = async () => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    if (!window.confirm(`确定删除已选中的 ${ids.length} 项动态定时任务？`)) return;
    try {
      const res = await api.batchDeleteDynamicSchedules({ task_ids: ids });
      pushToast(res.message || '批量删除完成', 'success');
      setSelectedIds(new Set());
      load();
    } catch (e: any) {
      pushToast(e.message || '批量删除失败', 'error');
    }
  };

  const handleCleanPausedOnce = async () => {
    const cnt = computedCounts.paused_once || 0;
    if (cnt <= 0) return;
    if (!window.confirm(`确定一键清理全部 ${cnt} 条「已暂停的一次性」历史任务？此操作不可撤销。`)) return;
    try {
      const res = await api.batchDeleteDynamicSchedules({ preset: 'paused_once' });
      pushToast(res.message || '清理完成', 'success');
      setSelectedIds(new Set());
      load();
    } catch (e: any) {
      pushToast(e.message || '清理失败', 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.createDynamicSchedule({
        ...form,
        target_id: Number(form.target_id),
      });
      pushToast(res.message || '计划已创建', 'success');
      setCreateOpen(false);
      setForm({
        description: '',
        prompt: '',
        target_type: 'group',
        target_id: '',
        time_str: '21:00',
        recur_type: 'once',
        weekdays: '',
        city: '',
      });
      load();
    } catch (err: any) {
      pushToast(err.message || '创建失败', 'error');
    }
  };

  const pageAllSelected = pageItems.length > 0 && pageItems.every((t) => selectedIds.has(t.task_id));

  const renderTaskRow = (t: any) => {
    const isActive = t.status === 'active';
    const checked = selectedIds.has(t.task_id);
    return (
      <div
        key={t.task_id}
        className="m-tile px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors"
        style={{
          opacity: isActive ? 1 : 0.78,
          borderColor: checked ? 'var(--border-hi)' : undefined,
        }}
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => toggleSelect(t.task_id)}
            className="mt-1 shrink-0 cursor-pointer"
            style={{ color: checked ? 'var(--ink)' : 'var(--muted)' }}
            aria-label="选择任务"
          >
            {checked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
          </button>

          <div className="px-2 py-1 rounded-lg m-card m-mono font-semibold text-xs shrink-0 flex items-center gap-1">
            <Clock className="w-3 h-3" style={{ color: isActive ? 'var(--ok)' : 'var(--muted)' }} />
            <span>{t.time_str || '—'}</span>
          </div>

          <div className="space-y-0.5 min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold text-[13px] truncate max-w-[360px]">
                {t.description || t.task_id}
              </span>
              <span
                className="text-[10px] px-1.5 py-0.5 rounded m-mono"
                style={{
                  background: isActive ? 'var(--ok-soft)' : 'var(--card)',
                  color: isActive ? 'var(--ok)' : 'var(--muted)',
                }}
              >
                {recurLabel(t.recur_type)}
              </span>
            </div>
            <div className="m-mono text-[11px] flex flex-wrap items-center gap-x-2.5 gap-y-0.5" style={{ color: 'var(--muted)' }}>
              <span className="inline-flex items-center gap-1">
                {t.target_type === 'group' ? <Users className="w-3 h-3" /> : <User className="w-3 h-3" />}
                {t.target_type === 'group' ? `群 ${t.target_id}` : `私聊 ${t.target_id}`}
              </span>
              <span>下次：{t.next_run_str}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 pl-6 sm:pl-0">
          <button
            type="button"
            onClick={() => toggleDynamic(t)}
            className={`${isActive ? 'm-btn' : 'm-btn-ghost'} px-2.5 py-1 text-[11px]`}
          >
            {isActive ? '运行中' : '已暂停'}
          </button>
          <button
            type="button"
            onClick={() => deleteDynamic(t.task_id)}
            className="w-7 h-7 rounded-lg m-card flex items-center justify-center cursor-pointer hover:bg-[var(--err-soft)]"
            style={{ color: 'var(--err)' }}
            title="删除任务"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div className="m-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">定时任务计划表</h2>
          <p className="text-xs" style={{ color: 'var(--muted)' }}>
            动态任务运行中 <strong style={{ color: 'var(--ok)' }}>{computedCounts.active}</strong> · 已暂停{' '}
            <strong>{computedCounts.paused}</strong> · 循环 <strong>{computedCounts.recurring}</strong> · 单次{' '}
            <strong>{computedCounts.once}</strong> · 静态计划已开启 <strong>{staticEnabledCount}/{staticTasks.length}</strong>
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap text-xs">
          {computedCounts.paused_once > 0 && (
            <button
              type="button"
              onClick={handleCleanPausedOnce}
              className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1.5"
              style={{ color: 'var(--err)' }}
              title="批量删除所有已暂停的一次性历史提醒"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>清理已暂停单次 ({computedCounts.paused_once})</span>
            </button>
          )}
          <button type="button" onClick={load} disabled={loading} className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>刷新</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="m-btn px-4 py-1.5 font-medium inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新建动态计划</span>
          </button>
        </div>
      </div>

      {/* Dynamic Tasks Card */}
      <section className="m-card p-5 space-y-3.5 text-xs">
        {/* Status Tabs + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center p-0.5 rounded-xl m-tile">
            {(
              [
                ['active', `运行中 (${computedCounts.active})`],
                ['paused', `已暂停 (${computedCounts.paused})`],
                ['all', `全部 (${computedCounts.total})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusTab(k)}
                className={`${statusTab === k ? 'm-btn' : ''} px-3 py-1.5 rounded-lg cursor-pointer transition-colors font-medium`}
                style={statusTab === k ? undefined : { color: 'var(--muted)' }}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索标题、目标 QQ/群号、时间…"
              className="w-full m-input pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
        </div>

        {/* Filter & Grouping Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--border)' }}>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg m-tile text-[11px]">
              {(
                [
                  ['all', '全部范围'],
                  ['group', `群聊 (${computedCounts.group})`],
                  ['private', `私聊 (${computedCounts.private})`],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setScopeFilter(k)}
                  className={`${scopeFilter === k ? 'm-btn' : ''} px-2.5 py-1 rounded-md cursor-pointer`}
                  style={scopeFilter === k ? undefined : { color: 'var(--muted)' }}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center p-0.5 rounded-lg m-tile text-[11px]">
              {(
                [
                  ['all', '全部周期'],
                  ['recurring', '循环'],
                  ['once', '单次'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setCycleFilter(k)}
                  className={`${cycleFilter === k ? 'm-btn' : ''} px-2.5 py-1 rounded-md cursor-pointer`}
                  style={cycleFilter === k ? undefined : { color: 'var(--muted)' }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <Layers className="w-3.5 h-3.5" style={{ color: 'var(--muted)' }} />
            <select
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as GroupByMode)}
              className="m-input px-2.5 py-1 text-[11px]"
            >
              <option value="status">按状态分组</option>
              <option value="target">按目标群/用户分组</option>
              <option value="cycle">按周期分组</option>
              <option value="none">不分组平铺</option>
            </select>
            <button
              type="button"
              onClick={toggleSelectPage}
              className="m-btn-ghost px-2.5 py-1 text-[11px]"
            >
              {pageAllSelected ? '取消本页全选' : '全选本页'}
            </button>
          </div>
        </div>

        {/* Batch Action Bar */}
        {selectedIds.size > 0 && (
          <div className="m-tile px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border" style={{ borderColor: 'var(--border-hi)' }}>
            <span className="font-medium">已选中 {selectedIds.size} 项任务</span>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => handleBatchToggle(true)} className="m-btn-ghost px-2.5 py-1 inline-flex items-center gap-1">
                <Play className="w-3 h-3" /> 批量启用
              </button>
              <button type="button" onClick={() => handleBatchToggle(false)} className="m-btn-ghost px-2.5 py-1 inline-flex items-center gap-1">
                <Pause className="w-3 h-3" /> 批量暂停
              </button>
              <button
                type="button"
                onClick={handleBatchDelete}
                className="m-btn-ghost px-2.5 py-1 inline-flex items-center gap-1"
                style={{ color: 'var(--err)' }}
              >
                <Trash2 className="w-3 h-3" /> 批量删除
              </button>
              <button type="button" onClick={() => setSelectedIds(new Set())} className="m-btn-ghost px-2 py-1">
                清空选择
              </button>
            </div>
          </div>
        )}

        {/* Grouped / Paginated Task List */}
        <div className="space-y-3">
          {pageItems.length === 0 ? (
            <div className="py-10 text-center space-y-1" style={{ color: 'var(--muted)' }}>
              <div>{loading ? '正在读取定时计划…' : '当前筛选条件下没有动态定时任务'}</div>
              {statusTab === 'active' && computedCounts.paused > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusTab('paused')}
                  className="underline cursor-pointer"
                  style={{ color: 'var(--ink)' }}
                >
                  查看 {computedCounts.paused} 条已暂停/历史任务
                </button>
              )}
            </div>
          ) : groupBy === 'none' ? (
            <div className="space-y-2">{pageItems.map(renderTaskRow)}</div>
          ) : (
            groupedPageItems.map((g) => {
              const collapsed = Boolean(collapsedGroups[g.key]);
              return (
                <div key={g.key} className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setCollapsedGroups((prev) => ({ ...prev, [g.key]: !prev[g.key] }))}
                    className="w-full flex items-center justify-between px-2 py-1 rounded-lg hover:bg-[var(--tile)] cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-1.5 font-semibold text-xs">
                      {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      <span>{g.label}</span>
                      <span className="m-mono text-[11px] font-normal" style={{ color: 'var(--muted)' }}>
                        ({g.items.length} 条{g.activeCount > 0 ? ` · ${g.activeCount} 运行中` : ''})
                      </span>
                    </div>
                  </button>
                  {!collapsed && <div className="space-y-1.5 pl-1">{g.items.map(renderTaskRow)}</div>}
                </div>
              );
            })
          )}
        </div>

        {/* Pagination Footer */}
        {filteredDynamic.length > 0 && (
          <div
            className="pt-3 border-t flex flex-wrap items-center justify-between gap-3 text-[11px]"
            style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
          >
            <div className="flex items-center gap-2 m-mono">
              <span>
                共 {filteredDynamic.length} 条 · 第 {safePage} / {totalPages} 页
              </span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="m-input px-2 py-1 text-[11px]"
              >
                <option value={10}>10 条/页</option>
                <option value={20}>20 条/页</option>
                <option value={50}>50 条/页</option>
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="m-btn-ghost px-2.5 py-1 inline-flex items-center gap-1 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> 上一页
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="m-btn-ghost px-2.5 py-1 inline-flex items-center gap-1 disabled:opacity-40"
              >
                下一页 <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Static YAML Tasks (Collapsible + Filtered) */}
      <section className="m-card p-5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setStaticOpen((v) => !v)}
            className="flex items-center gap-2 cursor-pointer text-left"
          >
            {staticOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            <span className="text-sm font-semibold">
              静态每日计划 ({staticEnabledCount} 开启 / 共 {staticTasks.length})
            </span>
          </button>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg m-tile text-[11px]">
              {(
                [
                  ['all', '全部'],
                  ['enabled', '已开启'],
                  ['disabled', '已关闭'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStaticFilter(k)}
                  className={`${staticFilter === k ? 'm-btn' : ''} px-2.5 py-1 rounded-md cursor-pointer`}
                  style={staticFilter === k ? undefined : { color: 'var(--muted)' }}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <span className="m-mono hidden sm:inline" style={{ color: 'var(--muted)' }}>
              scheduled_tasks/config.yaml
            </span>
          </div>
        </div>

        {staticOpen && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {filteredStatic.map((t) => (
              <div
                key={t.name}
                className="m-tile p-3.5 flex items-center justify-between gap-3"
                style={{ opacity: t.enable ? 1 : 0.72 }}
              >
                <div className="min-w-0 space-y-1">
                  <div className="font-semibold truncate">{t.name}</div>
                  {t.text && (
                    <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                      {t.text}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    defaultValue={t.display_time}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== t.display_time) updateStaticTime(t, v);
                    }}
                    title="失焦自动保存时间 (HH:MM)"
                    className="m-input px-2 py-1 m-mono w-16 text-center"
                  />
                  <button
                    type="button"
                    onClick={() => toggleStatic(t)}
                    className={`${t.enable ? 'm-btn' : 'm-btn-ghost'} px-3 py-1`}
                  >
                    {t.enable ? '开启' : '关闭'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Create Dynamic Schedule Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setCreateOpen(false)}
        >
          <div className="w-full max-w-lg m-card p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">新建动态定时计划</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>范围</span>
                  <select
                    value={form.target_type}
                    onChange={(e) => setForm({ ...form, target_type: e.target.value })}
                    className="w-full m-input px-3 py-2"
                  >
                    <option value="group">群聊</option>
                    <option value="private">私聊</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>目标群号 / QQ 号</span>
                  <input
                    required
                    value={form.target_id}
                    onChange={(e) => setForm({ ...form, target_id: e.target.value })}
                    placeholder="数字 ID"
                    className="w-full m-input px-3 py-2 m-mono"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>触发时间</span>
                  <input
                    required
                    value={form.time_str}
                    onChange={(e) => setForm({ ...form, time_str: e.target.value })}
                    placeholder="21:00 或 2026-12-28 09:00"
                    className="w-full m-input px-3 py-2 m-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>循环模式</span>
                  <select
                    value={form.recur_type}
                    onChange={(e) => setForm({ ...form, recur_type: e.target.value })}
                    className="w-full m-input px-3 py-2"
                  >
                    <option value="once">单次</option>
                    <option value="daily">每天</option>
                    <option value="workday">工作日</option>
                    <option value="weekend">周末</option>
                    <option value="weekly">每周</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span style={{ color: 'var(--muted)' }}>任务标题</span>
                <input
                  required
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="例如：提醒群友开黑"
                  className="w-full m-input px-3 py-2"
                />
              </label>

              <label className="block space-y-1">
                <span style={{ color: 'var(--muted)' }}>发送内容 / AI 提示词</span>
                <textarea
                  rows={3}
                  value={form.prompt}
                  onChange={(e) => setForm({ ...form, prompt: e.target.value })}
                  placeholder="留空默认使用任务标题"
                  className="w-full m-input p-3"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="m-btn-ghost px-4 py-1.5">
                  取消
                </button>
                <button type="submit" className="m-btn px-4 py-1.5 font-medium">
                  创建计划
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
