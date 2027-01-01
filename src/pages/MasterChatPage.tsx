import React, { useEffect, useRef, useState } from 'react';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';
import {
  Paperclip,
  Trash2,
  ArrowUpRight,
  Download,
  Music2,
  File as FileIcon,
  MessageSquareText,
  User,
  Users,
  X,
} from 'lucide-react';
import { api, authUrl, resolveMediaSrc, wsUrl } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

type ChatMode = 'private' | 'group';

const CHAT_MODE_KEY = 'eridanus_master_chat_mode';
const PRIVATE_ACTIONS = new Set(['send_private_msg', 'send_private_forward_msg', 'upload_private_file']);
const GROUP_ACTIONS = new Set(['send_group_msg', 'send_group_forward_msg', 'upload_group_file']);

interface ChatMsg {
  role: 'start' | 'end';
  message_id: number;
  message: any;
  chat_mode?: ChatMode;
  source?: string;
  replyContent?: string | null;
}

function inferMsgMode(msg: ChatMsg): ChatMode {
  if (msg.chat_mode === 'private' || msg.chat_mode === 'group') return msg.chat_mode;
  const action = String(msg.message?.action || '').toLowerCase();
  if (PRIVATE_ACTIONS.has(action)) return 'private';
  if (GROUP_ACTIONS.has(action)) return 'group';
  if (msg.message?.message_type === 'private') return 'private';
  if (msg.message?.message_type === 'group') return 'group';
  return 'group';
}

function extractSegs(msg: ChatMsg): any[] {
  if (Array.isArray(msg.message)) return msg.message.filter((x) => x && x.type);
  const action = String(msg.message?.action || '').toLowerCase();
  const params = msg.message?.params || {};
  if (action === 'send_private_forward_msg' || action === 'send_group_forward_msg') {
    const nodes = Array.isArray(params.messages) ? params.messages : [];
    return nodes.length ? [{ type: 'forward', data: { content: nodes } }] : [];
  }
  if (action === 'upload_private_file' || action === 'upload_group_file') {
    const file = params.file || params.url || '';
    if (!file) return [];
    return [{ type: 'file', data: { file, name: params.name || params.file_name || '' } }];
  }
  const inner = params.message;
  if (Array.isArray(inner)) return inner;
  if (typeof inner === 'string') return [{ type: 'text', data: { text: inner } }];
  return [];
}

function formatForwardNodeText(node: any): string {
  if (typeof node === 'string') return node;
  const content = node?.data?.content ?? node?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((seg: any) => {
        if (typeof seg === 'string') return seg;
        if (seg?.type === 'text') return String(seg.data?.text || '');
        if (seg?.type === 'image') return '[图片]';
        if (seg?.type === 'mface') return String(seg.data?.summary || '[表情]');
        if (seg?.type === 'file') return `[文件] ${seg.data?.name || ''}`.trim();
        return '';
      })
      .filter(Boolean)
      .join('');
  }
  return JSON.stringify(node, null, 2);
}

const ChatImage: React.FC<{ src: string; alt?: string; onZoom: (s: string) => void }> = ({
  src,
  alt = '图片',
  onZoom,
}) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span
        className="inline-flex items-center px-2.5 py-1 rounded-lg m-tile text-[11px] my-1"
        style={{ color: 'var(--muted)' }}
      >
        [图片不可访问]
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      onClick={() => onZoom(src)}
      onError={() => setFailed(true)}
      className="max-w-[260px] max-h-[260px] rounded-xl cursor-zoom-in object-contain"
    />
  );
};

const MusicCard: React.FC<{ data: any }> = ({ data }) => {
  const { setAudioTrack } = useAppStore();
  const [info, setInfo] = useState<any>(null);

  useEffect(() => {
    if (data?.type === 'custom') {
      setInfo({
        title: data.title || '自定义音频',
        desc: '',
        musicUrl: data.audio,
        preview: data.image,
      });
    } else if (data?.type && data?.id) {
      api
        .getMusicInfo(data.type, data.id)
        .then((res) => {
          if (!res.error) setInfo(res);
        })
        .catch(() => {});
    }
  }, [data]);

  if (!info) return <div className="text-[11px] opacity-70">[加载音乐卡片…]</div>;

  return (
    <button
      type="button"
      onClick={() =>
        info.musicUrl &&
        setAudioTrack({
          name: info.title || '未知歌曲',
          artist: info.desc || '',
          url: info.musicUrl,
          cover: info.preview,
        })
      }
      className="m-tile p-2.5 flex items-center gap-3 text-left cursor-pointer hover:opacity-90 max-w-xs"
    >
      {info.preview ? (
        <img src={info.preview} alt="" className="w-11 h-11 rounded-lg object-cover shrink-0" />
      ) : (
        <div className="w-11 h-11 rounded-lg m-card flex items-center justify-center shrink-0">
          <Music2 className="w-5 h-5" />
        </div>
      )}
      <div className="min-w-0">
        <div className="font-semibold text-xs truncate">{info.title || '音乐'}</div>
        <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
          {info.desc || '点击播放'}
        </div>
      </div>
    </button>
  );
};

export const MasterChatPage: React.FC = () => {
  const { backdrop, setBackdrop, pushToast } = useAppStore();
  const [chatMode, setChatMode] = useState<ChatMode>(() => {
    try {
      const saved = localStorage.getItem(CHAT_MODE_KEY);
      if (saved === 'private' || saved === 'group') return saved;
    } catch {
      // ignore
    }
    return 'private';
  });
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [connected, setConnected] = useState(false);
  const [isAt, setIsAt] = useState(true);
  const [input, setInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [lightbox, setLightbox] = useState('');
  const [forwardNodes, setForwardNodes] = useState<any[] | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const switchMode = (mode: ChatMode) => {
    setChatMode(mode);
    try {
      localStorage.setItem(CHAT_MODE_KEY, mode);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    let alive = true;
    let reconnectTimer = 0;

    const loadHistory = async () => {
      try {
        const res = await api.getChatHistory(0, 999999);
        const raw = res?.data || [];
        const parsed: ChatMsg[] = [];
        for (let i = raw.length - 1; i >= 0; i--) {
          const item = raw[i];
          if (Array.isArray(item) && item.length === 1) {
            try {
              parsed.push(JSON.parse(item[0]));
            } catch {
              // skip bad row
            }
          }
        }
        if (alive) setMessages(parsed);
      } catch {
        // ignore
      }
    };

    const connect = () => {
      if (!alive) return;
      const ws = new WebSocket(wsUrl('/api/ws'));
      wsRef.current = ws;
      ws.onopen = () => {
        if (alive) setConnected(true);
      };
      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (!data || data.action === 'pong' || data.action === 'ping' || data.action === 'live2d_control') return;
          const src = String(data.adapter_source || '').toLowerCase();
          if (src === 'telegram') return;

          if (data.action && data.params) {
            const act = String(data.action).toLowerCase();
            const isPriv = PRIVATE_ACTIONS.has(act);
            const isGrp = GROUP_ACTIONS.has(act);
            if (!isPriv && !isGrp) return;
            if (isGrp) {
              const gid = data.params.group_id;
              if (gid !== undefined && gid !== null && Number(gid) !== 879886836) return;
            }
            const uidStr = String(data.params.user_id || '');
            if (isPriv && uidStr.startsWith('11111')) return;
            const msgId = Date.now() + Math.floor(Math.random() * 100);
            const next: ChatMsg = {
              role: 'start',
              message_id: msgId,
              chat_mode: isPriv ? 'private' : 'group',
              source: src || 'webui',
              message: data,
            };
            setMessages((prev) => [...prev, next]);
          } else if (data.post_type === 'message' && data.message) {
            const evMode: ChatMode = data.message_type === 'private' ? 'private' : 'group';
            if (evMode === 'group' && Number(data.group_id) !== 879886836) return;
            const next: ChatMsg = {
              role: 'end',
              message_id: data.message_id || Date.now(),
              chat_mode: evMode,
              source: src || 'webui',
              message: data.message,
            };
            setMessages((prev) =>
              prev.some((x) => x.message_id === next.message_id) ? prev : [...prev, next],
            );
          } else if (data.message) {
            const next: ChatMsg = {
              role: Array.isArray(data.message) ? 'end' : 'start',
              message_id: data.message_id || Date.now(),
              chat_mode: data.chat_mode === 'private' ? 'private' : 'group',
              message: data.message,
            };
            setMessages((prev) =>
              prev.some((x) => x.message_id === next.message_id) ? prev : [...prev, next],
            );
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!alive) return;
        setConnected(false);
        reconnectTimer = window.setTimeout(connect, 4000);
      };
    };

    loadHistory().finally(connect);

    return () => {
      alive = false;
      window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const visibleMessages = messages.filter((m) => inferMsgMode(m) === chatMode);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [visibleMessages.length, chatMode]);

  const sendPayload = (content: string, type: 'text' | 'image' | 'file' = 'text') => {
    if (!content.trim()) return;
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      pushToast('WebSocket 未连接，请稍后重试', 'error');
      return;
    }
    const id = Date.now();
    const payload: any[] = [
      { msg_id: id, chat_mode: chatMode },
      { type, data: type === 'text' ? { text: content } : { file: content } },
    ];
    if (chatMode === 'group' && isAt) {
      payload.splice(1, 0, { type: 'at', data: { qq: '1000000', name: 'Eridanus' } });
    }
    setMessages((prev) => [
      ...prev,
      { role: 'end', message_id: id, chat_mode: chatMode, source: 'webui', message: payload.slice(1) },
    ]);
    ws.send(JSON.stringify(payload));
    if (type === 'text') setInput('');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api.uploadChatFile(fd);
      const uploaded = res.files?.[0];
      if (uploaded?.path) {
        const isImg = String(uploaded.type || '').startsWith('image/');
        sendPayload(uploaded.path, isImg ? 'image' : 'file');
      }
    } catch (err: any) {
      pushToast(err.message || '上传失败', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleClear = async () => {
    const modeLabel = chatMode === 'private' ? '私聊' : '群聊模拟';
    if (!window.confirm(`确定清空当前「${modeLabel}」历史记录？（不会删除 QQ 侧 RAG 长期记忆）`)) return;
    try {
      const res = await api.delChatHistory(undefined, chatMode);
      pushToast(res.message || `${modeLabel}历史记录已清空`, 'success');
      setMessages((prev) => prev.filter((m) => inferMsgMode(m) !== chatMode));
    } catch (e: any) {
      pushToast(e.message || '清空失败', 'error');
    }
  };

  const renderSeg = (seg: any, idx: number, isUser: boolean) => {
    const t = seg.type;
    const d = seg.data || {};
    if (t === 'text') {
      const txt = String(d.text || '');
      if (isUser) return <span key={idx} className="whitespace-pre-wrap">{txt}</span>;
      return <MarkdownRenderer key={idx} content={txt} />;
    }
    if (t === 'at') {
      return (
        <span key={idx} className="text-[11px] opacity-75 mr-1 m-mono">
          @{d.name || d.qq}
        </span>
      );
    }
    if (t === 'image' || t === 'mface') {
      const src = resolveMediaSrc(d.url || d.file || '');
      return (
        <div key={idx} className="my-1.5 inline-block">
          <ChatImage src={src} alt={d.summary || '图片'} onZoom={setLightbox} />
        </div>
      );
    }
    if (t === 'record' || t === 'audio') {
      const src = resolveMediaSrc(d.url || d.file || '', 'audio/wav');
      return src ? <audio key={idx} src={src} controls className="h-8 my-1 max-w-full" /> : null;
    }
    if (t === 'video') {
      const src = resolveMediaSrc(d.url || d.file || '', 'video/mp4');
      return src ? <video key={idx} src={src} controls className="max-w-xs rounded-xl my-1" /> : null;
    }
    if (t === 'music') {
      return <MusicCard key={idx} data={d} />;
    }
    if (t === 'file') {
      const raw = d.file || d.url || '';
      const dl = authUrl(`/api/chat/file?path=${encodeURIComponent(raw)}&download=1`);
      return (
        <a
          key={idx}
          href={dl}
          target="_blank"
          rel="noreferrer"
          className="m-tile px-3 py-2 inline-flex items-center gap-2 text-xs my-1"
        >
          <FileIcon className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[200px]">{d.name || raw.split(/[\\/]/).pop() || '附件'}</span>
          <Download className="w-3.5 h-3.5 shrink-0" />
        </a>
      );
    }
    if (t === 'node' || t === 'forward') {
      return (
        <button
          key={idx}
          type="button"
          onClick={() => setForwardNodes(Array.isArray(d.content) ? d.content : [seg])}
          className="m-tile px-3 py-2 inline-flex items-center gap-2 text-xs cursor-pointer my-1"
        >
          <MessageSquareText className="w-4 h-4" />
          <span>合并转发消息 · 点击展开</span>
        </button>
      );
    }
    return null;
  };

  const isEmpty = visibleMessages.length === 0;
  const quickPrompts = chatMode === 'private'
    ? ['在干嘛呀', '今天过得怎么样', '/status']
    : ['帮助', '/status', '讲个笑话'];

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden">
      {/* Top Floating Controls */}
      <div className="relative z-10 px-5 pt-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="m-card p-1 flex items-center gap-1">
            <button
              type="button"
              onClick={() => switchMode('private')}
              className={`${chatMode === 'private' ? 'm-btn' : ''} px-2.5 py-1 rounded-full cursor-pointer inline-flex items-center gap-1.5 transition-colors`}
              style={chatMode === 'private' ? undefined : { background: 'transparent', color: 'var(--muted)' }}
              title="走私聊通道，直接共享 QQ 私聊 RAG 记忆及上下文"
            >
              <User className="w-3.5 h-3.5" />
              <span>私聊模式</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode('group')}
              className={`${chatMode === 'group' ? 'm-btn' : ''} px-2.5 py-1 rounded-full cursor-pointer inline-flex items-center gap-1.5 transition-colors`}
              style={chatMode === 'group' ? undefined : { background: 'transparent', color: 'var(--muted)' }}
              title="模拟虚拟群 879886836，适合测试仅在群聊生效的功能指令"
            >
              <Users className="w-3.5 h-3.5" />
              <span>群聊模拟</span>
            </button>
          </div>

          <span className="m-card px-3 py-1.5 inline-flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full"
              style={{ background: connected ? 'var(--ok)' : 'var(--warn)' }}
            />
            <span>
              {connected
                ? chatMode === 'private'
                  ? '共享 QQ 私聊记忆'
                  : '虚拟频道 879886836'
                : '连接中…'}
            </span>
          </span>
          {!isEmpty && (
            <button
              type="button"
              onClick={handleClear}
              className="m-card px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer"
              style={{ color: 'var(--muted)' }}
              title="清空当前模式聊天记录"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">清空历史</span>
            </button>
          )}
        </div>

        <div className="m-card p-1 flex items-center gap-1">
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
              style={backdrop === k ? undefined : { background: 'transparent', color: 'var(--muted)' }}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Empty Centered Hero (Albia / stackedlol minimalist prompt aesthetic) OR Active Thread */}
      {isEmpty ? (
        <div className="relative z-10 my-auto px-4 py-8 flex justify-center">
          <div
            className="w-full max-w-xl p-6 rounded-3xl flex flex-col items-center gap-5"
            style={{
              background: 'radial-gradient(ellipse at center, var(--veil) 40%, transparent 80%)',
            }}
          >
            <div className="text-center space-y-1.5">
              <h2 className="text-2xl sm:text-3xl font-light tracking-tight">
                {chatMode === 'private' ? '今天想聊点什么？' : '群聊功能模拟 · 879886836'}
              </h2>
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                {chatMode === 'private'
                  ? '当前为私聊通道，和 QQ 私聊、Live2D 桌宠、Android 伴侣共享同一套私聊 RAG 记忆'
                  : '当前为虚拟群聊通道，适合测试仅在群内触发的插件指令及 @Bot 响应'}
              </p>
            </div>

            <div className="w-full m-card p-3.5 space-y-3" style={{ backdropFilter: 'blur(12px)' }}>
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendPayload(input, 'text');
                  }
                }}
                placeholder={chatMode === 'private' ? '向 Eridanus 发送私聊消息…' : '向虚拟群 879886836 发送测试消息或指令…'}
                className="w-full bg-transparent text-sm focus:outline-none resize-none"
                style={{ color: 'var(--ink)' }}
              />
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <input ref={fileRef} type="file" onChange={handleFileUpload} className="hidden" />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                    className="w-8 h-8 rounded-lg m-tile flex items-center justify-center cursor-pointer"
                    title="上传图片或文件"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>
                  {chatMode === 'group' && (
                    <button
                      type="button"
                      onClick={() => setIsAt((v) => !v)}
                      className={`${isAt ? 'm-btn' : 'm-btn-ghost'} px-2.5 py-1 text-[11px] m-mono`}
                    >
                      @Bot {isAt ? '开' : '关'}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2.5" style={{ color: 'var(--muted)' }}>
                  <span className="hidden sm:inline text-[11px] m-mono">↵ 发送 · ⇧↵ 换行</span>
                  <button
                    type="button"
                    disabled={!input.trim()}
                    onClick={() => sendPayload(input, 'text')}
                    className="w-8 h-8 rounded-xl flex items-center justify-center m-btn"
                    title="发送"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-center gap-2 text-xs">
              {quickPrompts.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => sendPayload(cmd, 'text')}
                  className="m-card px-3 py-1.5 cursor-pointer hover:opacity-80"
                >
                  {cmd}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="relative z-10 flex-1 overflow-y-auto px-4 sm:px-8 py-4 space-y-3.5 max-w-4xl mx-auto w-full text-xs">
            {visibleMessages.map((m, idx) => {
              const isUser = m.role === 'end';
              const segs = extractSegs(m);
              if (!segs.length) return null;
              return (
                <div key={`${m.message_id}-${idx}`} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`px-4 py-2.5 rounded-2xl max-w-[84%] leading-relaxed ${
                      isUser ? '' : 'm-card'
                    }`}
                    style={
                      isUser
                        ? { background: 'var(--solid)', color: 'var(--solid-fg)' }
                        : { backdropFilter: 'blur(12px)' }
                    }
                  >
                    {segs.map((s, si) => renderSeg(s, si, isUser))}
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>

          <div className="relative z-10 px-4 sm:px-8 pb-4 pt-2 max-w-4xl mx-auto w-full">
            <div
              className="m-card p-2.5 flex items-center gap-2 text-xs"
              style={{ backdropFilter: 'blur(12px)' }}
            >
              <input ref={fileRef} type="file" onChange={handleFileUpload} className="hidden" />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="w-8 h-8 rounded-lg m-tile flex items-center justify-center shrink-0 cursor-pointer"
                title="上传图片或文件"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              {chatMode === 'group' && (
                <button
                  type="button"
                  onClick={() => setIsAt((v) => !v)}
                  className={`${isAt ? 'm-btn' : 'm-btn-ghost'} px-2.5 py-1 text-[11px] m-mono shrink-0`}
                >
                  @Bot
                </button>
              )}
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') sendPayload(input, 'text');
                }}
                placeholder={chatMode === 'private' ? '输入私聊消息，Enter 发送…' : '输入群聊模拟消息，Enter 发送…'}
                className="flex-1 bg-transparent px-2 py-1 text-sm focus:outline-none"
                style={{ color: 'var(--ink)' }}
              />
              <button
                type="button"
                disabled={!input.trim()}
                onClick={() => sendPayload(input, 'text')}
                className="m-btn px-4 py-1.5 font-medium shrink-0 inline-flex items-center gap-1"
              >
                <span>发送</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{ background: 'rgba(0,0,0,0.82)' }}
          onClick={() => setLightbox('')}
        >
          <img src={lightbox} alt="放大预览" className="max-w-full max-h-full rounded-xl object-contain" />
        </div>
      )}

      {/* Forwarded Nodes Modal */}
      {forwardNodes && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setForwardNodes(null)}
        >
          <div
            className="w-full max-w-lg m-card p-5 space-y-3 max-h-[80vh] flex flex-col text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center">
              <span className="font-semibold">合并转发内容</span>
              <button type="button" onClick={() => setForwardNodes(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2">
              {forwardNodes.map((n, i) => (
                <div key={i} className="m-tile p-3 space-y-1">
                  {(n?.data?.nickname || n?.data?.name) && (
                    <div className="text-[11px] font-medium" style={{ color: 'var(--muted)' }}>
                      {n.data.nickname || n.data.name}
                    </div>
                  )}
                  <div className="whitespace-pre-wrap break-words leading-relaxed">
                    {formatForwardNodeText(n)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
