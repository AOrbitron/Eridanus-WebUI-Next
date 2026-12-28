import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, FileCode2, ArrowRight, Terminal, Sparkles } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { api } from '@/lib/api';

const QUICK_ROUTES = [
  { label: '总览', path: '/dashboard', hint: '运行态、协议端遥测、统计曲线' },
  { label: '主人对话', path: '/chat', hint: 'WebUI 虚拟频道对话' },
  { label: 'WebQQ', path: '/webqq', hint: 'QQ NT 实时群聊、缓存历史消息' },
  { label: 'CLI 工作台', path: '/cli', hint: 'Codex / Claude 实时流式编程、双向审批、中途纠偏' },
  { label: '配置中心', path: '/config', hint: '嵌套 YAML 表单、源码校验、跨文件搜索' },
  { label: '模型快切', path: '/models', hint: '动态拉取上游 /models 热切换' },
  { label: '人设卡', path: '/personas', hint: '文本人设、PNG 角色卡热切换' },
  { label: '实时日志', path: '/logs', hint: 'SSE 毫秒级实时日志终端' },
  { label: '数据库', path: '/databases', hint: '10 库实时容量、可视化增删改查' },
  { label: 'QQ 空间', path: '/qzone', hint: 'Cookie 状态、定时开关、手动发说说' },
  { label: '定时计划', path: '/schedules', hint: '静态推送、AI 动态任务计划表' },
  { label: '测试沙箱', path: '/sandbox', hint: '群聊/私聊隔离测试、协议抓包' },
  { label: '表情工坊', path: '/mface', hint: '批量导入、去重、重命名 Mface' },
  { label: 'Live2D 舞台', path: '/live2d', hint: 'Cubism 4 模型互动、流式口型同步' },
  { label: '功能开关', path: '/functions', hint: 'LLM Tools、Skills 热启停' },
  { label: '帮助菜单', path: '/menu', hint: '分页菜单可视化编辑' },
  { label: '用户档案', path: '/users', hint: '用户权限、Token 统计、用户画像' },
  { label: '系统运维', path: '/ops', hint: '纯重启、热重载插件、Git 智能更新' },
];

export const CommandPalette: React.FC = () => {
  const { cmdOpen, setCmdOpen } = useAppStore();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [yamlHits, setYamlHits] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen(!useAppStore.getState().cmdOpen);
      } else if (e.key === 'Escape' && useAppStore.getState().cmdOpen) {
        setCmdOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setCmdOpen]);

  useEffect(() => {
    if (!cmdOpen) {
      setQuery('');
      setYamlHits([]);
      return;
    }
  }, [cmdOpen]);

  useEffect(() => {
    const kw = query.trim();
    if (!cmdOpen || kw.length < 2) {
      setYamlHits([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.searchYamlFull(kw);
        setYamlHits((res.results || []).slice(0, 12));
      } catch {
        setYamlHits([]);
      } finally {
        setSearching(false);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [query, cmdOpen]);

  if (!cmdOpen) return null;

  const kw = query.trim().toLowerCase();
  const routeMatches = QUICK_ROUTES.filter(
    (r) => !kw || r.label.toLowerCase().includes(kw) || r.hint.toLowerCase().includes(kw),
  ).slice(0, 8);

  const go = (path: string) => {
    setCmdOpen(false);
    navigate(path);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
      style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
      onClick={() => setCmdOpen(false)}
    >
      <div
        className="w-full max-w-xl m-card overflow-hidden"
        style={{ boxShadow: 'var(--shadow-lg)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b" style={{ borderColor: 'var(--border)' }}>
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索页面，或输入 2 个以上字符跨文件检索 YAML 键名、注释、值..."
            className="flex-1 bg-transparent text-sm focus:outline-none"
            style={{ color: 'var(--ink)' }}
          />
          <kbd className="m-mono text-[11px] px-1.5 py-0.5 rounded m-tile" style={{ color: 'var(--muted)' }}>
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3 text-xs">
          {routeMatches.length > 0 && (
            <div className="space-y-1">
              <div className="px-2.5 py-1 text-[11px] font-medium" style={{ color: 'var(--muted)' }}>
                快速导航
              </div>
              {routeMatches.map((r) => (
                <button
                  key={r.path}
                  type="button"
                  onClick={() => go(r.path)}
                  className="w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 hover:bg-[var(--tile)] cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} />
                    <div className="min-w-0">
                      <div className="font-medium truncate">{r.label}</div>
                      <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                        {r.hint}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} />
                </button>
              ))}
            </div>
          )}

          {(searching || yamlHits.length > 0) && (
            <div className="space-y-1">
              <div className="px-2.5 py-1 text-[11px] font-medium flex items-center justify-between" style={{ color: 'var(--muted)' }}>
                <span>配置文件命中（键名 / 注释 / 值）</span>
                {searching && <span className="m-mono">搜索中…</span>}
              </div>
              {yamlHits.map((h, i) => (
                <button
                  key={`${h.file}-${h.path}-${i}`}
                  type="button"
                  onClick={() =>
                    go(`/config?file=${encodeURIComponent(h.file)}&path=${encodeURIComponent(h.path)}`)
                  }
                  className="w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 hover:bg-[var(--tile)] cursor-pointer transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <FileCode2 className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: 'var(--muted)' }} />
                    <div className="min-w-0">
                      <div className="m-mono font-medium truncate">
                        {h.file} → {h.path}
                      </div>
                      {h.comment && (
                        <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                          {h.comment}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="m-mono text-[11px] px-2 py-0.5 rounded m-tile max-w-[140px] truncate shrink-0">
                    {String(h.value)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {routeMatches.length === 0 && !searching && yamlHits.length === 0 && (
            <div className="py-8 text-center flex flex-col items-center gap-2" style={{ color: 'var(--muted)' }}>
              <Terminal className="w-5 h-5 opacity-50" />
              <span>未找到匹配结果</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
