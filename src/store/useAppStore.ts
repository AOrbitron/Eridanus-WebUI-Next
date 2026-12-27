import { create } from 'zustand';

export type ThemeMode = 'light' | 'dark';
export type ChatBackdrop = 'shark' | 'spectral' | 'clean';

export interface ToastItem {
  id: number;
  type: 'info' | 'success' | 'error';
  text: string;
}

export interface AudioTrack {
  name: string;
  artist: string;
  url: string;
  cover?: string;
}

interface AppState {
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  chatBackdrop: ChatBackdrop;
  account: string;
  authenticated: boolean;
  authChecked: boolean;
  cmdOpen: boolean;
  glitchPulse: number;
  toasts: ToastItem[];
  audioTrack: AudioTrack | null;

  setTheme: (t: ThemeMode) => void;
  toggleTheme: () => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (v: boolean) => void;
  setChatBackdrop: (b: ChatBackdrop) => void;
  setAuth: (authenticated: boolean, account?: string) => void;
  setCmdOpen: (open: boolean) => void;
  pushToast: (text: string, type?: ToastItem['type']) => void;
  removeToast: (id: number) => void;
  setAudioTrack: (track: AudioTrack | null) => void;
}

const initialTheme: ThemeMode =
  (localStorage.getItem('eridanus_theme') as ThemeMode) ||
  (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

const initialBackdrop: ChatBackdrop =
  (localStorage.getItem('eridanus_chat_backdrop') as ChatBackdrop) || 'shark';

document.documentElement.setAttribute('data-theme', initialTheme);

let toastSeq = 1;

export const useAppStore = create<AppState>((set, get) => ({
  theme: initialTheme,
  sidebarCollapsed: localStorage.getItem('eridanus_sb_collapsed') === '1',
  chatBackdrop: initialBackdrop,
  account: '',
  authenticated: false,
  authChecked: false,
  cmdOpen: false,
  glitchPulse: 0,
  toasts: [],
  audioTrack: null,

  setTheme: (t) => {
    localStorage.setItem('eridanus_theme', t);
    document.documentElement.setAttribute('data-theme', t);
    set({ theme: t, glitchPulse: get().glitchPulse + 1 });
  },
  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'light' ? 'dark' : 'light';
    get().setTheme(next);
  },
  toggleSidebar: () => {
    const next = !get().sidebarCollapsed;
    localStorage.setItem('eridanus_sb_collapsed', next ? '1' : '0');
    set({ sidebarCollapsed: next });
  },
  setSidebarCollapsed: (v) => {
    localStorage.setItem('eridanus_sb_collapsed', v ? '1' : '0');
    set({ sidebarCollapsed: v });
  },
  setChatBackdrop: (b) => {
    localStorage.setItem('eridanus_chat_backdrop', b);
    set({ chatBackdrop: b });
  },
  setAuth: (authenticated, account = '') =>
    set({ authenticated, account, authChecked: true }),
  setCmdOpen: (open) => set({ cmdOpen: open }),
  pushToast: (text, type = 'info') => {
    const id = toastSeq++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, type }] }));
    window.setTimeout(() => {
      get().removeToast(id);
    }, 2800);
  },
  removeToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((item) => item.id !== id) })),
  setAudioTrack: (track) => set({ audioTrack: track }),
}));
