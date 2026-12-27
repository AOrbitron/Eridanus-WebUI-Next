import React, { useEffect, useState } from 'react';
import { RefreshCw, Send, Save, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export const QZonePage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [data, setData] = useState<any>(null);
  const [cfg, setCfg] = useState<any>({});
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getQZoneOverview();
      setData(res);
      setCfg(res.config || {});
    } catch (e: any) {
      pushToast(e.message || '加载 QQ 空间信息失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const updatePath = (section: string, key: string, value: any, subKey?: string) => {
    setCfg((prev: any) => {
      const next = structuredClone(prev || {});
      next[section] = next[section] || {};
      if (subKey) {
        next[section][key] = next[section][key] || {};
        next[section][key][subKey] = value;
      } else {
        next[section][key] = value;
      }
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api.saveQZoneConfig(cfg);
      pushToast(res.message || 'QQ 空间配置已保存', 'success');
    } catch (e: any) {
      pushToast(e.message || '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!draft.trim()) return;
    setPublishing(true);
    try {
      const res = await api.publishQZone(draft.trim());
      pushToast(res.message || '说说已发布', 'success');
      setDraft('');
      load();
    } catch (e: any) {
      pushToast(e.message || '发布失败', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const ck = data?.cookie || {};
  const posts: any[] = data?.posts || [];
  const timed = cfg['定时发空间'] || {};
  const vtuber = cfg['vtuber日常互动'] || {};
  const interact = cfg['动态互动'] || {};

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      {/* Cookie Health Banner */}
      <div className="m-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {ck.exists ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" style={{ color: 'var(--ok)' }} />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0" style={{ color: 'var(--warn)' }} />
          )}
          <div className="space-y-0.5 text-xs">
            <div className="text-sm font-semibold">
              {ck.exists ? 'QQ 空间登录态文件已就绪' : '未检测到 qzone_cookie.json'}
            </div>
            <div className="m-mono" style={{ color: 'var(--muted)' }}>
              {ck.exists
                ? `更新时间：${ck.updated_at || '未知'} · p_skey：${ck.has_p_skey ? '有效字段' : '缺失'}${ck.uin_hint ? ` · 账号 ${ck.uin_hint}` : ''}`
                : '请先在 Bot 内触发 QQ 空间登录生成凭据'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button type="button" onClick={load} disabled={loading} className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>刷新</span>
          </button>
          <button type="button" onClick={handleSave} disabled={saving} className="m-btn px-4 py-1.5 font-medium inline-flex items-center gap-1.5">
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? '保存中…' : '保存配置'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Switches + Manual Publish */}
        <div className="lg:col-span-6 space-y-5">
          {/* Manual Publish */}
          <div className="m-card p-5 space-y-3 text-xs">
            <div className="text-sm font-semibold">手动发布说说</div>
            <textarea
              rows={4}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="输入想发送到 QQ 空间的说说内容…"
              className="w-full m-input p-3 text-sm"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={publishing || !draft.trim()}
                onClick={handlePublish}
                className="m-btn px-4 py-2 font-medium inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{publishing ? '发布中…' : '立即发布'}</span>
              </button>
            </div>
          </div>

          {/* Automation Switches */}
          <div className="m-card p-5 space-y-4 text-xs">
            <div className="text-sm font-semibold">空间自动化策略</div>

            {['早安', '晚安'].map((slot) => {
              const s = timed[slot] || {};
              return (
                <div key={slot} className="m-tile p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">定时发空间 · {slot}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(s.enable)}
                      onChange={(e) => updatePath('定时发空间', slot, e.target.checked, 'enable')}
                    />
                  </div>
                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="flex items-center gap-1.5">
                      <span style={{ color: 'var(--muted)' }}>时刻</span>
                      <input
                        value={s.time || ''}
                        onChange={(e) => updatePath('定时发空间', slot, e.target.value, 'time')}
                        className="m-input px-2 py-1 m-mono w-24"
                        placeholder="8/30"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(s['绘制图片'])}
                        onChange={(e) => updatePath('定时发空间', slot, e.target.checked, '绘制图片')}
                      />
                      <span>配图生成</span>
                    </label>
                  </div>
                </div>
              );
            })}

            <div className="m-tile p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold">日常巡检发动态</span>
                <input
                  type="checkbox"
                  checked={Boolean(vtuber.enable)}
                  onChange={(e) => updatePath('vtuber日常互动', 'enable', e.target.checked)}
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>巡检间隔(分)</span>
                  <input
                    type="number"
                    value={vtuber['巡检间隔_分钟'] ?? 60}
                    onChange={(e) => updatePath('vtuber日常互动', '巡检间隔_分钟', Number(e.target.value))}
                    className="w-full m-input px-2 py-1 m-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>每日上限</span>
                  <input
                    type="number"
                    value={vtuber['每日最大发送次数'] ?? 3}
                    onChange={(e) => updatePath('vtuber日常互动', '每日最大发送次数', Number(e.target.value))}
                    className="w-full m-input px-2 py-1 m-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>活跃时段</span>
                  <input
                    value={vtuber['活跃时间段'] ?? '10-21'}
                    onChange={(e) => updatePath('vtuber日常互动', '活跃时间段', e.target.value)}
                    className="w-full m-input px-2 py-1 m-mono"
                  />
                </label>
              </div>
            </div>

            <div className="m-tile p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold">评论自动回复</span>
                <input
                  type="checkbox"
                  checked={Boolean(interact.enable_comment_reply)}
                  onChange={(e) => updatePath('动态互动', 'enable_comment_reply', e.target.checked)}
                />
              </div>
              <textarea
                rows={3}
                value={interact.reply_guidance || ''}
                onChange={(e) => updatePath('动态互动', 'reply_guidance', e.target.value)}
                placeholder="评论回复风格指引…"
                className="w-full m-input p-2.5"
              />
            </div>
          </div>
        </div>

        {/* Right: Post History */}
        <div className="m-card p-5 lg:col-span-6 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">空间动态记录 ({posts.length})</span>
            <span className="m-mono" style={{ color: 'var(--muted)' }}>
              累计回复评论 {data?.replied_count || 0} 条
            </span>
          </div>
          <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
            {posts.map((p, i) => {
              const text = typeof p === 'string' ? p : p.content || p.text || JSON.stringify(p);
              const ts = typeof p === 'object' ? p.time || p.timestamp || p.created_at || '' : '';
              return (
                <div key={i} className="m-tile p-3.5 space-y-1.5">
                  {ts && (
                    <div className="text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
                      {String(ts)}
                    </div>
                  )}
                  <div className="whitespace-pre-wrap leading-relaxed">{text}</div>
                </div>
              );
            })}
            {!loading && posts.length === 0 && (
              <div className="py-12 text-center" style={{ color: 'var(--muted)' }}>
                暂无历史说说记录
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
