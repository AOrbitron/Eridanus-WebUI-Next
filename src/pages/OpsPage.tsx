import React, { useEffect, useState } from 'react';
import { RefreshCw, Power, GitBranch, CloudDownload, PackageCheck, Download, Upload } from 'lucide-react';
import { api, authUrl } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export const OpsPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [status, setStatus] = useState<any>(null);
  const [sourceIdx, setSourceIdx] = useState(0);
  const [autoRestart, setAutoRestart] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [updateState, setUpdateState] = useState<any>(null);

  const loadStatus = async () => {
    try {
      const res = await api.getOpsStatus();
      setStatus(res);
      setUpdateState(res.update_state || null);
    } catch (e: any) {
      pushToast(e.message || '获取运维状态失败', 'error');
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  useEffect(() => {
    if (!updateState?.running) return;
    const t = window.setInterval(async () => {
      try {
        const st = await api.getUpdateStatus();
        setUpdateState(st);
        if (!st.running) {
          setUpdating(false);
          loadStatus();
        }
      } catch {
        // ignore
      }
    }, 1500);
    return () => window.clearInterval(t);
  }, [updateState?.running]);

  const handleReloadPlugins = async () => {
    setReloading(true);
    try {
      const res = await api.reloadPlugins();
      pushToast(res.message || '全部插件热重载完成', 'success');
      loadStatus();
    } catch (e: any) {
      pushToast(e.message || '热重载失败', 'error');
    } finally {
      setReloading(false);
    }
  };

  const handleRestart = async () => {
    if (!window.confirm('确定重启 Eridanus 后端主进程？重启期间约 3–8 秒会短暂断连。')) return;
    setRestarting(true);
    try {
      const res = await api.restartBackend();
      pushToast(res.message || '重启指令已提交', 'success');
    } catch (e: any) {
      pushToast(e.message || '重启失败', 'error');
    } finally {
      setRestarting(false);
    }
  };

  const handleGitUpdate = async () => {
    setUpdating(true);
    try {
      const res = await api.runGitUpdate(sourceIdx, autoRestart);
      pushToast(res.message || '已启动智能更新', 'success');
      const st = await api.getUpdateStatus();
      setUpdateState(st);
    } catch (e: any) {
      pushToast(e.message || '启动更新失败', 'error');
      setUpdating(false);
    }
  };

  const handleExportYaml = async () => {
    try {
      const res = await api.exportYamlZip();
      if (res.file) {
        window.open(authUrl(`/api/chat/file?name=${encodeURIComponent(res.file)}&download=1`), '_blank');
        pushToast('正在下载配置备份包', 'success');
      }
    } catch (e: any) {
      pushToast(e.message || '导出失败', 'error');
    }
  };

  const handleImportYaml = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const fd = new FormData();
    fd.append('file', f);
    try {
      const up = await api.uploadChatFile(fd);
      const name = up.files?.[0]?.name;
      if (name) {
        const res = await api.importYamlZip(name);
        pushToast(res.message || '配置已导入', 'success');
      }
    } catch (err: any) {
      pushToast(err.message || '导入失败', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const git = status?.git || {};
  const sources: string[] = status?.sources || [];
  const plugins: string[] = status?.loaded_plugins || [];

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5 text-xs">
      {/* Core Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="m-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold">插件热重载</div>
            <p style={{ color: 'var(--muted)' }}>
              原地重新加载 <code className="m-mono">run/</code> 下所有插件，不中断主协议端连接。
            </p>
          </div>
          <button
            type="button"
            disabled={reloading}
            onClick={handleReloadPlugins}
            className="m-btn py-2 px-4 font-medium inline-flex items-center justify-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`} />
            <span>{reloading ? '重载中…' : '立即热重载'}</span>
          </button>
        </div>

        <div className="m-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold">仅重启服务端</div>
            <p style={{ color: 'var(--muted)' }}>
              重启 Python 主进程（PID {status?.pid || '—'} · Python {status?.python_version || '—'}），不拉取 Git 代码。
            </p>
          </div>
          <button
            type="button"
            disabled={restarting}
            onClick={handleRestart}
            className="m-btn-ghost py-2 px-4 font-medium inline-flex items-center justify-center gap-1.5"
            style={{ color: 'var(--err)' }}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{restarting ? '正在重启…' : '重启主进程'}</span>
          </button>
        </div>

        <div className="m-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-semibold">配置文件整包迁移</div>
            <p style={{ color: 'var(--muted)' }}>一键导出或恢复所有插件 YAML 配置文件压缩包。</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleExportYaml}
              className="m-btn-ghost flex-1 py-2 inline-flex items-center justify-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>导出 ZIP</span>
            </button>
            <label className="m-btn-ghost flex-1 py-2 inline-flex items-center justify-center gap-1 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>导入 ZIP</span>
              <input type="file" accept=".zip" onChange={handleImportYaml} className="hidden" />
            </label>
          </div>
        </div>
      </div>

      {/* Git Smart Update Panel */}
      <section className="m-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-sm font-semibold inline-flex items-center gap-2">
              <GitBranch className="w-4 h-4" />
              <span>Git 智能拉取更新</span>
            </div>
            <div className="m-mono" style={{ color: 'var(--muted)' }}>
              当前分支：{git.branch || '未知'} · {git.commit || '—'} · {git.subject || '无提交信息'}
            </div>
          </div>
          <span className="m-tile px-3 py-1 m-mono" style={{ color: 'var(--muted)' }}>
            更新前自动创建 YAML 保护快照
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <select
            value={sourceIdx}
            onChange={(e) => setSourceIdx(Number(e.target.value))}
            className="flex-1 m-input px-3 py-2 m-mono"
          >
            {sources.map((s, i) => {
              const lower = s.toLowerCase();
              const tag =
                i === 0 && lower.startsWith('https://github.com/')
                  ? '首选 · GitHub 官方源'
                  : lower.includes('gitcode.com/')
                    ? '次选 · GitCode 镜像源'
                    : `镜像加速源 #${i + 1}`;
              return (
                <option key={s} value={i}>
                  {tag} · {s}
                </option>
              );
            })}
          </select>
          <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRestart}
              onChange={(e) => setAutoRestart(e.target.checked)}
            />
            <span>更新成功后自动重启</span>
          </label>
          <button
            type="button"
            disabled={updating || updateState?.running}
            onClick={handleGitUpdate}
            className="m-btn px-4 py-2 font-medium inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <CloudDownload className="w-4 h-4" />
            <span>{updating || updateState?.running ? '更新中…' : '执行智能更新'}</span>
          </button>
        </div>

        {updateState && updateState.logs?.length > 0 && (
          <div className="m-tile p-3.5 m-mono space-y-1 max-h-48 overflow-y-auto">
            {updateState.logs.map((ln: string, i: number) => (
              <div key={i} className="whitespace-pre-wrap break-all">
                {ln}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Loaded Plugins */}
      <section className="m-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold inline-flex items-center gap-2">
            <PackageCheck className="w-4 h-4" />
            <span>已加载插件 ({plugins.length})</span>
          </span>
          <button type="button" onClick={loadStatus} className="m-btn-ghost px-3 py-1">
            刷新
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {plugins.map((p) => (
            <span key={p} className="m-tile px-3 py-1 m-mono">
              {p}
            </span>
          ))}
          {plugins.length === 0 && (
            <span style={{ color: 'var(--muted)' }}>主 Bot 插件列表尚未同步</span>
          )}
        </div>
      </section>
    </div>
  );
};
