import React, { useState } from 'react';
import { Send, Trash2, Code2, FlaskConical } from 'lucide-react';
import { api, authUrl } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

interface SandboxRecord {
  id: number;
  mode: 'group' | 'private';
  inputText: string;
  userId: number;
  groupId: number;
  role: string;
  atBot: boolean;
  latencyMs: number;
  event: any;
  replies: any[];
  timedOut: boolean;
}

const PRESETS = ['/status', '帮助', '/reload all', '今天天气怎么样', '查一下定时任务'];

export const SandboxPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [mode, setMode] = useState<'group' | 'private'>('group');
  const [userId, setUserId] = useState('10001');
  const [groupId, setGroupId] = useState('990001');
  const [nickname, setNickname] = useState('测试群员');
  const [role, setRole] = useState('member');
  const [atBot, setAtBot] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [records, setRecords] = useState<SandboxRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const runTest = async (customText?: string) => {
    const content = (customText ?? text).trim();
    if (!content) return;
    setSending(true);
    try {
      const res = await api.sendSandbox({
        mode,
        text: content,
        user_id: Number(userId) || 10001,
        group_id: Number(groupId) || 990001,
        nickname: nickname.trim() || '测试用户',
        role,
        at_bot: mode === 'group' ? atBot : false,
      });
      const rec: SandboxRecord = {
        id: Date.now(),
        mode,
        inputText: content,
        userId: Number(userId) || 10001,
        groupId: Number(groupId) || 990001,
        role,
        atBot: mode === 'group' ? atBot : false,
        latencyMs: res.latency_ms || 0,
        event: res.event,
        replies: res.replies || [],
        timedOut: Boolean(res.timed_out),
      };
      setRecords((prev) => [...prev, rec]);
      setSelectedId(rec.id);
      if (customText === undefined) setText('');
    } catch (e: any) {
      pushToast(e.message || '沙箱执行失败', 'error');
    } finally {
      setSending(false);
    }
  };

  const activeRec = records.find((r) => r.id === selectedId) || records[records.length - 1] || null;

  return (
    <div className="p-4 sm:p-6 max-w-[1440px] mx-auto space-y-4">
      {/* Control Strip */}
      <div className="m-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="m-tile p-1 flex">
            <button
              type="button"
              onClick={() => setMode('group')}
              className={`${mode === 'group' ? 'm-btn' : ''} px-3 py-1 rounded-full cursor-pointer`}
            >
              模拟群聊
            </button>
            <button
              type="button"
              onClick={() => setMode('private')}
              className={`${mode === 'private' ? 'm-btn' : ''} px-3 py-1 rounded-full cursor-pointer`}
            >
              模拟私聊
            </button>
          </div>

          <label className="flex items-center gap-1.5">
            <span style={{ color: 'var(--muted)' }}>UID</span>
            <input
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className="m-input px-2.5 py-1 m-mono w-28"
            />
          </label>

          {mode === 'group' && (
            <>
              <label className="flex items-center gap-1.5">
                <span style={{ color: 'var(--muted)' }}>群号</span>
                <input
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                  className="m-input px-2.5 py-1 m-mono w-28"
                />
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="m-input px-2.5 py-1"
              >
                <option value="member">普通群员</option>
                <option value="admin">管理员</option>
                <option value="owner">群主</option>
              </select>
              <button
                type="button"
                onClick={() => setAtBot((v) => !v)}
                className={`${atBot ? 'm-btn' : 'm-btn-ghost'} px-2.5 py-1 m-mono`}
              >
                @Bot {atBot ? '开' : '关'}
              </button>
            </>
          )}

          <label className="flex items-center gap-1.5">
            <span style={{ color: 'var(--muted)' }}>昵称</span>
            <input
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              className="m-input px-2.5 py-1 w-24"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => {
            setRecords([]);
            setSelectedId(null);
          }}
          className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>清空记录</span>
        </button>
      </div>

      {/* Split Workspace: Left Simulated Chat / Right Protocol Frame Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="m-card lg:col-span-7 flex flex-col h-[calc(100vh-225px)] min-h-[460px]">
          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
            {records.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-center" style={{ color: 'var(--muted)' }}>
                <FlaskConical className="w-7 h-7 opacity-40" />
                <div>沙箱消息 100% 隔离拦截，绝不外发真实 QQ，也不会污染聊天历史库。</div>
                <div>支持模拟任意 UID / 群号 / 权限角色测试插件触发逻辑。</div>
              </div>
            ) : (
              records.map((rec) => {
                const isSel = activeRec?.id === rec.id;
                return (
                  <div
                    key={rec.id}
                    onClick={() => setSelectedId(rec.id)}
                    className="space-y-2 p-3 rounded-2xl border cursor-pointer transition-colors"
                    style={{
                      background: isSel ? 'var(--tile)' : 'transparent',
                      borderColor: isSel ? 'var(--border-hi)' : 'var(--border)',
                    }}
                  >
                    <div className="flex items-center justify-between text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
                      <span>
                        {rec.mode === 'group' ? `群 ${rec.groupId}` : '私聊'} · UID {rec.userId} ({rec.role})
                        {rec.atBot ? ' · @Bot' : ''}
                      </span>
                      <span>{rec.latencyMs} ms</span>
                    </div>
                    <div className="flex justify-end">
                      <div
                        className="px-3.5 py-2 rounded-2xl max-w-[85%]"
                        style={{ background: 'var(--solid)', color: 'var(--solid-fg)' }}
                      >
                        {rec.inputText}
                      </div>
                    </div>
                    {rec.replies.length === 0 ? (
                      <div className="text-[11px] italic" style={{ color: 'var(--muted)' }}>
                        {rec.timedOut ? '（超时未收到回包，或插件未命中该指令/权限被拦截）' : '（无回复）'}
                      </div>
                    ) : (
                      rec.replies.map((rep, idx) => (
                        <div key={idx} className="m-card p-3 space-y-1.5 max-w-[88%]">
                          {rep.text && <div className="whitespace-pre-wrap leading-relaxed">{rep.text}</div>}
                          {(rep.segments || [])
                            .filter((s: any) => s.type === 'image' || s.type === 'mface')
                            .map((img: any, ii: number) => {
                              const raw = img.data?.url || img.data?.file || '';
                              const src =
                                raw.startsWith('http') || raw.startsWith('data:')
                                  ? raw
                                  : authUrl(`/api/chat/file?path=${encodeURIComponent(raw)}`);
                              return (
                                <img
                                  key={ii}
                                  src={src}
                                  alt="回包图片"
                                  className="max-w-[220px] rounded-lg"
                                />
                              );
                            })}
                        </div>
                      ))
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="p-3.5 border-t space-y-2.5 text-xs" style={{ borderColor: 'var(--border)' }}>
            <div className="flex items-center gap-1.5 flex-wrap">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={sending}
                  onClick={() => runTest(p)}
                  className="m-btn-ghost px-2.5 py-1 text-[11px]"
                >
                  {p}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') runTest();
                }}
                placeholder="输入待测消息或指令，Enter 注入隔离事件…"
                className="flex-1 m-input px-3.5 py-2"
              />
              <button
                type="button"
                disabled={sending || !text.trim()}
                onClick={() => runTest()}
                className="m-btn px-4 py-2 font-medium inline-flex items-center gap-1.5 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sending ? '运行中…' : '注入测试'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Protocol Frame Inspector */}
        <div className="m-card p-4 lg:col-span-5 flex flex-col gap-3 h-[calc(100vh-225px)] min-h-[460px] text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold inline-flex items-center gap-1.5">
              <Code2 className="w-4 h-4" />
              <span>协议事件 / 回包抓包</span>
            </span>
            {activeRec && (
              <span className="m-mono px-2 py-0.5 rounded-full m-tile" style={{ color: 'var(--ok)' }}>
                {activeRec.latencyMs} ms · {activeRec.replies.length} 条回包
              </span>
            )}
          </div>

          {activeRec ? (
            <div className="flex-1 overflow-y-auto space-y-3">
              <div className="space-y-1">
                <div className="text-[11px] font-medium" style={{ color: 'var(--muted)' }}>
                  注入事件（Event Payload）
                </div>
                <pre className="m-tile p-3 m-mono text-[11px] overflow-x-auto whitespace-pre-wrap break-all m-0">
                  {JSON.stringify(activeRec.event, null, 2)}
                </pre>
              </div>
              <div className="space-y-1">
                <div className="text-[11px] font-medium" style={{ color: 'var(--muted)' }}>
                  拦截回包（Captured Replies）
                </div>
                <pre className="m-tile p-3 m-mono text-[11px] overflow-x-auto whitespace-pre-wrap break-all m-0">
                  {JSON.stringify(activeRec.replies, null, 2)}
                </pre>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center" style={{ color: 'var(--muted)' }}>
              发送测试指令后在此查看完整事件帧
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
