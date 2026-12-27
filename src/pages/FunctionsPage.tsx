import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Save, Search, ChevronDown, ChevronRight } from 'lucide-react';
import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export const FunctionsPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [plugins, setPlugins] = useState<any[]>([]);
  const [skills, setSkills] = useState<any[]>([]);
  const [disabledFns, setDisabledFns] = useState<Set<string>>(new Set());
  const [disabledSkills, setDisabledSkills] = useState<Set<string>>(new Set());
  const [openPlugins, setOpenPlugins] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingFns, setSavingFns] = useState(false);
  const [savingSkills, setSavingSkills] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [fnRes, skRes] = await Promise.all([api.getFunctionList(), api.getSkillList()]);
      const pl = fnRes?.plugins || [];
      setPlugins(pl);
      const dFns = new Set<string>();
      pl.forEach((p: any) =>
        (p.functions || []).forEach((f: any) => {
          if (!f.enabled) dFns.add(f.name);
        }),
      );
      setDisabledFns(dFns);

      const sk = skRes?.skills || [];
      setSkills(sk);
      const dSk = new Set<string>();
      sk.forEach((s: any) => {
        if (!s.enabled) dSk.add(s.name);
      });
      setDisabledSkills(dSk);
    } catch (e: any) {
      pushToast(e.message || '加载失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const toggleFn = (name: string) => {
    setDisabledFns((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const setPluginAll = (p: any, enable: boolean) => {
    setDisabledFns((prev) => {
      const next = new Set(prev);
      (p.functions || []).forEach((f: any) => {
        if (enable) next.delete(f.name);
        else next.add(f.name);
      });
      return next;
    });
  };

  const toggleSkill = (name: string) => {
    setDisabledSkills((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const saveFns = async () => {
    setSavingFns(true);
    try {
      const res = await api.saveDisabledFunctions(Array.from(disabledFns));
      pushToast(res.message || '函数开关已保存（免重启生效）', 'success');
    } catch (e: any) {
      pushToast(e.message || '保存失败', 'error');
    } finally {
      setSavingFns(false);
    }
  };

  const saveSkills = async () => {
    setSavingSkills(true);
    try {
      const res = await api.saveDisabledSkills(Array.from(disabledSkills));
      pushToast(res.message || '技能开关已保存（免重启生效）', 'success');
    } catch (e: any) {
      pushToast(e.message || '保存失败', 'error');
    } finally {
      setSavingSkills(false);
    }
  };

  const filteredPlugins = useMemo(() => {
    const kw = search.trim().toLowerCase();
    if (!kw) return plugins;
    return plugins
      .map((p) => ({
        ...p,
        functions: (p.functions || []).filter(
          (f: any) =>
            f.name.toLowerCase().includes(kw) ||
            String(f.description || '').toLowerCase().includes(kw) ||
            String(p.description || '').toLowerCase().includes(kw),
        ),
      }))
      .filter((p) => p.functions.length > 0);
  }, [plugins, search]);

  const totalFns = plugins.reduce((n, p) => n + (p.functions?.length || 0), 0);
  const activeFns = totalFns - disabledFns.size;

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5 text-xs">
      <div className="m-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold">函数 / 技能开关（免重启热生效）</div>
          <div style={{ color: 'var(--muted)' }}>
            按需关闭低频工具可降低每轮对话发送给模型的 Token 开销。
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索函数名或描述…"
              className="m-input pl-8 pr-3 py-1.5 w-48"
            />
          </div>
          <button type="button" onClick={loadAll} disabled={loading} className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>刷新</span>
          </button>
        </div>
      </div>

      {/* Tools Section */}
      <section className="m-card p-5 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="font-semibold text-sm">
            LLM 函数工具（{activeFns}/{totalFns} 启用）
          </div>
          <button
            type="button"
            disabled={savingFns}
            onClick={saveFns}
            className="m-btn px-4 py-1.5 font-medium inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingFns ? '保存中…' : '保存函数开关'}</span>
          </button>
        </div>

        <div className="space-y-2">
          {filteredPlugins.map((p) => {
            const open = Boolean(openPlugins[p.plugin]) || Boolean(search.trim());
            const onCount = (p.functions || []).filter((f: any) => !disabledFns.has(f.name)).length;
            return (
              <div key={p.plugin} className="m-tile overflow-hidden">
                <div
                  onClick={() => setOpenPlugins((prev) => ({ ...prev, [p.plugin]: !prev[p.plugin] }))}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {open ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}
                    <span className="font-semibold truncate">{p.description || p.plugin}</span>
                    <span className="m-mono text-[11px] px-2 py-0.5 rounded m-card" style={{ color: 'var(--muted)' }}>
                      {p.plugin}
                    </span>
                    <span className="m-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                      {onCount}/{p.functions.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button type="button" onClick={() => setPluginAll(p, true)} className="m-btn-ghost px-2.5 py-0.5">
                      全开
                    </button>
                    <button type="button" onClick={() => setPluginAll(p, false)} className="m-btn-ghost px-2.5 py-0.5">
                      全关
                    </button>
                  </div>
                </div>
                {open && (
                  <div className="px-3.5 pb-3 pt-1 space-y-1.5 border-t" style={{ borderColor: 'var(--border)' }}>
                    {p.functions.map((f: any) => {
                      const on = !disabledFns.has(f.name);
                      return (
                        <div key={f.name} className="m-card px-3 py-2 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="m-mono font-semibold truncate">{f.name}</div>
                            <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                              {f.description || '（无描述）'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleFn(f.name)}
                            className={`${on ? 'm-btn' : 'm-btn-ghost'} px-3 py-1 shrink-0`}
                          >
                            {on ? '已启用' : '已禁用'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Skills Section */}
      <section className="m-card p-5 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="font-semibold text-sm">
            动态技能包（{skills.length - disabledSkills.size}/{skills.length} 启用）
          </div>
          <button
            type="button"
            disabled={savingSkills}
            onClick={saveSkills}
            className="m-btn px-4 py-1.5 font-medium inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingSkills ? '保存中…' : '保存技能开关'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {skills.map((s) => {
            const on = !disabledSkills.has(s.name);
            return (
              <div key={s.name} className="m-tile p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="m-mono font-semibold truncate">{s.name}</div>
                  <div className="text-[11px] line-clamp-2" style={{ color: 'var(--muted)' }}>
                    {s.description}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleSkill(s.name)}
                  className={`${on ? 'm-btn' : 'm-btn-ghost'} px-3 py-1 shrink-0`}
                >
                  {on ? '启用' : '关闭'}
                </button>
              </div>
            );
          })}
          {!loading && skills.length === 0 && (
            <div className="col-span-full py-6 text-center" style={{ color: 'var(--muted)' }}>
              未检测到 skill 包
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
