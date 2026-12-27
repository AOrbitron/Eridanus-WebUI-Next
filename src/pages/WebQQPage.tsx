import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  MessageCircle,
  Users,
  Smile,
  Image as ImageIcon,
  AtSign,
  History,
  PanelRight,
  Undo2,
  Reply,
  Moon,
  Sun,
  ArrowLeft,
  X,
  RefreshCw,
} from 'lucide-react';
import { api, authUrl, resolveMediaSrc } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

interface PeerItem {
  peer_type: 'group' | 'private';
  peer_id: string;
  name: string;
  member_count?: number;
  avatar?: string;
  last_message?: string;
  last_sender?: string;
  last_timestamp?: number;
  unread?: number;
  cached_only?: boolean;
}

const SafeQQImage: React.FC<{ src: string; alt?: string; onZoom: (s: string) => void }> = ({
  src,
  alt = '图片',
  onZoom,
}) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span
        className="inline-flex items-center px-2 py-1 rounded text-[11px] my-0.5"
        style={{ background: 'var(--qq-hover)', color: 'var(--qq-muted)' }}
      >
        [图片已过期或不可访问]
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onClick={() => onZoom(src)}
      onError={() => setFailed(true)}
      className="max-w-[220px] max-h-[220px] rounded-lg cursor-zoom-in block my-1 object-contain"
    />
  );
};

function fmtShortTime(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toTimeString().slice(0, 5);
  }
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export const WebQQPage: React.FC = () => {
  const { theme, toggleTheme, pushToast } = useAppStore();
  const navigate = useNavigate();

  const [proto, setProto] = useState<any>(null);
  const [groups, setGroups] = useState<PeerItem[]>([]);
  const [friends, setFriends] = useState<PeerItem[]>([]);
  const [tab, setTab] = useState<'all' | 'group' | 'private'>('all');
  const [peerSearch, setPeerSearch] = useState('');
  const [activePeer, setActivePeer] = useState<PeerItem | null>(null);
  const activePeerRef = useRef<PeerItem | null>(null);

  const [messages, setMessages] = useState<any[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [pullingRemote, setPullingRemote] = useState(false);

  const [showRightPanel, setShowRightPanel] = useState(true);
  const [groupDetail, setGroupDetail] = useState<{ members: any[]; announcements: any[] }>({
    members: [],
    announcements: [],
  });
  const [memberSearch, setMemberSearch] = useState('');

  // Composer state
  const [draft, setDraft] = useState('');
  const [replyTarget, setReplyTarget] = useState<any>(null);
  const [atList, setAtList] = useState<{ uid: string; name: string }[]>([]);
  const [sending, setSending] = useState(false);
  const [mfaceOpen, setMfaceOpen] = useState(false);
  const [mfaceItems, setMfaceItems] = useState<any[]>([]);
  const [mfaceSearch, setMfaceSearch] = useState('');
  const [lightboxImg, setLightboxImg] = useState('');

  const imgInputRef = useRef<HTMLInputElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const skipNextAutoScrollRef = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    const el = scrollAreaRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    } else {
      endRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  };

  useEffect(() => {
    activePeerRef.current = activePeer;
  }, [activePeer]);

  const loadConversations = async () => {
    try {
      const [conv, p] = await Promise.all([api.getWebQQConversations(), api.getProtocolInfo()]);
      setProto(p);
      const gs: PeerItem[] = conv.groups || [];
      const fs: PeerItem[] = conv.friends || [];
      setGroups(gs);
      setFriends(fs);
      if (!activePeerRef.current) {
        const first = gs[0] || fs[0] || null;
        if (first) setActivePeer(first);
      }
    } catch (e: any) {
      pushToast(e.message || '加载 QQ 会话列表失败', 'error');
    }
  };

  useEffect(() => {
    loadConversations();
    api.getMfaceList().then((r) => setMfaceItems(r.items || [])).catch(() => {});

    // Real-time WebQQ SSE
    const es = new EventSource(authUrl('/api/webqq/stream'));
    es.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse((ev as MessageEvent).data);
        const cur = activePeerRef.current;
        if (cur && cur.peer_type === msg.peer_type && cur.peer_id === String(msg.peer_id)) {
          setMessages((prev) => {
            if (prev.some((x) => x.id === msg.id)) return prev;
            return [...prev, msg];
          });
          api.markWebQQRead(cur.peer_type, cur.peer_id).catch(() => {});
        }
        const updateList = (list: PeerItem[]) =>
          list
            .map((item) => {
              if (item.peer_type === msg.peer_type && item.peer_id === String(msg.peer_id)) {
                const isCur = cur && cur.peer_type === item.peer_type && cur.peer_id === item.peer_id;
                return {
                  ...item,
                  last_message: msg.raw_text,
                  last_sender: msg.sender_name,
                  last_timestamp: msg.timestamp,
                  unread: isCur || msg.is_self ? 0 : (item.unread || 0) + 1,
                };
              }
              return item;
            })
            .sort((a, b) => (b.last_timestamp || 0) - (a.last_timestamp || 0));

        if (msg.peer_type === 'group') setGroups(updateList);
        else setFriends(updateList);
      } catch {
        // ignore
      }
    });

    es.addEventListener('recall', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data);
        setMessages((prev) =>
          prev.map((m) =>
            m.message_id && String(m.message_id) === String(d.message_id)
              ? { ...m, recalled: true }
              : m,
          ),
        );
      } catch {
        // ignore
      }
    });

    return () => es.close();
  }, []);

  const loadMessages = async (peer: PeerItem, pullRemote = false) => {
    if (pullRemote) setPullingRemote(true);
    else setLoadingMsgs(true);
    try {
      const res = await api.getWebQQMessages(peer.peer_type, peer.peer_id, {
        limit: 80,
        pull_remote: pullRemote,
      });
      setMessages(res.messages || []);
      if (pullRemote) {
        if (res.remote_error) pushToast(res.remote_error, 'error');
        else pushToast(`已同步 ${res.remote_pulled || 0} 条云端历史记录至本地缓存`, 'success');
      }
      await api.markWebQQRead(peer.peer_type, peer.peer_id);
      if (peer.peer_type === 'group') {
        setGroups((prev) =>
          prev.map((g) => (g.peer_id === peer.peer_id ? { ...g, unread: 0 } : g)),
        );
      } else {
        setFriends((prev) =>
          prev.map((f) => (f.peer_id === peer.peer_id ? { ...f, unread: 0 } : f)),
        );
      }
    } catch (e: any) {
      pushToast(e.message || '加载消息失败', 'error');
    } finally {
      setLoadingMsgs(false);
      setPullingRemote(false);
    }
  };

  const loadOlderCached = async () => {
    if (!activePeer || !messages.length) return;
    const oldestTs = messages[0]?.timestamp;
    if (!oldestTs) return;
    const el = scrollAreaRef.current;
    const prevHeight = el?.scrollHeight || 0;
    try {
      const res = await api.getWebQQMessages(activePeer.peer_type, activePeer.peer_id, {
        limit: 50,
        before_ts: oldestTs,
      });
      const older = res.messages || [];
      if (!older.length) {
        pushToast('本地缓存已到最早一条，可点击右上角拉取云端历史', 'info');
        return;
      }
      skipNextAutoScrollRef.current = true;
      setMessages((prev) => [...older, ...prev]);
      window.requestAnimationFrame(() => {
        if (el) {
          el.scrollTop = el.scrollHeight - prevHeight;
        }
      });
    } catch (e: any) {
      pushToast(e.message || '加载更早缓存失败', 'error');
    }
  };

  useEffect(() => {
    if (!activePeer) return;
    setReplyTarget(null);
    setAtList([]);
    loadMessages(activePeer, false);
    if (activePeer.peer_type === 'group') {
      api
        .getWebQQGroupDetail(activePeer.peer_id)
        .then((res) =>
          setGroupDetail({
            members: res.members || [],
            announcements: res.announcements || [],
          }),
        )
        .catch(() => setGroupDetail({ members: [], announcements: [] }));
    } else {
      setGroupDetail({ members: [], announcements: [] });
    }
  }, [activePeer?.peer_type, activePeer?.peer_id]);

  useLayoutEffect(() => {
    if (loadingMsgs) return;
    if (skipNextAutoScrollRef.current) {
      skipNextAutoScrollRef.current = false;
      return;
    }
    scrollToBottom();
    const raf = window.requestAnimationFrame(scrollToBottom);
    const t1 = window.setTimeout(scrollToBottom, 80);
    const t2 = window.setTimeout(scrollToBottom, 260);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [messages, loadingMsgs, activePeer?.peer_type, activePeer?.peer_id]);

  const handleSend = async (extra?: { image_path?: string; mface_name?: string }) => {
    if (!activePeer) return;
    const text = draft.trim();
    if (!text && !extra?.image_path && !extra?.mface_name) return;
    setSending(true);
    try {
      const res = await api.sendWebQQMessage({
        type: activePeer.peer_type,
        id: activePeer.peer_id,
        text: extra ? '' : text,
        reply_id: replyTarget?.message_id || undefined,
        at_list: atList.map((a) => a.uid),
        ...extra,
      });
      if (res.data) {
        setMessages((prev) => (prev.some((x) => x.id === res.data.id) ? prev : [...prev, res.data]));
      }
      if (!extra) {
        setDraft('');
        setReplyTarget(null);
        setAtList([]);
      }
      setMfaceOpen(false);
    } catch (e: any) {
      pushToast(e.message || '发送失败', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activePeer) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const up = await api.uploadChatFile(fd);
      const path = up.files?.[0]?.path;
      if (path) {
        await handleSend({ image_path: path });
      }
    } catch (err: any) {
      pushToast(err.message || '图片发送失败', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleRecall = async (msg: any) => {
    if (!activePeer || !msg.message_id) return;
    try {
      await api.recallWebQQMessage(activePeer.peer_type, activePeer.peer_id, String(msg.message_id));
      pushToast('已发送撤回请求', 'success');
    } catch (e: any) {
      pushToast(e.message || '撤回失败', 'error');
    }
  };

  const allPeers = useMemo(() => {
    const src = tab === 'group' ? groups : tab === 'private' ? friends : [...groups, ...friends];
    const kw = peerSearch.trim().toLowerCase();
    return src
      .filter((p) => !kw || p.name.toLowerCase().includes(kw) || p.peer_id.includes(kw))
      .sort((a, b) => (b.last_timestamp || 0) - (a.last_timestamp || 0));
  }, [groups, friends, tab, peerSearch]);

  const totalUnread = useMemo(
    () => [...groups, ...friends].reduce((sum, x) => sum + (x.unread || 0), 0),
    [groups, friends],
  );

  const filteredMembers = useMemo(() => {
    const kw = memberSearch.trim().toLowerCase();
    return groupDetail.members.filter(
      (m) =>
        !kw ||
        (m.card || '').toLowerCase().includes(kw) ||
        (m.nickname || '').toLowerCase().includes(kw) ||
        String(m.user_id).includes(kw),
    );
  }, [groupDetail.members, memberSearch]);

  const filteredMfaces = useMemo(() => {
    const kw = mfaceSearch.trim().toLowerCase();
    return mfaceItems.filter(
      (m) => !kw || m.filename.toLowerCase().includes(kw) || m.label.toLowerCase().includes(kw),
    );
  }, [mfaceItems, mfaceSearch]);

  const renderSegments = (msg: any) => {
    const segs: any[] = Array.isArray(msg.segments) ? msg.segments : [];
    if (!segs.length) return <span className="whitespace-pre-wrap break-words">{msg.raw_text}</span>;
    return (
      <div className="space-y-1.5 break-words">
        {segs.map((s, idx) => {
          const t = s.type;
          const d = s.data || {};
          if (t === 'text') {
            return (
              <span key={idx} className="whitespace-pre-wrap">
                {d.text}
              </span>
            );
          }
          if (t === 'at') {
            return (
              <span
                key={idx}
                className="px-1 py-0.5 rounded text-[11px] mx-0.5"
                style={{ background: 'rgba(0,153,255,0.18)', color: '#38bdf8' }}
              >
                @{d.name || d.qq}
              </span>
            );
          }
          if (t === 'reply') {
            return (
              <div
                key={idx}
                className="text-[11px] px-2 py-1 rounded border-l-2 mb-1"
                style={{ background: 'var(--qq-hover)', borderColor: '#0099ff', color: 'var(--qq-muted)' }}
              >
                引用消息 #{d.id}
              </div>
            );
          }
          if (t === 'image' || t === 'mface') {
            const src = resolveMediaSrc(d.url || d.file || '');
            return <SafeQQImage key={idx} src={src} alt={d.summary || '图片'} onZoom={setLightboxImg} />;
          }
          return (
            <span key={idx} className="text-[11px] opacity-75">
              [{t}]
            </span>
          );
        })}
      </div>
    );
  };

  const botAvatar = proto?.uin
    ? `https://q1.qlogo.cn/g?b=qq&nk=${proto.uin}&s=100`
    : '/eridanus-logo.png';

  return (
    <div
      className="flex h-full w-full overflow-hidden text-xs"
      style={{ background: 'var(--qq-chat)', color: 'var(--qq-ink)' }}
    >
      {/* 1. QQ NT Mini Function Rail */}
      <div
        className="w-14 shrink-0 border-r flex flex-col items-center justify-between py-3.5 select-none"
        style={{ background: 'var(--qq-rail)', borderColor: 'var(--qq-border)' }}
      >
        <div className="flex flex-col items-center gap-4">
          <div className="relative" title={proto?.nickname || proto?.uin || 'Bot'}>
            <img
              src={botAvatar}
              alt="Bot"
              className="w-9 h-9 rounded-full object-cover border"
              style={{ borderColor: 'var(--qq-border)' }}
            />
            <span
              className="w-2.5 h-2.5 rounded-full absolute -bottom-0.5 -right-0.5 border-2"
              style={{
                background: proto?.connected ? '#22c55e' : '#9ca3af',
                borderColor: 'var(--qq-rail)',
              }}
            />
          </div>

          <button
            type="button"
            onClick={() => setTab('all')}
            title="全部消息"
            className="relative w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer"
            style={{
              background: tab === 'all' ? 'var(--qq-hover)' : 'transparent',
              color: tab === 'all' ? '#0099ff' : 'var(--qq-muted)',
            }}
          >
            <MessageCircle className="w-5 h-5" />
            {totalUnread > 0 && (
              <span className="absolute -top-1 -right-1 px-1.5 text-[10px] rounded-full text-white font-bold bg-[#ef4444]">
                {totalUnread > 99 ? '99+' : totalUnread}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTab('group')}
            title="群聊"
            className="w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer"
            style={{
              background: tab === 'group' ? 'var(--qq-hover)' : 'transparent',
              color: tab === 'group' ? '#0099ff' : 'var(--qq-muted)',
            }}
          >
            <Users className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setTab('private')}
            title="好友"
            className="w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer"
            style={{
              background: tab === 'private' ? 'var(--qq-hover)' : 'transparent',
              color: tab === 'private' ? '#0099ff' : 'var(--qq-muted)',
            }}
          >
            <AtSign className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={loadConversations}
            title="刷新会话列表"
            className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer hover:bg-[var(--qq-hover)]"
            style={{ color: 'var(--qq-muted)' }}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            title="切换明暗"
            className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer hover:bg-[var(--qq-hover)]"
            style={{ color: 'var(--qq-muted)' }}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            title="返回总览"
            className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer hover:bg-[var(--qq-hover)]"
            style={{ color: 'var(--qq-muted)' }}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 2. QQ NT Session List */}
      <div
        className="w-64 shrink-0 border-r flex flex-col"
        style={{ background: 'var(--qq-list)', borderColor: 'var(--qq-border)' }}
      >
        <div className="p-3 border-b space-y-2" style={{ borderColor: 'var(--qq-border)' }}>
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--qq-muted)' }}
            />
            <input
              value={peerSearch}
              onChange={(e) => setPeerSearch(e.target.value)}
              placeholder="搜索群聊、好友或号码"
              className="w-full pl-8 pr-3 py-1.5 rounded-md text-xs focus:outline-none"
              style={{ background: 'var(--qq-hover)', color: 'var(--qq-ink)' }}
            />
          </div>
          <div className="flex gap-1 text-[11px]">
            {(
              [
                ['all', `全部 ${groups.length + friends.length}`],
                ['group', `群聊 ${groups.length}`],
                ['private', `好友 ${friends.length}`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className="flex-1 py-1 rounded cursor-pointer"
                style={{
                  background: tab === k ? 'var(--qq-active)' : 'transparent',
                  color: tab === k ? '#0099ff' : 'var(--qq-muted)',
                }}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {allPeers.map((p) => {
            const act =
              activePeer?.peer_type === p.peer_type && activePeer?.peer_id === p.peer_id;
            return (
              <button
                key={`${p.peer_type}:${p.peer_id}`}
                type="button"
                onClick={() => setActivePeer(p)}
                className="w-full text-left px-3 py-2.5 flex items-center gap-2.5 cursor-pointer transition-colors hover:bg-[var(--qq-hover)]"
                style={{ background: act ? 'var(--qq-active)' : undefined }}
              >
                <img
                  src={p.avatar}
                  alt={p.name}
                  className="w-10 h-10 rounded-full object-cover shrink-0 bg-neutral-500/20"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-medium truncate">{p.name}</span>
                    <span className="text-[11px] m-mono shrink-0" style={{ color: 'var(--qq-muted)' }}>
                      {fmtShortTime(p.last_timestamp)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-0.5">
                    <span className="text-[11px] truncate" style={{ color: 'var(--qq-muted)' }}>
                      {p.last_sender ? `${p.last_sender}: ` : ''}
                      {p.last_message || (p.cached_only ? '本地历史缓存' : p.peer_id)}
                    </span>
                    {(p.unread || 0) > 0 && (
                      <span className="px-1.5 text-[10px] rounded-full text-white font-semibold bg-[#ef4444] shrink-0">
                        {(p.unread || 0) > 99 ? '99+' : p.unread}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
          {allPeers.length === 0 && (
            <div className="py-12 text-center px-4" style={{ color: 'var(--qq-muted)' }}>
              暂无会话（协议端连上后自动同步群列表、好友列表）
            </div>
          )}
        </div>
      </div>

      {/* 3. QQ NT Main Chat Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {activePeer ? (
          <>
            {/* Top Bar */}
            <div
              className="h-13 px-4 border-b flex items-center justify-between gap-3 shrink-0"
              style={{ background: 'var(--qq-panel)', borderColor: 'var(--qq-border)' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-semibold truncate">{activePeer.name}</span>
                {activePeer.member_count ? (
                  <span className="text-xs m-mono" style={{ color: 'var(--qq-muted)' }}>
                    ({activePeer.member_count})
                  </span>
                ) : (
                  <span className="text-xs m-mono" style={{ color: 'var(--qq-muted)' }}>
                    {activePeer.peer_id}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {proto && (
                  <span
                    className="hidden sm:inline px-2 py-0.5 rounded text-[11px] m-mono"
                    style={{ background: 'var(--qq-hover)', color: 'var(--qq-muted)' }}
                  >
                    {proto.protocol_label}
                    {proto.impl_name ? ` · ${proto.impl_name}` : ''}
                  </span>
                )}
                <button
                  type="button"
                  disabled={pullingRemote}
                  onClick={() => loadMessages(activePeer, true)}
                  className="px-2.5 py-1 rounded flex items-center gap-1 cursor-pointer hover:opacity-80"
                  style={{ background: 'var(--qq-hover)', color: 'var(--qq-ink)' }}
                  title="调用协议端拉取云端历史消息并写入本地缓存"
                >
                  <History className={`w-3.5 h-3.5 ${pullingRemote ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">{pullingRemote ? '拉取中…' : '同步云端历史'}</span>
                </button>
                {activePeer.peer_type === 'group' && (
                  <button
                    type="button"
                    onClick={() => setShowRightPanel((v) => !v)}
                    className="w-8 h-8 rounded flex items-center justify-center cursor-pointer"
                    style={{ background: 'var(--qq-hover)' }}
                    title="显示/隐藏群信息栏"
                  >
                    <PanelRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Messages Stream */}
            <div ref={scrollAreaRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              <div className="text-center">
                <button
                  type="button"
                  onClick={loadOlderCached}
                  className="px-3 py-1 rounded-full text-[11px] cursor-pointer hover:underline"
                  style={{ background: 'var(--qq-hover)', color: 'var(--qq-muted)' }}
                >
                  加载更早缓存记录
                </button>
              </div>

              {loadingMsgs ? (
                <div className="py-12 text-center" style={{ color: 'var(--qq-muted)' }}>
                  读取本地缓存消息中…
                </div>
              ) : (
                messages.map((m, idx) => {
                  if (m.recalled) {
                    return (
                      <div key={m.id || idx} className="text-center">
                        <span
                          className="px-3 py-0.5 rounded text-[11px]"
                          style={{ background: 'var(--qq-hover)', color: 'var(--qq-muted)' }}
                        >
                          {m.sender_name || m.sender_id} 撤回了一条消息
                        </span>
                      </div>
                    );
                  }
                  const avatarUrl = m.sender_id
                    ? `https://q1.qlogo.cn/g?b=qq&nk=${m.sender_id}&s=40`
                    : botAvatar;
                  return (
                    <div
                      key={m.id || idx}
                      className={`group flex items-start gap-2.5 ${m.is_self ? 'flex-row-reverse' : ''}`}
                    >
                      <img
                        src={m.is_self ? botAvatar : avatarUrl}
                        alt=""
                        className="w-8 h-8 rounded-full object-cover shrink-0 bg-neutral-500/20"
                      />
                      <div className={`max-w-[74%] space-y-1 flex flex-col ${m.is_self ? 'items-end' : 'items-start'}`}>
                        <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--qq-muted)' }}>
                          {m.sender_role === 'owner' && (
                            <span className="px-1 rounded text-[10px]" style={{ background: 'rgba(234,179,8,0.2)', color: '#eab308' }}>
                              群主
                            </span>
                          )}
                          {m.sender_role === 'admin' && (
                            <span className="px-1 rounded text-[10px]" style={{ background: 'rgba(56,189,248,0.18)', color: '#38bdf8' }}>
                              管理员
                            </span>
                          )}
                          <span>{m.sender_name || m.sender_id}</span>
                          <span className="m-mono">{fmtShortTime(m.timestamp)}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {m.is_self && m.message_id && (
                            <button
                              type="button"
                              onClick={() => handleRecall(m)}
                              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--qq-hover)] cursor-pointer"
                              title="撤回"
                            >
                              <Undo2 className="w-3.5 h-3.5" style={{ color: 'var(--qq-muted)' }} />
                            </button>
                          )}
                          <div
                            className="px-3.5 py-2 rounded-xl leading-relaxed"
                            style={
                              m.is_self
                                ? { background: 'var(--qq-self)', color: '#ffffff' }
                                : {
                                    background: 'var(--qq-bubble)',
                                    border: '1px solid var(--qq-border)',
                                  }
                            }
                          >
                            {renderSegments(m)}
                          </div>
                          {!m.is_self && m.message_id && (
                            <button
                              type="button"
                              onClick={() => setReplyTarget(m)}
                              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--qq-hover)] cursor-pointer"
                              title="引用回复"
                            >
                              <Reply className="w-3.5 h-3.5" style={{ color: 'var(--qq-muted)' }} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            {/* QQ NT Composer */}
            <div
              className="border-t relative shrink-0"
              style={{ background: 'var(--qq-panel)', borderColor: 'var(--qq-border)' }}
            >
              {/* Mface Quick Picker Popover */}
              {mfaceOpen && (
                <div
                  className="absolute bottom-full left-3 mb-2 w-80 sm:w-96 rounded-xl border shadow-xl p-3 space-y-2 z-20"
                  style={{ background: 'var(--qq-panel)', borderColor: 'var(--qq-border)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      value={mfaceSearch}
                      onChange={(e) => setMfaceSearch(e.target.value)}
                      placeholder={`搜 Mface 表情 (${mfaceItems.length})…`}
                      className="flex-1 px-2.5 py-1 rounded text-xs focus:outline-none"
                      style={{ background: 'var(--qq-hover)', color: 'var(--qq-ink)' }}
                    />
                    <button type="button" onClick={() => setMfaceOpen(false)} className="cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 max-h-56 overflow-y-auto">
                    {filteredMfaces.slice(0, 80).map((mf) => (
                      <button
                        key={mf.filename}
                        type="button"
                        onClick={() => handleSend({ mface_name: mf.filename })}
                        title={mf.filename}
                        className="p-1 rounded hover:bg-[var(--qq-hover)] cursor-pointer flex flex-col items-center"
                      >
                        <img
                          src={authUrl(mf.url)}
                          alt={mf.label}
                          loading="lazy"
                          className="w-12 h-12 object-contain rounded"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Toolbar */}
              <div
                className="px-4 py-2 flex items-center justify-between"
                style={{ color: 'var(--qq-muted)' }}
              >
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setMfaceOpen((v) => !v)}
                    className="hover:opacity-100 cursor-pointer flex items-center gap-1"
                    title="发送 Mface 表情"
                  >
                    <Smile className="w-4 h-4" />
                    <span>Mface</span>
                  </button>
                  <input
                    ref={imgInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImagePick}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => imgInputRef.current?.click()}
                    className="hover:opacity-100 cursor-pointer flex items-center gap-1"
                    title="发送图片"
                  >
                    <ImageIcon className="w-4 h-4" />
                    <span>图片</span>
                  </button>
                </div>
                <span className="text-[11px] m-mono">Enter 发送 · Shift+Enter 换行</span>
              </div>

              {/* Reply & @ Chips */}
              {(replyTarget || atList.length > 0) && (
                <div className="px-4 pb-1 flex items-center gap-1.5 flex-wrap text-[11px]">
                  {replyTarget && (
                    <span
                      className="px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                      style={{ background: 'var(--qq-hover)' }}
                    >
                      引用：{replyTarget.sender_name}
                      <button type="button" onClick={() => setReplyTarget(null)} className="cursor-pointer">
                        ×
                      </button>
                    </span>
                  )}
                  {atList.map((a) => (
                    <span
                      key={a.uid}
                      className="px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                      style={{ background: 'rgba(0,153,255,0.16)', color: '#38bdf8' }}
                    >
                      @{a.name}
                      <button
                        type="button"
                        onClick={() => setAtList((p) => p.filter((x) => x.uid !== a.uid))}
                        className="cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <textarea
                rows={3}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={`以 Bot 账号向「${activePeer.name}」发送消息…`}
                className="w-full px-4 py-1 bg-transparent text-xs focus:outline-none resize-none"
                style={{ color: 'var(--qq-ink)' }}
              />
              <div className="px-4 pb-3 flex justify-end">
                <button
                  type="button"
                  disabled={sending || !draft.trim()}
                  onClick={() => handleSend()}
                  className="px-5 py-1.5 rounded-md text-xs font-medium text-white cursor-pointer disabled:opacity-45"
                  style={{ background: '#0099ff' }}
                >
                  {sending ? '发送中…' : '发送'}
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center" style={{ color: 'var(--qq-muted)' }}>
            请从左侧选择一个群聊或好友会话
          </div>
        )}
      </div>

      {/* 4. QQ NT Collapsible Right Group Panel */}
      {showRightPanel && activePeer?.peer_type === 'group' && (
        <div
          className="hidden xl:flex w-56 shrink-0 border-l flex-col"
          style={{ background: 'var(--qq-panel)', borderColor: 'var(--qq-border)' }}
        >
          <div className="p-3.5 border-b space-y-2" style={{ borderColor: 'var(--qq-border)' }}>
            <div className="font-semibold">群公告</div>
            <div className="text-[11px] leading-relaxed max-h-28 overflow-y-auto" style={{ color: 'var(--qq-muted)' }}>
              {groupDetail.announcements.length > 0
                ? groupDetail.announcements[0].content
                : '暂无群公告或当前协议端未返回公告'}
            </div>
          </div>

          <div className="p-3 flex-1 flex flex-col min-h-0 space-y-2">
            <div className="font-semibold flex items-center justify-between">
              <span>群聊成员 {groupDetail.members.length || activePeer.member_count || ''}</span>
            </div>
            <input
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="搜索成员，点击 @"
              className="w-full px-2.5 py-1 rounded text-[11px] focus:outline-none"
              style={{ background: 'var(--qq-hover)', color: 'var(--qq-ink)' }}
            />
            <div className="flex-1 overflow-y-auto space-y-1">
              {filteredMembers.slice(0, 200).map((mb) => {
                const displayName = mb.card || mb.nickname || mb.user_id;
                return (
                  <button
                    key={mb.user_id}
                    type="button"
                    onClick={() => {
                      if (!atList.some((x) => x.uid === mb.user_id)) {
                        setAtList((p) => [...p, { uid: mb.user_id, name: displayName }]);
                      }
                    }}
                    className="w-full text-left px-1.5 py-1 rounded flex items-center justify-between gap-1.5 hover:bg-[var(--qq-hover)] cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={mb.avatar}
                        alt=""
                        loading="lazy"
                        className="w-5 h-5 rounded-full object-cover shrink-0"
                      />
                      <span className="truncate text-[11px]">{displayName}</span>
                    </div>
                    {mb.role === 'owner' && (
                      <span className="px-1 rounded text-[10px] shrink-0" style={{ background: 'rgba(234,179,8,0.18)', color: '#eab308' }}>
                        群主
                      </span>
                    )}
                    {mb.role === 'admin' && (
                      <span className="px-1 rounded text-[10px] shrink-0" style={{ background: 'rgba(56,189,248,0.18)', color: '#38bdf8' }}>
                        管理
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{ background: 'rgba(0,0,0,0.82)' }}
          onClick={() => setLightboxImg('')}
        >
          <img src={lightboxImg} alt="放大预览" className="max-w-full max-h-full rounded-xl object-contain" />
        </div>
      )}
    </div>
  );
};
