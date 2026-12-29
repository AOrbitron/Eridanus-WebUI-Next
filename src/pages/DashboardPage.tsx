import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, RefreshCw, Activity, HardDrive, Cpu, MemoryStick } from 'lucide-react';
import { api, authUrl } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

function formatBytes(b: number): string {
  if (!b || b <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
  return `${(b / Math.pow(1024, i)).toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (!points.length) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = Math.min(Math.max(p1.y + (p2.y - p0.y) / 6, 8), 148);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = Math.min(Math.max(p2.y - (p3.y - p1.y) / 6, 8), 148);
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function formatCompact(n: number): string {
  if (!n || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}

const MODULE_LABELS: Record<string, string> = {
  core_reply: '主对话',
  trigger: '触发判断',
  impression: '印象槽位',
  rag_extract: 'RAG 提取',
  proactive: '主动关怀',
  follow_up: '主动续聊',
  audit: '安全审查',
  qzone: 'QQ 空间',
  simple_chat: '简易对话',
};

export const DashboardPage: React.FC = () => {
  const { pushToast } = useAppStore();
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
  const [chartTab, setChartTab] = useState<'messages' | 'funcs' | 'tokens'>('messages');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [rankTab, setRankTab] = useState<'token' | 'signin'>('token');
  const [refreshing, setRefreshing] = useState(false);
  const [protoSyncedAtMs, setProtoSyncedAtMs] = useState<number>(() => Date.now());
  const [clockMs, setClockMs] = useState<number>(() => Date.now());

  const loadAll = async (forceRefresh = false) => {
    setRefreshing(true);
    try {
      // 渐进式独立渲染：每个接口一返回立刻刷新对应模块，绝不因单个慢接口拖住整个总览页。
      // 总览页仅展示当前模型名，传 localOnly=true 避免触发长达 8-15 秒的远端 /v1/models 拉取。
      await Promise.allSettled([
        api.getProtocolInfo(forceRefresh).then((val) => {
          setProto(val);
          setProtoSyncedAtMs(Date.now());
        }),
        api.getTelemetry().then((val) => setTel(val)),
        api.getModels(undefined, false, true).then((val) => setModelsInfo(val)),
        api.getPersonas().then((val) => setPersonas(val)),
        api.getRecentLogs(8).then((val) => setLiveLogs((val.logs || []).slice(-6).reverse())),
        api.getSchedules().then((val) => setSchedules(val)),
        api.getQZoneOverview().then((val) => setQzone(val)),
        api.getDbOverview(forceRefresh).then((val) => setDbOverview(val)),
        api.getBasicInfo(false).then((val) => setBasic(val)),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAll();
    const clockTimer = window.setInterval(() => {
      setClockMs(Date.now());
    }, 1000);
    // 遥测每 10s 轮询（仅页面可见时）；数据库总览改为每 60s 刷新一次，避免高频全盘 COUNT(*)
    const telTimer = window.setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const t = await api.getTelemetry();
        setTel(t);
      } catch {
        // ignore poll error
      }
    }, 10000);
    const dbTimer = window.setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const db = await api.getDbOverview(false);
        setDbOverview(db);
      } catch {
        // ignore poll error
      }
    }, 60000);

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
      window.clearInterval(clockTimer);
      window.clearInterval(telTimer);
      window.clearInterval(dbTimer);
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

  const hourlyRaw: any[] =
    tel?.hourly && tel.hourly.length
      ? tel.hourly
      : Array.from({ length: 24 }, (_, i) => ({
          hour: `${String(i).padStart(2, '0')}:00`,
          received: 0,
          sent: 0,
          func_calls: 0,
          token_prompt: 0,
          token_completion: 0,
          token_total: 0,
        }));
  const maxVal = Math.max(
    2,
    ...hourlyRaw.map((h) =>
      chartTab === 'messages'
        ? Math.max(Number(h.received || 0), Number(h.sent || 0))
        : chartTab === 'tokens'
          ? Math.max(Number(h.token_prompt || 0), Number(h.token_completion || 0))
          : Number(h.func_calls || 0),
    ),
  );
  const chartW = 640;
  const chartH = 160;
  const padL = 42;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const toX = (i: number) => padL + (i / Math.max(1, hourlyRaw.length - 1)) * plotW;
  const toY = (v: number) => padT + plotH - (Math.max(0, v) / maxVal) * plotH;

  const recvPts = hourlyRaw.map((h, i) => ({ x: toX(i), y: toY(Number(h.received || 0)) }));
  const sentPts = hourlyRaw.map((h, i) => ({ x: toX(i), y: toY(Number(h.sent || 0)) }));
  const funcPts = hourlyRaw.map((h, i) => ({ x: toX(i), y: toY(Number(h.func_calls || 0)) }));
  const tokPromptPts = hourlyRaw.map((h, i) => ({ x: toX(i), y: toY(Number(h.token_prompt || 0)) }));
  const tokCompPts = hourlyRaw.map((h, i) => ({ x: toX(i), y: toY(Number(h.token_completion || 0)) }));
  const recvLine = buildSmoothPath(recvPts);
  const sentLine = buildSmoothPath(sentPts);
  const funcLine = buildSmoothPath(funcPts);
  const tokPromptLine = buildSmoothPath(tokPromptPts);
  const tokCompLine = buildSmoothPath(tokCompPts);
  const baselineY = padT + plotH;
  const areaOf = (line: string) =>
    line ? `${line} L ${toX(hourlyRaw.length - 1).toFixed(1)} ${baselineY} L ${toX(0).toFixed(1)} ${baselineY} Z` : '';
  const nowHour = new Date().getHours();
  const sys = tel?.system || {};
  const memPct = Math.round(sys.memory_percent || 0);
  const diskPct = Math.round(sys.disk_percent || 0);
  const cpuPct = Math.round(sys.cpu_percent || 0);
  const tokUsage = tel?.token_usage || {};
  const legacyTokens = Number(tel?.legacy_tokens || 0);
  const tokPrompt = Number(tokUsage.prompt_tokens || 0);
  const tokCompletion = Number(tokUsage.completion_tokens || 0);
  const tokTotal = Math.max(Number(tokUsage.total_tokens ?? tel?.total_tokens ?? 0), tokPrompt + tokCompletion);
  const tokTodayPrompt = Number(tokUsage.today_prompt || 0);
  const tokTodayCompletion = Number(tokUsage.today_completion || 0);
  const tokTodayTotal = Math.max(Number(tokUsage.today_total || 0), tokTodayPrompt + tokTodayCompletion);
  const tokApi = Number(tokUsage.api_tokens || 0);
  const tokEst = Number(tokUsage.estimated_tokens || 0);
  const tokSourceLabel =
    tokTotal <= 0
      ? 'API 优先 / 本地估算'
      : tokApi > 0 && tokEst > 0
        ? `API ${Math.round((tokApi / tokTotal) * 100)}% · 估算`
        : tokApi > 0
          ? '上游 API 精确计数'
          : '本地算法估算';

  const protoBaseSec = Number(proto?.connected_seconds || 0);
  const protoElapsedSinceSync = Math.max(0, Math.floor((clockMs - protoSyncedAtMs) / 1000));
  const protoConnectedSec =
    proto?.connected && (protoBaseSec > 0 || proto?.connected_at)
      ? protoBaseSec + protoElapsedSinceSync
      : 0;
  const protoConnectedSince = proto?.connected_at
    ? new Date(Number(proto.connected_at) * 1000).toLocaleTimeString('zh-CN', { hour12: false })
    : '';
  const protoStatusTitle = proto?.connected
    ? [
        protoConnectedSince ? `自 ${protoConnectedSince} 起由后端主进程持续保持连接` : '读取后端主进程真实协议端状态',
        proto?.rtt_ms != null ? `最近一次正常业务接口被动耗时 ${proto.rtt_ms}ms（前端打开页面不主动探测）` : '前端打开页面不主动发起额外探测',
      ].join(' · ')
    : '协议端当前未连接';

  const protoTitle = proto
    ? `${proto.protocol_label || proto.protocol_type}${proto.impl_name ? ` · ${proto.impl_name}` : ''}`
    : '正在读取协议端…';

  const ranks = basic?.ranks || {};
  const newTopUsers: any[] = tokUsage.top_users || [];
  const usingLegacyRank = rankTab === 'token' && newTopUsers.length === 0 && (ranks.tokenRank || []).length > 0;
  const rankList: any[] =
    rankTab === 'token'
      ? newTopUsers.length > 0
        ? newTopUsers
        : ranks.tokenRank || []
      : ranks.signInRank || [];

  return (
    <div className="p-4 sm:p-6 max-w-[1440px] mx-auto space-y-5">
      {/* Top Unified Command Strip (Frosted Glass over Full-Site Ambient Backdrop) */}
      <section className="m-card p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          {/* Dynamic Protocol Telemetry */}
          <div className="md:col-span-4 space-y-1 md:border-r md:pr-4" style={{ borderColor: 'var(--border)' }}>
            <div className="text-xs flex items-center justify-between" style={{ color: 'var(--muted)' }}>
              <span>协议端状态</span>
              <span
                className="m-mono"
                style={{ color: proto?.connected ? 'var(--ok)' : 'var(--muted)' }}
                title={protoStatusTitle}
              >
                {proto?.connected
                  ? `${proto.transport_mode || '在线'}${protoConnectedSec > 0 ? ` · 已连 ${formatDuration(protoConnectedSec)}` : ''}`
                  : '离线'}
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
              onClick={() => loadAll(true)}
              disabled={refreshing}
              className="m-card px-2.5 py-1.5 flex items-center gap-1 cursor-pointer"
              title="刷新总览（强制重新探测协议端）"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
      </section>

      {/* 4 Core Monochrome Telemetry KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="m-card p-4 flex flex-col justify-between gap-1.5">
          <div className="text-xs" style={{ color: 'var(--muted)' }}>
            今日消息收发
          </div>
          <div className="text-2xl font-bold m-mono tracking-tight">
            {((tel?.today_received || 0) + (tel?.today_sent || 0)).toLocaleString()}
          </div>
          <div className="text-xs m-mono" style={{ color: 'var(--muted)' }}>
            收 {(tel?.today_received || 0).toLocaleString()} · 发 {(tel?.today_sent || 0).toLocaleString()}
          </div>
        </div>

        <div className="m-card p-4 flex flex-col justify-between gap-1.5">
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

        <button
          type="button"
          onClick={() => navigate('/users')}
          className="m-card p-4 flex flex-col justify-between gap-1.5 text-left cursor-pointer hover:border-[var(--border-hi)] transition-colors"
          title={
            legacyTokens > 0
              ? `新版累计 ${tokTotal.toLocaleString()}（入 ${tokPrompt.toLocaleString()} / 出 ${tokCompletion.toLocaleString()}）；今日 ${tokTodayTotal.toLocaleString()}（入 ${tokTodayPrompt.toLocaleString()} / 出 ${tokTodayCompletion.toLocaleString()}）；旧版 ai_llm 独立存档 ${legacyTokens.toLocaleString()}`
              : `累计 ${tokTotal.toLocaleString()}（入 ${tokPrompt.toLocaleString()} / 出 ${tokCompletion.toLocaleString()}）；今日 ${tokTodayTotal.toLocaleString()}（入 ${tokTodayPrompt.toLocaleString()} / 出 ${tokTodayCompletion.toLocaleString()}）`
          }
        >
          <div className="text-xs flex items-center justify-between gap-2" style={{ color: 'var(--muted)' }}>
            <span>累计 Token 消耗</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-full m-tile m-mono shrink-0">
              {tokSourceLabel}
            </span>
          </div>
          <div className="text-2xl font-bold m-mono tracking-tight">
            {tokTotal.toLocaleString()}
          </div>
          <div className="text-[11px] m-mono space-y-0.5 leading-tight" style={{ color: 'var(--muted)' }}>
            <div className="truncate">
              累计 入 {formatCompact(tokPrompt)} / 出 {formatCompact(tokCompletion)}
            </div>
            <div className="truncate">
              今日 {formatCompact(tokTodayTotal)}（入 {formatCompact(tokTodayPrompt)} / 出 {formatCompact(tokTodayCompletion)}）
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/databases')}
          className="m-card p-4 flex flex-col justify-between gap-1.5 text-left cursor-pointer hover:border-[var(--border-hi)] transition-colors"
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
          {/* Dual-Color 24h Smooth Line & Area Chart */}
          <div className="m-card p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4" style={{ color: 'var(--muted)' }} />
                  <span className="text-sm font-semibold">24 小时活跃曲线</span>
                </div>
                {chartTab === 'messages' ? (
                  <div className="flex items-center gap-3 text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#10b981' }} />
                      <span>接收 {tel?.today_received ?? 0}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#38bdf8' }} />
                      <span>发送 {tel?.today_sent ?? 0}</span>
                    </span>
                  </div>
                ) : chartTab === 'tokens' ? (
                  <div className="flex items-center gap-3 text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#f59e0b' }} />
                      <span>输入 {formatCompact(Number(tokUsage.today_prompt || 0))}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#38bdf8' }} />
                      <span>输出 {formatCompact(Number(tokUsage.today_completion || 0))}</span>
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#a855f7' }} />
                      <span>功能调用 {tel?.today_func_calls ?? 0}</span>
                    </span>
                  </div>
                )}
              </div>
              <div className="m-tile p-0.5 flex text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setChartTab('messages');
                    setHoverIdx(null);
                  }}
                  className={`${chartTab === 'messages' ? 'm-btn' : ''} px-2.5 py-1 rounded-full cursor-pointer`}
                >
                  消息收发
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChartTab('funcs');
                    setHoverIdx(null);
                  }}
                  className={`${chartTab === 'funcs' ? 'm-btn' : ''} px-2.5 py-1 rounded-full cursor-pointer`}
                >
                  功能调用
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChartTab('tokens');
                    setHoverIdx(null);
                  }}
                  className={`${chartTab === 'tokens' ? 'm-btn' : ''} px-2.5 py-1 rounded-full cursor-pointer`}
                >
                  Token 消耗
                </button>
              </div>
            </div>

            <div className="relative w-full select-none" onMouseLeave={() => setHoverIdx(null)}>
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full h-44 overflow-visible"
                role="img"
                aria-label="24 小时活跃折线图"
              >
                <defs>
                  <linearGradient id="gradRecv" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="gradSent" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="gradFunc" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#a855f7" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#a855f7" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="gradPrompt" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
                  </linearGradient>
                </defs>

                {/* Horizontal Gridlines & Y Ticks */}
                {[0, 0.5, 1].map((ratio, idx) => {
                  const y = padT + plotH * (1 - ratio);
                  const val = Math.round(maxVal * ratio);
                  return (
                    <g key={idx}>
                      <line
                        x1={padL}
                        x2={chartW - padR}
                        y1={y}
                        y2={y}
                        stroke="var(--border)"
                        strokeDasharray={ratio === 0 ? undefined : '3 4'}
                      />
                      <text
                        x={padL - 6}
                        y={y + 3.5}
                        textAnchor="end"
                        fill="var(--muted)"
                        fontSize="10"
                        className="m-mono"
                      >
                        {formatCompact(val)}
                      </text>
                    </g>
                  );
                })}

                {/* Current Hour Subtle Marker */}
                {nowHour >= 0 && nowHour < hourlyRaw.length && (
                  <line
                    x1={toX(nowHour)}
                    x2={toX(nowHour)}
                    y1={padT}
                    y2={baselineY}
                    stroke="var(--border-hi)"
                    strokeDasharray="2 3"
                  />
                )}

                {/* Dual-Color Series or Function Calls Series */}
                {chartTab === 'messages' ? (
                  <>
                    <path d={areaOf(recvLine)} fill="url(#gradRecv)" />
                    <path d={areaOf(sentLine)} fill="url(#gradSent)" />
                    <path
                      d={recvLine}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={sentLine}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                ) : chartTab === 'tokens' ? (
                  <>
                    <path d={areaOf(tokPromptLine)} fill="url(#gradPrompt)" />
                    <path d={areaOf(tokCompLine)} fill="url(#gradSent)" />
                    <path
                      d={tokPromptLine}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={tokCompLine}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                ) : (
                  <>
                    <path d={areaOf(funcLine)} fill="url(#gradFunc)" />
                    <path
                      d={funcLine}
                      fill="none"
                      stroke="#a855f7"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                )}

                {/* Hover Crosshair & Active Dots */}
                {hoverIdx !== null && hourlyRaw[hoverIdx] && (
                  <g>
                    <line
                      x1={toX(hoverIdx)}
                      x2={toX(hoverIdx)}
                      y1={padT}
                      y2={baselineY}
                      stroke="var(--ink)"
                      strokeOpacity="0.35"
                      strokeWidth="1"
                    />
                    {chartTab === 'messages' ? (
                      <>
                        <circle
                          cx={recvPts[hoverIdx].x}
                          cy={recvPts[hoverIdx].y}
                          r="4"
                          fill="#10b981"
                          stroke="var(--card)"
                          strokeWidth="1.5"
                        />
                        <circle
                          cx={sentPts[hoverIdx].x}
                          cy={sentPts[hoverIdx].y}
                          r="4"
                          fill="#38bdf8"
                          stroke="var(--card)"
                          strokeWidth="1.5"
                        />
                      </>
                    ) : chartTab === 'tokens' ? (
                      <>
                        <circle
                          cx={tokPromptPts[hoverIdx].x}
                          cy={tokPromptPts[hoverIdx].y}
                          r="4"
                          fill="#f59e0b"
                          stroke="var(--card)"
                          strokeWidth="1.5"
                        />
                        <circle
                          cx={tokCompPts[hoverIdx].x}
                          cy={tokCompPts[hoverIdx].y}
                          r="4"
                          fill="#38bdf8"
                          stroke="var(--card)"
                          strokeWidth="1.5"
                        />
                      </>
                    ) : (
                      <circle
                        cx={funcPts[hoverIdx].x}
                        cy={funcPts[hoverIdx].y}
                        r="4"
                        fill="#a855f7"
                        stroke="var(--card)"
                        strokeWidth="1.5"
                      />
                    )}
                  </g>
                )}

                {/* X-Axis Hour Labels */}
                {hourlyRaw.map((h, i) =>
                  i % 4 === 0 || i === hourlyRaw.length - 1 ? (
                    <text
                      key={h.hour}
                      x={toX(i)}
                      y={chartH - 4}
                      textAnchor="middle"
                      fill={i === nowHour ? 'var(--ink)' : 'var(--muted)'}
                      fontWeight={i === nowHour ? 600 : 400}
                      fontSize="10"
                      className="m-mono"
                    >
                      {String(h.hour).slice(0, 2)}
                    </text>
                  ) : null,
                )}

                {/* Invisible Interactive Hover Slices */}
                {hourlyRaw.map((h, i) => {
                  const step = plotW / Math.max(1, hourlyRaw.length - 1);
                  return (
                    <rect
                      key={`hit-${h.hour}`}
                      x={toX(i) - step / 2}
                      y={padT}
                      width={step}
                      height={plotH}
                      fill="transparent"
                      className="cursor-crosshair"
                      onMouseEnter={() => setHoverIdx(i)}
                    />
                  );
                })}
              </svg>

              {/* Floating Tooltip */}
              {hoverIdx !== null && hourlyRaw[hoverIdx] && (
                <div
                  className="pointer-events-none absolute top-1 z-10 m-card px-2.5 py-1.5 text-[11px] m-mono flex items-center gap-2.5 shadow-md whitespace-nowrap"
                  style={{
                    left: `${Math.min(72, Math.max(8, (hoverIdx / Math.max(1, hourlyRaw.length - 1)) * 100))}%`,
                    transform: 'translateX(-20%)',
                    backdropFilter: 'blur(10px)',
                  }}
                >
                  <span className="font-semibold">{hourlyRaw[hoverIdx].hour}</span>
                  {chartTab === 'messages' ? (
                    <>
                      <span style={{ color: '#10b981' }}>收 {hourlyRaw[hoverIdx].received || 0}</span>
                      <span style={{ color: '#38bdf8' }}>发 {hourlyRaw[hoverIdx].sent || 0}</span>
                    </>
                  ) : chartTab === 'tokens' ? (
                    <>
                      <span style={{ color: '#f59e0b' }}>入 {Number(hourlyRaw[hoverIdx].token_prompt || 0).toLocaleString()}</span>
                      <span style={{ color: '#38bdf8' }}>出 {Number(hourlyRaw[hoverIdx].token_completion || 0).toLocaleString()}</span>
                    </>
                  ) : (
                    <span style={{ color: '#a855f7' }}>调用 {hourlyRaw[hoverIdx].func_calls || 0}</span>
                  )}
                </div>
              )}
            </div>

            {chartTab === 'tokens' && (tokUsage.by_module?.length > 0 || tokUsage.by_model?.length > 0) && (
              <div className="pt-2 border-t flex flex-wrap items-center gap-2 text-[11px]" style={{ borderColor: 'var(--border)' }}>
                {(tokUsage.by_module || []).slice(0, 6).map((m: any) => (
                  <span key={m.module} className="m-tile px-2.5 py-1 m-mono">
                    {MODULE_LABELS[m.module] || m.module} · {formatCompact(Number(m.total_tokens || 0))} ({m.calls}次)
                  </span>
                ))}
              </div>
            )}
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
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">活跃排行</span>
                {usingLegacyRank && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full m-tile" style={{ color: 'var(--muted)' }}>
                    旧版 ai_llm 历史
                  </span>
                )}
              </div>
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
                const name = item.nickname || item.card || `用户 ${item.user_id || idx + 1}`;
                const isNewToken = rankTab === 'token' && item.total_tokens !== undefined;
                const val =
                  rankTab === 'token'
                    ? isNewToken
                      ? `${Number(item.total_tokens || 0).toLocaleString()} tok`
                      : `${Number(item.ai_token_record || 0).toLocaleString()} tok`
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
