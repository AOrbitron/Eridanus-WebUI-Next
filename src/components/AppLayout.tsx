import React, { useEffect, useRef, useState } from 'react';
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
  TerminalSquare,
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
  ChevronDown,
  ChevronRight,
  LogOut,
  KeyRound,
  UserCircle2,
  Menu,
  X,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { api, setAuthToken } from '@/lib/api';
import { GlobalAmbientBackdrop, GlitchSweepOverlay } from './CanvasEffects';
import { CommandPalette } from './CommandPalette';
import { ToastHost } from './ToastHost';
import { ProfileModal } from './ProfileModal';

interface NavItem {
  to: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  external?: boolean;
}

interface NavGroup {
  id: string;
  title: string;
  collapsible?: boolean;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'workspace',
    title: '工作台',
    collapsible: false,
    items: [
      { to: '/dashboard', label: '总览', icon: LayoutGrid },
      { to: '/chat', label: '主人对话', icon: MessageSquare },
      { to: '/webqq', label: 'WebQQ', icon: MessagesSquare },
      { to: '/cli', label: 'CLI 工作台', icon: TerminalSquare },
    ],
  },
  {
    id: 'system',
    title: '系统配置',
    collapsible: true,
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
  {
    id: 'ai',
    title: '能力调度',
    collapsible: true,
    items: [
      { to: '/models', label: '模型快切', icon: Cpu },
      { to: '/personas', label: '人设卡', icon: UserRoundCog },
      { to: '/functions', label: '功能开关', icon: SlidersHorizontal },
      { to: '/mface', label: '表情工坊', icon: SmilePlus },
      { to: '/sandbox', label: '测试沙箱', icon: FlaskConical },
      { to: '/live2d', label: 'Live2D 舞台', icon: Sparkles },
    ],
  },
  {
    id: 'observe',
    title: '观测运营',
    collapsible: true,
    items: [
      { to: '/logs', label: '实时日志', icon: Terminal },
      { to: '/databases', label: '数据库', icon: Database },
      { to: '/users', label: '用户档案', icon: Users },
      { to: '/schedules', label: '定时计划', icon: CalendarClock },
      { to: '/qzone', label: 'QQ 空间', icon: Globe },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': '总览',
  '/chat': '主人对话',
  '/webqq': 'WebQQ',
  '/cli': 'CLI 工作台',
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

const NAV_GROUPS_STORAGE_KEY = 'eridanus_nav_groups_v2';

function loadInitialOpenGroups(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(NAV_GROUPS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  // 默认展开系统配置，折叠能力调度与观测运营，保持左侧清爽透气
  return { system: true, ai: false, observe: false };
}

export const AppLayout: React.FC = () => {
  const {
    theme,
    toggleTheme,
    backdrop,
    setBackdrop,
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
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(loadInitialOpenGroups);
  const [proto, setProto] = useState<any>(null);
  const [reloading, setReloading] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  const isWebQQ = location.pathname === '/webqq';
  const isFullHeightPane = isWebQQ || location.pathname === '/cli';

  // 访问折叠分组内的路由时自动展开对应分组
  useEffect(() => {
    const owner = NAV_GROUPS.find(
      (g) => g.collapsible && g.items.some((i) => !i.external && location.pathname.startsWith(i.to)),
    );
    if (owner && !openGroups[owner.id]) {
      setOpenGroups((prev) => {
        const next = { ...prev, [owner.id]: true };
        try {
          localStorage.setItem(NAV_GROUPS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    }
  }, [location.pathname]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [accountMenuOpen]);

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
    const timer = window.setInterval(loadProto, 60000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem('eridanus_nav_groups', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setAuthToken('');
    localStorage.removeItem('saved_account');
    localStorage.removeItem('saved_password');
    setAuth(false, '', false);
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
      <div className="p-3.5 space-y-5 overflow-y-auto flex-1">
        {/* Brand + Collapse Toggle */}
        <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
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

        {/* Breathable Accordion Navigation */}
        <nav className="space-y-4 text-[13px]" aria-label="主导航">
          {NAV_GROUPS.map((group) => {
            const isOpen = sidebarCollapsed || !group.collapsible || Boolean(openGroups[group.id]);
            const hasActiveChild = group.items.some(
              (i) => !i.external && location.pathname.startsWith(i.to),
            );
            return (
              <div key={group.id} className="space-y-1.5">
                {!sidebarCollapsed &&
                  (group.collapsible ? (
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      className="w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between text-xs font-medium cursor-pointer hover:bg-[var(--tile)] transition-colors"
                      style={{ color: hasActiveChild ? 'var(--ink)' : 'var(--muted)' }}
                    >
                      <span className="flex items-center gap-1.5">
                        {isOpen ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        <span>{group.title}</span>
                      </span>
                      <span className="text-[11px] m-mono opacity-75">{group.items.length}</span>
                    </button>
                  ) : (
                    <div
                      className="px-2.5 pb-0.5 text-[11px] font-medium"
                      style={{ color: 'var(--muted)' }}
                    >
                      {group.title}
                    </div>
                  ))}

                {isOpen && (
                  <div className="space-y-1">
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
                              sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-3'
                            } py-2.5 rounded-xl transition-colors hover:bg-[var(--tile)]`}
                            style={{ color: 'var(--ink)' }}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <Icon className="w-4 h-4 shrink-0" />
                              {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                            </span>
                            {!sidebarCollapsed && (
                              <span className="text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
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
                              sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-3'
                            } py-2.5 rounded-xl transition-colors ${
                              isActive ? 'font-semibold' : 'font-normal hover:bg-[var(--tile)]'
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
                )}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Bottom Calm Protocol Status Pill Only */}
      <div className="p-3.5 border-t text-xs" style={{ borderColor: 'var(--border)' }}>
        <div className="m-tile px-3 py-2.5 flex items-center gap-2.5 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ background: proto?.connected ? 'var(--ok)' : 'var(--muted)' }}
          />
          {!sidebarCollapsed && (
            <div className="min-w-0 flex-1">
              <div className="font-medium truncate">{protoLabel}</div>
              <div className="text-[11px] m-mono truncate" style={{ color: 'var(--muted)' }}>
                {proto?.connected
                  ? `${proto.transport_mode || '在线'} · ${proto.group_count ?? 0}群`
                  : '未连接'}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const pageTitle = ROUTE_TITLES[location.pathname] || 'Eridanus';

  return (
    <div className="relative flex h-screen w-full overflow-hidden">
      {/* Persistent Full-Viewport Ambient Background (ASCII Jellyfish / Clean) */}
      <GlobalAmbientBackdrop backdrop={backdrop} theme={theme} />

      {/* Desktop Sidebar */}
      <aside
        className="relative z-10 hidden md:flex flex-col shrink-0 border-r transition-all duration-200 m-glass-bar"
        style={{
          width: sidebarCollapsed ? 68 : 236,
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
            className="w-64 h-full border-r m-glass-bar"
            style={{ borderColor: 'var(--border)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col overflow-hidden">
        {!isWebQQ && (
          <header
            className="h-14 px-4 sm:px-6 border-b flex items-center justify-between gap-3 shrink-0 m-glass-bar"
            style={{ borderColor: 'var(--border)' }}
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
              <h1 className="text-[15px] font-semibold truncate">{pageTitle}</h1>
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
                className="m-tile px-3 py-1.5 flex items-center gap-2 cursor-pointer hover:border-[var(--border-hi)]"
                style={{ color: 'var(--muted)' }}
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden md:inline">搜索配置、页面</span>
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
                title="热重载全部插件"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`} />
                <span>热重载</span>
              </button>

              {/* Global Full-Site Ambient Background Switcher */}
              <div className="hidden lg:flex items-center p-0.5 rounded-full m-tile text-[11px]">
                {(
                  [
                    ['jellyfish', 'ASCII 水母'],
                    ['clean', '纯净'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setBackdrop(k)}
                    className={`${backdrop === k ? 'm-btn' : ''} px-2.5 py-1 rounded-full cursor-pointer transition-colors`}
                    style={backdrop === k ? undefined : { color: 'var(--muted)' }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={toggleTheme}
                title={theme === 'dark' ? '切至浅色主题' : '切至深色主题'}
                className="w-8 h-8 rounded-full m-btn-ghost flex items-center justify-center shrink-0"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              {/* Prominent Top-Right Account Dropdown Menu */}
              <div className="relative" ref={accountMenuRef}>
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((o) => !o)}
                  className="m-btn px-3.5 py-1.5 font-medium inline-flex items-center gap-1.5"
                  aria-expanded={accountMenuOpen}
                  title="账户菜单"
                >
                  <UserCircle2 className="w-4 h-4 shrink-0" />
                  <span className="max-w-[96px] truncate">{account || '管理员'}</span>
                  <ChevronDown
                    className="w-3.5 h-3.5 transition-transform"
                    style={{ transform: accountMenuOpen ? 'rotate(180deg)' : undefined }}
                  />
                </button>

                {accountMenuOpen && (
                  <div
                    className="absolute right-0 mt-2 w-52 m-card p-1.5 z-40 space-y-0.5 text-xs"
                    style={{ boxShadow: 'var(--shadow-lg)' }}
                  >
                    <div
                      className="px-3 py-2 border-b mb-1"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <div className="font-semibold truncate">{account || '管理员'}</div>
                      <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                        WebUI 管理员账户
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setProfileOpen(true);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl flex items-center gap-2.5 hover:bg-[var(--tile)] cursor-pointer transition-colors"
                    >
                      <KeyRound className="w-4 h-4 shrink-0" />
                      <span>修改账户密码</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        navigate('/ops');
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl flex items-center gap-2.5 hover:bg-[var(--tile)] cursor-pointer transition-colors"
                    >
                      <ServerCog className="w-4 h-4 shrink-0" />
                      <span>系统运维中心</span>
                    </button>
                    <div
                      className="lg:hidden px-2 py-1.5 border-y my-1 space-y-1"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <div className="px-1 text-[10px]" style={{ color: 'var(--muted)' }}>
                        全站背景动效
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {(
                          [
                            ['jellyfish', '水母'],
                            ['clean', '纯净'],
                          ] as const
                        ).map(([k, lbl]) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setBackdrop(k)}
                            className={`${backdrop === k ? 'm-btn' : 'm-tile'} py-1 text-center cursor-pointer`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full text-left px-3 py-2 rounded-xl flex items-center gap-2.5 hover:bg-[var(--tile)] cursor-pointer transition-colors"
                      style={{ color: 'var(--err)' }}
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      <span>退出登录</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>
        )}

        <main className={`flex-1 min-h-0 ${isFullHeightPane ? 'overflow-hidden' : 'overflow-y-auto'}`}>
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
