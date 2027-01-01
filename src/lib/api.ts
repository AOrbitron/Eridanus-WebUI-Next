import { sha3_256 } from 'js-sha3';

export function getAuthToken(): string {
  return localStorage.getItem('auth_token') || '';
}

export function setAuthToken(token: string) {
  if (token) {
    localStorage.setItem('auth_token', token);
    document.cookie = `auth_token=${token}; path=/`;
  } else {
    localStorage.removeItem('auth_token');
    document.cookie = 'auth_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  }
}

export function authUrl(path: string): string {
  const token = getAuthToken();
  if (!token) return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}auth_token=${encodeURIComponent(token)}`;
}

export function resolveMediaSrc(raw: string, mimeFallback = 'image/png'): string {
  const v = String(raw || '').trim();
  if (!v) return '';
  if (v.startsWith('http://') || v.startsWith('https://') || v.startsWith('data:')) return v;
  if (v.startsWith('base64://')) return `data:${mimeFallback};base64,${v.slice('base64://'.length)}`;
  if (v.length > 2048) return '';
  return authUrl(`/api/chat/file?path=${encodeURIComponent(v)}`);
}

export function wsUrl(path = '/api/ws'): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const base = `${proto}//${window.location.host}${path}`;
  return authUrl(base);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

async function req<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (!isFormData && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    credentials: 'include',
    ...init,
    headers,
  });

  if (res.status === 401) {
    if (!window.location.pathname.startsWith('/login')) {
      window.dispatchEvent(new CustomEvent('eridanus:unauthorized'));
    }
    throw new ApiError('登录已过期，请重新登录', 401);
  }

  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    const data = await res.json();
    if (!res.ok) {
      throw new ApiError(data?.error || data?.message || `HTTP ${res.status}`, res.status);
    }
    return data as T;
  }

  const text = await res.text();
  if (!res.ok) {
    throw new ApiError(text || `HTTP ${res.status}`, res.status);
  }
  return text as unknown as T;
}

export const api = {
  // Auth & Profile
  login: (account: string, rawPassword: string, alreadyHashed = false) =>
    req<{ message?: string; auth_token?: string; must_change_password?: boolean; error?: string }>('/api/login', {
      method: 'POST',
      body: JSON.stringify({
        account,
        password: alreadyHashed ? rawPassword : sha3_256(rawPassword),
      }),
    }),
  logout: () => req<{ message?: string; error?: string }>('/api/logout', { method: 'POST' }),
  getProfile: () =>
    req<{ account: string; must_change_password?: boolean; is_default_account?: boolean; error?: string }>(
      '/api/profile',
    ),
  updateProfile: (account: string, rawPassword: string) =>
    req<{ message?: string; error?: string }>('/api/profile', {
      method: 'POST',
      body: JSON.stringify({
        account,
        password: rawPassword ? sha3_256(rawPassword) : '',
      }),
    }),

  // Dashboard & Protocol & Telemetry
  getBasicInfo: (systemInfoOnly = false) =>
    req<any>(systemInfoOnly ? '/api/dashboard/basicInfo?systemInfo=1' : '/api/dashboard/basicInfo'),
  getProtocolInfo: (refresh = false) =>
    req<any>(refresh ? '/api/protocol/info?refresh=1' : '/api/protocol/info'),
  getTelemetry: () => req<any>('/api/stats/telemetry'),

  // Dynamic /models
  getModels: (provider?: string, refresh = false, localOnly = false) => {
    const q = new URLSearchParams();
    if (provider) q.set('provider', provider);
    if (refresh) q.set('refresh', '1');
    if (localOnly) q.set('local_only', '1');
    const qs = q.toString();
    return req<any>(`/api/models/list${qs ? `?${qs}` : ''}`);
  },
  switchModel: (payload: { target: 'main' | 'trigger'; provider?: string; model: string }) =>
    req<any>('/api/models/switch', { method: 'POST', body: JSON.stringify(payload) }),

  // Personas & Cards
  getPersonas: () => req<any>('/api/personas/list'),
  getPersonaContent: (name: string) =>
    req<any>(`/api/personas/content?name=${encodeURIComponent(name)}`),
  switchPersona: (filename: string, persona_name?: string) =>
    req<any>('/api/personas/switch', {
      method: 'POST',
      body: JSON.stringify({ filename, persona_name }),
    }),
  savePersona: (filename: string, content: string) =>
    req<any>('/api/personas/save', {
      method: 'POST',
      body: JSON.stringify({ filename, content }),
    }),
  uploadPersonas: (formData: FormData) =>
    req<any>('/api/personas/upload', { method: 'POST', body: formData }),
  deletePersona: (filename: string) =>
    req<any>('/api/personas/delete', { method: 'POST', body: JSON.stringify({ filename }) }),

  // Logs & Diagnosis
  getRecentLogs: (limit = 300) => req<{ logs: any[] }>(`/api/logs/recent?limit=${limit}`),
  getLogFiles: () => req<{ files: string[]; error?: string }>('/api/diagnosis'),
  getLogFileContent: (file: string) =>
    req<string>('/api/diagnosis', { method: 'POST', body: JSON.stringify({ file }) }),

  // Database Monitor & Visual CRUD
  getDbOverview: (refresh = false) =>
    req<any>(refresh ? '/api/db/overview?refresh=1' : '/api/db/overview'),
  getDbTables: (db: string) => req<any>(`/api/db/tables?db=${encodeURIComponent(db)}`),
  getDbRows: (params: {
    db: string;
    table: string;
    page?: number;
    pageSize?: number;
    search?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }) => {
    const q = new URLSearchParams();
    q.set('db', params.db);
    q.set('table', params.table);
    if (params.page) q.set('page', String(params.page));
    if (params.pageSize) q.set('pageSize', String(params.pageSize));
    if (params.search) q.set('search', params.search);
    if (params.sortBy) q.set('sortBy', params.sortBy);
    if (params.sortOrder) q.set('sortOrder', params.sortOrder);
    return req<any>(`/api/db/rows?${q.toString()}`);
  },
  insertDbRow: (db: string, table: string, values: Record<string, any>) =>
    req<any>('/api/db/row/insert', { method: 'POST', body: JSON.stringify({ db, table, values }) }),
  updateDbRow: (
    db: string,
    table: string,
    payload: { rowid?: number; pk?: Record<string, any>; values: Record<string, any> },
  ) =>
    req<any>('/api/db/row/update', {
      method: 'POST',
      body: JSON.stringify({ db, table, ...payload }),
    }),
  deleteDbRows: (
    db: string,
    table: string,
    payload: { rowids?: number[]; pk?: Record<string, any> },
  ) =>
    req<any>('/api/db/row/delete', {
      method: 'POST',
      body: JSON.stringify({ db, table, ...payload }),
    }),
  runDbQuery: (db: string, sql: string, allow_write = false) =>
    req<any>('/api/db/query', { method: 'POST', body: JSON.stringify({ db, sql, allow_write }) }),
  vacuumDb: (db: string) =>
    req<any>('/api/db/vacuum', { method: 'POST', body: JSON.stringify({ db }) }),

  // QZone
  getQZoneOverview: () => req<any>('/api/qzone/overview'),
  saveQZoneConfig: (patch: Record<string, any>) =>
    req<any>('/api/qzone/config', { method: 'POST', body: JSON.stringify(patch) }),
  publishQZone: (content: string) =>
    req<any>('/api/qzone/publish', { method: 'POST', body: JSON.stringify({ content }) }),

  // Schedules
  getSchedules: () => req<any>('/api/schedules/list'),
  updateStaticSchedule: (payload: { name: string; enable?: boolean; time?: string; text?: string }) =>
    req<any>('/api/schedules/static/update', { method: 'POST', body: JSON.stringify(payload) }),
  createDynamicSchedule: (payload: any) =>
    req<any>('/api/schedules/dynamic/create', { method: 'POST', body: JSON.stringify(payload) }),
  toggleDynamicSchedule: (task_id: string, active: boolean) =>
    req<any>('/api/schedules/dynamic/toggle', {
      method: 'POST',
      body: JSON.stringify({ task_id, active }),
    }),
  deleteDynamicSchedule: (task_id: string) =>
    req<any>('/api/schedules/dynamic/delete', { method: 'POST', body: JSON.stringify({ task_id }) }),
  batchToggleDynamicSchedules: (task_ids: string[], active: boolean) =>
    req<any>('/api/schedules/dynamic/batch_toggle', {
      method: 'POST',
      body: JSON.stringify({ task_ids, active }),
    }),
  batchDeleteDynamicSchedules: (payload: { task_ids?: string[]; preset?: 'paused_once' | 'all_paused' }) =>
    req<any>('/api/schedules/dynamic/batch_delete', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // WebQQ
  getWebQQConversations: () => req<any>('/api/webqq/conversations'),
  getWebQQMessages: (
    type: 'group' | 'private',
    id: string,
    opts?: { limit?: number; before_ts?: number; pull_remote?: boolean },
  ) => {
    const q = new URLSearchParams({ type, id });
    if (opts?.limit) q.set('limit', String(opts.limit));
    if (opts?.before_ts) q.set('before_ts', String(opts.before_ts));
    if (opts?.pull_remote) q.set('pull_remote', '1');
    return req<any>(`/api/webqq/messages?${q.toString()}`);
  },
  markWebQQRead: (type: 'group' | 'private', id: string) =>
    req<any>('/api/webqq/mark_read', { method: 'POST', body: JSON.stringify({ type, id }) }),
  getWebQQGroupDetail: (group_id: string) =>
    req<any>(`/api/webqq/group_detail?group_id=${encodeURIComponent(group_id)}`),
  sendWebQQMessage: (payload: {
    type: 'group' | 'private';
    id: string;
    text?: string;
    reply_id?: string;
    at_list?: string[];
    image_path?: string;
    mface_name?: string;
  }) => req<any>('/api/webqq/send', { method: 'POST', body: JSON.stringify(payload) }),
  recallWebQQMessage: (type: 'group' | 'private', id: string, message_id: string) =>
    req<any>('/api/webqq/recall', {
      method: 'POST',
      body: JSON.stringify({ type, id, message_id }),
    }),

  // Mface Workshop
  getMfaceList: () => req<any>('/api/mface/list'),
  batchUploadMface: (formData: FormData) =>
    req<any>('/api/mface/batch_upload', { method: 'POST', body: formData }),
  renameMface: (old_name: string, new_name: string, wrap_brackets = true) =>
    req<any>('/api/mface/rename', {
      method: 'POST',
      body: JSON.stringify({ old_name, new_name, wrap_brackets }),
    }),
  batchDeleteMface: (names: string[]) =>
    req<any>('/api/mface/batch_delete', { method: 'POST', body: JSON.stringify({ names }) }),

  // Sandbox
  sendSandbox: (payload: {
    mode: 'group' | 'private';
    text: string;
    user_id: number;
    group_id: number;
    nickname: string;
    role: string;
    at_bot: boolean;
    timeout?: number;
  }) => req<any>('/api/sandbox/send', { method: 'POST', body: JSON.stringify(payload) }),

  // Backend Ops
  getOpsStatus: () => req<any>('/api/ops/status'),
  reloadPlugins: () => req<any>('/api/ops/reload_plugins', { method: 'POST' }),
  restartBackend: () => req<any>('/api/ops/restart', { method: 'POST' }),
  runGitUpdate: (source_idx: number, auto_restart = false) =>
    req<any>('/api/ops/update', {
      method: 'POST',
      body: JSON.stringify({ source_idx, auto_restart }),
    }),
  getUpdateStatus: () => req<any>('/api/ops/update/status'),

  // Config Center (YAML Form + Raw + Cross-file Search + Export/Import)
  getYamlFiles: () => req<{ files: string[]; error?: string }>('/api/files'),
  loadYamlFile: (fileName: string) =>
    req<any>(`/api/load/${encodeURIComponent(fileName)}`),
  saveYamlFile: (fileName: string, body: any) =>
    req<any>(`/api/save/${encodeURIComponent(fileName)}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getYamlRaw: (fileName: string) =>
    req<{ filename: string; content: string; error?: string }>(
      `/api/yaml_raw/${encodeURIComponent(fileName)}`,
    ),
  saveYamlRaw: (fileName: string, content: string) =>
    req<any>(`/api/yaml_raw/${encodeURIComponent(fileName)}`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),
  searchYamlFull: (search: string) =>
    req<{ results: any[] }>('/api/search_yaml_full', {
      method: 'POST',
      body: JSON.stringify({ search }),
    }),
  exportYamlZip: () => req<any>('/api/tools/export_yaml'),
  importYamlZip: (file: string) =>
    req<any>('/api/tools/import_yaml', { method: 'POST', body: JSON.stringify({ file }) }),

  // Master Chat (Private-first + Group simulation)
  getChatHistory: (start = 0, end = 999999) =>
    req<any>(`/api/chat/get_history?start=${start}&end=${end}`),
  delChatHistory: (msgId?: string | number, chatMode?: 'private' | 'group') => {
    const q = new URLSearchParams();
    if (msgId !== undefined && msgId !== null && msgId !== '') q.set('msg_id', String(msgId));
    if (chatMode) q.set('chat_mode', chatMode);
    const qs = q.toString();
    return req<any>(`/api/chat/del_history${qs ? `?${qs}` : ''}`, {
      method: 'POST',
    });
  },
  uploadChatFile: (formData: FormData) =>
    req<any>('/api/chat/uploadFile', { method: 'POST', body: formData }),
  getMusicInfo: (type: string, id?: string | number) =>
    req<any>('/api/chat/music', { method: 'POST', body: JSON.stringify({ type, id }) }),

  // Functions & Skills
  getFunctionList: () => req<any>('/api/functions/list'),
  saveDisabledFunctions: (disabled: string[]) =>
    req<any>('/api/functions/save', { method: 'POST', body: JSON.stringify({ disabled }) }),
  getSkillList: () => req<any>('/api/skills/list'),
  saveDisabledSkills: (disabled: string[]) =>
    req<any>('/api/skills/save', { method: 'POST', body: JSON.stringify({ disabled }) }),

  // Menu Editor
  loadMenu: () => req<any>('/api/menu/load'),
  updateMenu: (menu: any) =>
    req<any>('/api/menu/update', { method: 'POST', body: JSON.stringify(menu) }),

  // User Manager (Core Reply "我的信息" + 基础档案)
  getUserList: (params: Record<string, any>) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
    });
    return req<any>(`/api/usermgr/userList?${q.toString()}`);
  },
  getCoreUserList: (params: Record<string, any>) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
    });
    return req<any>(`/api/usermgr/core_list?${q.toString()}`);
  },
  getUserProfileDetail: (user_id: number | string) =>
    req<any>(`/api/usermgr/profile_detail?user_id=${encodeURIComponent(String(user_id))}`),
  saveUserImpression: (user_id: number | string, content: string) =>
    req<any>('/api/usermgr/impression/save', {
      method: 'POST',
      body: JSON.stringify({ user_id, content }),
    }),
  saveUserSlot: (user_id: number | string, slot_id: number, category: string, content: string) =>
    req<any>('/api/usermgr/slot/save', {
      method: 'POST',
      body: JSON.stringify({ user_id, slot_id, category, content }),
    }),
  deleteUserSlot: (user_id: number | string, slot_id: number) =>
    req<any>('/api/usermgr/slot/delete', {
      method: 'POST',
      body: JSON.stringify({ user_id, slot_id }),
    }),
  deleteUserRagFact: (id: number) =>
    req<any>('/api/usermgr/rag_fact/delete', {
      method: 'POST',
      body: JSON.stringify({ id }),
    }),
  addUser: (user: any) =>
    req<any>('/api/usermgr/addUser', { method: 'POST', body: JSON.stringify(user) }),
  modUser: (user: any) =>
    req<any>('/api/usermgr/modUser', { method: 'POST', body: JSON.stringify(user) }),
  delUsers: (user_ids: number[]) =>
    req<any>('/api/usermgr/delUser', { method: 'POST', body: JSON.stringify({ user_ids }) }),
  batchModUsers: (user_ids: number[], permission: number) =>
    req<any>('/api/usermgr/batchModUser', {
      method: 'POST',
      body: JSON.stringify({ user_ids, permission }),
    }),

  // Interactive CLI Workbench (Codex app-server / Claude stream-json)
  getCliStatus: () => req<any>('/api/cli/status'),
  getCliSessions: (provider?: string) =>
    req<any>(`/api/cli/sessions${provider ? `?provider=${encodeURIComponent(provider)}` : ''}`),
  createCliSession: (payload: {
    provider: 'codex' | 'claude';
    cwd?: string;
    mode?: 'full-auto' | 'ask' | 'readonly';
    model?: string;
    reasoning_effort?: string;
    title?: string;
  }) => req<any>('/api/cli/sessions', { method: 'POST', body: JSON.stringify(payload) }),
  updateCliSession: (
    sessionId: string,
    payload: {
      cwd?: string;
      mode?: 'full-auto' | 'ask' | 'readonly';
      model?: string;
      reasoning_effort?: string;
      title?: string;
    },
  ) =>
    req<any>(`/api/cli/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteCliSession: (sessionId: string) =>
    req<any>(`/api/cli/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
  getCliSessionDetail: (sessionId: string) =>
    req<any>(`/api/cli/sessions/${encodeURIComponent(sessionId)}/detail`),
  sendCliPrompt: (sessionId: string, prompt: string, images?: File[]) => {
    if (images && images.length > 0) {
      const fd = new FormData();
      fd.append('prompt', prompt);
      images.forEach((f) => fd.append('images', f));
      return req<any>(`/api/cli/sessions/${encodeURIComponent(sessionId)}/send`, {
        method: 'POST',
        body: fd,
      });
    }
    return req<any>(`/api/cli/sessions/${encodeURIComponent(sessionId)}/send`, {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    });
  },
  interruptCliSession: (sessionId: string) =>
    req<any>(`/api/cli/sessions/${encodeURIComponent(sessionId)}/interrupt`, { method: 'POST' }),
  respondCliInteraction: (
    requestId: string,
    payload: { decision?: string; answers?: Record<string, string[]>; free_text?: string },
  ) =>
    req<any>(`/api/cli/interactions/${encodeURIComponent(requestId)}/respond`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  browseCliDirs: (path = '') =>
    req<any>(`/api/cli/fs/browse${path ? `?path=${encodeURIComponent(path)}` : ''}`),
};
