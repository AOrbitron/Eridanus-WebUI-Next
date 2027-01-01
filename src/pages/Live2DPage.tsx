import React, { useEffect, useRef, useState } from 'react';
import { Plus, Minus, Trash2, Send, Power, PowerOff, Sparkles } from 'lucide-react';
import { Live2DEngine } from '@/lib/live2dEngine';
import type { HistoryItem } from '@/lib/live2dEngine';
import { useAppStore } from '@/store/useAppStore';

export const Live2DPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Live2DEngine | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);
  const bubbleTimer = useRef<number>(0);

  // 默认关闭：不加载 Pixi/Cubism 脚本，不创建 WebGL 上下文，零 GPU/CPU 后台消耗
  const [stageActive, setStageActive] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState('');
  const [connected, setConnected] = useState(false);
  const [chatMode, setChatMode] = useState<'private' | 'group'>('private');
  const [bubble, setBubble] = useState('');

  useEffect(() => {
    if (!stageActive) {
      setStatus('');
      setConnected(false);
      setBubble('');
      return;
    }
    if (!canvasRef.current || !containerRef.current) return;
    setStatus('正在初始化 Live2D 舞台…');
    const engine = new Live2DEngine(canvasRef.current, containerRef.current, {
      onStatus: (s) => setStatus(s),
      onConnected: (c) => setConnected(c),
      onChatModeChange: (m) => setChatMode(m),
      onHistory: (updater) => setHistory((prev) => updater(prev)),
      onBubble: (text) => {
        setBubble(text);
        if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
        const dur = Math.max(3000, String(text).length * 180);
        bubbleTimer.current = window.setTimeout(() => setBubble(''), dur);
      },
    });
    engineRef.current = engine;
    engine.start();

    return () => {
      if (bubbleTimer.current) window.clearTimeout(bubbleTimer.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, [stageActive]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history.length]);

  const send = () => {
    const t = input.trim();
    if (!t) return;
    const ok = engineRef.current?.sendChat(t);
    if (!ok) {
      pushToast('未连接到对话后端 (/api/ws)，请稍后重试', 'error');
      return;
    }
    setInput('');
  };

  if (!stageActive) {
    return (
      <div className="p-4 sm:p-6 h-full flex items-center justify-center m-microgrid">
        <div className="m-card p-7 sm:p-8 max-w-md w-full text-center space-y-5">
          <div className="w-12 h-12 mx-auto rounded-2xl m-tile flex items-center justify-center">
            <Sparkles className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold">Live2D 舞台默认处于关闭状态</h2>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
              为避免空闲时占用浏览器 WebGL 显存及算力，进入本页不会自动加载渲染引擎或模型。需要互动时再手动开启，随时可一键停用释放资源。
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
            <span className="px-2.5 py-1 rounded-full m-tile">WebGL 未启动</span>
            <span className="px-2.5 py-1 rounded-full m-tile">零后台开销</span>
          </div>
          <button
            type="button"
            onClick={() => setStageActive(true)}
            className="m-btn px-5 py-2.5 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Power className="w-4 h-4" />
            <span>按需开启 Live2D 舞台</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-5 h-full">
      <div
        ref={containerRef}
        className="relative h-full min-h-[540px] m-card overflow-hidden flex flex-col md:flex-row m-microgrid"
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* Top Left Power Off & Status */}
        <div className="absolute top-4 left-4 z-10 flex items-center gap-2 flex-wrap max-w-[65%]">
          <button
            type="button"
            onClick={() => setStageActive(false)}
            className="m-card px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--border-hi)]"
            style={{ backdropFilter: 'blur(10px)' }}
            title="停止 Live2D 渲染并释放 WebGL 显存"
          >
            <PowerOff className="w-3.5 h-3.5" style={{ color: 'var(--err)' }} />
            <span>关闭渲染</span>
          </button>
          {status && (
            <div
              className="m-card px-3 py-1.5 text-xs"
              style={{ backdropFilter: 'blur(10px)' }}
            >
              {status}
            </div>
          )}
        </div>

        {bubble && (
          <div
            className="absolute top-16 left-6 z-10 m-card px-4 py-2.5 text-xs max-w-xs leading-relaxed shadow-lg"
            style={{ backdropFilter: 'blur(12px)' }}
          >
            {bubble}
          </div>
        )}

        {/* Zoom Controls */}
        <div className="absolute left-4 bottom-4 z-10 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => engineRef.current?.zoom(0.03)}
            className="m-card w-9 h-9 flex items-center justify-center cursor-pointer"
            title="放大模型"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.zoom(-0.03)}
            className="m-card w-9 h-9 flex items-center justify-center cursor-pointer"
            title="缩小模型"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>

        {/* Side Dialogue Panel */}
        <div
          className="relative z-10 w-full md:w-[360px] h-[46%] md:h-full mt-auto md:mt-0 md:ml-auto border-t md:border-t-0 md:border-l flex flex-col"
          style={{
            background: 'var(--veil)',
            borderColor: 'var(--border)',
            backdropFilter: 'blur(14px)',
          }}
        >
          <div
            className="px-4 py-3 border-b flex items-center justify-between gap-2 text-xs"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: connected ? 'var(--ok)' : 'var(--warn)' }}
              />
              <span className="font-semibold truncate">Live2D 对话</span>
              <button
                type="button"
                onClick={() => {
                  const next = chatMode === 'private' ? 'group' : 'private';
                  engineRef.current?.setChatMode(next);
                  setChatMode(next);
                }}
                className="px-2 py-0.5 rounded-full m-tile text-[11px] cursor-pointer shrink-0"
                title={
                  chatMode === 'private'
                    ? '当前私聊模式（共享 QQ 私聊记忆），点击切为群聊模拟'
                    : '当前群聊模拟（879886836），点击切回私聊模式'
                }
              >
                {chatMode === 'private' ? '私聊 · QQ 记忆' : '群聊模拟'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setHistory([])}
              className="w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer shrink-0"
              title="清空当前显示"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 text-xs">
            {history.length === 0 && (
              <div className="py-10 text-center" style={{ color: 'var(--muted)' }}>
                还没有对话，打个招呼吧
              </div>
            )}
            {history.map((item, idx) => {
              const isUser = item.role === 'user';
              return (
                <div key={idx} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`px-3 py-2 rounded-2xl max-w-[84%] break-words whitespace-pre-wrap ${
                      isUser ? '' : 'm-card'
                    }`}
                    style={
                      isUser
                        ? { background: 'var(--solid)', color: 'var(--solid-fg)' }
                        : undefined
                    }
                  >
                    {item.kind === 'image' ? (
                      <img src={item.content} alt="" className="max-w-[180px] rounded-lg" />
                    ) : item.kind === 'file' ? (
                      <a href={item.url || item.content} target="_blank" rel="noreferrer" className="underline">
                        {item.name || '文件'}
                      </a>
                    ) : (
                      item.content
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={logEndRef} />
          </div>

          <div className="p-3 border-t flex gap-2" style={{ borderColor: 'var(--border)' }}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder="说点什么…（Enter 发送）"
              className="flex-1 m-input px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={send}
              className="m-btn px-3.5 py-2 flex items-center justify-center"
              title="发送"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
