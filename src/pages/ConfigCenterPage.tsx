import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
} from 'lucide-react';
import { api, authUrl } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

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

export const ConfigCenterPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const [files, setFiles] = useState<string[]>([]);
  const [fileFilter, setFileFilter] = useState('');
  const [currentFile, setCurrentFile] = useState(searchParams.get('file') || '');
  const [highlightPath, setHighlightPath] = useState(searchParams.get('path') || '');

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

  // Cross-file search
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalHits, setGlobalHits] = useState<any[]>([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);

  // Batch add modal for array
  const [batchPath, setBatchPath] = useState<string | null>(null);
  const [batchText, setBatchText] = useState('');

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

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

  const loadSelectedFile = async (fname: string) => {
    if (!fname) return;
    setLoading(true);
    setValidationErrors({});
    setRawNumericDrafts({});
    setArraySelection({});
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
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
    return () => window.clearTimeout(t);
  }, [highlightPath, loading, viewMode, currentFile]);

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

  const renderValueEditor = (val: any, path: string, keyName: string, depth: number): React.ReactNode => {
    const kind: FieldKind =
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

    // 1. Boolean
    if (kind === 'boolean' || typeof val === 'boolean') {
      return (
        <button
          type="button"
          onClick={() => setYamlObj((prev: any) => setByPath(prev, path, !val))}
          className={`${val ? 'm-btn' : 'm-btn-ghost'} px-3 py-1 text-xs m-mono`}
        >
          {val ? 'true · 开启' : 'false · 关闭'}
        </button>
      );
    }

    // 2. Number (integer / float with strict validation)
    if (kind === 'integer' || kind === 'float' || typeof val === 'number') {
      const display = rawNumericDrafts[path] !== undefined ? rawNumericDrafts[path] : String(val ?? '');
      const err = validationErrors[path];
      return (
        <div className="space-y-1 w-full max-w-xs">
          <div className="flex items-center gap-2">
            <input
              value={display}
              onChange={(e) => handleNumberChange(path, e.target.value, kind)}
              className="w-full m-input px-3 py-1.5 text-xs m-mono"
              style={{ borderColor: err ? 'var(--err)' : undefined }}
            />
            <span className="text-[10px] m-mono px-1.5 py-0.5 rounded m-card shrink-0" style={{ color: 'var(--muted)' }}>
              {kind === 'integer' ? 'int' : 'float'}
            </span>
          </div>
          {err && (
            <div className="text-[11px] flex items-center gap-1" style={{ color: 'var(--err)' }}>
              <AlertCircle className="w-3 h-3" />
              <span>{err}</span>
            </div>
          )}
        </div>
      );
    }

    // 3. Array (supports primitives, numbers, objects, batch select/delete/add)
    if (Array.isArray(val)) {
      const selMap = arraySelection[path] || {};
      const selectedCount = Object.values(selMap).filter(Boolean).length;
      const allSelected = val.length > 0 && selectedCount === val.length;
      const secretArr = isSensitiveKey(keyName);
      const revealed = Boolean(revealedSecrets[path]);

      return (
        <div className="w-full space-y-2">
          <div className="space-y-2">
            {val.map((item, idx) => {
              const itemPath = `${path}[${idx}]`;
              const isObj = typeof item === 'object' && item !== null && !Array.isArray(item);
              const isNum = typeof item === 'number';
              return (
                <div key={idx} className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(selMap[idx])}
                    onChange={(e) =>
                      setArraySelection((prev) => ({
                        ...prev,
                        [path]: { ...(prev[path] || {}), [idx]: e.target.checked },
                      }))
                    }
                    className="mt-2 shrink-0"
                  />
                  {isObj ? (
                    <div className="flex-1 m-card p-3 space-y-2.5">
                      {Object.entries(item).map(([ok, ov]) => (
                        <div key={ok} className="space-y-1">
                          <div className="text-[11px] m-mono font-semibold">{ok}</div>
                          {renderValueEditor(ov, `${itemPath}.${ok}`, ok, depth + 1)}
                        </div>
                      ))}
                    </div>
                  ) : isNum ? (
                    renderValueEditor(item, itemPath, `${keyName}_${idx}`, depth + 1)
                  ) : (
                    <input
                      type={secretArr && !revealed ? 'password' : 'text'}
                      value={item === null || item === undefined ? '' : String(item)}
                      onChange={(e) => {
                        const nextArr = [...val];
                        nextArr[idx] = e.target.value;
                        setYamlObj((prev: any) => setByPath(prev, path, nextArr));
                      }}
                      className="flex-1 m-input px-3 py-1.5 text-xs m-mono"
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap text-[11px] pt-1">
            {secretArr && (
              <button
                type="button"
                onClick={() => setRevealedSecrets((p) => ({ ...p, [path]: !p[path] }))}
                className="m-btn-ghost px-2.5 py-1 inline-flex items-center gap-1"
              >
                {revealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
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
              className="m-btn-ghost px-2.5 py-1 inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              <span>新增项</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBatchPath(path);
                setBatchText('');
              }}
              className="m-btn-ghost px-2.5 py-1 inline-flex items-center gap-1"
            >
              <ListPlus className="w-3 h-3" />
              <span>按行批量添加</span>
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
                className="m-btn-ghost px-2.5 py-1"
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
                className="m-btn-ghost px-2.5 py-1 inline-flex items-center gap-1"
                style={{ color: 'var(--err)' }}
              >
                <Trash2 className="w-3 h-3" />
                <span>删除所选 ({selectedCount})</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    // 4. Nested Object (Recursive!)
    if (typeof val === 'object' && val !== null) {
      const keys = keyOrder[path] ? keyOrder[path].filter((k) => k in val) : Object.keys(val);
      const extraKeys = Object.keys(val).filter((k) => !keys.includes(k));
      const orderedKeys = [...keys, ...extraKeys];
      const collapsed = Boolean(collapsedGroups[path]);

      return (
        <div className="w-full space-y-2">
          <button
            type="button"
            onClick={() => setCollapsedGroups((p) => ({ ...p, [path]: !p[path] }))}
            className="inline-flex items-center gap-1 text-[11px] m-mono cursor-pointer"
            style={{ color: 'var(--muted)' }}
          >
            {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{collapsed ? `展开嵌套组 (${orderedKeys.length} 项)` : `收起嵌套组 (${orderedKeys.length} 项)`}</span>
          </button>
          {!collapsed && (
            <div
              className="pl-3.5 border-l-2 space-y-2.5"
              style={{ borderColor: 'var(--border)' }}
            >
              {orderedKeys.map((childKey) => {
                const cPath = path ? `${path}.${childKey}` : childKey;
                const cVal = val[childKey];
                const cmt = comments[cPath];
                const isHl = highlightPath === cPath;
                const isChildComplex = typeof cVal === 'object' && cVal !== null;
                return (
                  <div
                    key={cPath}
                    data-yaml-path={cPath}
                    className={`rounded-xl p-3 border transition-colors ${
                      isChildComplex ? 'space-y-2.5' : 'flex flex-col sm:flex-row sm:items-center justify-between gap-2.5'
                    }`}
                    style={{
                      background: depth % 2 === 0 ? 'var(--tile)' : 'var(--card)',
                      borderColor: isHl ? 'var(--solid)' : 'var(--border)',
                    }}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="m-mono font-semibold text-xs break-all">{childKey}</div>
                      {cmt && (
                        <div className="text-[11px] leading-relaxed" style={{ color: 'var(--muted)' }}>
                          {cmt}
                        </div>
                      )}
                    </div>
                    <div className={isChildComplex ? 'w-full' : 'sm:min-w-[240px] flex sm:justify-end'}>
                      {renderValueEditor(cVal, cPath, childKey, depth + 1)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    // 5. String / Null (with secret mask toggle for sensitive fields)
    const strVal = val === null || val === undefined ? '' : String(val);
    const sensitive = isSensitiveKey(keyName);
    const revealed = Boolean(revealedSecrets[path]);
    const isLong = !sensitive && (strVal.includes('\n') || strVal.length > 68);

    if (sensitive) {
      return (
        <div className="flex items-center gap-1.5 w-full max-w-sm">
          <input
            type={revealed ? 'text' : 'password'}
            value={strVal}
            onChange={(e) => setYamlObj((prev: any) => setByPath(prev, path, e.target.value))}
            className="flex-1 m-input px-3 py-1.5 text-xs m-mono"
          />
          <button
            type="button"
            onClick={() => setRevealedSecrets((p) => ({ ...p, [path]: !p[path] }))}
            className="w-7 h-7 rounded-lg m-card flex items-center justify-center shrink-0 cursor-pointer"
            title={revealed ? '隐藏' : '显示'}
          >
            {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        </div>
      );
    }

    if (isLong) {
      return (
        <textarea
          rows={Math.min(6, Math.max(2, strVal.split('\n').length))}
          value={strVal}
          onChange={(e) => setYamlObj((prev: any) => setByPath(prev, path, e.target.value))}
          className="w-full max-w-md m-input p-2.5 text-xs m-mono"
        />
      );
    }

    return (
      <input
        value={strVal}
        onChange={(e) => setYamlObj((prev: any) => setByPath(prev, path, e.target.value))}
        className="w-full max-w-sm m-input px-3 py-1.5 text-xs m-mono"
      />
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

  const errCount = Object.keys(validationErrors).length;

  return (
    <div className="p-4 sm:p-6 max-w-[1480px] mx-auto space-y-4">
      {/* Global Cross-File Search Bar */}
      <div className="m-card p-4 space-y-3 text-xs">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--muted)' }}
            />
            <input
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleGlobalSearch();
              }}
              placeholder="跨所有 YAML 配置文件全文搜索（同时匹配键名、中文注释、当前值）…"
              className="w-full m-input pl-9 pr-3 py-2"
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={searchingGlobal}
              onClick={handleGlobalSearch}
              className="m-btn px-4 py-2 font-medium"
            >
              {searchingGlobal ? '搜索中…' : '全局搜索'}
            </button>
            <button
              type="button"
              onClick={handleExportZip}
              className="m-btn-ghost px-3 py-2 inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>导出配置包</span>
            </button>
            <input ref={importRef} type="file" accept=".zip" onChange={handleImportZip} className="hidden" />
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="m-btn-ghost px-3 py-2 inline-flex items-center gap-1"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>导入配置包</span>
            </button>
          </div>
        </div>

        {globalHits.length > 0 && (
          <div className="m-tile p-2.5 max-h-52 overflow-y-auto space-y-1.5">
            <div className="flex justify-between items-center px-1" style={{ color: 'var(--muted)' }}>
              <span>共命中 {globalHits.length} 项配置，点击直达编辑并高亮定位</span>
              <button type="button" onClick={() => setGlobalHits([])} className="cursor-pointer hover:underline">
                收起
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

      {/* Main Two-Pane Config Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Independent YAML File Switcher */}
        <aside className="m-card p-3.5 lg:col-span-3 flex flex-col gap-3 max-h-[calc(100vh-195px)]">
          <div className="text-xs font-semibold px-1">配置文件列表 ({files.length})</div>
          <input
            value={fileFilter}
            onChange={(e) => setFileFilter(e.target.value)}
            placeholder="过滤文件名…"
            className="w-full m-input px-3 py-1.5 text-xs"
          />
          <div className="flex-1 overflow-y-auto space-y-1 text-xs">
            {filteredFiles.map((f) => {
              const act = f === currentFile;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    setCurrentFile(f);
                    setHighlightPath('');
                    setSearchParams({ file: f });
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl transition-colors cursor-pointer truncate"
                  style={{
                    background: act ? 'var(--solid)' : 'transparent',
                    color: act ? 'var(--solid-fg)' : 'var(--ink)',
                    fontWeight: act ? 600 : 400,
                  }}
                  title={f}
                >
                  {f}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right: Recursive Nested Form + Raw YAML Editor */}
        <section className="m-card p-5 lg:col-span-9 flex flex-col gap-4 min-w-0">
          <div
            className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="min-w-0">
              <div className="text-sm font-bold m-mono truncate">{currentFile || '请选择配置文件'}</div>
              <div className="text-xs" style={{ color: 'var(--muted)' }}>
                支持任意深度嵌套结构、中文行尾注释保留、int / float / bool / array 类型校验
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs shrink-0">
              <div className="m-tile p-0.5 flex">
                <button
                  type="button"
                  onClick={() => setViewMode('form')}
                  className={`${viewMode === 'form' ? 'm-btn' : ''} px-2.5 py-1 rounded-full inline-flex items-center gap-1 cursor-pointer`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>结构化表单</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('raw')}
                  className={`${viewMode === 'raw' ? 'm-btn' : ''} px-2.5 py-1 rounded-full inline-flex items-center gap-1 cursor-pointer`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>YAML 源码</span>
                </button>
              </div>
              <button
                type="button"
                disabled={saving || loading || (viewMode === 'form' && errCount > 0)}
                onClick={handleSave}
                className="m-btn px-4 py-1.5 font-medium inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? '保存中…' : '保存文件'}</span>
              </button>
            </div>
          </div>

          {viewMode === 'form' && errCount > 0 && (
            <div
              className="rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2 border"
              style={{ background: 'var(--err-soft)', borderColor: 'var(--err)', color: 'var(--err)' }}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>当前有 {errCount} 项数据类型校验未通过，修正红框字段后方可安全保存。</span>
            </div>
          )}

          {loading ? (
            <div className="py-16 text-center text-xs" style={{ color: 'var(--muted)' }}>
              正在解析 YAML 结构及注释…
            </div>
          ) : viewMode === 'form' ? (
            <div className="space-y-3 max-h-[calc(100vh-310px)] overflow-y-auto pr-1">
              {rootKeys.map((k) => {
                const v = yamlObj[k];
                const cmt = comments[k];
                const isHl = highlightPath === k;
                const isComplex = typeof v === 'object' && v !== null;
                return (
                  <div
                    key={k}
                    data-yaml-path={k}
                    className={`rounded-2xl p-4 border ${
                      isComplex ? 'space-y-3' : 'flex flex-col sm:flex-row sm:items-center justify-between gap-3'
                    }`}
                    style={{
                      background: 'var(--tile)',
                      borderColor: isHl ? 'var(--solid)' : 'var(--border)',
                    }}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="m-mono font-bold text-xs">{k}</div>
                      {cmt && (
                        <div className="text-[11px]" style={{ color: 'var(--muted)' }}>
                          {cmt}
                        </div>
                      )}
                    </div>
                    <div className={isComplex ? 'w-full' : 'sm:min-w-[260px] flex sm:justify-end'}>
                      {renderValueEditor(v, k, k, 1)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <textarea
              value={rawYamlText}
              onChange={(e) => setRawYamlText(e.target.value)}
              spellCheck={false}
              className="w-full h-[calc(100vh-320px)] min-h-[420px] m-input p-4 text-xs m-mono leading-relaxed"
            />
          )}
        </section>
      </div>

      {/* Batch Add Array Lines Modal */}
      {batchPath && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setBatchPath(null)}
        >
          <div className="w-full max-w-md m-card p-5 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <span className="font-semibold m-mono">按行批量添加 · {batchPath}</span>
              <button type="button" onClick={() => setBatchPath(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={7}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              placeholder="每行输入一个元素（数值型数组会自动执行严格数字校验）…"
              className="w-full m-input p-3 m-mono"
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
