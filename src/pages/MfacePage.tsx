import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, Trash2, Pencil, Search, CheckSquare, Square, X } from 'lucide-react';
import { api, authUrl } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export const MfacePage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [wrapBrackets, setWrapBrackets] = useState(true);
  const [dedupe, setDedupe] = useState(true);
  const [prefix, setPrefix] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [renameItem, setRenameItem] = useState<any>(null);
  const [renameVal, setRenameVal] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getMfaceList();
      setItems(res.items || []);
    } catch (e: any) {
      pushToast(e.message || '加载表情库失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const uploadFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (!arr.length) return;
    setUploading(true);
    const fd = new FormData();
    arr.forEach((f) => fd.append('files', f));
    fd.append('wrap_brackets', String(wrapBrackets));
    fd.append('dedupe', String(dedupe));
    if (prefix.trim()) fd.append('prefix', prefix.trim());
    try {
      const res = await api.batchUploadMface(fd);
      pushToast(res.message || '批量导入完成', 'success');
      load();
    } catch (e: any) {
      pushToast(e.message || '批量导入失败', 'error');
    } finally {
      setUploading(false);
    }
  };

  const toggleSelect = (fname: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(fname)) next.delete(fname);
      else next.add(fname);
      return next;
    });
  };

  const handleBatchDelete = async () => {
    if (!selected.size) return;
    if (!window.confirm(`确定删除选中的 ${selected.size} 枚表情？`)) return;
    try {
      const res = await api.batchDeleteMface(Array.from(selected));
      pushToast(res.message || '已删除', 'success');
      setSelected(new Set());
      load();
    } catch (e: any) {
      pushToast(e.message || '删除失败', 'error');
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameItem || !renameVal.trim()) return;
    try {
      const res = await api.renameMface(renameItem.filename, renameVal.trim(), wrapBrackets);
      pushToast(res.message || '重命名成功', 'success');
      setRenameItem(null);
      load();
    } catch (err: any) {
      pushToast(err.message || '重命名失败', 'error');
    }
  };

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return items.filter(
      (i) => !kw || i.filename.toLowerCase().includes(kw) || i.label.toLowerCase().includes(kw),
    );
  }, [items, search]);

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5">
      {/* Batch Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files?.length) uploadFiles(e.dataTransfer.files);
        }}
        className="m-card p-6 border-2 border-dashed transition-colors space-y-4"
        style={{
          borderColor: dragOver ? 'var(--solid)' : 'var(--border-hi)',
        }}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold">批量添加 Mface 表情包</h2>
            <p className="text-xs" style={{ color: 'var(--muted)' }}>
              拖拽多张 GIF / PNG / JPG / WebP 或整个 ZIP 压缩包到此处，自动写入{' '}
              <code className="m-mono">data/pictures/Mface/</code>（当前共 {items.length} 枚）
            </p>
          </div>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".gif,.png,.jpg,.jpeg,.webp,.bmp,.zip"
            onChange={(e) => {
              if (e.target.files) uploadFiles(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="m-btn px-5 py-2.5 text-xs font-medium inline-flex items-center gap-2 shrink-0"
          >
            <Upload className="w-4 h-4" />
            <span>{uploading ? '正在批量导入…' : '选择多图 / ZIP 导入'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={wrapBrackets}
              onChange={(e) => setWrapBrackets(e.target.checked)}
            />
            <span>自动规范为 <code className="m-mono">[描述名].ext</code></span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={dedupe} onChange={(e) => setDedupe(e.target.checked)} />
            <span>MD5 自动去重</span>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span style={{ color: 'var(--muted)' }}>可选命名前缀</span>
            <input
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              placeholder="例如：猫娘_"
              className="m-input px-2.5 py-1 w-32"
            />
          </label>
        </div>
      </div>

      {/* Filter & Bulk Action Toolbar */}
      <div className="m-card p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索表情名称…"
            className="w-full m-input pl-8 pr-3 py-1.5"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (selected.size === filtered.length) setSelected(new Set());
              else setSelected(new Set(filtered.map((x) => x.filename)));
            }}
            className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1"
          >
            {selected.size === filtered.length && filtered.length > 0 ? (
              <CheckSquare className="w-3.5 h-3.5" />
            ) : (
              <Square className="w-3.5 h-3.5" />
            )}
            <span>{selected.size === filtered.length && filtered.length > 0 ? '取消全选' : '全选当前'}</span>
          </button>
          {selected.size > 0 && (
            <button
              type="button"
              onClick={handleBatchDelete}
              className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1"
              style={{ color: 'var(--err)' }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>批量删除 ({selected.size})</span>
            </button>
          )}
        </div>
      </div>

      {/* Visual Emoji Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
        {filtered.map((item) => {
          const isSel = selected.has(item.filename);
          return (
            <div
              key={item.filename}
              className="m-card p-2.5 space-y-2 relative group transition-colors"
              style={{ borderColor: isSel ? 'var(--solid)' : 'var(--border)' }}
            >
              <button
                type="button"
                onClick={() => toggleSelect(item.filename)}
                className="w-full aspect-square m-tile flex items-center justify-center overflow-hidden cursor-pointer relative"
              >
                <img
                  src={authUrl(item.url)}
                  alt={item.label}
                  loading="lazy"
                  className="w-full h-full object-contain p-1"
                />
                <span
                  className={`absolute top-1.5 left-1.5 w-4 h-4 rounded flex items-center justify-center text-[10px] ${
                    isSel ? 'opacity-100' : 'opacity-0 group-hover:opacity-80'
                  }`}
                  style={{
                    background: isSel ? 'var(--solid)' : 'var(--card)',
                    color: isSel ? 'var(--solid-fg)' : 'var(--ink)',
                    border: '1px solid var(--border-hi)',
                  }}
                >
                  {isSel ? '✓' : ''}
                </span>
              </button>
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-medium truncate" title={item.filename}>
                  {item.label}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRenameItem(item);
                    setRenameVal(item.label);
                  }}
                  className="opacity-60 hover:opacity-100 cursor-pointer shrink-0"
                  title="重命名"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
        {!loading && filtered.length === 0 && (
          <div className="col-span-full m-card p-10 text-center text-xs" style={{ color: 'var(--muted)' }}>
            暂无匹配的 Mface 表情
          </div>
        )}
      </div>

      {/* Rename Modal */}
      {renameItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setRenameItem(null)}
        >
          <div className="w-full max-w-sm m-card p-5 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <span className="font-semibold">重命名表情</span>
              <button type="button" onClick={() => setRenameItem(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRenameSubmit} className="space-y-3">
              <input
                autoFocus
                value={renameVal}
                onChange={(e) => setRenameVal(e.target.value)}
                className="w-full m-input px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRenameItem(null)} className="m-btn-ghost px-3.5 py-1.5">
                  取消
                </button>
                <button type="submit" className="m-btn px-4 py-1.5 font-medium">
                  确认
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
