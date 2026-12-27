import React, { useEffect, useState } from 'react';
import { RefreshCw, Search, Check, Sparkles, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export const ModelsPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [provider, setProvider] = useState<'openai' | 'gemini'>('openai');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [switching, setSwitching] = useState('');

  const loadModels = async (prov?: 'openai' | 'gemini', refresh = false) => {
    setLoading(true);
    try {
      const res = await api.getModels(prov, refresh);
      setData(res);
      if (!prov && res.active_provider) {
        setProvider(res.active_provider === 'gemini' ? 'gemini' : 'openai');
      }
      if (refresh && !res.error) {
        pushToast(`已从上游 /models 拉取 ${res.models?.length || 0} 个模型`, 'success');
      }
    } catch (e: any) {
      pushToast(e.message || '拉取模型列表失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadModels(undefined, false);
  }, []);

  const handleSwitchProviderTab = (next: 'openai' | 'gemini') => {
    setProvider(next);
    loadModels(next, false);
  };

  const doSwitch = async (target: 'main' | 'trigger', modelId: string) => {
    const mid = modelId.trim();
    if (!mid) return;
    setSwitching(`${target}:${mid}`);
    try {
      const res = await api.switchModel({ target, provider, model: mid });
      pushToast(res.message || `已切换为 ${mid}`, 'success');
      await loadModels(provider, false);
    } catch (e: any) {
      pushToast(e.message || '切换失败', 'error');
    } finally {
      setSwitching('');
    }
  };

  const models: any[] = data?.models || [];
  const filtered = models.filter((m) => {
    const kw = search.trim().toLowerCase();
    if (!kw) return true;
    return (
      String(m.id).toLowerCase().includes(kw) ||
      String(m.display_name || '').toLowerCase().includes(kw) ||
      String(m.owned_by || '').toLowerCase().includes(kw)
    );
  });

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      {/* Header Card */}
      <div className="m-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">动态 /models 模型快切</h2>
          <p className="text-xs" style={{ color: 'var(--muted)' }}>
            服务端使用已配置凭证实时请求上游 <code className="m-mono">/models</code> 接口，热写入{' '}
            <code className="m-mono">core_reply/config.yaml</code> 并立即生效。
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap text-xs shrink-0">
          <div className="m-tile p-1 flex">
            <button
              type="button"
              onClick={() => handleSwitchProviderTab('openai')}
              className={`${provider === 'openai' ? 'm-btn' : ''} px-3 py-1 rounded-full cursor-pointer`}
            >
              OpenAI 兼容
            </button>
            <button
              type="button"
              onClick={() => handleSwitchProviderTab('gemini')}
              className={`${provider === 'gemini' ? 'm-btn' : ''} px-3 py-1 rounded-full cursor-pointer`}
            >
              Gemini
            </button>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => loadModels(provider, true)}
            className="m-btn px-4 py-2 font-medium inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? '拉取中…' : '刷新 /models'}</span>
          </button>
        </div>
      </div>

      {/* Active Slots */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="m-card p-4 space-y-1.5">
          <div style={{ color: 'var(--muted)' }}>当前主对话模型</div>
          <div className="text-base font-bold m-mono truncate">{data?.main_model || '—'}</div>
          <div className="m-mono" style={{ color: 'var(--muted)' }}>
            提供方：{data?.active_provider || '—'}
          </div>
        </div>
        <div className="m-card p-4 space-y-1.5">
          <div style={{ color: 'var(--muted)' }}>触发判定模型（trigger_llm）</div>
          <div className="text-base font-bold m-mono truncate">{data?.trigger_model || '未设置'}</div>
          <div className="m-mono" style={{ color: 'var(--muted)' }}>
            状态：{data?.trigger_enabled ? '已启用' : '未启用'}
          </div>
        </div>
        <div className="m-card p-4 space-y-1.5">
          <div className="flex items-center gap-1.5" style={{ color: 'var(--muted)' }}>
            <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--ok)' }} />
            <span>上游端点（密钥已脱敏）</span>
          </div>
          <div className="text-sm font-semibold m-mono truncate">{data?.base_host || '未配置'}</div>
          <div className="m-mono" style={{ color: 'var(--muted)' }}>
            {data?.fetched_at ? `上次同步 ${data.fetched_at}` : '等待拉取'}
          </div>
        </div>
      </div>

      {data?.error && (
        <div
          className="rounded-2xl p-4 text-xs border"
          style={{ background: 'var(--warn-soft)', borderColor: 'var(--warn)', color: 'var(--ink)' }}
        >
          {data.error}（如上游中转关闭了 /models 端点，可在下方手动输入模型 ID 切换）
        </div>
      )}

      {/* Search + Manual Fallback */}
      <div className="m-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--muted)' }}
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`筛选动态拉取的 ${models.length} 个模型…`}
              className="w-full m-input pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <div className="flex gap-2">
            <input
              value={customModel}
              onChange={(e) => setCustomModel(e.target.value)}
              placeholder="手动输入模型 ID"
              className="m-input px-3 py-2 text-xs m-mono w-48"
            />
            <button
              type="button"
              disabled={!customModel.trim() || !!switching}
              onClick={() => doSwitch('main', customModel)}
              className="m-btn-ghost px-3.5 py-2 text-xs shrink-0"
            >
              设为主模型
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[52vh] overflow-y-auto pr-1 text-xs">
          {filtered.map((m) => {
            const isMain = data?.active_provider === provider && data?.main_model === m.id;
            const isTrig = data?.trigger_model === m.id;
            return (
              <div
                key={m.id}
                className="m-tile px-3.5 py-2.5 flex items-center justify-between gap-3"
                style={{ borderColor: isMain ? 'var(--border-hi)' : 'var(--border)' }}
              >
                <div className="min-w-0">
                  <div className="m-mono font-semibold truncate">{m.id}</div>
                  <div className="text-[11px] m-mono truncate" style={{ color: 'var(--muted)' }}>
                    {m.owned_by || provider}
                    {m.context_length ? ` · ${m.context_length} ctx` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={!!switching}
                    onClick={() => doSwitch('main', m.id)}
                    className={`${isMain ? 'm-btn' : 'm-btn-ghost'} px-2.5 py-1 inline-flex items-center gap-1`}
                  >
                    {isMain && <Check className="w-3 h-3" />}
                    <span>{isMain ? '主模型' : '设为主'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!!switching}
                    onClick={() => doSwitch('trigger', m.id)}
                    className={`${isTrig ? 'm-btn' : 'm-btn-ghost'} px-2.5 py-1`}
                  >
                    {isTrig ? '触发中' : '设为触发'}
                  </button>
                </div>
              </div>
            );
          })}
          {!loading && filtered.length === 0 && (
            <div className="col-span-full py-12 text-center flex flex-col items-center gap-2" style={{ color: 'var(--muted)' }}>
              <Sparkles className="w-5 h-5 opacity-50" />
              <span>暂无匹配的模型，请检查上游配置或点击右上角刷新 /models</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
