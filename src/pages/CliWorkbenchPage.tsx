import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  TerminalSquare,
  Plus,
  Send,
  Square,
  FolderOpen,
  ShieldCheck,
  ShieldAlert,
  Eye,
  Trash2,
  GitCompare,
  Image as ImageIcon,
  X,
  ChevronDown,
  ChevronRight,
  Check,
  Ban,
  Compass,
  RefreshCw,
  Cpu,
  Gauge,
  Sparkles,
  FileCode2,
  Terminal,
  AlertTriangle,
  ArrowUp,
} from 'lucide-react';
import { api, authUrl } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';

type Provider = 'codex' | 'claude';
type PermMode = 'full-auto' | 'ask' | 'readonly';

interface CliSession {
  session_id: string;
  provider: Provider;
  title: string;
  cwd: string;
  mode: PermMode;
  model: string;
  reasoning_effort?: string;
  remote_session_id: string;
  channel_key: string;
  source: string;
  status: string;
  created_at?: number;
  updated_at: number;
  turn_count: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_cost_usd: number;
  is_running?: boolean;
  pending_count?: number;
  current_action?: string;
}

interface CliMessage {
  id: number;
  role: 'user' | 'assistant' | 'steer' | 'system';
  content: string;
  reasoning?: string;
  commands?: Array<{ id?: string; command: string; output?: string; status?: string; exit_code?: number | null }>;
  files?: Array<{ path: string; kind?: string; diff?: string }>;
  diff_text?: string;
  model?: string;
  input_tokens?: number;
  output_tokens?: number;
  cost_usd?: number;
  duration_sec?: number;
  status?: string;
  created_at: number;
}

interface PendingInteraction {
  request_id: string;
  session_id: string;
  provider: Provider;
  kind: 'command_approval' | 'file_approval' | 'permissions_approval' | 'user_input';
  title: string;
  summary: string;
  command?: string;
  cwd?: string;
  reason?: string;
  files?: Array<{ path?: string; detail?: string }>;
  questions?: Array<{
    id: string;
    header?: string;
    question: string;
    is_other?: boolean;
    options?: Array<{ index: number; label: string; description?: string }>;
  }>;
  created_at: number;
}

interface LiveRunState {
  phase: string;
  current_action: string;
  streaming_text: string;
  streaming_reasoning: string;
  commands: Array<{ id?: string; command: string; output?: string; status?: string; exit_code?: number | null }>;
  files_changed: Array<{ path: string; kind?: string }>;
  retry_warning: string;
  elapsed_sec: number;
}

interface CodexModelInfo {
  id: string;
  display_name: string;
  is_default?: boolean;
  default_reasoning_effort?: string;
  supported_reasoning_efforts?: Array<{ effort: string; description?: string }>;
}

const CODEX_DEFAULT_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'];
const CLAUDE_DEFAULT_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

const EFFORT_LABELS: Record<string, string> = {
  '': '默认深度',
  none: 'none · 关闭思考',
  minimal: 'minimal · 极低',
  low: 'low · 低',
  medium: 'medium · 中',
  high: 'high · 高',
  xhigh: 'xhigh · 超高',
  max: 'max · 极限',
};

function formatEffortOptionLabel(effort: string, description?: string): string {
  if (!effort) return EFFORT_LABELS[''];
  if (EFFORT_LABELS[effort]) return EFFORT_LABELS[effort];
  return description ? `${effort} · ${description}` : effort;
}

function fmtTokens(n: number): string {
  if (!n) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function basename(p: string): string {
  if (!p) return '';
  const parts = p.replace(/[\\/]+$/, '').split(/[\\/]/);
  return parts[parts.length - 1] || p;
}

function fmtClock(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function fmtSessionTime(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfTarget) / 86400000);
  if (dayDiff === 0) return hhmm;
  if (dayDiff === 1) return `昨天 ${hhmm}`;
  if (d.getFullYear() === now.getFullYear()) {
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hhmm}`;
  }
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const DiffViewer: React.FC<{ diff: string }> = ({ diff }) => {
  if (!diff.trim()) {
    return (
      <div className="p-6 text-center text-xs" style={{ color: 'var(--muted)' }}>
        当前会话暂无捕获的代码 Diff
      </div>
    );
  }
  const lines = diff.split('\n');
  return (
    <pre className="m-mono text-[11.5px] leading-5 p-3 overflow-x-auto select-text">
      {lines.map((line, i) => {
        let style: React.CSSProperties = { color: 'var(--ink)' };
        if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff --git')) {
          style = { color: 'var(--muted)', fontWeight: 600 };
        } else if (line.startsWith('@@')) {
          style = { color: 'var(--warn)', background: 'var(--warn-soft)' };
        } else if (line.startsWith('+')) {
          style = { color: 'var(--ok)', background: 'var(--ok-soft)' };
        } else if (line.startsWith('-')) {
          style = { color: 'var(--err)', background: 'var(--err-soft)' };
        }
        return (
          <div key={i} className="px-1.5 rounded-sm whitespace-pre" style={style}>
            {line || ' '}
          </div>
        );
      })}
    </pre>
  );
};

export const CliWorkbenchPage: React.FC = () => {
  const { pushToast } = useAppStore();

  const [backendStatus, setBackendStatus] = useState<any>(null);
  const [sessions, setSessions] = useState<CliSession[]>([]);
  const [providerFilter, setProviderFilter] = useState<'all' | Provider>('all');
  const [selectedId, setSelectedId] = useState<string>('');
  const [activeSession, setActiveSession] = useState<CliSession | null>(null);
  const [messages, setMessages] = useState<CliMessage[]>([]);
  const [pendingList, setPendingList] = useState<PendingInteraction[]>([]);
  const [liveRun, setLiveRun] = useState<LiveRunState | null>(null);
  const [latestDiff, setLatestDiff] = useState<string>('');
  const [diffOpen, setDiffOpen] = useState(false);

  // Composer state
  const [prompt, setPrompt] = useState('');
  const [attachedImages, setAttachedImages] = useState<File[]>([]);
  const [sending, setSending] = useState(false);

  // New session modal
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newProvider, setNewProvider] = useState<Provider>('codex');
  const [newCwd, setNewCwd] = useState('');
  const [newMode, setNewMode] = useState<PermMode>('full-auto');
  const [newModel, setNewModel] = useState('');
  const [newEffort, setNewEffort] = useState('');

  // Directory browser modal
  const [dirModalTarget, setDirModalTarget] = useState<'new' | 'current' | null>(null);
  const [dirPath, setDirPath] = useState('');
  const [dirParent, setDirParent] = useState('');
  const [dirEntries, setDirEntries] = useState<Array<{ name: string; path: string }>>([]);
  const [dirLoading, setDirLoading] = useState(false);

  // Per-question user_input draft answers
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, Record<string, string>>>({});
  const [expandedReasoning, setExpandedReasoning] = useState<Record<number, boolean>>({});
  const [expandedCmds, setExpandedCmds] = useState<Record<string, boolean>>({});

  const scrollEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectedIdRef = useRef<string>('');
  selectedIdRef.current = selectedId;

  const scrollToBottom = useCallback(() => {
    window.requestAnimationFrame(() => {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });
  }, []);

  const loadSessions = useCallback(async (autoSelect = false) => {
    try {
      const res = await api.getCliSessions();
      const list: CliSession[] = res.sessions || [];
      setSessions(list);
      if (autoSelect && !selectedIdRef.current && list.length > 0) {
        setSelectedId(list[0].session_id);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  const loadStatus = useCallback(async () => {
    try {
      const st = await api.getCliStatus();
      setBackendStatus(st);
      setNewCwd((prev) => prev || st?.default_cwd || '');
      if (st?.default_mode) setNewMode(st.default_mode);
      if (typeof st?.default_reasoning_effort === 'string') {
        setNewEffort((prev) => prev || st.default_reasoning_effort || '');
      }
    } catch {
      // ignore
    }
  }, []);

  const loadSessionDetail = useCallback(async (sid: string) => {
    if (!sid) {
      setActiveSession(null);
      setMessages([]);
      setPendingList([]);
      setLiveRun(null);
      setLatestDiff('');
      return;
    }
    try {
      const d = await api.getCliSessionDetail(sid);
      setActiveSession(d.session || null);
      setMessages(d.messages || []);
      setPendingList(d.pending_interactions || []);
      setLatestDiff(d.latest_diff || '');
      if (d.active_run) {
        setLiveRun({
          phase: d.active_run.phase || 'thinking',
          current_action: d.active_run.current_action || '',
          streaming_text: d.active_run.streaming_text || '',
          streaming_reasoning: d.active_run.streaming_reasoning || '',
          commands: d.active_run.commands || [],
          files_changed: d.active_run.files_changed || [],
          retry_warning: d.active_run.retry_warning || '',
          elapsed_sec: d.active_run.elapsed_sec || 0,
        });
      } else {
        setLiveRun(null);
      }
      scrollToBottom();
    } catch (e: any) {
      pushToast(e?.message || '读取会话详情失败', 'error');
    }
  }, [pushToast, scrollToBottom]);

  useEffect(() => {
    loadStatus();
    loadSessions(true);
  }, [loadStatus, loadSessions]);

  useEffect(() => {
    if (selectedId) {
      loadSessionDetail(selectedId);
    }
  }, [selectedId, loadSessionDetail]);

  // Global SSE subscription for live streaming + cross-session updates (QQ <-> WebUI sync!)
  useEffect(() => {
    let es: EventSource | null = null;
    let closed = false;
    let retryTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      es = new EventSource(authUrl('/api/cli/stream'));
      es.addEventListener('cli', (evt: MessageEvent) => {
        try {
          const ev = JSON.parse(evt.data);
          const sid = ev.session_id as string;
          const kind = ev.kind as string;
          const payload = ev.payload || {};

          if (kind === 'default_model_updated' || kind === 'backend_reloaded') {
            loadStatus();
            loadSessions(false);
          }

          if (kind === 'session_updated' || kind === 'turn_completed' || kind === 'turn_interrupted' || kind === 'approval_required' || kind === 'user_input_required' || kind === 'interaction_resolved') {
            loadSessions(false);
          }

          if (sid !== selectedIdRef.current) return;

          if (kind === 'user_message' || kind === 'steered') {
            loadSessionDetail(sid);
            return;
          }

          if (kind === 'turn_started') {
            setLiveRun({
              phase: 'thinking',
              current_action: '模型正在分析上下文...',
              streaming_text: '',
              streaming_reasoning: '',
              commands: [],
              files_changed: [],
              retry_warning: '',
              elapsed_sec: 0,
            });
            scrollToBottom();
            return;
          }

          if (kind === 'reasoning_delta') {
            setLiveRun((prev) => ({
              phase: 'thinking',
              current_action: prev?.current_action || '思考中...',
              streaming_text: prev?.streaming_text || '',
              streaming_reasoning: (prev?.streaming_reasoning || '') + String(payload.delta || ''),
              commands: prev?.commands || [],
              files_changed: prev?.files_changed || [],
              retry_warning: prev?.retry_warning || '',
              elapsed_sec: prev?.elapsed_sec || 0,
            }));
            return;
          }

          if (kind === 'message_delta') {
            setLiveRun((prev) => ({
              phase: 'responding',
              current_action: '正在输出回复...',
              streaming_text: (prev?.streaming_text || '') + String(payload.delta || ''),
              streaming_reasoning: prev?.streaming_reasoning || '',
              commands: prev?.commands || [],
              files_changed: prev?.files_changed || [],
              retry_warning: prev?.retry_warning || '',
              elapsed_sec: prev?.elapsed_sec || 0,
            }));
            scrollToBottom();
            return;
          }

          if (kind === 'command_start') {
            setLiveRun((prev) => {
              const base = prev || {
                phase: 'running_command',
                current_action: '',
                streaming_text: '',
                streaming_reasoning: '',
                commands: [],
                files_changed: [],
                retry_warning: '',
                elapsed_sec: 0,
              };
              return {
                ...base,
                phase: 'running_command',
                current_action: `执行命令: ${String(payload.command || '').slice(0, 80)}`,
                commands: [
                  ...base.commands,
                  { id: payload.item_id, command: payload.command || '', output: '', status: 'running', exit_code: null },
                ],
              };
            });
            scrollToBottom();
            return;
          }

          if (kind === 'command_output') {
            const iid = payload.item_id;
            const delta = String(payload.delta || '');
            setLiveRun((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                commands: prev.commands.map((c) =>
                  c.id === iid ? { ...c, output: ((c.output || '') + delta).slice(-6000) } : c,
                ),
              };
            });
            return;
          }

          if (kind === 'command_done') {
            const iid = payload.item_id;
            setLiveRun((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                commands: prev.commands.map((c) =>
                  c.id === iid
                    ? {
                        ...c,
                        status: payload.status || 'completed',
                        exit_code: payload.exit_code,
                        output: payload.output_tail || c.output,
                      }
                    : c,
                ),
              };
            });
            return;
          }

          if (kind === 'file_change') {
            const changes = Array.isArray(payload.changes) ? payload.changes : [];
            if (changes.length > 0) {
              setLiveRun((prev) =>
                prev
                  ? {
                      ...prev,
                      phase: 'editing',
                      current_action: `修改文件: ${basename(changes[0]?.path || '')}`,
                      files_changed: [...prev.files_changed, ...changes],
                    }
                  : prev,
              );
            }
            return;
          }

          if (kind === 'diff_updated') {
            setLatestDiff(String(payload.diff || ''));
            return;
          }

          if (kind === 'retry_warning') {
            setLiveRun((prev) =>
              prev ? { ...prev, retry_warning: String(payload.message || '') } : prev,
            );
            return;
          }

          if (kind === 'approval_required' || kind === 'user_input_required') {
            setPendingList((prev) => {
              if (prev.some((x) => x.request_id === payload.request_id)) return prev;
              return [...prev, payload as PendingInteraction];
            });
            scrollToBottom();
            return;
          }

          if (kind === 'interaction_resolved') {
            setPendingList((prev) => prev.filter((x) => x.request_id !== payload.request_id));
            return;
          }

          if (kind === 'turn_completed' || kind === 'turn_interrupted' || kind === 'error') {
            setLiveRun(null);
            loadSessionDetail(sid);
          }
        } catch {
          // ignore malformed SSE
        }
      });

      es.onerror = () => {
        es?.close();
        if (!closed) {
          retryTimer = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      es?.close();
    };
  }, [loadSessions, loadSessionDetail, scrollToBottom]);

  const filteredSessions = useMemo(
    () =>
      sessions
        .filter((s) => providerFilter === 'all' || s.provider === providerFilter)
        .slice()
        .sort((a, b) => {
          const ta = a.updated_at || a.created_at || 0;
          const tb = b.updated_at || b.created_at || 0;
          if (tb !== ta) return tb - ta;
          return (b.created_at || 0) - (a.created_at || 0);
        }),
    [sessions, providerFilter],
  );

  const isCurrentRunning = Boolean(liveRun || activeSession?.status === 'running' || activeSession?.status === 'waiting_interaction');

  const openDirBrowser = async (target: 'new' | 'current', startPath: string) => {
    setDirModalTarget(target);
    setDirLoading(true);
    try {
      const res = await api.browseCliDirs(startPath);
      setDirPath(res.current || '');
      setDirParent(res.parent || '');
      setDirEntries(res.dirs || []);
    } catch (e: any) {
      pushToast(e?.message || '读取目录失败', 'error');
    } finally {
      setDirLoading(false);
    }
  };

  const navigateDir = async (path: string) => {
    setDirLoading(true);
    try {
      const res = await api.browseCliDirs(path);
      setDirPath(res.current || '');
      setDirParent(res.parent || '');
      setDirEntries(res.dirs || []);
    } catch (e: any) {
      pushToast(e?.message || '无法进入该目录', 'error');
    } finally {
      setDirLoading(false);
    }
  };

  const confirmPickedDir = async () => {
    if (!dirPath) return;
    if (dirModalTarget === 'new') {
      setNewCwd(dirPath);
    } else if (dirModalTarget === 'current' && activeSession) {
      try {
        const res = await api.updateCliSession(activeSession.session_id, { cwd: dirPath });
        setActiveSession(res.session);
        loadSessions(false);
        pushToast(`工作目录已切换至 ${dirPath}`, 'success');
      } catch (e: any) {
        pushToast(e?.message || '切换目录失败', 'error');
      }
    }
    setDirModalTarget(null);
  };

  const handleCreateSession = async () => {
    try {
      const res = await api.createCliSession({
        provider: newProvider,
        cwd: newCwd || undefined,
        mode: newMode,
        model: newModel.trim() || undefined,
        reasoning_effort: newEffort || undefined,
      });
      const created: CliSession = res.session;
      setNewModalOpen(false);
      setNewModel('');
      setNewEffort(backendStatus?.default_reasoning_effort || '');
      await loadSessions(false);
      setSelectedId(created.session_id);
      pushToast(`已新建 ${created.provider.toUpperCase()} 会话`, 'success');
    } catch (e: any) {
      pushToast(e?.message || '创建会话失败', 'error');
    }
  };

  const handleDeleteSession = async (sid: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.deleteCliSession(sid);
      const next = sessions.filter((x) => x.session_id !== sid);
      setSessions(next);
      if (selectedId === sid) {
        setSelectedId(next[0]?.session_id || '');
      }
      pushToast('会话已删除', 'success');
    } catch (err: any) {
      pushToast(err?.message || '删除失败', 'error');
    }
  };

  const handleModeChange = async (mode: PermMode) => {
    if (!activeSession) return;
    try {
      const res = await api.updateCliSession(activeSession.session_id, { mode });
      setActiveSession(res.session);
      loadSessions(false);
      pushToast(`权限档位已切换为 ${mode}`, 'success');
    } catch (e: any) {
      pushToast(e?.message || '切换失败', 'error');
    }
  };

  const handleModelChange = async (model: string) => {
    if (!activeSession) return;
    try {
      const res = await api.updateCliSession(activeSession.session_id, { model });
      setActiveSession(res.session);
      pushToast(model ? `已切换模型为 ${model}` : '已恢复 CLI 默认模型', 'success');
    } catch (e: any) {
      pushToast(e?.message || '切换模型失败', 'error');
    }
  };

  const handleEffortChange = async (reasoning_effort: string) => {
    if (!activeSession) return;
    try {
      const res = await api.updateCliSession(activeSession.session_id, { reasoning_effort });
      setActiveSession(res.session);
      loadSessions(false);
      pushToast(
        reasoning_effort ? `思考深度已切换为 ${reasoning_effort}（下一轮生效）` : '已恢复 CLI 默认思考深度',
        'success',
      );
    } catch (e: any) {
      pushToast(e?.message || '切换思考深度失败', 'error');
    }
  };

  const handleSend = async () => {
    const text = prompt.trim();
    if (!text && attachedImages.length === 0) return;

    let sid = selectedId;
    setSending(true);
    try {
      if (!sid) {
        const created = await api.createCliSession({
          provider: 'codex',
          cwd: backendStatus?.default_cwd,
          mode: backendStatus?.default_mode || 'full-auto',
        });
        sid = created.session.session_id;
        setSelectedId(sid);
        await loadSessions(false);
      }

      const res = await api.sendCliPrompt(sid, text, attachedImages);
      setPrompt('');
      setAttachedImages([]);
      if (res.action === 'steered') {
        pushToast(res.message || '已注入中途纠偏指令', 'success');
      } else {
        setLiveRun((prev) =>
          prev || {
            phase: 'starting',
            current_action: '正在启动执行...',
            streaming_text: '',
            streaming_reasoning: '',
            commands: [],
            files_changed: [],
            retry_warning: '',
            elapsed_sec: 0,
          },
        );
      }
      await loadSessionDetail(sid);
    } catch (e: any) {
      pushToast(e?.message || '发送指令失败', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleInterrupt = async () => {
    if (!activeSession) return;
    try {
      const res = await api.interruptCliSession(activeSession.session_id);
      pushToast(res.message || '已发送中断信号', 'info');
    } catch (e: any) {
      pushToast(e?.message || '中止失败', 'error');
    }
  };

  const handleApproval = async (requestId: string, decision: 'accept' | 'acceptForSession' | 'decline' | 'cancel') => {
    try {
      const res = await api.respondCliInteraction(requestId, { decision });
      setPendingList((prev) => prev.filter((x) => x.request_id !== requestId));
      pushToast(res.message || '审批结果已提交', 'success');
    } catch (e: any) {
      pushToast(e?.message || '审批提交失败', 'error');
    }
  };

  const handleSubmitUserInput = async (inter: PendingInteraction) => {
    const draft = answerDrafts[inter.request_id] || {};
    const answers: Record<string, string[]> = {};
    for (const q of inter.questions || []) {
      const val = (draft[q.id] || '').trim();
      answers[q.id] = [val || (q.options?.[0]?.label || '')];
    }
    try {
      const res = await api.respondCliInteraction(inter.request_id, { answers });
      setPendingList((prev) => prev.filter((x) => x.request_id !== inter.request_id));
      pushToast(res.message || '答复已发送给 Agent', 'success');
    } catch (e: any) {
      pushToast(e?.message || '提交答复失败', 'error');
    }
  };

  const codexModels: CodexModelInfo[] = backendStatus?.codex?.models || [];

  const getEffortOptions = useCallback(
    (provider: Provider, modelId: string, currentVal?: string): Array<{ value: string; label: string }> => {
      const opts: Array<{ value: string; label: string }> = [{ value: '', label: EFFORT_LABELS[''] }];
      const seen = new Set<string>(['']);
      if (provider === 'codex') {
        const matchedModel =
          codexModels.find((m) => modelId && m.id === modelId) ||
          (!modelId ? codexModels.find((m) => m.is_default) : undefined);
        const declared = matchedModel?.supported_reasoning_efforts || [];
        if (declared.length > 0) {
          for (const item of declared) {
            const ev = (item.effort || '').trim();
            if (ev && !seen.has(ev)) {
              seen.add(ev);
              opts.push({ value: ev, label: formatEffortOptionLabel(ev, item.description) });
            }
          }
        } else {
          const fallback: string[] = backendStatus?.codex?.effort_levels || CODEX_DEFAULT_EFFORTS;
          for (const ev of fallback) {
            if (!seen.has(ev)) {
              seen.add(ev);
              opts.push({ value: ev, label: formatEffortOptionLabel(ev) });
            }
          }
        }
      } else {
        const claudeEfforts: string[] = backendStatus?.claude?.effort_levels || CLAUDE_DEFAULT_EFFORTS;
        for (const ev of claudeEfforts) {
          if (!seen.has(ev)) {
            seen.add(ev);
            opts.push({ value: ev, label: formatEffortOptionLabel(ev) });
          }
        }
      }
      if (currentVal && !seen.has(currentVal)) {
        opts.push({ value: currentVal, label: formatEffortOptionLabel(currentVal) });
      }
      return opts;
    },
    [codexModels, backendStatus],
  );

  const activeEffortOptions = useMemo(
    () =>
      activeSession
        ? getEffortOptions(
            activeSession.provider,
            activeSession.model || (activeSession.provider === 'codex' ? backendStatus?.codex?.default_model || '' : ''),
            activeSession.reasoning_effort || '',
          )
        : [],
    [activeSession, backendStatus, getEffortOptions],
  );

  const newSessionEffortOptions = useMemo(
    () => getEffortOptions(newProvider, newModel.trim(), newEffort),
    [newProvider, newModel, newEffort, getEffortOptions],
  );

  return (
    <div className="h-full flex overflow-hidden">
      {/* Left Session Rail */}
      <aside
        className="w-72 shrink-0 border-r flex flex-col m-glass-bar"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="p-3 border-b space-y-2.5" style={{ borderColor: 'var(--border)' }}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <TerminalSquare className="w-4 h-4 shrink-0" />
              <span className="text-xs font-semibold truncate">交互会话</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  loadStatus();
                  loadSessions(false);
                }}
                className="w-7 h-7 rounded-lg m-btn-ghost flex items-center justify-center"
                title="刷新状态"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setNewModalOpen(true)}
                className="m-btn px-2.5 py-1 text-xs inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新建</span>
              </button>
            </div>
          </div>

          {/* Backend health badges */}
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="m-tile px-2 py-1.5 rounded-lg flex items-center justify-between">
              <span className="font-medium">Codex</span>
              <span className="inline-flex items-center gap-1 m-mono" style={{ color: backendStatus?.codex?.available ? 'var(--ok)' : 'var(--muted)' }}>
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: backendStatus?.codex?.available ? 'var(--ok)' : 'var(--muted)' }}
                />
                {!backendStatus ? '检测中' : backendStatus.codex?.available ? 'RPC' : '未装'}
              </span>
            </div>
            <div className="m-tile px-2 py-1.5 rounded-lg flex items-center justify-between">
              <span className="font-medium">Claude</span>
              <span className="inline-flex items-center gap-1 m-mono" style={{ color: backendStatus?.claude?.available ? 'var(--ok)' : 'var(--muted)' }}>
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: backendStatus?.claude?.available ? 'var(--ok)' : 'var(--muted)' }}
                />
                {!backendStatus ? '检测中' : backendStatus.claude?.available ? 'Stream' : '未装'}
              </span>
            </div>
          </div>

          {/* Provider filter */}
          <div className="grid grid-cols-3 p-0.5 rounded-lg m-tile text-[11px]">
            {(['all', 'codex', 'claude'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setProviderFilter(k)}
                className={`${providerFilter === k ? 'm-btn' : ''} py-1 rounded-md cursor-pointer transition-colors`}
                style={providerFilter === k ? undefined : { color: 'var(--muted)' }}
              >
                {k === 'all' ? '全部' : k === 'codex' ? 'Codex' : 'Claude'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {filteredSessions.length === 0 ? (
            <div className="text-center py-10 px-3 text-xs" style={{ color: 'var(--muted)' }}>
              暂无会话。点击上方「新建」或在 QQ 发送 <span className="m-mono">/codex</span> 即可开始。
            </div>
          ) : (
            filteredSessions.map((s) => {
              const active = s.session_id === selectedId;
              const waiting = (s.pending_count || 0) > 0 || s.status === 'waiting_interaction';
              const running = Boolean(s.is_running || s.status === 'running');
              return (
                <div
                  key={s.session_id}
                  onClick={() => setSelectedId(s.session_id)}
                  className={`group rounded-xl p-2.5 cursor-pointer border transition-all ${active ? 'm-card' : 'hover:bg-[var(--tile)]'}`}
                  style={{ borderColor: active ? 'var(--border-hi)' : 'transparent' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="text-[10px] uppercase m-mono px-1.5 py-0.5 rounded shrink-0"
                            style={{ background: 'var(--tile)', color: 'var(--ink)' }}
                          >
                            {s.provider}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded m-tile shrink-0" style={{ color: 'var(--muted)' }}>
                            {s.source === 'qq' ? 'QQ' : s.source === 'fc' ? 'AI调起' : 'Web'}
                          </span>
                          {waiting ? (
                            <span className="text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0" style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}>
                              待确认
                            </span>
                          ) : running ? (
                            <span className="inline-flex items-center gap-1 text-[10px] shrink-0" style={{ color: 'var(--ok)' }}>
                              <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: 'var(--ok)' }} />
                              执行中
                            </span>
                          ) : null}
                        </div>
                        <span className="text-[10px] m-mono shrink-0" style={{ color: 'var(--muted)' }}>
                          {fmtSessionTime(s.updated_at || s.created_at)}
                        </span>
                      </div>
                      <div className="text-xs font-medium truncate mt-1.5">{s.title || s.session_id}</div>
                      <div className="text-[11px] truncate mt-0.5 m-mono" style={{ color: 'var(--muted)' }}>
                        {basename(s.cwd)} · {s.turn_count} 轮{s.reasoning_effort ? ` · ${s.reasoning_effort}` : ''} · {fmtTokens(s.total_input_tokens + s.total_output_tokens)} tok
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteSession(s.session_id, e)}
                      className="opacity-0 group-hover:opacity-100 w-6 h-6 rounded-md flex items-center justify-center hover:bg-[var(--err-soft)] cursor-pointer transition-opacity"
                      style={{ color: 'var(--err)' }}
                      title="删除会话"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Session Toolbar */}
        <div
          className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 m-glass-bar"
          style={{ borderColor: 'var(--border)' }}
        >
          {activeSession ? (
            <>
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <span className="text-xs font-semibold truncate max-w-[200px]">{activeSession.title}</span>
                <button
                  type="button"
                  onClick={() => openDirBrowser('current', activeSession.cwd)}
                  className="inline-flex items-center gap-1.5 text-[11px] m-tile px-2.5 py-1 rounded-lg m-mono cursor-pointer hover:border-[var(--border-hi)] max-w-[280px]"
                  title={`点击切换工作目录: ${activeSession.cwd}`}
                >
                  <FolderOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} />
                  <span className="truncate">{activeSession.cwd}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap text-xs">
                {/* Permission Mode Segmented Switch */}
                <div className="inline-flex items-center p-0.5 rounded-lg m-tile text-[11px]">
                  {(
                    [
                      ['full-auto', '全自动', ShieldCheck],
                      ['ask', '双向审批', ShieldAlert],
                      ['readonly', '只读', Eye],
                    ] as const
                  ).map(([m, label, Icon]) => {
                    const sel = activeSession.mode === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleModeChange(m)}
                        className={`${sel ? 'm-btn' : ''} px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors`}
                        style={sel ? undefined : { color: 'var(--muted)' }}
                      >
                        <Icon className="w-3 h-3" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Model Selector */}
                <div className="inline-flex items-center gap-1.5 m-tile px-2 py-1 rounded-lg text-[11px] max-w-[190px]">
                  <Cpu className="w-3 h-3 shrink-0" style={{ color: 'var(--muted)' }} />
                  {activeSession.provider === 'codex' && codexModels.length > 0 ? (
                    <select
                      value={activeSession.model || ''}
                      onChange={(e) => handleModelChange(e.target.value)}
                      className="bg-transparent focus:outline-none m-mono text-[11px] truncate max-w-[155px] h-5"
                      style={{ color: 'var(--ink)' }}
                    >
                      <option value="">
                        {backendStatus?.codex?.global_default_model
                          ? `全局默认 (${backendStatus.codex.global_default_model})`
                          : backendStatus?.codex?.default_model
                            ? `CLI 默认 (${backendStatus.codex.default_model})`
                            : '默认模型'}
                      </option>
                      {activeSession.model && !codexModels.some((m) => m.id === activeSession.model) && (
                        <option value={activeSession.model}>{activeSession.model} (固定)</option>
                      )}
                      {codexModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.display_name || m.id}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="m-mono truncate" style={{ color: 'var(--muted)' }}>
                      {activeSession.model ||
                        (activeSession.provider === 'claude' && backendStatus?.claude?.default_model
                          ? `全局默认 (${backendStatus.claude.default_model})`
                          : activeSession.provider === 'codex' && backendStatus?.codex?.default_model
                            ? `${backendStatus.codex.global_default_model ? '全局默认' : 'CLI 默认'} (${backendStatus.codex.default_model})`
                            : 'CLI 默认')}
                    </span>
                  )}
                </div>

                {/* Reasoning Effort Selector */}
                <div
                  className="inline-flex items-center gap-1.5 m-tile px-2 py-1 rounded-lg text-[11px] max-w-[165px]"
                  title="切换思考深度（下一轮生效；留空跟随 CLI 默认配置）"
                >
                  <Gauge className="w-3 h-3 shrink-0" style={{ color: 'var(--muted)' }} />
                  <select
                    value={activeSession.reasoning_effort || ''}
                    onChange={(e) => handleEffortChange(e.target.value)}
                    className="bg-transparent focus:outline-none m-mono text-[11px] truncate max-w-[130px] h-5 cursor-pointer"
                    style={{ color: 'var(--ink)' }}
                    aria-label="思考深度"
                  >
                    {activeEffortOptions.map((opt) => (
                      <option key={opt.value || 'default'} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <span className="text-[11px] m-mono px-2 py-1 rounded-lg m-tile" style={{ color: 'var(--muted)' }}>
                  {fmtTokens(activeSession.total_input_tokens + activeSession.total_output_tokens)} tok
                </span>

                <button
                  type="button"
                  onClick={() => setDiffOpen((v) => !v)}
                  className={`${diffOpen ? 'm-btn' : 'm-btn-ghost'} px-2.5 py-1 text-xs inline-flex items-center gap-1.5`}
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  <span>Diff</span>
                </button>
              </div>
            </>
          ) : (
            <div className="text-xs" style={{ color: 'var(--muted)' }}>
              选择左侧会话或新建一个 Codex / Claude 交互会话（与 QQ 指令完全共享会话和审批状态）
            </div>
          )}
        </div>

        {/* Body Split: Timeline + Optional Diff Drawer */}
        <div className="relative flex-1 min-h-0 flex overflow-hidden">
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            {/* Scrollable Messages */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
              {messages.length === 0 && !liveRun && (
                <div className="max-w-xl mx-auto mt-10 m-card p-6 text-center space-y-3">
                  <div className="w-10 h-10 rounded-xl m-tile mx-auto flex items-center justify-center">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="text-sm font-semibold">Codex / Claude 双向交互工作台</div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                    基于官方常驻 <span className="m-mono">codex app-server</span> JSON-RPC 与{' '}
                    <span className="m-mono">claude stream-json</span> 协议。支持运行中途实时纠偏（Steer）、
                    优雅打断、双向命令/文件审批、自定义工作目录，并与 QQ 中的 <span className="m-mono">/codex</span>{' '}
                    实时同步。
                  </p>
                </div>
              )}

              {messages.map((m) => {
                if (m.role === 'user' || m.role === 'steer') {
                  return (
                    <div key={m.id} className="flex justify-end">
                      <div
                        className="max-w-[82%] rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap break-words"
                        style={{
                          background: m.role === 'steer' ? 'var(--warn-soft)' : 'var(--solid)',
                          color: m.role === 'steer' ? 'var(--ink)' : 'var(--solid-fg)',
                          border: m.role === 'steer' ? '1px solid var(--warn)' : undefined,
                        }}
                      >
                        {m.role === 'steer' && (
                          <div className="text-[10px] font-semibold mb-1 inline-flex items-center gap-1" style={{ color: 'var(--warn)' }}>
                            <Compass className="w-3 h-3" /> 中途纠偏 Steer
                          </div>
                        )}
                        <div>{m.content}</div>
                      </div>
                    </div>
                  );
                }

                const showReason = Boolean(expandedReasoning[m.id]);
                return (
                  <div key={m.id} className="space-y-2 max-w-[92%]">
                    {/* Collapsible Reasoning */}
                    {m.reasoning && (
                      <div className="m-tile rounded-xl overflow-hidden text-xs">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedReasoning((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                          }
                          className="w-full px-3 py-1.5 flex items-center gap-1.5 cursor-pointer text-left"
                          style={{ color: 'var(--muted)' }}
                        >
                          {showReason ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          <span>思考摘要</span>
                        </button>
                        {showReason && (
                          <div
                            className="px-3 pb-2.5 pt-1.5 border-t"
                            style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
                          >
                            <MarkdownRenderer content={m.reasoning} className="text-[12px]" />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Commands Executed */}
                    {m.commands && m.commands.length > 0 && (
                      <div className="space-y-1.5">
                        {m.commands.map((c, idx) => {
                          const key = `${m.id}-${idx}`;
                          const open = Boolean(expandedCmds[key]);
                          return (
                            <div key={key} className="m-tile rounded-xl overflow-hidden text-xs">
                              <button
                                type="button"
                                onClick={() => setExpandedCmds((prev) => ({ ...prev, [key]: !prev[key] }))}
                                className="w-full px-3 py-1.5 flex items-center justify-between gap-2 cursor-pointer text-left"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Terminal className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} />
                                  <span className="m-mono text-[11.5px] truncate">{c.command}</span>
                                </div>
                                <span
                                  className="text-[10px] m-mono px-1.5 py-0.5 rounded shrink-0"
                                  style={{
                                    background: c.exit_code === 0 ? 'var(--ok-soft)' : c.exit_code != null ? 'var(--err-soft)' : 'var(--card)',
                                    color: c.exit_code === 0 ? 'var(--ok)' : c.exit_code != null ? 'var(--err)' : 'var(--muted)',
                                  }}
                                >
                                  {c.exit_code != null ? `exit ${c.exit_code}` : c.status || 'done'}
                                </span>
                              </button>
                              {open && c.output && (
                                <pre
                                  className="m-mono text-[11px] px-3 py-2 border-t max-h-56 overflow-auto whitespace-pre-wrap break-all"
                                  style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
                                >
                                  {c.output}
                                </pre>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Files Changed */}
                    {m.files && m.files.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {m.files.map((f, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => {
                              if (m.diff_text) setLatestDiff(m.diff_text);
                              setDiffOpen(true);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] m-mono px-2 py-1 rounded-lg m-tile cursor-pointer hover:border-[var(--border-hi)]"
                          >
                            <FileCode2 className="w-3 h-3" style={{ color: 'var(--ok)' }} />
                            <span>{basename(f.path)}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Assistant Body */}
                    <div className="m-card p-4 select-text">
                      <MarkdownRenderer content={m.content || ''} />
                      <div
                        className="mt-2.5 pt-2 border-t flex flex-wrap items-center gap-3 text-[11px] m-mono"
                        style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
                      >
                        <span>{fmtClock(m.created_at)}</span>
                        {m.duration_sec ? <span>{m.duration_sec.toFixed(1)}s</span> : null}
                        {(m.input_tokens || 0) + (m.output_tokens || 0) > 0 ? (
                          <span>
                            {fmtTokens((m.input_tokens || 0) + (m.output_tokens || 0))} tok
                          </span>
                        ) : null}
                        {m.cost_usd ? <span>${m.cost_usd.toFixed(4)}</span> : null}
                        {m.status && m.status !== 'completed' ? (
                          <span style={{ color: 'var(--warn)' }}>{m.status}</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Live Running Stream Card */}
              {liveRun && (
                <div className="space-y-2 max-w-[92%]">
                  <div
                    className="m-card p-4 space-y-3 border"
                    style={{ borderColor: 'var(--border-hi)' }}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full animate-pulse shrink-0" style={{ background: 'var(--ok)' }} />
                        <span className="font-medium truncate">{liveRun.current_action || '执行中...'}</span>
                      </div>
                      <span className="text-[11px] m-mono shrink-0" style={{ color: 'var(--muted)' }}>
                        {liveRun.phase}
                      </span>
                    </div>

                    {liveRun.retry_warning && (
                      <div
                        className="px-3 py-2 rounded-lg text-xs flex items-center gap-2"
                        style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{liveRun.retry_warning}</span>
                      </div>
                    )}

                    {liveRun.streaming_reasoning && (
                      <div
                        className="px-3 py-2 rounded-lg m-tile max-h-32 overflow-y-auto"
                        style={{ color: 'var(--muted)' }}
                      >
                        <MarkdownRenderer content={liveRun.streaming_reasoning} className="text-[11.5px]" />
                      </div>
                    )}

                    {liveRun.commands.length > 0 && (
                      <div className="space-y-1.5">
                        {liveRun.commands.slice(-4).map((c, idx) => (
                          <div key={idx} className="m-tile rounded-lg p-2.5 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11.5px] m-mono">
                              <span className="truncate">$ {c.command}</span>
                              <span style={{ color: c.status === 'running' ? 'var(--ok)' : 'var(--muted)' }}>
                                {c.status === 'running' ? '运行中…' : c.exit_code != null ? `exit ${c.exit_code}` : '完成'}
                              </span>
                            </div>
                            {c.output && (
                              <pre
                                className="m-mono text-[11px] max-h-36 overflow-auto whitespace-pre-wrap break-all pt-1 border-t"
                                style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
                              >
                                {c.output}
                              </pre>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {liveRun.streaming_text && (
                      <MarkdownRenderer content={liveRun.streaming_text} streaming />
                    )}
                  </div>
                </div>
              )}

              <div ref={scrollEndRef} />
            </div>

            {/* Pinned Pending Interaction / Approval Banner */}
            {pendingList.length > 0 && (
              <div className="px-4 sm:px-6 pb-2 space-y-2 shrink-0">
                {pendingList.map((inter) => (
                  <div
                    key={inter.request_id}
                    className="rounded-2xl p-3.5 border space-y-2.5"
                    style={{
                      background: 'var(--card)',
                      borderColor: 'var(--warn)',
                      boxShadow: 'var(--shadow)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--warn)' }}>
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>{inter.title}</span>
                      </div>
                      <span className="text-[10px] m-mono" style={{ color: 'var(--muted)' }}>
                        QQ 与 WebUI 任一端响应即可放行
                      </span>
                    </div>

                    {inter.command && (
                      <pre
                        className="m-mono text-[11.5px] p-2.5 rounded-lg overflow-x-auto"
                        style={{ background: 'var(--tile)', color: 'var(--ink)' }}
                      >
                        {inter.command}
                      </pre>
                    )}

                    {inter.kind !== 'user_input' ? (
                      <>
                        {inter.summary && !inter.command && (
                          <div className="text-xs whitespace-pre-wrap">{inter.summary}</div>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleApproval(inter.request_id, 'accept')}
                            className="m-btn px-3 py-1.5 text-xs inline-flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>允许本次</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApproval(inter.request_id, 'acceptForSession')}
                            className="m-btn-ghost px-3 py-1.5 text-xs"
                          >
                            本会话允许
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApproval(inter.request_id, 'decline')}
                            className="m-btn-ghost px-3 py-1.5 text-xs inline-flex items-center gap-1"
                            style={{ color: 'var(--err)' }}
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>拒绝</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApproval(inter.request_id, 'cancel')}
                            className="m-btn-ghost px-3 py-1.5 text-xs"
                            style={{ color: 'var(--muted)' }}
                          >
                            拒绝并中止
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-3">
                        {(inter.questions || []).map((q) => {
                          const curVal = answerDrafts[inter.request_id]?.[q.id] || '';
                          return (
                            <div key={q.id} className="space-y-1.5">
                              <div className="text-xs font-medium">{q.question}</div>
                              {q.options && q.options.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {q.options.map((opt) => (
                                    <button
                                      key={opt.index}
                                      type="button"
                                      onClick={() =>
                                        setAnswerDrafts((prev) => ({
                                          ...prev,
                                          [inter.request_id]: {
                                            ...(prev[inter.request_id] || {}),
                                            [q.id]: opt.label,
                                          },
                                        }))
                                      }
                                      className={`${curVal === opt.label ? 'm-btn' : 'm-btn-ghost'} px-2.5 py-1 text-xs`}
                                    >
                                      {opt.index}. {opt.label}
                                    </button>
                                  ))}
                                </div>
                              )}
                              <input
                                value={curVal}
                                onChange={(e) =>
                                  setAnswerDrafts((prev) => ({
                                    ...prev,
                                    [inter.request_id]: {
                                      ...(prev[inter.request_id] || {}),
                                      [q.id]: e.target.value,
                                    },
                                  }))
                                }
                                placeholder="或输入自定义回答..."
                                className="w-full m-input px-3 py-1.5 text-xs"
                              />
                            </div>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => handleSubmitUserInput(inter)}
                          className="m-btn px-3.5 py-1.5 text-xs"
                        >
                          提交答复
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Composer */}
            <div className="px-4 sm:px-6 pb-4 pt-2 border-t shrink-0 m-glass-bar" style={{ borderColor: 'var(--border)' }}>
              {attachedImages.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-2">
                  {attachedImages.map((f, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg m-tile"
                    >
                      <ImageIcon className="w-3 h-3" />
                      <span className="max-w-[140px] truncate">{f.name}</span>
                      <button
                        type="button"
                        onClick={() => setAttachedImages((prev) => prev.filter((_, i) => i !== idx))}
                        className="cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-end gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []);
                    if (files.length > 0) setAttachedImages((prev) => [...prev, ...files].slice(0, 4));
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-9 h-9 rounded-xl m-btn-ghost flex items-center justify-center shrink-0"
                  title="附带图片"
                >
                  <ImageIcon className="w-4 h-4" />
                </button>

                <textarea
                  rows={2}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder={
                    isCurrentRunning
                      ? '任务正在执行：直接输入补充要求即可实时中途纠偏（Steer）…'
                      : '输入编程需求或终端指令（Enter 发送，Shift+Enter 换行）…'
                  }
                  className="flex-1 m-input px-3.5 py-2 text-xs leading-relaxed resize-none"
                />

                {isCurrentRunning && (
                  <button
                    type="button"
                    onClick={handleInterrupt}
                    className="h-9 px-3 rounded-xl m-btn-ghost inline-flex items-center gap-1.5 text-xs shrink-0"
                    style={{ color: 'var(--err)' }}
                    title="优雅中止当前轮次并保留会话记忆"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>中止</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={sending || (!prompt.trim() && attachedImages.length === 0)}
                  onClick={handleSend}
                  className="h-9 px-4 rounded-xl m-btn inline-flex items-center gap-1.5 text-xs shrink-0 disabled:opacity-45"
                >
                  {isCurrentRunning ? <Compass className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{isCurrentRunning ? '纠偏' : '发送'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Diff Drawer */}
          {diffOpen && (
            <aside
              className="absolute inset-y-0 right-0 z-20 2xl:static w-[420px] max-w-[85%] 2xl:max-w-[44%] shrink-0 border-l flex flex-col m-glass-bar shadow-xl 2xl:shadow-none"
              style={{ borderColor: 'var(--border)' }}
            >
              <div className="px-3.5 py-2.5 border-b flex items-center justify-between text-xs" style={{ borderColor: 'var(--border)' }}>
                <div className="flex items-center gap-1.5 font-semibold">
                  <GitCompare className="w-3.5 h-3.5" />
                  <span>实时代码 Diff</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDiffOpen(false)}
                  className="w-6 h-6 rounded-md m-tile flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex-1 overflow-auto">
                <DiffViewer diff={latestDiff} />
              </div>
            </aside>
          )}
        </div>
      </div>

      {/* New Session Modal */}
      {newModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setNewModalOpen(false)}
        >
          <div className="w-full max-w-md m-card p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">新建交互式 CLI 会话</div>
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                className="w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1.5">
                <label style={{ color: 'var(--muted)' }}>智能体引擎</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['codex', 'claude'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setNewProvider(p);
                        if (p === 'claude' && (newEffort === 'none' || newEffort === 'minimal')) {
                          setNewEffort('');
                        } else if (p === 'codex' && newEffort === 'max') {
                          setNewEffort('xhigh');
                        }
                      }}
                      className={`${newProvider === p ? 'm-btn' : 'm-btn-ghost'} py-2 text-xs font-medium`}
                    >
                      {p === 'codex' ? 'Codex (app-server)' : 'Claude (stream-json)'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label style={{ color: 'var(--muted)' }}>权限档位</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['full-auto', '全自动'],
                      ['ask', '双向审批'],
                      ['readonly', '只读'],
                    ] as const
                  ).map(([m, lbl]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setNewMode(m)}
                      className={`${newMode === m ? 'm-btn' : 'm-btn-ghost'} py-1.5 text-xs`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label style={{ color: 'var(--muted)' }}>工作目录</label>
                <div className="flex gap-2">
                  <input
                    value={newCwd}
                    onChange={(e) => setNewCwd(e.target.value)}
                    placeholder="默认项目根目录"
                    className="flex-1 m-input px-3 py-1.5 m-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => openDirBrowser('new', newCwd)}
                    className="m-btn-ghost px-3 py-1.5 text-xs shrink-0"
                  >
                    浏览
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label style={{ color: 'var(--muted)' }}>模型（可选，留空跟随 CLI 默认）</label>
                <input
                  value={newModel}
                  onChange={(e) => setNewModel(e.target.value)}
                  placeholder={newProvider === 'codex' ? '留空或填写 Codex 模型 ID' : '留空或填写 sonnet / opus'}
                  className="w-full m-input px-3 py-1.5 m-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label style={{ color: 'var(--muted)' }}>思考深度（可选，留空跟随 CLI 默认）</label>
                <select
                  value={newEffort}
                  onChange={(e) => setNewEffort(e.target.value)}
                  className="w-full m-input px-3 py-1.5 m-mono text-xs cursor-pointer"
                >
                  {newSessionEffortOptions.map((opt) => (
                    <option key={opt.value || 'default'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setNewModalOpen(false)} className="m-btn-ghost px-3.5 py-1.5 text-xs">
                取消
              </button>
              <button type="button" onClick={handleCreateSession} className="m-btn px-4 py-1.5 text-xs">
                创建并进入
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Directory Picker Modal */}
      {dirModalTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setDirModalTarget(null)}
        >
          <div className="w-full max-w-lg m-card p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">选择工作目录</div>
              <button
                type="button"
                onClick={() => setDirModalTarget(null)}
                className="w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {dirParent && (
                <button
                  type="button"
                  onClick={() => navigateDir(dirParent)}
                  className="m-btn-ghost px-2.5 py-1.5 inline-flex items-center gap-1 shrink-0"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                  <span>上级</span>
                </button>
              )}
              <div className="flex-1 m-tile px-3 py-1.5 rounded-lg m-mono truncate">{dirPath || '磁盘列表'}</div>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-1 border rounded-xl p-2" style={{ borderColor: 'var(--border)' }}>
              {dirLoading ? (
                <div className="py-8 text-center text-xs" style={{ color: 'var(--muted)' }}>
                  加载中…
                </div>
              ) : dirEntries.length === 0 ? (
                <div className="py-8 text-center text-xs" style={{ color: 'var(--muted)' }}>
                  当前目录下没有子文件夹
                </div>
              ) : (
                dirEntries.map((d) => (
                  <button
                    key={d.path}
                    type="button"
                    onClick={() => navigateDir(d.path)}
                    className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-[var(--tile)] flex items-center gap-2 text-xs cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} />
                    <span className="truncate">{d.name}</span>
                  </button>
                ))
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDirModalTarget(null)} className="m-btn-ghost px-3.5 py-1.5 text-xs">
                取消
              </button>
              <button
                type="button"
                disabled={!dirPath}
                onClick={confirmPickedDir}
                className="m-btn px-4 py-1.5 text-xs disabled:opacity-45"
              >
                使用此目录
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
