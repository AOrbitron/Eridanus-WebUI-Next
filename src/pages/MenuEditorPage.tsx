import React, { useEffect, useRef, useState } from 'react';
import { Save, Plus, Trash2, Minus } from 'lucide-react';
import { api } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export const MenuEditorPage: React.FC = () => {
  const { pushToast } = useAppStore();
  const [menu, setMenu] = useState<Record<string, any>>({});
  const [activePage, setActivePage] = useState('');
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const refs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const res = await api.loadMenu();
        setMenu(res || {});
        const first = Object.keys(res || {})[0] || '';
        setActivePage(first);
      } catch (e: any) {
        pushToast(e.message || '加载菜单失败', 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const getText = (item: any) => {
    if (!item || !item.内容文本) return '';
    const raw = Array.isArray(item.内容文本) ? item.内容文本[0] || '' : String(item.内容文本);
    return String(raw).replace(/\\n/g, '\n');
  };

  const setText = (page: string, key: string, val: string) => {
    setMenu((prev) => {
      const next = structuredClone(prev);
      next[page][key].内容文本 = [val.replace(/\n/g, '\\n')];
      return next;
    });
  };

  const isEmptyLine = (item: any) =>
    item && typeof item.内容文本 === 'string' && item.内容文本.trim() === '';

  const insertTag = (tag: 'title' | 'des') => {
    if (!activeKey || !activePage) return;
    const ta = refs.current[`${activePage}-${activeKey}`];
    if (!ta) return;
    const cur = getText(menu[activePage][activeKey]);
    const pos = ta.selectionStart || 0;
    const open = `[${tag}]`;
    const close = `[/${tag}]`;
    const next = cur.slice(0, pos) + open + close + cur.slice(pos);
    setText(activePage, activeKey, next);
    window.setTimeout(() => {
      ta.focus();
      ta.setSelectionRange(pos + open.length, pos + open.length);
    }, 0);
  };

  const addBlock = (empty: boolean) => {
    if (!activePage) return;
    setMenu((prev) => {
      const next = structuredClone(prev);
      const keys = Object.keys(next[activePage] || {});
      const maxNo = Math.max(
        0,
        ...keys.map((k) => {
          const m = k.match(/序号(\d+)/);
          return m ? Number(m[1]) : 0;
        }),
      );
      next[activePage][`序号${maxNo + 1}`] = {
        类型: '文字',
        内容文本: empty ? '' : [''],
      };
      return next;
    });
  };

  const deleteBlock = (key: string) => {
    setMenu((prev) => {
      const next = structuredClone(prev);
      delete next[activePage][key];
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api.updateMenu(menu);
      if (res.error) pushToast(res.error, 'error');
      else pushToast(res.message || '菜单已保存', 'success');
    } catch (e: any) {
      pushToast(e.message || '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const renderPreview = (txt: string) => {
    const lines = txt.split('\n');
    return lines.map((line, i) => {
      const tokens: React.ReactNode[] = [];
      let rem = line;
      let segIdx = 0;
      const re = /\[(title|name|des)\](.*?)\[\/\1\]/g;
      let last = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(rem)) !== null) {
        if (m.index > last) tokens.push(<span key={segIdx++}>{rem.slice(last, m.index)}</span>);
        if (m[1] === 'title' || m[1] === 'name') {
          tokens.push(
            <span key={segIdx++} className="text-base font-bold mr-1">
              {m[2]}
            </span>,
          );
        } else {
          tokens.push(
            <span key={segIdx++} className="text-[11px]" style={{ color: 'var(--muted)' }}>
              {m[2]}
            </span>,
          );
        }
        last = re.lastIndex;
      }
      if (last < rem.length) tokens.push(<span key={segIdx++}>{rem.slice(last)}</span>);
      return <div key={i}>{tokens.length ? tokens : '\u00A0'}</div>;
    });
  };

  const pages = Object.keys(menu);
  const items = activePage ? Object.keys(menu[activePage] || {}) : [];

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-4 text-xs">
      <div className="m-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {pages.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setActivePage(p)}
              className={`${activePage === p ? 'm-btn' : 'm-btn-ghost'} px-3 py-1.5`}
            >
              {p.startsWith('page') ? `第 ${p.slice(4)} 页` : p}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={!activeKey}
            onClick={() => insertTag('title')}
            className="m-btn-ghost px-3 py-1.5"
          >
            插入 [title]
          </button>
          <button
            type="button"
            disabled={!activeKey}
            onClick={() => insertTag('des')}
            className="m-btn-ghost px-3 py-1.5"
          >
            插入 [des]
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="m-btn px-4 py-1.5 font-medium inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? '保存中…' : '保存菜单'}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="m-card p-10 text-center" style={{ color: 'var(--muted)' }}>
          加载菜单配置中…
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Editor */}
          <div className="lg:col-span-7 space-y-3">
            {items.map((k) => {
              const item = menu[activePage][k];
              const empty = isEmptyLine(item);
              return (
                <div key={k} className="m-card p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      {k.startsWith('序号') ? `第 ${k.slice(2)} 栏` : k}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteBlock(k)}
                      className="w-7 h-7 rounded-lg m-tile flex items-center justify-center cursor-pointer"
                      style={{ color: 'var(--err)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {empty ? (
                    <div className="m-tile py-2 text-center" style={{ color: 'var(--muted)' }}>
                      — 占位空行 —
                    </div>
                  ) : (
                    <>
                      {item['图片链接'] !== undefined && (
                        <input
                          value={Array.isArray(item['图片链接']) ? item['图片链接'][0] || '' : item['图片链接'] || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMenu((prev) => {
                              const next = structuredClone(prev);
                              next[activePage][k]['图片链接'] = Array.isArray(next[activePage][k]['图片链接'])
                                ? [val]
                                : val;
                              return next;
                            });
                          }}
                          placeholder="图片 URL"
                          className="w-full m-input px-3 py-1.5 m-mono"
                        />
                      )}
                      <textarea
                        ref={(el) => {
                          refs.current[`${activePage}-${k}`] = el;
                        }}
                        rows={4}
                        value={getText(item)}
                        onFocus={() => setActiveKey(k)}
                        onChange={(e) => setText(activePage, k, e.target.value)}
                        className="w-full m-input p-3 leading-relaxed"
                      />
                    </>
                  )}
                </div>
              );
            })}

            <div className="flex gap-2">
              <button type="button" onClick={() => addBlock(false)} className="m-btn-ghost px-3.5 py-2 inline-flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" />
                <span>添加文本栏</span>
              </button>
              <button type="button" onClick={() => addBlock(true)} className="m-btn-ghost px-3.5 py-2 inline-flex items-center gap-1">
                <Minus className="w-3.5 h-3.5" />
                <span>添加占位空行</span>
              </button>
            </div>
          </div>

          {/* Right Live Preview */}
          <div className="lg:col-span-5">
            <div className="m-card p-5 space-y-3 sticky top-4">
              <div className="font-semibold text-sm pb-2 border-b" style={{ borderColor: 'var(--border)' }}>
                实时排版预览
              </div>
              <div className="space-y-3">
                {items.map((k) => {
                  const item = menu[activePage][k];
                  if (isEmptyLine(item)) return <div key={k} className="h-3" />;
                  const img = Array.isArray(item['图片链接']) ? item['图片链接'][0] : item['图片链接'];
                  return (
                    <div key={k} className="m-tile p-3 space-y-1.5">
                      {img && <img src={img} alt="" className="w-12 h-12 rounded-full object-cover mb-1" />}
                      <div className="leading-relaxed">{renderPreview(getText(item))}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
