import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  Save,
  Download,
  Upload,
  Plus,
  Trash2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  AlertCircle,
  Code2,
  SlidersHorizontal,
  ListPlus,
  X,
  FileText,
  Check,
  ExternalLink,
} from 'lucide-react';
import { api, authUrl } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { SteppedTocRail, type TocRailItem } from '@/components/SteppedTocRail';

type FieldKind = 'boolean' | 'integer' | 'float' | 'string' | 'array' | 'object' | 'null';

function inferSchema(val: any, path = '', map: Record<string, FieldKind> = {}): Record<string, FieldKind> {
  if (val === null || val === undefined) {
    if (path) map[path] = 'null';
  } else if (typeof val === 'boolean') {
    map[path] = 'boolean';
  } else if (typeof val === 'number') {
    map[path] = Number.isInteger(val) ? 'integer' : 'float';
  } else if (typeof val === 'string') {
    map[path] = 'string';
  } else if (Array.isArray(val)) {
    map[path] = 'array';
    val.forEach((item, idx) => inferSchema(item, `${path}[${idx}]`, map));
  } else if (typeof val === 'object') {
    if (path) map[path] = 'object';
    Object.entries(val).forEach(([k, v]) => inferSchema(v, path ? `${path}.${k}` : k, map));
  }
  return map;
}

function getByPath(root: any, path: string): any {
  const parts = path.split('.');
  let cur = root;
  for (const part of parts) {
    if (cur === null || cur === undefined) return undefined;
    const m = part.match(/^(.+)\[(\d+)\]$/);
    if (m) cur = cur[m[1]]?.[Number(m[2])];
    else cur = cur[part];
  }
  return cur;
}

function setByPath(root: any, path: string, value: any): any {
  const clone = structuredClone(root);
  const parts = path.split('.');
  let cur = clone;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    const m = part.match(/^(.+)\[(\d+)\]$/);
    if (m) cur = cur[m[1]][Number(m[2])];
    else cur = cur[part];
  }
  const last = parts[parts.length - 1];
  const m = last.match(/^(.+)\[(\d+)\]$/);
  if (m) cur[m[1]][Number(m[2])] = value;
  else cur[last] = value;
  return clone;
}

function isSensitiveKey(k: string): boolean {
  const lower = k.toLowerCase();
  return ['api_key', 'api_keys', 'token', 'secret', 'password', 'cookie'].some((s) =>
    lower.includes(s),
  );
}

/** 安全渲染注释文本，自动将 http(s) 链接转为可点击外链（免 dangerouslySetInnerHTML）。 */
const CommentText: React.FC<{ text: string }> = ({ text }) => {
  const parts = text.split(/(https?:\/\/[^\s)）\]】]+)/g);
  return (
    <div className="text-[13px] leading-relaxed break-words" style={{ color: 'var(--muted)' }}>
      {parts.map((part, idx) =>
        /^https?:\/\//.test(part) ? (
          <a
            key={idx}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 inline-flex items-center gap-0.5 break-all"
            style={{ color: 'var(--ink)' }}
          >
            {part}
            <ExternalLink className="w-3 h-3 inline shrink-0" />
          </a>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        ),
      )}
    </div>
  );
};

export const ConfigCenterPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [files, setFiles] = useState<string[]>([]);
  const [currentFile, setCurrentFile] = useState(searchParams.get('file') || '');
  const [highlightPath, setHighlightPath] = useState(searchParams.get('path') || '');

  // Searchable dropdown file switcher
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [fileFilter, setFileFilter] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [viewMode, setViewMode] = useState<'form' | 'raw'>('form');
  const [yamlObj, setYamlObj] = useState<any>(null);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [keyOrder, setKeyOrder] = useState<Record<string, string[]>>({});
  const [schemaMap, setSchemaMap] = useState<Record<string, FieldKind>>({});
  const [rawNumericDrafts, setRawNumericDrafts] = useState<Record<string, string>>({});
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [arraySelection, setArraySelection] = useState<Record<string, Record<number, boolean>>>({});

  // Raw source editor
  const [rawYamlText, setRawYamlText] = useState('');

  // Cross-file search drawer/panel
  const [searchOpen, setSearchOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalHits, setGlobalHits] = useState<any[]>([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);

  // Batch add modal for array
  const [batchPath, setBatchPath] = useState<string | null>(null);
  const [batchText, setBatchText] = useState('');

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const stickyBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.getYamlFiles();
        const list = res.files || [];
        setFiles(list);
        const paramFile = searchParams.get('file');
        const initial = paramFile && list.includes(paramFile) ? paramFile : list[0] || '';
        if (initial) setCurrentFile(initial);
      } catch (e: any) {
        pushToast(e.message || '加载配置文件列表失败', 'error');
      }
    })();
  }, []);

  useEffect(() => {
    const f = searchParams.get('file');
    const p = searchParams.get('path');
    if (f && files.includes(f)) setCurrentFile(f);
    if (p) setHighlightPath(p);
  }, [searchParams, files]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!dropdownOpen) return;
    const onDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [dropdownOpen]);

  const loadSelectedFile = async (fname: string) => {
    if (!fname) return;
    setLoading(true);
    setValidationErrors({});
    setRawNumericDrafts({});
    setArraySelection({});
    setCollapsedGroups({});
    try {
      const [formRes, rawRes] = await Promise.all([api.loadYamlFile(fname), api.getYamlRaw(fname)]);
      if (formRes.error) {
        pushToast(formRes.error, 'error');
      } else {
        setYamlObj(formRes.data || {});
        setComments(formRes.comments || {});
        setKeyOrder(formRes.order || {});
        setSchemaMap(inferSchema(formRes.data || {}));
      }
      if (rawRes?.content !== undefined) setRawYamlText(rawRes.content);
    } catch (e: any) {
      pushToast(e.message || '加载配置失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentFile) loadSelectedFile(currentFile);
  }, [currentFile]);

  // Scroll to highlighted key when coming from global search
  useEffect(() => {
    if (!highlightPath || loading || viewMode !== 'form') return;
    const t = window.setTimeout(() => {
      const el = document.querySelector(`[data-yaml-path="${CSS.escape(highlightPath)}"]`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    return () => window.clearTimeout(t);
  }, [highlightPath, loading, viewMode, currentFile]);

  const selectFile = (fname: string) => {
    setCurrentFile(fname);
    setHighlightPath('');
    setDropdownOpen(false);
    setFileFilter('');
    setSearchParams({ file: fname });
  };

  const handleGlobalSearch = async () => {
    const kw = globalQuery.trim();
    if (!kw) {
      setGlobalHits([]);
      return;
    }
    setSearchingGlobal(true);
    try {
      const res = await api.searchYamlFull(kw);
      setGlobalHits(res.results || []);
    } catch (e: any) {
      pushToast(e.message || '跨文件搜索失败', 'error');
    } finally {
      setSearchingGlobal(false);
    }
  };

  const handleNumberChange = (path: string, rawStr: string, expectedKind: FieldKind) => {
    setRawNumericDrafts((prev) => ({ ...prev, [path]: rawStr }));
    const trimmed = rawStr.trim();
    if (!trimmed) {
      setValidationErrors((prev) => ({ ...prev, [path]: '数值不能为空' }));
      return;
    }
    const num = Number(trimmed);
    if (Number.isNaN(num) || !Number.isFinite(num)) {
      setValidationErrors((prev) => ({ ...prev, [path]: '请输入合法数字' }));
      return;
    }
    if (expectedKind === 'integer' && !Number.isInteger(num)) {
      setValidationErrors((prev) => ({ ...prev, [path]: '该字段要求整数类型 (int)' }));
      return;
    }
    setValidationErrors((prev) => {
      const next = { ...prev };
      delete next[path];
      return next;
    });
    setYamlObj((prev: any) => setByPath(prev, path, num));
  };

  const handleSave = async () => {
    if (!currentFile) return;
    if (viewMode === 'form') {
      const errKeys = Object.keys(validationErrors);
      if (errKeys.length > 0) {
        pushToast(`存在 ${errKeys.length} 处数据类型校验错误，请修正后再保存`, 'error');
        return;
      }
      setSaving(true);
      try {
        const res = await api.saveYamlFile(currentFile, { data: yamlObj });
        if (res.error) pushToast(res.error, 'error');
        else {
          pushToast(res.message || '配置文件已保存（已保留原始注释）', 'success');
          const rawRes = await api.getYamlRaw(currentFile);
          if (rawRes?.content !== undefined) setRawYamlText(rawRes.content);
        }
      } catch (e: any) {
        pushToast(e.message || '保存失败', 'error');
      } finally {
        setSaving(false);
      }
    } else {
      setSaving(true);
      try {
        const res = await api.saveYamlRaw(currentFile, rawYamlText);
        if (res.error) pushToast(res.error, 'error');
        else {
          pushToast(res.message || 'YAML 源码校验通过并已保存', 'success');
          loadSelectedFile(currentFile);
        }
      } catch (e: any) {
        pushToast(e.message || 'YAML 语法错误', 'error');
      } finally {
        setSaving(false);
      }
    }
  };

  const handleExportZip = async () => {
    try {
      const res = await api.exportYamlZip();
      if (res.file) {
        pushToast('配置备份已打包，正在下载…', 'success');
        window.open(authUrl(`/api/chat/file?name=${encodeURIComponent(res.file)}&download=1`), '_blank');
      } else {
        pushToast(res.error || '导出失败', 'error');
      }
    } catch (e: any) {
      pushToast(e.message || '导出失败', 'error');
    }
  };

  const handleImportZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const up = await api.uploadChatFile(fd);
      const fname = up.files?.[0]?.name;
      if (!fname) throw new Error('上传备份包失败');
      const imp = await api.importYamlZip(fname);
      if (imp.error) pushToast(imp.error, 'error');
      else {
        pushToast(imp.message || '配置导入成功', 'success');
        if (currentFile) loadSelectedFile(currentFile);
      }
    } catch (err: any) {
      pushToast(err.message || '导入失败', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleBatchAddConfirm = () => {
    if (!batchPath) return;
    const lines = batchText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) return;
    const curArr = getByPath(yamlObj, batchPath);
    if (!Array.isArray(curArr)) return;
    const isNumArr = curArr.length > 0 && typeof curArr[0] === 'number';
    const isObjArr = curArr.length > 0 && typeof curArr[0] === 'object' && curArr[0] !== null;

    const appended: any[] = [];
    for (const line of lines) {
      if (isObjArr) {
        const template = structuredClone(curArr[0]);
        Object.keys(template).forEach((k) => {
          if (typeof template[k] === 'string') template[k] = '';
          else if (typeof template[k] === 'number') template[k] = 0;
          else if (typeof template[k] === 'boolean') template[k] = false;
        });
        appended.push(template);
      } else if (isNumArr) {
        const n = Number(line);
        if (Number.isNaN(n)) {
          pushToast(`「${line}」不是合法数字，已拦截批量添加`, 'error');
          return;
        }
        appended.push(n);
      } else {
        appended.push(line);
      }
    }
    setYamlObj((prev: any) => setByPath(prev, batchPath, [...curArr, ...appended]));
    pushToast(`已批量添加 ${appended.length} 项`, 'success');
    setBatchPath(null);
    setBatchText('');
  };

  const getFieldKind = (val: any, path: string): FieldKind =>
    schemaMap[path] ||
    (val === null || val === undefined
      ? 'null'
      : typeof val === 'boolean'
        ? 'boolean'
        : typeof val === 'number'
          ? Number.isInteger(val)
            ? 'integer'
            : 'float'
          : Array.isArray(val)
            ? 'array'
            : typeof val === 'object'
              ? 'object'
              : 'string');

  const renderControl = (val: any, path: string, keyName: string): React.ReactNode => {
    if (path === 'help_menu.content') {
      return (
        <button
          type="button"
          onClick={() => navigate('/menu')}
          className="m-btn px-4 py-2 text-xs font-medium"
        >
          前往帮助菜单编辑器修改 ↗
        </button>
      );
    }

    const kind = getFieldKind(val, path);

    // 1. Boolean — tactile toggle switch
    if (kind === 'boolean' || typeof val === 'boolean') {
      return (
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(val)}
          onClick={() => setYamlObj((prev: any) => setByPath(prev, path, !val))}
          className="inline-flex items-center gap-2.5 cursor-pointer group"
        >
          <span
            className="w-11 h-6 rounded-full p-0.5 transition-colors flex items-center"
            style={{
              background: val ? 'var(--ok)' : 'var(--tile)',
              border: `1px solid ${val ? 'var(--ok)' : 'var(--border-hi)'}`,
            }}
          >
            <span
              className="w-5 h-5 rounded-full transition-transform shadow-sm"
              style={{
                background: '#ffffff',
                transform: val ? 'translateX(20px)' : 'translateX(0px)',
              }}
            />
          </span>
          <span className="text-xs m-mono" style={{ color: val ? 'var(--ink)' : 'var(--muted)' }}>
            {val ? '已开启 (true)' : '已关闭 (false)'}
          </span>
        </button>
      );
    }

    // 2. Integer / Float with strict validation
    if (kind === 'integer' || kind === 'float' || typeof val === 'number') {
      const display = rawNumericDrafts[path] !== undefined ? rawNumericDrafts[path] : String(val ?? '');
      const err = validationErrors[path];
      return (
        <div className="space-y-1.5 max-w-sm">
          <input
            value={display}
            onChange={(e) => handleNumberChange(path, e.target.value, kind)}
            className="w-full m-input px-3.5 py-2 text-sm m-mono"
            style={{ borderColor: err ? 'var(--err)' : undefined }}
          />
          {err && (
            <div className="text-xs flex items-center gap-1.5" style={{ color: 'var(--err)' }}>
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{err}</span>
            </div>
          )}
        </div>
      );
    }

    // 3. Array (primitives, numbers, nested objects + batch tools)
    if (Array.isArray(val)) {
      const selMap = arraySelection[path] || {};
      const selectedCount = Object.values(selMap).filter(Boolean).length;
      const allSelected = val.length > 0 && selectedCount === val.length;
      const secretArr = isSensitiveKey(keyName);
      const revealed = Boolean(revealedSecrets[path]);

      return (
        <div className="space-y-2.5 max-w-3xl">
          {val.length === 0 ? (
            <div className="text-xs py-1" style={{ color: 'var(--muted)' }}>
              当前为空列表 []
            </div>
          ) : (
            <div className="space-y-2">
              {val.map((item, idx) => {
                const itemPath = `${path}[${idx}]`;
                const isObj = typeof item === 'object' && item !== null && !Array.isArray(item);
                const isNum = typeof item === 'number';
                return (
                  <div key={idx} className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={Boolean(selMap[idx])}
                      onChange={(e) =>
                        setArraySelection((prev) => ({
                          ...prev,
                          [path]: { ...(prev[path] || {}), [idx]: e.target.checked },
                        }))
                      }
                      className="mt-2.5 shrink-0"
                    />
                    {isObj ? (
                      <div className="flex-1 pl-4 border-l-2 space-y-3 py-1" style={{ borderColor: 'var(--border)' }}>
                        {Object.entries(item).map(([ok, ov]) => (
                          <div key={ok} className="space-y-1">
                            <div className="text-xs m-mono font-semibold">{ok}</div>
                            {renderControl(ov, `${itemPath}.${ok}`, ok)}
                          </div>
                        ))}
                      </div>
                    ) : isNum ? (
                      <div className="flex-1">{renderControl(item, itemPath, `${keyName}_${idx}`)}</div>
                    ) : (
                      <input
                        type={secretArr && !revealed ? 'password' : 'text'}
                        value={item === null || item === undefined ? '' : String(item)}
                        onChange={(e) => {
                          const nextArr = [...val];
                          nextArr[idx] = e.target.value;
                          setYamlObj((prev: any) => setByPath(prev, path, nextArr));
                        }}
                        className="flex-1 m-input px-3.5 py-2 text-sm m-mono"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-2 flex-wrap text-xs pt-1">
            {secretArr && (
              <button
                type="button"
                onClick={() => setRevealedSecrets((p) => ({ ...p, [path]: !p[path] }))}
                className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1"
              >
                {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{revealed ? '隐藏密钥' : '显示明文'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const sample =
                  val.length > 0 && typeof val[0] === 'number'
                    ? 0
                    : val.length > 0 && typeof val[0] === 'object' && val[0] !== null
                      ? Object.fromEntries(Object.keys(val[0]).map((k) => [k, '']))
                      : '';
                setYamlObj((prev: any) => setByPath(prev, path, [...val, sample]));
              }}
              className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>添加一项</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBatchPath(path);
                setBatchText('');
              }}
              className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1"
            >
              <ListPlus className="w-3.5 h-3.5" />
              <span>批量添加</span>
            </button>
            {val.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const nextMap: Record<number, boolean> = {};
                  val.forEach((_, idx) => {
                    nextMap[idx] = !allSelected;
                  });
                  setArraySelection((p) => ({ ...p, [path]: nextMap }));
                }}
                className="m-btn-ghost px-3 py-1.5"
              >
                {allSelected ? '取消全选' : '全选'}
              </button>
            )}
            {selectedCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  const nextArr = val.filter((_, idx) => !selMap[idx]);
                  setYamlObj((prev: any) => setByPath(prev, path, nextArr));
                  setArraySelection((p) => ({ ...p, [path]: {} }));
                }}
                className="m-btn-ghost px-3 py-1.5 inline-flex items-center gap-1"
                style={{ color: 'var(--err)' }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>删除选中 ({selectedCount})</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    // 4. String / Null (secret mask or spacious input/textarea)
    const strVal = val === null || val === undefined ? '' : String(val);
    const sensitive = isSensitiveKey(keyName);
    const revealed = Boolean(revealedSecrets[path]);
    const isLong = !sensitive && (strVal.includes('\n') || strVal.length > 72);

    if (sensitive) {
      return (
        <div className="flex items-center gap-2 max-w-xl">
          <input
            type={revealed ? 'text' : 'password'}
            value={strVal}
            onChange={(e) => setYamlObj((prev: any) => setByPath(prev, path, e.target.value))}
            className="flex-1 m-input px-3.5 py-2 text-sm m-mono"
          />
          <button
            type="button"
            onClick={() => setRevealedSecrets((p) => ({ ...p, [path]: !p[path] }))}
            className="w-9 h-9 rounded-xl m-tile flex items-center justify-center shrink-0 cursor-pointer"
            title={revealed ? '隐藏' : '显示明文'}
          >
            {revealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      );
    }

    if (isLong) {
      return (
        <textarea
          rows={Math.min(8, Math.max(3, strVal.split('\n').length + 1))}
          value={strVal}
          onChange={(e) => setYamlObj((prev: any) => setByPath(prev, path, e.target.value))}
          className="w-full max-w-3xl m-input p-3 text-sm leading-relaxed"
        />
      );
    }

    return (
      <input
        value={strVal}
        onChange={(e) => setYamlObj((prev: any) => setByPath(prev, path, e.target.value))}
        className="w-full max-w-2xl m-input px-3.5 py-2 text-sm m-mono"
      />
    );
  };

  /** 扁平清晰、无多层卡片套娃的递归字段渲染器 */
  const renderSectionEntries = (obj: Record<string, any>, parentPath: string, depth: number) => {
    const ordered = keyOrder[parentPath]
      ? keyOrder[parentPath].filter((k) => k in obj)
      : Object.keys(obj);
    const extras = Object.keys(obj).filter((k) => !ordered.includes(k));
    const keys = [...ordered, ...extras];

    return (
      <div className={depth === 0 ? 'space-y-6' : 'space-y-5'}>
        {keys.map((k) => {
          const val = obj[k];
          const path = parentPath ? `${parentPath}.${k}` : k;
          const cmt = comments[path];
          const isObj = typeof val === 'object' && val !== null && !Array.isArray(val);
          const isHl = highlightPath === path;
          const kind = getFieldKind(val, path);

          // 嵌套对象：仅使用清爽标题 + 单条左缩进引导线，背景完全透明，绝不套娃灰框
          if (isObj) {
            const collapsed = Boolean(collapsedGroups[path]);
            const childCount = Object.keys(val).length;
            return (
              <div
                key={path}
                id={`cfg-sec-${path}`}
                data-yaml-path={path}
                className={
                  depth === 0
                    ? 'm-card p-5 sm:p-6 space-y-4 scroll-mt-24'
                    : 'pt-3 space-y-3.5 scroll-mt-24'
                }
                style={
                  isHl
                    ? { outline: '2px solid var(--solid)', outlineOffset: '2px', borderRadius: '14px' }
                    : undefined
                }
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setCollapsedGroups((p) => ({ ...p, [path]: !p[path] }))}
                    className="text-left space-y-1 cursor-pointer group min-w-0"
                  >
                    <div className="flex items-center gap-2">
                      {collapsed ? (
                        <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} />
                      ) : (
                        <ChevronDown className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} />
                      )}
                      <span
                        className={`m-mono font-bold tracking-tight ${
                          depth === 0 ? 'text-base' : 'text-[15px]'
                        }`}
                      >
                        {k}
                      </span>
                      <span
                        className="text-[11px] m-mono px-2 py-0.5 rounded-full m-tile"
                        style={{ color: 'var(--muted)' }}
                      >
                        {childCount} 项
                      </span>
                    </div>
                    {cmt && (
                      <div className="pl-6">
                        <CommentText text={cmt} />
                      </div>
                    )}
                  </button>
                </div>

                {!collapsed && (
                  <div
                    className={
                      depth === 0
                        ? 'pt-2 border-t space-y-5'
                        : 'ml-2 pl-5 border-l-2 space-y-5'
                    }
                    style={{ borderColor: 'var(--border)' }}
                  >
                    {renderSectionEntries(val, path, depth + 1)}
                  </div>
                )}
              </div>
            );
          }

          // 叶子字段：清晰上下阅读流（键名 + 类型角标 -> 中文注释 -> 宽敞输入框），无需眼球左右长距离跳读
          const typeLabel =
            kind === 'integer'
              ? 'int'
              : kind === 'float'
                ? 'float'
                : kind === 'boolean'
                  ? 'bool'
                  : kind === 'array'
                    ? `list (${Array.isArray(val) ? val.length : 0})`
                    : '';

          return (
            <div
              key={path}
              id={`cfg-sec-${path}`}
              data-yaml-path={path}
              className={
                depth === 0
                  ? 'm-card p-5 space-y-2.5 scroll-mt-24'
                  : 'pb-4 border-b last:border-b-0 last:pb-0 space-y-2 scroll-mt-24'
              }
              style={{
                borderColor: isHl ? 'var(--solid)' : 'var(--border)',
                ...(isHl
                  ? {
                      background: 'var(--tile)',
                      padding: '12px 14px',
                      borderRadius: '12px',
                    }
                  : {}),
              }}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="m-mono font-semibold text-[14px]">{k}</span>
                {typeLabel && (
                  <span
                    className="text-[11px] m-mono px-1.5 py-0.5 rounded m-tile"
                    style={{ color: 'var(--muted)' }}
                  >
                    {typeLabel}
                  </span>
                )}
              </div>
              {cmt && <CommentText text={cmt} />}
              <div className="pt-0.5">{renderControl(val, path, k)}</div>
            </div>
          );
        })}
      </div>
    );
  };

  const filteredFiles = useMemo(() => {
    const kw = fileFilter.trim().toLowerCase();
    return files.filter((f) => !kw || f.toLowerCase().includes(kw));
  }, [files, fileFilter]);

  const rootKeys = useMemo(() => {
    if (!yamlObj || typeof yamlObj !== 'object') return [];
    const ordered = keyOrder[''] ? keyOrder[''].filter((k) => k in yamlObj) : Object.keys(yamlObj);
    const extras = Object.keys(yamlObj).filter((k) => !ordered.includes(k));
    return [...ordered, ...extras];
  }, [yamlObj, keyOrder]);

  // 生成右侧阶梯进度目录项（顶层分组/字段 depth=0 + 一级嵌套子分组 depth=1）
  const tocItems = useMemo<TocRailItem[]>(() => {
    if (!yamlObj || typeof yamlObj !== 'object' || viewMode !== 'form') return [];
    const list: TocRailItem[] = [];
    for (const k of rootKeys) {
      const val = yamlObj[k];
      list.push({
        id: `cfg-sec-${k}`,
        path: k,
        label: k,
        depth: 0,
        hint: comments[k],
      });
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        const subOrdered = keyOrder[k] ? keyOrder[k].filter((sk) => sk in val) : Object.keys(val);
        const subExtras = Object.keys(val).filter((sk) => !subOrdered.includes(sk));
        for (const sk of [...subOrdered, ...subExtras]) {
          const subVal = val[sk];
          if (subVal && typeof subVal === 'object' && !Array.isArray(subVal)) {
            const subPath = `${k}.${sk}`;
            list.push({
              id: `cfg-sec-${subPath}`,
              path: subPath,
              label: sk,
              depth: 1,
              hint: comments[subPath],
            });
          }
        }
      }
    }
    return list;
  }, [yamlObj, rootKeys, keyOrder, comments, viewMode]);

  const getStickyHeaderOffset = useCallback(() => {
    const bar = stickyBarRef.current;
    if (!bar) return 96;
    const barH = bar.getBoundingClientRect().height;
    // sticky top-2 (8px) + bar height + 16px breathing margin
    return Math.ceil(barH + 24);
  }, []);

  const handleTocSelect = (item: TocRailItem) => {
    // 若点击的分组或其父分组处于折叠状态，先自动展开再平滑滚动
    const parts = item.path.split('.');
    const ancestorPaths: string[] = [];
    for (let i = 1; i <= parts.length; i++) {
      ancestorPaths.push(parts.slice(0, i).join('.'));
    }
    const needExpand = ancestorPaths.some((p) => collapsedGroups[p]);
    if (needExpand) {
      setCollapsedGroups((prev) => {
        const next = { ...prev };
        ancestorPaths.forEach((p) => {
          next[p] = false;
        });
        return next;
      });
    }
    const scrollToTarget = () => {
      const el = document.getElementById(item.id);
      if (!el) return;
      const mainEl = (el.closest('main') as HTMLElement | null) || (document.querySelector('main') as HTMLElement | null);
      if (mainEl) {
        const offset = getStickyHeaderOffset();
        const mainRect = mainEl.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        const targetTop = Math.max(0, mainEl.scrollTop + (elRect.top - mainRect.top) - offset);
        mainEl.scrollTo({ top: targetTop, behavior: 'smooth' });
      } else {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
    if (needExpand) {
      window.setTimeout(scrollToTarget, 40);
    } else {
      scrollToTarget();
    }
  };

  const errCount = Object.keys(validationErrors).length;
  const showTocRail = viewMode === 'form' && !loading && tocItems.length > 1;

  return (
    <div className={showTocRail ? 'w-full px-4 sm:px-5 py-4 sm:py-6' : 'p-4 sm:p-6 max-w-5xl mx-auto'}>
      <div
        className={
          showTocRail
            ? 'flex items-start justify-center gap-5 xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,50rem)_minmax(13rem,1fr)] min-[1760px]:grid-cols-[minmax(0,1fr)_minmax(0,54rem)_minmax(15rem,1fr)] xl:gap-6 min-[1760px]:gap-8 xl:items-start'
            : ''
        }
      >
        {showTocRail && <div className="hidden xl:block" aria-hidden="true" />}
        <div className={`space-y-4 ${showTocRail ? 'flex-1 xl:flex-none min-w-0 w-full max-w-[50rem] min-[1760px]:max-w-[54rem] mx-auto' : 'w-full'}`}>
          {/* Sticky Top Control Bar (Dropdown File Switcher + Search + Save — 100% width for editing!) */}
          <div
            ref={stickyBarRef}
            className="sticky top-2 z-20 m-card p-3 sm:p-3.5 space-y-3"
            style={{ backdropFilter: 'blur(14px)' }}
          >
            <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
              {/* Left: Searchable Dropdown File Switcher */}
              <div className="relative flex-1 min-w-[170px] max-w-md" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setDropdownOpen((o) => !o)}
              className="w-full m-input px-3.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} />
                <span className="text-sm font-semibold truncate">
                  {currentFile || '选择配置文件…'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] m-mono" style={{ color: 'var(--muted)' }}>
                  {files.length} 个
                </span>
                <ChevronDown
                  className="w-4 h-4 transition-transform"
                  style={{
                    color: 'var(--muted)',
                    transform: dropdownOpen ? 'rotate(180deg)' : undefined,
                  }}
                />
              </div>
            </button>

            {dropdownOpen && (
              <div
                className="absolute left-0 right-0 mt-1.5 m-card p-2 shadow-xl z-30 space-y-2"
                style={{ boxShadow: 'var(--shadow-lg)' }}
              >
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--muted)' }}
                  />
                  <input
                    autoFocus
                    value={fileFilter}
                    onChange={(e) => setFileFilter(e.target.value)}
                    placeholder="输入关键词快速筛选配置文件…"
                    className="w-full m-input pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <div className="max-h-72 overflow-y-auto space-y-0.5 text-xs">
                  {filteredFiles.length === 0 ? (
                    <div className="py-6 text-center" style={{ color: 'var(--muted)' }}>
                      无匹配配置文件
                    </div>
                  ) : (
                    filteredFiles.map((f) => {
                      const active = f === currentFile;
                      return (
                        <button
                          key={f}
                          type="button"
                          onClick={() => selectFile(f)}
                          className="w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors"
                          style={{
                            background: active ? 'var(--solid)' : 'transparent',
                            color: active ? 'var(--solid-fg)' : 'var(--ink)',
                          }}
                        >
                          <span className="truncate font-medium">{f}</span>
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right: Mode Toggle + Global Search + Backup + Save */}
          <div className="flex items-center gap-1.5 flex-wrap xl:flex-nowrap shrink-0 text-xs">
            <div className="m-tile p-0.5 flex">
              <button
                type="button"
                onClick={() => setViewMode('form')}
                className={`${viewMode === 'form' ? 'm-btn' : ''} px-3 py-1.5 rounded-full inline-flex items-center gap-1 cursor-pointer`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>表单</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('raw')}
                className={`${viewMode === 'raw' ? 'm-btn' : ''} px-3 py-1.5 rounded-full inline-flex items-center gap-1 cursor-pointer`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>源码</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              className={`${searchOpen ? 'm-btn' : 'm-btn-ghost'} px-3 py-1.5 inline-flex items-center gap-1`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>全局搜索</span>
            </button>

            <button
              type="button"
              onClick={handleExportZip}
              className="m-btn-ghost px-2.5 py-1.5 inline-flex items-center gap-1"
              title="导出全部 YAML 配置备份"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">导出</span>
            </button>
            <input ref={importRef} type="file" accept=".zip" onChange={handleImportZip} className="hidden" />
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="m-btn-ghost px-2.5 py-1.5 inline-flex items-center gap-1"
              title="导入 YAML 配置压缩包"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">导入</span>
            </button>

            <button
              type="button"
              disabled={saving || loading || (viewMode === 'form' && errCount > 0)}
              onClick={handleSave}
              className="m-btn px-4 py-1.5 font-semibold inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? '保存中…' : '保存配置'}</span>
            </button>
          </div>
        </div>

        {/* Expandable Global Cross-File Search Panel */}
        {searchOpen && (
          <div className="pt-2.5 border-t space-y-2.5 text-xs" style={{ borderColor: 'var(--border)' }}>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--muted)' }}
                />
                <input
                  autoFocus
                  value={globalQuery}
                  onChange={(e) => setGlobalQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleGlobalSearch();
                  }}
                  placeholder="跨全部 YAML 搜索（同时匹配键名、中文注释、当前值）…"
                  className="w-full m-input pl-9 pr-3 py-2"
                />
              </div>
              <button
                type="button"
                disabled={searchingGlobal}
                onClick={handleGlobalSearch}
                className="m-btn px-4 py-2 font-medium shrink-0"
              >
                {searchingGlobal ? '搜索中…' : '搜索'}
              </button>
            </div>

            {globalHits.length > 0 && (
              <div className="m-tile p-2 max-h-56 overflow-y-auto space-y-1">
                <div className="flex justify-between items-center px-2 py-1" style={{ color: 'var(--muted)' }}>
                  <span>命中 {globalHits.length} 项，点击直达定位</span>
                  <button
                    type="button"
                    onClick={() => setGlobalHits([])}
                    className="cursor-pointer hover:underline"
                  >
                    清空结果
                  </button>
                </div>
                {globalHits.map((h, i) => (
                  <button
                    key={`${h.file}-${h.path}-${i}`}
                    type="button"
                    onClick={() => {
                      setViewMode('form');
                      setCurrentFile(h.file);
                      setHighlightPath(h.path);
                      setSearchParams({ file: h.file, path: h.path });
                      setSearchOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--card)] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="m-mono font-semibold truncate">
                        {h.file} → {h.path}
                      </div>
                      {h.comment && (
                        <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                          {h.comment}
                        </div>
                      )}
                    </div>
                    <span className="m-mono text-[11px] px-2 py-0.5 rounded m-card max-w-[160px] truncate shrink-0">
                      {String(h.value)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Validation Error Banner */}
      {viewMode === 'form' && errCount > 0 && (
        <div
          className="px-4 py-3 rounded-2xl text-xs flex items-center gap-2 border"
          style={{ background: 'var(--err-soft)', borderColor: 'var(--err)', color: 'var(--err)' }}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>当前有 {errCount} 项数据类型校验未通过，修正红框字段后方可安全保存。</span>
        </div>
      )}

      {/* Spacious Full-Width Config Editor Canvas */}
      {loading ? (
        <div className="m-card py-20 text-center text-sm" style={{ color: 'var(--muted)' }}>
          正在读取 {currentFile}…
        </div>
      ) : viewMode === 'raw' ? (
        <div className="m-card p-5 space-y-2.5">
          <div className="text-xs" style={{ color: 'var(--muted)' }}>
            源码模式支持直接编辑原始 YAML（提交保存前由后端执行语法校验，避免写坏配置）
          </div>
          <textarea
            value={rawYamlText}
            onChange={(e) => setRawYamlText(e.target.value)}
            spellCheck={false}
            rows={26}
            className="w-full m-input p-4 m-mono text-[13px] leading-relaxed"
          />
        </div>
      ) : yamlObj && rootKeys.length > 0 ? (
        renderSectionEntries(yamlObj, '', 0)
      ) : (
        <div className="m-card py-16 text-center text-sm" style={{ color: 'var(--muted)' }}>
          当前配置文件为空或尚未加载
        </div>
      )}
        </div>

        {/* Right Sticky Stepped Progress Rail (replaces top horizontal jump bar) */}
        {showTocRail && (
          <SteppedTocRail
            items={tocItems}
            getHeaderOffset={getStickyHeaderOffset}
            onSelect={handleTocSelect}
            title="本页目录"
          />
        )}
      </div>

      {/* Batch Add Array Modal */}
      {batchPath && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setBatchPath(null)}
        >
          <div className="w-full max-w-md m-card p-5 space-y-3.5 text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm m-mono">批量添加 · {batchPath}</span>
              <button type="button" onClick={() => setBatchPath(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p style={{ color: 'var(--muted)' }}>每行输入一项，自动按原数组元素类型校验后追加。</p>
            <textarea
              rows={7}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              placeholder={'第一项\n第二项\n第三项'}
              className="w-full m-input p-3 m-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBatchPath(null)} className="m-btn-ghost px-4 py-1.5">
                取消
              </button>
              <button type="button" onClick={handleBatchAddConfirm} className="m-btn px-4 py-1.5 font-medium">
                确认添加
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
