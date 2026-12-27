import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, RefreshCw, Activity, HardDrive, Cpu, MemoryStick } from 'lucide-react';
import { api, authUrl } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { SpectralRibbonCanvas } from '@/components/CanvasEffects';

function formatBytes(b: number): string {
  if (!b || b <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
  return `${(b / Math.pow(1024, i)).toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
}

export const DashboardPage: React.FC = () => {
  const { theme, pushToast } = useAppStore();
  const navigate = useNavigate();

  const [proto, setProto] = useState<any>(null);
  const [tel, setTel] = useState<any>(null);
  const [basic, setBasic] = useState<any>(null);
  const [personas, setPersonas] = useState<any>(null);
  const [modelsInfo, setModelsInfo] = useState<any>(null);
  const [dbOverview, setDbOverview] = useState<any>(null);
  const [schedules, setSchedules] = useState<any>(null);
  const [qzone, setQzone] = useState<any>(null);
  const [liveLogs, setLiveLogs] = useState<any[]>([]);
  const [chartTab, setChartTab] = useState<'messages' | 'funcs'>('messages');
  const [rankTab, setRankTab] = useState<'token' | 'signin'>('token');
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = async () => {
    setRefreshing(true);
    try {
      const [p, t, b, pe, mo, db, sc, qz, lg] = await Promise.allSettled([
        api.getProtocolInfo(),
        api.getTelemetry(),
        api.getBasicInfo(false),
        api.getPersonas(),
        api.getModels(undefined, false),
        api.getDbOverview(),
        api.getSchedules(),
        api.getQZoneOverview(),
        api.getRecentLogs(8),
      ]);
      if (p.status === 'fulfilled') setProto(p.value);
      if (t.status === 'fulfilled') setTel(t.value);
      if (b.status === 'fulfilled') setBasic(b.value);
      if (pe.status === 'fulfilled') setPersonas(pe.value);
      if (mo.status === 'fulfilled') setModelsInfo(mo.value);
      if (db.status === 'fulfilled') setDbOverview(db.value);
      if (sc.status === 'fulfilled') setSchedules(sc.value);
      if (qz.status === 'fulfilled') setQzone(qz.value);
      if (lg.status === 'fulfilled') setLiveLogs((lg.value.logs || []).slice(-6).reverse());
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAll();
    const timer = window.setInterval(async () => {
      try {
        const [t, db] = await Promise.all([api.getTelemetry(), api.getDbOverview()]);
        setTel(t);
        setDbOverview(db);
      } catch {
        // ignore poll error
      }
    }, 5000);

    const es = new EventSource(authUrl('/api/logs/stream'));
    es.addEventListener('log', (ev) => {
      try {
        const item = JSON.parse((ev as MessageEvent).data);
        setLiveLogs((prev) => [item, ...prev].slice(0, 6));
      } catch {
        // ignore
      }
    });

    return () => {
      window.clearInterval(timer);
      es.close();
    };
  }, []);

  const cyclePersonaQuick = async () => {
    const items = personas?.items || [];
    if (items.length < 2) {
      navigate('/personas');
      return;
    }
    const idx = items.findIndex((i: any) => i.filename === personas.active_file);
    const next = items[(idx + 1) % items.length];
    try {
      const res = await api.switchPersona(next.filename);
      pushToast(res.message || `已切换人设：${next.filename}`, 'success');
      const updated = await api.getPersonas();
      setPersonas(updated);
    } catch (e: any) {
      pushToast(e.message || '切换失败', 'error');
    }
  };

  const hourly: any[] = tel?.hourly || [];
  const maxVal = Math.max(
    1,
    ...hourly.map((h) => (chartTab === 'messages' ? h.received + h.sent : h.func_calls)),
  );
  const sys = tel?.system || {};
  const memPct = Math.round(sys.memory_percent || 0);
  const diskPct = Math.round(sys.disk_percent || 0);
  const cpuPct = Math.round(sys.cpu_percent || 0);

  const protoTitle = proto
    ? `${proto.protocol_label || proto.protocol_type}${proto.impl_name ? ` · ${proto.impl_name}` : ''}`
    : '正在读取协议端…';

  const ranks = basic?.ranks || {};
  const rankList: any[] = rankTab === 'token' ? ranks.tokenRank || [] : ranks.signInRank || [];

  return (
    <div className="p-4 sm:p-6 max-w-[1440px] mx-auto space-y-5">
      {/* Top Unified Command Strip with Restrained Spectral Glitch Right-Edge Accent */}
      <section
        className="relative overflow-hidden rounded-[20px] border"
        style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow)' }}
      >
        <SpectralRibbonCanvas
          theme={theme}
          strength={0.72}
          erodeEdge="right"
          className="absolute inset-0 w-full h-full opacity-75"
        />
        <div
          className="relative z-10 p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center"
          style={{
            background: 'linear-gradient(90deg, var(--card) 0%, var(--card) 62%, transparent 100%)',
          }}
        >
          {/* Dynamic Protocol Telemetry */}
          <div className="md:col-span-4 space-y-1 md:border-r md:pr-4" style={{ borderColor: 'var(--border)' }}>
            <div className="text-xs flex items-center justify-between" style={{ color: 'var(--muted)' }}>
              <span>协议端状态</span>
              <span className="m-mono" style={{ color: proto?.connected ? 'var(--ok)' : 'var(--muted)' }}>
                {proto?.connected ? `在线 · ${proto.rtt_ms ?? '-'}ms` : '离线'}
              </span>
            </div>
            <div className="text-sm font-bold truncate flex items-center gap-2">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: proto?.connected ? 'var(--ok)' : 'var(--err)' }}
              />
              <span className="truncate">{protoTitle}</span>
            </div>
            <div className="text-xs m-mono truncate" style={{ color: 'var(--muted)' }}>
              {proto?.nickname ? `${proto.nickname} · ` : ''}
              群 {proto?.group_count ?? basic?.botInfo?.totalGroups ?? 0} · 好友{' '}
              {proto?.friend_count ?? basic?.botInfo?.totalFriends ?? 0}
              {proto?.impl_version ? ` · v${proto.impl_version}` : ''}
            </div>
          </div>

          {/* Persona Quick Switch */}
          <div className="md:col-span-3 space-y-1 md:border-r md:pr-4" style={{ borderColor: 'var(--border)' }}>
            <div className="text-xs flex items-center justify-between" style={{ color: 'var(--muted)' }}>
              <span>当前人设</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={cyclePersonaQuick}
                  className="underline cursor-pointer"
                  style={{ color: 'var(--ink)' }}
                >
                  快切
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/personas')}
                  className="cursor-pointer"
                  title="打开人设卡仓库"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="text-sm font-bold truncate">
              {personas?.active_file || '未指定人设文件'}
            </div>
            <div className="text-xs" style={{ color: 'var(--muted)' }}>
              共 {personas?.items?.length || 0} 份人设 / PNG 角色卡
            </div>
          </div>

          {/* Dynamic /models Quick Entry */}
          <div className="md:col-span-3 space-y-1 md:border-r md:pr-4" style={{ borderColor: 'var(--border)' }}>
            <div className="text-xs flex items-center justify-between" style={{ color: 'var(--muted)' }}>
              <span>主对话模型</span>
              <button
                type="button"
                onClick={() => navigate('/models')}
                className="underline cursor-pointer"
                style={{ color: 'var(--ink)' }}
              >
                拉取 /models
              </button>
            </div>
            <div className="text-sm font-bold m-mono truncate">
              {modelsInfo?.main_model || '读取中…'}
            </div>
            <div className="text-xs m-mono truncate" style={{ color: 'var(--muted)' }}>
              {modelsInfo?.active_provider || 'openai'}
              {modelsInfo?.trigger_model ? ` · 触发 ${modelsInfo.trigger_model}` : ''}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="md:col-span-2 flex flex-wrap gap-2 md:justify-end text-xs">
            <button
              type="button"
              onClick={() => navigate('/webqq')}
              className="m-btn px-3.5 py-1.5 font-medium"
            >
              WebQQ
            </button>
            <button
              type="button"
              onClick={loadAll}
              disabled={refreshing}
              className="m-card px-2.5 py-1.5 flex items-center gap-1 cursor-pointer"
              title="刷新总览"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </section>

      {/* 4 Core Monochrome Telemetry KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="m-card p-4 space-y-1.5">
          <div className="text-xs" style={{ color: 'var(--muted)' }}>
            今日消息收发
          </div>
          <div className="text-2xl font-bold m-mono tracking-tight">
            {((tel?.today_received || 0) + (tel?.today_sent || 0)).toLocaleString()}
          </div>
          <div className="text-xs m-mono" style={{ color: 'var(--muted)' }}>
            收 {tel?.today_received || 0} · 发 {tel?.today_sent || 0}
          </div>
        </div>

        <div className="m-card p-4 space-y-1.5">
          <div className="text-xs" style={{ color: 'var(--muted)' }}>
            今日功能调用
          </div>
          <div className="text-2xl font-bold m-mono tracking-tight">
            {(tel?.today_func_calls || 0).toLocaleString()}
          </div>
          <div className="text-xs m-mono" style={{ color: 'var(--muted)' }}>
            已加载 {tel?.loaded_plugins_count ?? 0} 个插件
          </div>
        </div>

        <div className="m-card p-4 space-y-1.5">
          <div className="text-xs" style={{ color: 'var(--muted)' }}>
            累计 Token 统计
          </div>
          <div className="text-2xl font-bold m-mono tracking-tight">
            {(tel?.total_tokens || 0).toLocaleString()}
          </div>
          <div className="text-xs m-mono" style={{ color: 'var(--muted)' }}>
            档案用户 {tel?.total_users ?? basic?.botInfo?.totalUsers ?? 0} 位
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate('/databases')}
          className="m-card p-4 space-y-1.5 text-left cursor-pointer hover:border-[var(--border-hi)] transition-colors"
        >
          <div className="text-xs flex items-center justify-between" style={{ color: 'var(--muted)' }}>
            <span>数据库实时总量</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </div>
          <div className="text-2xl font-bold m-mono tracking-tight">
            {(dbOverview?.total_rows || 0).toLocaleString()}
          </div>
          <div className="text-xs m-mono" style={{ color: 'var(--muted)' }}>
            {dbOverview?.databases?.length || 0} 库 · {formatBytes(dbOverview?.total_size || 0)}
          </div>
        </button>
      </section>

      {/* System Resource Strip */}
      <section className="m-card p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="space-y-1.5">
          <div className="flex justify-between items-center">
            <span className="flex items-center gap-1.5" style={{ color: 'var(--muted)' }}>
              <Cpu className="w-3.5 h-3.5" /> CPU 负载
            </span>
            <span className="m-mono font-semibold">{cpuPct}%</span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--tile)' }}>
            <div className="h-full rounded-full" style={{ width: `${cpuPct}%`, background: 'var(--solid)' }} />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between items-center">
            <span className="flex items-center gap-1.5" style={{ color: 'var(--muted)' }}>
              <MemoryStick className="w-3.5 h-3.5" /> 内存占用
            </span>
            <span className="m-mono font-semibold">
              {formatBytes(sys.memory_used || 0)} / {formatBytes(sys.memory_total || 0)} ({memPct}%)
            </span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--tile)' }}>
            <div className="h-full rounded-full" style={{ width: `${memPct}%`, background: 'var(--solid)' }} />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between items-center">
            <span className="flex items-center gap-1.5" style={{ color: 'var(--muted)' }}>
              <HardDrive className="w-3.5 h-3.5" /> 磁盘空间
            </span>
            <span className="m-mono font-semibold">
              {formatBytes(sys.disk_used || 0)} / {formatBytes(sys.disk_total || 0)} ({diskPct}%)
            </span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--tile)' }}>
            <div className="h-full rounded-full" style={{ width: `${diskPct}%`, background: 'var(--solid)' }} />
          </div>
        </div>
      </section>

      {/* Main Split: Left 7 (Chart + Live Logs) / Right 5 (DB Live + Schedules + QZone + Ranks) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-5 min-w-0">
          {/* Hourly Bar Chart */}
          <div className="m-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4" style={{ color: 'var(--muted)' }} />
                <span className="text-sm font-semibold">24 小时活跃曲线</span>
              </div>
              <div className="m-tile p-0.5 flex text-xs">
                <button
                  type="button"
                  onClick={() => setChartTab('messages')}
                  className={`${chartTab === 'messages' ? 'm-btn' : ''} px-2.5 py-1 rounded-full cursor-pointer`}
                >
                  消息收发
                </button>
                <button
                  type="button"
                  onClick={() => setChartTab('funcs')}
                  className={`${chartTab === 'funcs' ? 'm-btn' : ''} px-2.5 py-1 rounded-full cursor-pointer`}
                >
                  功能调用
                </button>
              </div>
            </div>

            <div className="h-40 flex items-end gap-1.5 pt-2">
              {(hourly.length ? hourly : Array.from({ length: 24 }, (_, i) => ({ hour: `${i}:00`, received: 0, sent: 0, func_calls: 0 }))).map(
                (h, i) => {
                  const v = chartTab === 'messages' ? h.received + h.sent : h.func_calls;
                  const pct = Math.max(4, Math.round((v / maxVal) * 100));
                  const isNow = i === new Date().getHours();
                  return (
                    <div
                      key={h.hour}
                      className="flex-1 h-full flex flex-col items-center justify-end gap-1 group"
                      title={`${h.hour} · 数值 ${v}`}
                    >
                      <div
                        className="w-full rounded-t transition-all"
                        style={{
                          height: `${pct}%`,
                          background: isNow ? 'var(--solid)' : 'var(--tile)',
                          border: `1px solid ${isNow ? 'var(--solid)' : 'var(--border)'}`,
                        }}
                      />
                      {i % 4 === 0 ? (
                        <span className="text-[10px] m-mono" style={{ color: 'var(--muted)' }}>
                          {h.hour.slice(0, 2)}
                        </span>
                      ) : (
                        <span className="text-[10px] opacity-0">0</span>
                      )}
                    </div>
                  );
                },
              )}
            </div>
          </div>

          {/* Live Log Stream Preview */}
          <div className="m-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">实时日志</span>
                <span className="inline-flex items-center gap-1 text-[11px] m-mono" style={{ color: 'var(--ok)' }}>
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--ok)' }} />
                  SSE LIVE
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/logs')}
                className="text-xs hover:underline cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                全部日志 ↗
              </button>
            </div>
            <div className="m-tile p-3 m-mono text-xs space-y-2 min-h-[156px]">
              {liveLogs.length === 0 ? (
                <div className="py-6 text-center" style={{ color: 'var(--muted)' }}>
                  等待实时日志事件…
                </div>
              ) : (
                liveLogs.map((l, i) => {
                  const col =
                    l.level === 'ERROR'
                      ? 'var(--err)'
                      : l.level === 'WARNING'
                        ? 'var(--warn)'
                        : 'var(--ok)';
                  return (
                    <div key={`${l.id}-${i}`} className="flex items-start gap-2 min-w-0">
                      <span className="shrink-0" style={{ color: 'var(--muted)' }}>
                        {l.time}
                      </span>
                      <span className="shrink-0 font-semibold w-12" style={{ color: col }}>
                        {l.level}
                      </span>
                      <span className="truncate">{l.message}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Inherited Token & Sign-in Ranking Card */}
          <div className="m-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">活跃排行</span>
              <div className="m-tile p-0.5 flex text-xs">
                <button
                  type="button"
                  onClick={() => setRankTab('token')}
                  className={`${rankTab === 'token' ? 'm-btn' : ''} px-2.5 py-1 rounded-full cursor-pointer`}
                >
                  Token 榜
                </button>
                <button
                  type="button"
                  onClick={() => setRankTab('signin')}
                  className={`${rankTab === 'signin' ? 'm-btn' : ''} px-2.5 py-1 rounded-full cursor-pointer`}
                >
                  签到榜
                </button>
              </div>
            </div>
            <div className="space-y-2 text-xs">
              {rankList.slice(0, 6).map((item: any, idx: number) => {
                const name = item.nickname || item.card || item.user_id || `#${idx + 1}`;
                const val =
                  rankTab === 'token'
                    ? `${Number(item.ai_token_record || 0).toLocaleString()} tok`
                    : `${item.signed_days ?? item.days ?? 0} 天`;
                return (
                  <div
                    key={`${item.user_id || idx}`}
                    className="m-tile px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="m-mono font-bold w-5" style={{ color: 'var(--muted)' }}>
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="truncate font-medium">{name}</span>
                    </div>
                    <span className="m-mono shrink-0" style={{ color: 'var(--muted)' }}>
                      {val}
                    </span>
                  </div>
                );
              })}
              {rankList.length === 0 && (
                <div className="py-4 text-center" style={{ color: 'var(--muted)' }}>
                  暂无排行记录
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right 5 cols */}
        <div className="lg:col-span-5 space-y-5 min-w-0">
          {/* Live Database Rows */}
          <div className="m-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">各数据库实时数据量</span>
              <button
                type="button"
                onClick={() => navigate('/databases')}
                className="text-xs hover:underline cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                可视化管理 ↗
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              {(dbOverview?.databases || []).slice(0, 7).map((db: any) => {
                const maxSize = Math.max(1, dbOverview?.databases?.[0]?.size || 1);
                const pct = Math.max(5, Math.round((db.size / maxSize) * 100));
                return (
                  <button
                    key={db.name}
                    type="button"
                    onClick={() => navigate(`/databases?db=${encodeURIComponent(db.name)}`)}
                    className="w-full text-left space-y-1 cursor-pointer hover:opacity-80"
                  >
                    <div className="flex items-center justify-between gap-2 m-mono">
                      <span className="truncate font-medium">{db.name}</span>
                      <span className="shrink-0" style={{ color: 'var(--muted)' }}>
                        {Number(db.total_rows || 0).toLocaleString()} 行 · {formatBytes(db.size)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--tile)' }}>
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--solid)' }} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Schedules Preview */}
          <div className="m-card p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">定时计划表</span>
              <button
                type="button"
                onClick={() => navigate('/schedules')}
                className="hover:underline cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                全部计划 ↗
              </button>
            </div>
            <div className="space-y-2">
              {(schedules?.dynamic_tasks || []).slice(0, 3).map((t: any) => (
                <div key={t.task_id} className="m-tile px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{t.description || t.task_id}</div>
                    <div className="text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
                      下次：{t.next_run_str}
                    </div>
                  </div>
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] shrink-0"
                    style={{
                      background: t.status === 'active' ? 'var(--ok-soft)' : 'var(--card)',
                      color: t.status === 'active' ? 'var(--ok)' : 'var(--muted)',
                    }}
                  >
                    {t.status === 'active' ? '运行' : '暂停'}
                  </span>
                </div>
              ))}
              {(schedules?.static_tasks || [])
                .filter((s: any) => s.enable)
                .slice(0, 3)
                .map((s: any) => (
                  <div key={s.name} className="m-tile px-3 py-2 flex items-center justify-between gap-2">
                    <span className="font-medium truncate">{s.name}</span>
                    <span className="m-mono shrink-0" style={{ color: 'var(--muted)' }}>
                      {s.display_time} · 静态
                    </span>
                  </div>
                ))}
            </div>
          </div>

          {/* QZone Card */}
          <div className="m-card p-5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">QQ 空间</span>
              <button
                type="button"
                onClick={() => navigate('/qzone')}
                className="hover:underline cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                管理 ↗
              </button>
            </div>
            <div className="m-tile p-3 flex items-center justify-between">
              <span style={{ color: 'var(--muted)' }}>Cookie 登录态</span>
              <span style={{ color: qzone?.cookie?.exists ? 'var(--ok)' : 'var(--warn)' }}>
                {qzone?.cookie?.exists
                  ? `已就绪${qzone.cookie.updated_at ? ` · ${qzone.cookie.updated_at}` : ''}`
                  : '未登录'}
              </span>
            </div>
            <div className="m-tile p-3 flex items-center justify-between">
              <span style={{ color: 'var(--muted)' }}>历史动态 / 已回复评论</span>
              <span className="m-mono">
                {qzone?.posts?.length || 0} 条 / {qzone?.replied_count || 0} 条
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
