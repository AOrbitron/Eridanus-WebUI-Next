import React, { useEffect, useRef, useState } from 'react';
import { Plus, Minus, Trash2, Send } from 'lucide-react';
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

  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState('正在初始化 Live2D 舞台…');
  const [connected, setConnected] = useState(false);
  const [bubble, setBubble] = useState('');

  useEffect(() => {
    if (!canvasRef.current || !containerRef.current) return;
    const engine = new Live2DEngine(canvasRef.current, containerRef.current, {
      onStatus: (s) => setStatus(s),
      onConnected: (c) => setConnected(c),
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
  }, []);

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

        {status && (
          <div
            className="absolute top-4 left-4 z-10 m-card px-3 py-1.5 text-xs max-w-[65%]"
            style={{ backdropFilter: 'blur(10px)' }}
          >
            {status}
          </div>
        )}

        {bubble && (
          <div
            className="absolute top-14 left-6 z-10 m-card px-4 py-2.5 text-xs max-w-xs leading-relaxed shadow-lg"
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
            className="px-4 py-3 border-b flex items-center justify-between text-xs"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-2">
              <span
                className="w-2 h-2 rounded-full"
                style={{ background: connected ? 'var(--ok)' : 'var(--warn)' }}
              />
              <span className="font-semibold">Live2D 对话</span>
              <span style={{ color: 'var(--muted)' }}>{connected ? '已连接' : '连接中…'}</span>
            </div>
            <button
              type="button"
              onClick={() => setHistory([])}
              className="w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer"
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
