import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Trash2, Download, Search, FileText, Radio } from 'lucide-react';
import { api, authUrl } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

interface LogRow {
  id: number;
  timestamp: string;
  time: string;
  level: string;
  module: string;
  category?: string;
  message: string;
}

export const LogsPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [tab, setTab] = useState<'live' | 'archive'>('live');

  // Live SSE state
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [connected, setConnected] = useState(false);
  const [paused, setPaused] = useState(false);
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [keyword, setKeyword] = useState('');
  const pausedRef = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);

  // Historical file state (inherited /api/diagnosis)
  const [files, setFiles] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState('');
  const [archiveRaw, setArchiveRaw] = useState('');
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveKeyword, setArchiveKeyword] = useState('');
  const [archiveLevel, setArchiveLevel] = useState('ALL');

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const es = new EventSource(authUrl('/api/logs/stream'));
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.addEventListener('snapshot', (ev) => {
      try {
        const arr = JSON.parse((ev as MessageEvent).data);
        if (Array.isArray(arr)) setLogs(arr);
      } catch {
        // ignore
      }
    });
    es.addEventListener('log', (ev) => {
      if (pausedRef.current) return;
      try {
        const item = JSON.parse((ev as MessageEvent).data);
        setLogs((prev) => [...prev.slice(-1199), item]);
      } catch {
        // ignore
      }
    });
    return () => es.close();
  }, []);

  useEffect(() => {
    if (!paused && tab === 'live') {
      endRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [logs, paused, tab]);

  const loadFiles = async () => {
    try {
      const res = await api.getLogFiles();
      const list = (res.files || []).slice().reverse();
      setFiles(list);
      if (list.length > 0 && !selectedFile) {
        setSelectedFile(list[0]);
      }
    } catch (e: any) {
      pushToast(e.message || '获取日志文件列表失败', 'error');
    }
  };

  useEffect(() => {
    if (tab === 'archive') loadFiles();
  }, [tab]);

  useEffect(() => {
    if (tab !== 'archive' || !selectedFile) return;
    (async () => {
      setArchiveLoading(true);
      try {
        const content = await api.getLogFileContent(selectedFile);
        setArchiveRaw(typeof content === 'string' ? content : JSON.stringify(content, null, 2));
      } catch (e: any) {
        pushToast(e.message || '读取日志失败', 'error');
      } finally {
        setArchiveLoading(false);
      }
    })();
  }, [tab, selectedFile]);

  const filteredLive = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return logs.filter((l) => {
      if (levelFilter === 'FUNC') {
        if (l.category !== 'func' && !l.message.includes('[FUNC]') && !l.message.includes('调用函数')) return false;
      } else if (levelFilter === 'SERVER') {
        if (l.category !== 'server' && !l.message.includes('[SERVER]') && !l.message.includes('WebUI')) return false;
      } else if (levelFilter !== 'ALL' && l.level !== levelFilter) {
        return false;
      }
      if (
        kw &&
        !l.message.toLowerCase().includes(kw) &&
        !l.module.toLowerCase().includes(kw) &&
        !(l.category || '').toLowerCase().includes(kw) &&
        !l.timestamp.toLowerCase().includes(kw)
      ) {
        return false;
      }
      return true;
    });
  }, [logs, levelFilter, keyword]);

  const archiveLines = useMemo(() => {
    const kw = archiveKeyword.trim().toLowerCase();
    return archiveRaw.split('\n').filter((line) => {
      if (!line.trim()) return false;
      if (archiveLevel !== 'ALL' && !line.includes(` - ${archiveLevel} - `)) return false;
      if (kw && !line.toLowerCase().includes(kw)) return false;
      return true;
    });
  }, [archiveRaw, archiveKeyword, archiveLevel]);

  const downloadText = (filename: string, text: string) => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 sm:p-6 max-w-[1440px] mx-auto space-y-4">
      <div className="m-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <div className="m-tile p-1 flex">
            <button
              type="button"
              onClick={() => setTab('live')}
              className={`${tab === 'live' ? 'm-btn' : ''} px-3 py-1 rounded-full inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>实时流</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('archive')}
              className={`${tab === 'archive' ? 'm-btn' : ''} px-3 py-1 rounded-full inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>历史日志文件</span>
            </button>
          </div>
          {tab === 'live' && (
            <div className="flex items-center gap-2">
              <span
                className="px-2.5 py-1 rounded-full m-tile m-mono"
                style={{ color: connected ? 'var(--ok)' : 'var(--warn)' }}
              >
                {connected ? (paused ? '已暂停滚屏' : 'SSE 已连接') : '重连中…'}
              </span>
              <span className="m-mono" style={{ color: 'var(--muted)' }}>
                {filteredLive.length} / {logs.length} 条
              </span>
            </div>
          )}
        </div>

        {tab === 'live' ? (
          <div className="flex items-center gap-2 flex-wrap">
            {['ALL', 'INFO', 'WARNING', 'ERROR', 'FUNC', 'SERVER'].map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => setLevelFilter(lv)}
                className={`${levelFilter === lv ? 'm-btn' : 'm-btn-ghost'} px-2.5 py-1`}
              >
                {lv}
              </button>
            ))}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="筛选模块或内容…"
                className="m-input pl-8 pr-3 py-1 w-48"
              />
            </div>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="m-btn-ghost px-3 py-1 inline-flex items-center gap-1"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{paused ? '恢复' : '暂停'}</span>
            </button>
            <button
              type="button"
              onClick={() => setLogs([])}
              className="m-btn-ghost px-2.5 py-1"
              title="清空当前视窗"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                downloadText(
                  `eridanus-live-${Date.now()}.log`,
                  filteredLive.map((l) => `${l.timestamp} - ${l.module} - ${l.level} - ${l.message}`).join('\n'),
                )
              }
              className="m-btn-ghost px-2.5 py-1"
              title="导出当前过滤日志"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={selectedFile}
              onChange={(e) => setSelectedFile(e.target.value)}
              className="m-input px-3 py-1.5 m-mono"
            >
              {files.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            {['ALL', 'INFO', 'WARNING', 'ERROR'].map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => setArchiveLevel(lv)}
                className={`${archiveLevel === lv ? 'm-btn' : 'm-btn-ghost'} px-2.5 py-1`}
              >
                {lv}
              </button>
            ))}
            <input
              value={archiveKeyword}
              onChange={(e) => setArchiveKeyword(e.target.value)}
              placeholder="过滤关键词…"
              className="m-input px-3 py-1.5 w-44"
            />
            <button
              type="button"
              onClick={() => downloadText(selectedFile || 'eridanus.log', archiveLines.join('\n'))}
              className="m-btn px-3 py-1.5 inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>下载</span>
            </button>
          </div>
        )}
      </div>

      {/* Terminal Output Box */}
      <div className="m-card p-4">
        {tab === 'live' ? (
          <div className="m-tile p-3.5 m-mono text-xs h-[calc(100vh-230px)] min-h-[420px] overflow-y-auto space-y-1.5">
            {filteredLive.map((l, idx) => {
              const col =
                l.level === 'ERROR' || l.level === 'CRITICAL'
                  ? 'var(--err)'
                  : l.level === 'WARNING'
                    ? 'var(--warn)'
                    : 'var(--ok)';
              return (
                <div key={`${l.id}-${idx}`} className="flex items-start gap-2.5 leading-relaxed break-all">
                  <span className="shrink-0 select-none" style={{ color: 'var(--muted)' }}>
                    {l.time}
                  </span>
                  <span className="shrink-0 font-semibold w-14" style={{ color: col }}>
                    {l.level}
                  </span>
                  <span className="shrink-0 max-w-[160px] truncate" style={{ color: 'var(--muted)' }}>
                    [{l.module}{l.category && l.category !== 'default' ? `:${l.category.toUpperCase()}` : ''}]
                  </span>
                  <span className="whitespace-pre-wrap flex-1">{l.message}</span>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>
        ) : (
          <div className="m-tile p-3.5 m-mono text-xs h-[calc(100vh-230px)] min-h-[420px] overflow-y-auto space-y-1">
            {archiveLoading ? (
              <div className="py-12 text-center" style={{ color: 'var(--muted)' }}>
                正在读取日志文件…
              </div>
            ) : (
              archiveLines.slice(-1500).map((line, i) => {
                const isErr = line.includes(' - ERROR - ') || line.includes('Traceback');
                const isWarn = line.includes(' - WARNING - ');
                return (
                  <div
                    key={i}
                    className="whitespace-pre-wrap break-all leading-relaxed"
                    style={{ color: isErr ? 'var(--err)' : isWarn ? 'var(--warn)' : 'var(--ink)' }}
                  >
                    {line}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};
