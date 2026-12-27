import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Paperclip,
  Trash2,
  ArrowUpRight,
  Download,
  Music2,
  File as FileIcon,
  MessageSquareText,
  X,
} from 'lucide-react';
import { api, authUrl, resolveMediaSrc, wsUrl } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { AsciiSharkCanvas, SpectralRibbonCanvas } from '@/components/CanvasEffects';

interface ChatMsg {
  role: 'start' | 'end';
  message_id: number;
  message: any;
  replyContent?: string | null;
}

function extractSegs(msg: ChatMsg): any[] {
  if (Array.isArray(msg.message)) return msg.message.filter((x) => x && x.type);
  const inner = msg.message?.params?.message;
  if (Array.isArray(inner)) return inner;
  if (typeof inner === 'string') return [{ type: 'text', data: { text: inner } }];
  return [];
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
  const { theme, chatBackdrop, setChatBackdrop, pushToast } = useAppStore();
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
          if (!data || data.action === 'pong' || data.action === 'live2d_control') return;
          if (!data.message && !data.action) return;

          if (data.action && data.params) {
            // Only show WebUI virtual group (879886836) or private replies
            const gid = data.params.group_id;
            if (gid && Number(gid) !== 879886836) return;
            const msgId = Date.now() + Math.floor(Math.random() * 100);
            const next: ChatMsg = { role: 'start', message_id: msgId, message: data };
            setMessages((prev) => [...prev, next]);
          } else if (data.message) {
            const next: ChatMsg = {
              role: Array.isArray(data.message) ? 'end' : 'start',
              message_id: data.message_id || Date.now(),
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

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [messages.length]);

  const sendPayload = (content: string, type: 'text' | 'image' | 'file' = 'text') => {
    if (!content.trim()) return;
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      pushToast('WebSocket 未连接，请稍后重试', 'error');
      return;
    }
    const id = Date.now();
    const payload: any[] = [
      { msg_id: id },
      { type, data: type === 'text' ? { text: content } : { file: content } },
    ];
    if (isAt) {
      payload.splice(1, 0, { type: 'at', data: { qq: '1000000', name: 'Eridanus' } });
    }
    setMessages((prev) => [...prev, { role: 'end', message_id: id, message: payload }]);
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
    if (!window.confirm('确定清空全部 WebUI 聊天历史记录？')) return;
    try {
      const res = await api.delChatHistory();
      pushToast(res.message || '历史记录已清空', 'success');
      setMessages([]);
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
      return (
        <div key={idx} className="markdown-body">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{txt}</ReactMarkdown>
        </div>
      );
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

  const isEmpty = messages.length === 0;

  return (
    <div
      className={`relative h-full w-full flex flex-col overflow-hidden ${
        chatBackdrop !== 'spectral' ? 'm-microgrid' : ''
      }`}
    >
      {/* Dynamic Art Backdrop */}
      {chatBackdrop === 'shark' && (
        <AsciiSharkCanvas theme={theme} className="absolute inset-0 w-full h-full" />
      )}
      {chatBackdrop === 'spectral' && (
        <SpectralRibbonCanvas
          theme={theme}
          strength={0.9}
          erodeEdge="bottom"
          className="absolute inset-0 w-full h-full"
        />
      )}

      {/* Top Floating Controls */}
      <div className="relative z-10 px-5 pt-3.5 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="m-card px-3 py-1.5 inline-flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full"
              style={{ background: connected ? 'var(--ok)' : 'var(--warn)' }}
            />
            <span>{connected ? '虚拟频道 879886836 已连接' : '连接中…'}</span>
          </span>
          {!isEmpty && (
            <button
              type="button"
              onClick={handleClear}
              className="m-card px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer"
              style={{ color: 'var(--muted)' }}
              title="清空聊天记录"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">清空历史</span>
            </button>
          )}
        </div>

        <div className="m-card p-1 flex items-center gap-1">
          {(
            [
              ['shark', 'ASCII 游鲨'],
              ['spectral', '光谱流光'],
              ['clean', '纯净网格'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setChatBackdrop(k)}
              className={`${chatBackdrop === k ? 'm-btn' : 'm-btn-ghost border-0'} px-2.5 py-1`}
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
            <h2 className="text-2xl sm:text-3xl font-light tracking-tight text-center">
              今天想聊点什么？
            </h2>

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
                placeholder="向 Eridanus 发送消息或指令…"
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
                  <button
                    type="button"
                    onClick={() => setIsAt((v) => !v)}
                    className={`${isAt ? 'm-btn' : 'm-btn-ghost'} px-2.5 py-1 text-[11px] m-mono`}
                  >
                    @Bot {isAt ? '开' : '关'}
                  </button>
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
              {['帮助', '/status', '讲个笑话'].map((cmd) => (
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
            {messages.map((m, idx) => {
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
              <button
                type="button"
                onClick={() => setIsAt((v) => !v)}
                className={`${isAt ? 'm-btn' : 'm-btn-ghost'} px-2.5 py-1 text-[11px] m-mono shrink-0`}
              >
                @Bot
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') sendPayload(input, 'text');
                }}
                placeholder="输入消息，Enter 发送…"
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
                <pre key={i} className="m-tile p-3 m-mono whitespace-pre-wrap break-all m-0">
                  {typeof n === 'string' ? n : JSON.stringify(n, null, 2)}
                </pre>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
