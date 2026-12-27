import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutGrid,
  MessageSquare,
  MessagesSquare,
  FlaskConical,
  SmilePlus,
  Cpu,
  UserRoundCog,
  Terminal,
  Database,
  Globe,
  CalendarClock,
  FileSliders,
  SlidersHorizontal,
  BookOpen,
  Users,
  Sparkles,
  ServerCog,
  Info,
  ExternalLink,
  Search,
  Sun,
  Moon,
  ChevronLeft,
  LogOut,
  KeyRound,
  Menu,
  X,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { api, setAuthToken } from '@/lib/api';
import { GlitchSweepOverlay } from './CanvasEffects';
import { CommandPalette } from './CommandPalette';
import { ToastHost } from './ToastHost';
import { ProfileModal } from './ProfileModal';

interface NavItem {
  to: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  external?: boolean;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: '工作台',
    items: [
      { to: '/dashboard', label: '总览', icon: LayoutGrid },
      { to: '/chat', label: '主人对话', icon: MessageSquare },
      { to: '/webqq', label: 'WebQQ', icon: MessagesSquare },
    ],
  },
  {
    title: '能力调度',
    items: [
      { to: '/models', label: '模型快切', icon: Cpu },
      { to: '/personas', label: '人设卡', icon: UserRoundCog },
      { to: '/sandbox', label: '测试沙箱', icon: FlaskConical },
      { to: '/mface', label: '表情工坊', icon: SmilePlus },
      { to: '/functions', label: '功能开关', icon: SlidersHorizontal },
      { to: '/live2d', label: 'Live2D 舞台', icon: Sparkles },
    ],
  },
  {
    title: '观测运营',
    items: [
      { to: '/logs', label: '实时日志', icon: Terminal },
      { to: '/databases', label: '数据库', icon: Database },
      { to: '/qzone', label: 'QQ 空间', icon: Globe },
      { to: '/schedules', label: '定时计划', icon: CalendarClock },
      { to: '/users', label: '用户档案', icon: Users },
    ],
  },
  {
    title: '系统配置',
    items: [
      { to: '/config', label: '配置中心', icon: FileSliders },
      { to: '/menu', label: '帮助菜单', icon: BookOpen },
      { to: '/ops', label: '系统运维', icon: ServerCog },
      { to: '/about', label: '关于', icon: Info },
      {
        to: 'https://eridanus-doc.vercel.app',
        label: '官方文档',
        icon: ExternalLink,
        external: true,
      },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': '总览',
  '/chat': '主人对话',
  '/webqq': 'WebQQ',
  '/live2d': 'Live2D 舞台',
  '/models': '模型快切',
  '/personas': '人设卡',
  '/sandbox': '测试沙箱',
  '/mface': '表情工坊',
  '/functions': '功能开关',
  '/logs': '实时日志',
  '/databases': '数据库',
  '/qzone': 'QQ 空间',
  '/schedules': '定时计划',
  '/users': '用户档案',
  '/config': '配置中心',
  '/menu': '帮助菜单',
  '/ops': '系统运维',
  '/about': '关于',
};

export const AppLayout: React.FC = () => {
  const {
    theme,
    toggleTheme,
    sidebarCollapsed,
    toggleSidebar,
    setCmdOpen,
    glitchPulse,
    account,
    setAuth,
    pushToast,
    audioTrack,
    setAudioTrack,
  } = useAppStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [proto, setProto] = useState<any>(null);
  const [reloading, setReloading] = useState(false);

  const isWebQQ = location.pathname === '/webqq';

  useEffect(() => {
    let alive = true;
    const loadProto = async () => {
      try {
        const res = await api.getProtocolInfo();
        if (alive) setProto(res);
      } catch {
        // ignore transient poll error
      }
    };
    loadProto();
    const timer = window.setInterval(loadProto, 20000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setAuthToken('');
    localStorage.removeItem('saved_account');
    localStorage.removeItem('saved_password');
    setAuth(false, '');
    navigate('/login');
  };

  const handleHotReload = async () => {
    setReloading(true);
    try {
      const res = await api.reloadPlugins();
      pushToast(res.message || '插件热重载完成', 'success');
    } catch (e: any) {
      pushToast(e.message || '热重载失败', 'error');
    } finally {
      setReloading(false);
    }
  };

  const protoLabel = proto?.impl_name
    ? `${proto.protocol_label || proto.protocol_type} · ${proto.impl_name}`
    : proto?.protocol_label || '协议检测中';

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between select-none">
      <div className="p-3 space-y-4 overflow-y-auto flex-1">
        {/* Brand + Collapse Toggle */}
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/eridanus-logo.png"
              alt="Eridanus"
              className="w-8 h-8 rounded-xl shrink-0 object-contain p-0.5 border"
              style={{ borderColor: 'var(--border)', background: 'var(--tile)' }}
            />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="text-sm font-bold tracking-tight truncate">Eridanus</div>
                <div className="text-[11px] m-mono truncate" style={{ color: 'var(--muted)' }}>
                  {proto?.impl_name || proto?.protocol_label || 'WebUI'}
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? '展开侧栏' : '折叠侧栏'}
            className="hidden md:flex w-7 h-7 rounded-lg m-tile items-center justify-center cursor-pointer shrink-0"
          >
            <ChevronLeft
              className="w-3.5 h-3.5 transition-transform"
              style={{ transform: sidebarCollapsed ? 'rotate(180deg)' : 'rotate(0deg)' }}
            />
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="md:hidden w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav className="space-y-3.5 text-xs" aria-label="主导航">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              {!sidebarCollapsed && (
                <div
                  className="px-2.5 text-[11px] font-medium"
                  style={{ color: 'var(--muted)' }}
                >
                  {group.title}
                </div>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                if (item.external) {
                  return (
                    <a
                      key={item.to}
                      href={item.to}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={item.label}
                      className={`w-full flex items-center ${
                        sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-2.5'
                      } py-2 rounded-xl transition-colors hover:bg-[var(--tile)]`}
                      style={{ color: 'var(--ink)' }}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!sidebarCollapsed && (
                        <span className="text-[10px] m-mono" style={{ color: 'var(--muted)' }}>
                          ↗
                        </span>
                      )}
                    </a>
                  );
                }
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={item.label}
                    className={({ isActive }) =>
                      `w-full flex items-center ${
                        sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-2.5'
                      } py-2 rounded-xl transition-colors ${
                        isActive ? 'font-semibold' : 'font-medium hover:bg-[var(--tile)]'
                      }`
                    }
                    style={({ isActive }) => ({
                      background: isActive ? 'var(--solid)' : undefined,
                      color: isActive ? 'var(--solid-fg)' : 'var(--ink)',
                    })}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom Dynamic Protocol Status & Account Bar */}
      <div className="p-3 border-t space-y-2 text-xs" style={{ borderColor: 'var(--border)' }}>
        <div className="m-tile px-2.5 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: proto?.connected ? 'var(--ok)' : 'var(--muted)' }}
            />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="font-medium truncate">{protoLabel}</div>
                <div className="text-[11px] m-mono truncate" style={{ color: 'var(--muted)' }}>
                  {proto?.connected
                    ? `${proto.rtt_ms ?? '-'}ms · ${proto.group_count ?? 0}群`
                    : '未连接'}
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? '切至浅色' : '切至深色'}
            className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 cursor-pointer hover:bg-[var(--card)]"
            style={{ color: 'var(--muted)' }}
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>

        {!sidebarCollapsed && (
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="flex items-center gap-1.5 text-[11px] hover:underline cursor-pointer truncate"
              style={{ color: 'var(--muted)' }}
            >
              <KeyRound className="w-3 h-3 shrink-0" />
              <span className="truncate">{account || 'eridanus'}</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="退出登录"
              className="flex items-center gap-1 text-[11px] hover:underline cursor-pointer shrink-0"
              style={{ color: 'var(--muted)' }}
            >
              <LogOut className="w-3 h-3" />
              <span>退出</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const pageTitle = ROUTE_TITLES[location.pathname] || 'Eridanus';

  return (
    <div className="flex h-screen w-full overflow-hidden" style={{ background: 'var(--bg)' }}>
      {/* Desktop Sidebar */}
      <aside
        className="hidden md:flex flex-col shrink-0 border-r transition-all duration-200"
        style={{
          width: sidebarCollapsed ? 68 : 228,
          background: 'var(--sidebar)',
          borderColor: 'var(--border)',
        }}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex"
          style={{ background: 'rgba(0,0,0,0.4)' }}
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="w-64 h-full border-r"
            style={{ background: 'var(--sidebar)', borderColor: 'var(--border)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {!isWebQQ && (
          <header
            className="h-14 px-4 sm:px-5 border-b flex items-center justify-between gap-3 shrink-0"
            style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="md:hidden w-8 h-8 rounded-lg m-tile flex items-center justify-center cursor-pointer"
                aria-label="打开导航"
              >
                <Menu className="w-4 h-4" />
              </button>
              <h1 className="text-sm font-semibold truncate">{pageTitle}</h1>
              {proto?.connected && (
                <span
                  className="hidden lg:inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full m-tile m-mono"
                  style={{ color: 'var(--muted)' }}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--ok)' }} />
                  {protoLabel}
                  {proto.nickname ? ` · ${proto.nickname}` : ''}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                className="m-tile px-3 py-1.5 flex items-center gap-2 cursor-pointer"
                style={{ color: 'var(--muted)' }}
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">搜索配置、页面</span>
                <kbd
                  className="m-mono text-[11px] px-1 rounded"
                  style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
                >
                  Ctrl K
                </kbd>
              </button>
              <button
                type="button"
                disabled={reloading}
                onClick={handleHotReload}
                className="hidden sm:inline-flex items-center gap-1.5 m-btn-ghost px-3 py-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`} />
                <span>热重载</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/ops')}
                className="m-btn px-3.5 py-1.5 font-medium"
              >
                运维
              </button>
            </div>
          </header>
        )}

        <main className={`flex-1 min-h-0 ${isWebQQ ? 'overflow-hidden' : 'overflow-y-auto'}`}>
          <Outlet />
        </main>

        {/* Global Floating Music Bar (when music card played in Master Chat) */}
        {audioTrack && (
          <div
            className="px-4 py-2 border-t flex items-center justify-between gap-3 text-xs shrink-0"
            style={{ background: 'var(--card)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {audioTrack.cover ? (
                <img src={audioTrack.cover} alt="" className="w-8 h-8 rounded-lg object-cover" />
              ) : (
                <div className="w-8 h-8 rounded-lg m-tile flex items-center justify-center">
                  <Volume2 className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <div className="font-medium truncate">{audioTrack.name}</div>
                <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                  {audioTrack.artist || '音乐卡片'}
                </div>
              </div>
            </div>
            <audio src={audioTrack.url} controls autoPlay className="h-8 max-w-xs" />
            <button
              type="button"
              onClick={() => setAudioTrack(null)}
              className="w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <GlitchSweepOverlay pulse={glitchPulse} theme={theme} />
      <CommandPalette />
      <ToastHost />
      <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />
    </div>
  );
};
