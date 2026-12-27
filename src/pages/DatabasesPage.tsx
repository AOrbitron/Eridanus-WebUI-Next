import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Database,
  RefreshCw,
  Plus,
  Pencil,
  Trash2,
  Download,
  Terminal,
  Table2,
  Search,
  X,
  Sparkles,
} from 'lucide-react';
import { api, authUrl } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

function formatBytes(b: number): string {
  if (!b) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
  return `${(b / Math.pow(1024, i)).toFixed(i >= 2 ? 1 : 0)} ${u[i]}`;
}

export const DatabasesPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [searchParams] = useSearchParams();

  const [overview, setOverview] = useState<any>(null);
  const [selectedDb, setSelectedDb] = useState<string>(searchParams.get('db') || '');
  const [tables, setTables] = useState<any[]>([]);
  const [tablesDb, setTablesDb] = useState<string>('');
  const [selectedTable, setSelectedTable] = useState<string>('');
  const [viewMode, setViewMode] = useState<'table' | 'sql'>('table');

  // Table rows state
  const [rowData, setRowData] = useState<any>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loadingRows, setLoadingRows] = useState(false);

  // Row edit/insert modal
  const [modalMode, setModalMode] = useState<'insert' | 'edit' | null>(null);
  const [editingRow, setEditingRow] = useState<any>(null);
  const [formVals, setFormVals] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  // SQL console state
  const [sqlText, setSqlText] = useState('');
  const [allowWrite, setAllowWrite] = useState(false);
  const [sqlResult, setSqlResult] = useState<any>(null);
  const [sqlRunning, setSqlRunning] = useState(false);

  const loadOverview = async () => {
    try {
      const res = await api.getDbOverview();
      setOverview(res);
      if (!selectedDb && res.databases?.length) {
        setSelectedDb(res.databases[0].name);
      }
    } catch (e: any) {
      pushToast(e.message || '加载数据库总览失败', 'error');
    }
  };

  useEffect(() => {
    loadOverview();
    const timer = window.setInterval(loadOverview, 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selectedDb) return;
    let cancelled = false;
    setSelectedTable('');
    setRowData(null);
    (async () => {
      try {
        const res = await api.getDbTables(selectedDb);
        if (cancelled) return;
        const list = res.tables || [];
        setTables(list);
        setTablesDb(selectedDb);
        const nextTable = list[0]?.name || '';
        setSelectedTable(nextTable);
        setPage(1);
        setSearch('');
        if (nextTable) {
          setSqlText(`SELECT * FROM "${nextTable}" LIMIT 50;`);
        }
      } catch (e: any) {
        if (!cancelled) pushToast(e.message || '读取表结构失败', 'error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedDb]);

  const loadRows = async (p = page, kw = search) => {
    if (!selectedDb || !selectedTable) return;
    setLoadingRows(true);
    try {
      const res = await api.getDbRows({
        db: selectedDb,
        table: selectedTable,
        page: p,
        pageSize: 25,
        search: kw,
      });
      setRowData(res);
    } catch (e: any) {
      pushToast(e.message || '查询数据失败', 'error');
    } finally {
      setLoadingRows(false);
    }
  };

  useEffect(() => {
    if (selectedDb && selectedTable && tablesDb === selectedDb && viewMode === 'table') {
      loadRows(page, search);
    }
  }, [selectedDb, selectedTable, tablesDb, page, viewMode]);

  const openInsertModal = () => {
    const cols: any[] = rowData?.columns || [];
    const init: Record<string, string> = {};
    cols.forEach((c) => {
      init[c.name] = '';
    });
    setFormVals(init);
    setEditingRow(null);
    setModalMode('insert');
  };

  const openEditModal = (row: any) => {
    const cols: any[] = rowData?.columns || [];
    const init: Record<string, string> = {};
    cols.forEach((c) => {
      const v = row[c.name];
      init[c.name] = v === null || v === undefined ? '' : String(v);
    });
    setFormVals(init);
    setEditingRow(row);
    setModalMode('edit');
  };

  const coerceColumnValue = (raw: string, colType: string, isEdit: boolean) => {
    if (raw === '' && !isEdit) return undefined;
    if (raw === 'NULL') return null;
    const t = (colType || '').toUpperCase();
    if ((t.includes('INT') || t.includes('REAL') || t.includes('NUM') || t.includes('FLOAT')) && raw.trim() !== '') {
      const n = Number(raw);
      if (!Number.isNaN(n)) return n;
    }
    return raw;
  };

  const handleSaveRow = async (e: React.FormEvent) => {
    e.preventDefault();
    const cols: any[] = rowData?.columns || [];
    const payload: Record<string, any> = {};
    for (const c of cols) {
      const raw = formVals[c.name] ?? '';
      if (raw.startsWith('<BLOB ')) continue;
      if (modalMode === 'insert' && raw === '' && c.pk) continue;
      const coerced = coerceColumnValue(raw, c.type, modalMode === 'edit');
      if (coerced !== undefined) payload[c.name] = coerced;
    }
    setSubmitting(true);
    try {
      if (modalMode === 'insert') {
        const res = await api.insertDbRow(selectedDb, selectedTable, payload);
        pushToast(res.message || '已新增记录', 'success');
      } else if (editingRow) {
        const pkObj: Record<string, any> = {};
        cols.filter((c) => c.pk).forEach((c) => {
          pkObj[c.name] = editingRow[c.name];
        });
        const res = await api.updateDbRow(selectedDb, selectedTable, {
          rowid: editingRow._rowid_,
          pk: Object.keys(pkObj).length ? pkObj : undefined,
          values: payload,
        });
        pushToast(res.message || '记录已更新', 'success');
      }
      setModalMode(null);
      loadRows(page, search);
      loadOverview();
    } catch (err: any) {
      pushToast(err.message || '保存失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRow = async (row: any) => {
    if (!window.confirm('确定永久删除该条数据库记录？建议删除前先下载备份。')) return;
    const cols: any[] = rowData?.columns || [];
    const pkObj: Record<string, any> = {};
    cols.filter((c) => c.pk).forEach((c) => {
      pkObj[c.name] = row[c.name];
    });
    try {
      const res = await api.deleteDbRows(selectedDb, selectedTable, {
        rowids: row._rowid_ !== undefined ? [row._rowid_] : undefined,
        pk: Object.keys(pkObj).length ? pkObj : undefined,
      });
      pushToast(res.message || '已删除', 'success');
      loadRows(page, search);
      loadOverview();
    } catch (err: any) {
      pushToast(err.message || '删除失败', 'error');
    }
  };

  const handleRunSql = async () => {
    if (!selectedDb || !sqlText.trim()) return;
    setSqlRunning(true);
    try {
      const res = await api.runDbQuery(selectedDb, sqlText, allowWrite);
      setSqlResult(res);
      if (res.message) pushToast(res.message, 'success');
      if (allowWrite) loadOverview();
    } catch (e: any) {
      pushToast(e.message || 'SQL 执行失败', 'error');
    } finally {
      setSqlRunning(false);
    }
  };

  const handleVacuum = async () => {
    if (!selectedDb) return;
    try {
      const res = await api.vacuumDb(selectedDb);
      pushToast(res.message || '整理完成', 'success');
      loadOverview();
    } catch (e: any) {
      pushToast(e.message || 'VACUUM 失败', 'error');
    }
  };

  const totalPages = Math.max(1, Math.ceil((rowData?.total || 0) / (rowData?.pageSize || 25)));

  return (
    <div className="p-4 sm:p-6 max-w-[1480px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left DB Selector (3 cols) */}
      <aside className="m-card p-3.5 lg:col-span-3 flex flex-col gap-3 max-h-[calc(100vh-110px)]">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Database className="w-4 h-4" />
            <span>数据库列表 ({overview?.databases?.length || 0})</span>
          </div>
          <button
            type="button"
            onClick={loadOverview}
            className="w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer"
            title="实时刷新"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="m-tile p-2.5 text-xs flex items-center justify-between m-mono">
          <span style={{ color: 'var(--muted)' }}>总计行数</span>
          <span className="font-semibold">{(overview?.total_rows || 0).toLocaleString()}</span>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 text-xs">
          {(overview?.databases || []).map((db: any) => {
            const act = db.name === selectedDb;
            return (
              <button
                key={db.name}
                type="button"
                onClick={() => {
                  if (db.name !== selectedDb) {
                    setSelectedTable('');
                    setRowData(null);
                    setSelectedDb(db.name);
                  }
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl transition-colors cursor-pointer"
                style={{
                  background: act ? 'var(--solid)' : 'transparent',
                  color: act ? 'var(--solid-fg)' : 'var(--ink)',
                }}
              >
                <div className="m-mono font-medium truncate">{db.name}</div>
                <div
                  className="text-[11px] m-mono flex justify-between mt-0.5"
                  style={{ opacity: act ? 0.8 : 0.65 }}
                >
                  <span>{Number(db.total_rows || 0).toLocaleString()} 行</span>
                  <span>{formatBytes(db.size)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Visual Table & SQL Workspace (9 cols) */}
      <section className="m-card p-4 sm:p-5 lg:col-span-9 flex flex-col gap-4 min-w-0">
        {/* DB Header & Table Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b" style={{ borderColor: 'var(--border)' }}>
          <div className="space-y-1 min-w-0">
            <div className="text-sm font-bold m-mono truncate">{selectedDb || '请选择数据库'}</div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {tables.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => {
                    setSelectedTable(t.name);
                    setPage(1);
                    setSqlText(`SELECT * FROM "${t.name}" LIMIT 50;`);
                  }}
                  className={`${
                    selectedTable === t.name ? 'm-btn' : 'm-btn-ghost'
                  } px-2.5 py-1 text-xs m-mono`}
                >
                  {t.name} ({t.rows})
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            <div className="m-tile p-0.5 flex">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`${viewMode === 'table' ? 'm-btn' : ''} px-2.5 py-1 rounded-full inline-flex items-center gap-1 cursor-pointer`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>可视化表格</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('sql')}
                className={`${viewMode === 'sql' ? 'm-btn' : ''} px-2.5 py-1 rounded-full inline-flex items-center gap-1 cursor-pointer`}
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>SQL 控制台</span>
              </button>
            </div>
            {selectedDb && (
              <>
                <a
                  href={authUrl(`/api/db/backup?db=${encodeURIComponent(selectedDb)}`)}
                  className="m-btn-ghost px-2.5 py-1.5 inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>热备份</span>
                </a>
                <button
                  type="button"
                  onClick={handleVacuum}
                  className="m-btn-ghost px-2.5 py-1.5 inline-flex items-center gap-1"
                  title="回收空间"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>整理</span>
                </button>
              </>
            )}
          </div>
        </div>

        {viewMode === 'table' ? (
          <>
            {/* Search & Insert Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <div className="relative flex-1 max-w-sm">
                  <Search
                    className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--muted)' }}
                  />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        setPage(1);
                        loadRows(1, search);
                      }
                    }}
                    placeholder="按任意列全文筛选，Enter 检索…"
                    className="w-full m-input pl-8 pr-3 py-1.5"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    loadRows(1, search);
                  }}
                  className="m-btn-ghost px-3 py-1.5"
                >
                  检索
                </button>
              </div>
              <button
                type="button"
                disabled={!selectedTable}
                onClick={openInsertModal}
                className="m-btn px-3.5 py-1.5 font-medium inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新增一行</span>
              </button>
            </div>

            {/* Data Table */}
            <div className="overflow-x-auto m-tile">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b" style={{ borderColor: 'var(--border)' }}>
                    {(rowData?.columns || []).map((c: any) => (
                      <th key={c.name} className="px-3 py-2.5 font-semibold m-mono whitespace-nowrap">
                        {c.name}
                        {c.pk && (
                          <span className="ml-1 text-[10px] px-1 rounded" style={{ background: 'var(--card)' }}>
                            PK
                          </span>
                        )}
                      </th>
                    ))}
                    <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  {loadingRows ? (
                    <tr>
                      <td colSpan={99} className="py-10 text-center" style={{ color: 'var(--muted)' }}>
                        加载数据中…
                      </td>
                    </tr>
                  ) : (rowData?.rows || []).length === 0 ? (
                    <tr>
                      <td colSpan={99} className="py-10 text-center" style={{ color: 'var(--muted)' }}>
                        当前表无匹配记录
                      </td>
                    </tr>
                  ) : (
                    (rowData?.rows || []).map((r: any, idx: number) => (
                      <tr key={r._rowid_ ?? idx} className="hover:bg-[var(--card)] transition-colors">
                        {(rowData?.columns || []).map((c: any) => {
                          const val = r[c.name];
                          const str = val === null || val === undefined ? 'NULL' : String(val);
                          return (
                            <td
                              key={c.name}
                              className="px-3 py-2 m-mono max-w-[240px] truncate"
                              style={{ color: val === null ? 'var(--muted)' : 'var(--ink)' }}
                              title={str}
                            >
                              {str}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(r)}
                              className="w-6 h-6 rounded-md flex items-center justify-center hover:bg-[var(--tile-hover)] cursor-pointer"
                              title="编辑行"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRow(r)}
                              className="w-6 h-6 rounded-md flex items-center justify-center hover:bg-[var(--tile-hover)] cursor-pointer"
                              style={{ color: 'var(--err)' }}
                              title="删除行"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
              <span className="m-mono">
                共 {rowData?.total || 0} 条 · 第 {page} / {totalPages} 页
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="m-btn-ghost px-3 py-1"
                >
                  上一页
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="m-btn-ghost px-3 py-1"
                >
                  下一页
                </button>
              </div>
            </div>
          </>
        ) : (
          /* SQL Console */
          <div className="space-y-3 text-xs">
            <textarea
              rows={5}
              value={sqlText}
              onChange={(e) => setSqlText(e.target.value)}
              placeholder="输入 SQLite 查询语句…"
              className="w-full m-input p-3 m-mono"
            />
            <div className="flex items-center justify-between flex-wrap gap-2">
              <label className="inline-flex items-center gap-2 cursor-pointer" style={{ color: 'var(--muted)' }}>
                <input
                  type="checkbox"
                  checked={allowWrite}
                  onChange={(e) => setAllowWrite(e.target.checked)}
                />
                <span>允许执行写入 SQL（INSERT / UPDATE / DELETE）</span>
              </label>
              <button
                type="button"
                disabled={sqlRunning}
                onClick={handleRunSql}
                className="m-btn px-4 py-1.5 font-medium"
              >
                {sqlRunning ? '执行中…' : '执行 SQL'}
              </button>
            </div>
            {sqlResult && (
              <div className="overflow-x-auto m-tile max-h-[380px]">
                {sqlResult.columns?.length ? (
                  <table className="w-full text-left border-collapse m-mono text-xs">
                    <thead>
                      <tr className="border-b" style={{ borderColor: 'var(--border)' }}>
                        {sqlResult.columns.map((c: string) => (
                          <th key={c} className="px-3 py-2 font-semibold whitespace-nowrap">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                      {(sqlResult.rows || []).map((r: any, i: number) => (
                        <tr key={i}>
                          {sqlResult.columns.map((c: string) => (
                            <td key={c} className="px-3 py-1.5 max-w-[260px] truncate" title={String(r[c])}>
                              {r[c] === null ? 'NULL' : String(r[c])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="p-4 m-mono">{sqlResult.message || `影响行数：${sqlResult.rowcount}`}</div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Insert / Edit Row Modal */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => setModalMode(null)}
        >
          <div
            className="w-full max-w-xl m-card p-5 space-y-4 max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold m-mono">
                {modalMode === 'insert' ? `新增记录 · ${selectedTable}` : `编辑记录 · ${selectedTable}`}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRow} className="flex-1 overflow-y-auto space-y-3 text-xs pr-1">
              {(rowData?.columns || []).map((c: any) => {
                const val = formVals[c.name] ?? '';
                const isBlob = val.startsWith('<BLOB ');
                const isLong = val.length > 80 || c.name.includes('message') || c.name.includes('portrait') || c.name.includes('payload');
                return (
                  <div key={c.name} className="space-y-1">
                    <label className="flex items-center justify-between m-mono">
                      <span className="font-semibold">
                        {c.name}
                        {c.pk ? ' (PK)' : ''}
                      </span>
                      <span style={{ color: 'var(--muted)' }}>{c.type}</span>
                    </label>
                    {isBlob ? (
                      <div className="m-tile px-3 py-2 m-mono" style={{ color: 'var(--muted)' }}>
                        {val}（二进制字段只读跳过）
                      </div>
                    ) : isLong ? (
                      <textarea
                        rows={3}
                        value={val}
                        onChange={(e) => setFormVals((p) => ({ ...p, [c.name]: e.target.value }))}
                        className="w-full m-input p-2.5 m-mono"
                      />
                    ) : (
                      <input
                        value={val}
                        onChange={(e) => setFormVals((p) => ({ ...p, [c.name]: e.target.value }))}
                        placeholder={modalMode === 'insert' && c.pk ? '留空自动递增' : '输入 NULL 表示空值'}
                        className="w-full m-input px-3 py-2 m-mono"
                      />
                    )}
                  </div>
                );
              })}

              <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--border)' }}>
                <button type="button" onClick={() => setModalMode(null)} className="m-btn-ghost px-4 py-1.5">
                  取消
                </button>
                <button type="submit" disabled={submitting} className="m-btn px-4 py-1.5 font-medium">
                  {submitting ? '写入中…' : '保存修改'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
