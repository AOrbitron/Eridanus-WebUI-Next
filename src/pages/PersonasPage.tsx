import React, { useEffect, useRef, useState } from 'react';
import { Upload, Plus, Check, Pencil, Trash2, X, FileText, Image as ImageIcon } from 'lucide-react';
import { api, authUrl } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export const PersonasPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [items, setItems] = useState<any[]>([]);
  const [activeFile, setActiveFile] = useState('');
  const [filter, setFilter] = useState<'all' | 'text' | 'png_card'>('all');
  const [loading, setLoading] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editIsNew, setEditIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getPersonas();
      setItems(res.items || []);
      setActiveFile(res.active_file || '');
    } catch (e: any) {
      pushToast(e.message || '加载人设列表失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSwitch = async (filename: string) => {
    try {
      const res = await api.switchPersona(filename);
      pushToast(res.message || `已热切换为 ${filename}`, 'success');
      setActiveFile(filename);
      load();
    } catch (e: any) {
      pushToast(e.message || '切换失败', 'error');
    }
  };

  const openEdit = async (filename: string) => {
    try {
      const res = await api.getPersonaContent(filename);
      if (!res.editable) {
        pushToast('PNG 角色卡请直接替换上传新卡文件', 'info');
        return;
      }
      setEditIsNew(false);
      setEditName(res.filename);
      setEditContent(res.content || '');
      setEditorOpen(true);
    } catch (e: any) {
      pushToast(e.message || '读取失败', 'error');
    }
  };

  const openCreate = () => {
    setEditIsNew(true);
    setEditName('');
    setEditContent('');
    setEditorOpen(true);
  };

  const handleSave = async () => {
    if (!editName.trim()) {
      pushToast('请输入文件名', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await api.savePersona(editName.trim(), editContent);
      pushToast(res.message || '已保存人设', 'success');
      setEditorOpen(false);
      load();
    } catch (e: any) {
      pushToast(e.message || '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fl = e.target.files;
    if (!fl || !fl.length) return;
    const fd = new FormData();
    Array.from(fl).forEach((f) => fd.append('files', f));
    try {
      const res = await api.uploadPersonas(fd);
      pushToast(res.message || '导入成功', 'success');
      load();
    } catch (err: any) {
      pushToast(err.message || '导入失败', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleDelete = async (filename: string) => {
    if (filename === activeFile) {
      pushToast('请先切换到其他人设后再删除当前生效文件', 'error');
      return;
    }
    if (!window.confirm(`确定删除人设文件「${filename}」？`)) return;
    try {
      const res = await api.deletePersona(filename);
      pushToast(res.message || '已删除', 'success');
      load();
    } catch (e: any) {
      pushToast(e.message || '删除失败', 'error');
    }
  };

  const visible = items.filter((it) => {
    if (filter === 'all') return true;
    if (filter === 'png_card') return it.kind === 'png_card';
    return it.kind !== 'png_card';
  });

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-5">
      {/* Top Action Bar */}
      <div className="m-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">人设卡仓库</h2>
          <p className="text-xs" style={{ color: 'var(--muted)' }}>
            目录：<code className="m-mono">data/system/chara/</code> · 当前生效：
            <strong className="ml-1" style={{ color: 'var(--ink)' }}>
              {activeFile || '未设置'}
            </strong>
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <div className="m-tile p-1 flex">
            {(
              [
                ['all', '全部'],
                ['text', '文本人设'],
                ['png_card', 'PNG 角色卡'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`${filter === k ? 'm-btn' : ''} px-2.5 py-1 rounded-full cursor-pointer`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".png,.txt,.json"
            onChange={handleUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>导入人设卡</span>
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="m-btn px-3.5 py-1.5 font-medium inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新建文本人设</span>
          </button>
        </div>
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {visible.map((it) => {
          const isAct = it.filename === activeFile;
          return (
            <div
              key={it.filename}
              className="m-card overflow-hidden flex flex-col justify-between transition-colors"
              style={{ borderColor: isAct ? 'var(--border-hi)' : 'var(--border)' }}
            >
              {it.kind === 'png_card' && it.image_url ? (
                <div className="h-44 overflow-hidden relative" style={{ background: 'var(--tile)' }}>
                  <img
                    src={authUrl(it.image_url)}
                    alt={it.filename}
                    className="w-full h-full object-cover object-top"
                  />
                  <span
                    className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full text-[11px] m-mono"
                    style={{ background: 'rgba(14,16,20,0.72)', color: '#fff' }}
                  >
                    {it.card_meta?.spec || 'PNG CARD'}
                  </span>
                </div>
              ) : (
                <div
                  className="px-4 pt-4 flex items-center justify-between text-[11px] m-mono"
                  style={{ color: 'var(--muted)' }}
                >
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full m-tile">
                    {it.kind === 'png_card' ? <ImageIcon className="w-3 h-3" /> : <FileText className="w-3 h-3" />}
                    {it.kind === 'json_card' ? 'JSON 卡' : 'TXT 人设'}
                  </span>
                  <span>{(it.size / 1024).toFixed(1)} KB</span>
                </div>
              )}

              <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between">
                <div className="space-y-1">
                  <div className="font-semibold text-sm truncate">
                    {it.card_meta?.card_name || it.filename}
                  </div>
                  <div className="text-[11px] m-mono truncate" style={{ color: 'var(--muted)' }}>
                    {it.filename}
                  </div>
                  <p
                    className="text-xs leading-relaxed line-clamp-3 m-0"
                    style={{ color: 'var(--muted)' }}
                  >
                    {it.preview || '（无预览文本）'}
                  </p>
                </div>

                <div
                  className="pt-3 border-t flex items-center justify-between gap-2 text-xs"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <button
                    type="button"
                    onClick={() => handleSwitch(it.filename)}
                    className={`${isAct ? 'm-btn' : 'm-btn-ghost'} px-3 py-1 inline-flex items-center gap-1`}
                  >
                    {isAct && <Check className="w-3 h-3" />}
                    <span>{isAct ? '当前生效' : '立即切换'}</span>
                  </button>
                  <div className="flex items-center gap-1">
                    {it.kind !== 'png_card' && (
                      <button
                        type="button"
                        onClick={() => openEdit(it.filename)}
                        className="w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer"
                        title="编辑内容"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(it.filename)}
                      className="w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer"
                      style={{ color: 'var(--err)' }}
                      title="删除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        {!loading && visible.length === 0 && (
          <div className="col-span-full m-card p-10 text-center text-xs" style={{ color: 'var(--muted)' }}>
            暂无符合条件的人设文件
          </div>
        )}
      </div>

      {/* Text Persona Editor Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setEditorOpen(false)}
        >
          <div
            className="w-full max-w-2xl m-card p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{editIsNew ? '新建文本人设' : `编辑 ${editName}`}</h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {editIsNew && (
              <input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="文件名（例如：傲娇助手.txt）"
                className="w-full m-input px-3 py-2 text-xs m-mono"
              />
            )}
            <textarea
              rows={14}
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              placeholder="输入完整的人设提示词内容…"
              className="w-full m-input p-3 text-xs m-mono leading-relaxed"
            />
            <div className="flex justify-end gap-2 text-xs">
              <button type="button" onClick={() => setEditorOpen(false)} className="m-btn-ghost px-4 py-1.5">
                取消
              </button>
              <button type="button" disabled={saving} onClick={handleSave} className="m-btn px-4 py-1.5 font-medium">
                {saving ? '保存中…' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
