import React, { useEffect, useState } from 'react';
import { Plus, Trash2, RefreshCw, X, Clock } from 'lucide-react';
import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export const SchedulesPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [staticTasks, setStaticTasks] = useState<any[]>([]);
  const [dynamicTasks, setDynamicTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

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
      setStaticTasks(res.static_tasks || []);
      setDynamicTasks(res.dynamic_tasks || []);
    } catch (e: any) {
      pushToast(e.message || '加载定时计划失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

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
      pushToast(res.message || '已删除', 'success');
      load();
    } catch (e: any) {
      pushToast(e.message || '删除失败', 'error');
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

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      <div className="m-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">定时任务计划表</h2>
          <p className="text-xs" style={{ color: 'var(--muted)' }}>
            统一管理 <code className="m-mono">dynamic_schedules.db</code> 动态提醒、
            <code className="m-mono">scheduled_tasks/config.yaml</code> 静态每日推送
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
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

      {/* Dynamic Tasks */}
      <section className="m-card p-5 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">动态定时任务 ({dynamicTasks.length})</span>
          <span className="m-mono" style={{ color: 'var(--muted)' }}>
            dynamic_schedules.db
          </span>
        </div>

        <div className="space-y-2">
          {dynamicTasks.map((t) => (
            <div key={t.task_id} className="m-tile p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="px-2.5 py-1.5 rounded-lg m-card m-mono font-bold text-sm shrink-0 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" style={{ color: 'var(--muted)' }} />
                  {t.time_str || '—'}
                </div>
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold truncate">{t.description || t.task_id}</div>
                  <div className="m-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                    目标：{t.target_type === 'group' ? `群 ${t.target_id}` : `私聊 ${t.target_id}`} · 周期：
                    {t.recur_type} · 下次触发：{t.next_run_str}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleDynamic(t)}
                  className={`${t.status === 'active' ? 'm-btn' : 'm-btn-ghost'} px-3 py-1`}
                >
                  {t.status === 'active' ? '运行中' : '已暂停'}
                </button>
                <button
                  type="button"
                  onClick={() => deleteDynamic(t.task_id)}
                  className="w-7 h-7 rounded-lg m-card flex items-center justify-center cursor-pointer"
                  style={{ color: 'var(--err)' }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
          {!loading && dynamicTasks.length === 0 && (
            <div className="py-6 text-center" style={{ color: 'var(--muted)' }}>
              暂无动态定时任务
            </div>
          )}
        </div>
      </section>

      {/* Static YAML Tasks */}
      <section className="m-card p-5 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">静态每日计划 ({staticTasks.length})</span>
          <span className="m-mono" style={{ color: 'var(--muted)' }}>
            scheduled_tasks/config.yaml
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {staticTasks.map((t) => (
            <div key={t.name} className="m-tile p-3.5 flex items-center justify-between gap-3">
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
