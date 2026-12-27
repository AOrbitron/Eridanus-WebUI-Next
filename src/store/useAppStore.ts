import { create } from 'zustand';

export type ThemeMode = 'light' | 'dark';
export type AmbientBackdrop = 'jellyfish' | 'clean';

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
  backdrop: AmbientBackdrop;
  account: string;
  authenticated: boolean;
  authChecked: boolean;
  mustChangePassword: boolean;
  cmdOpen: boolean;
  glitchPulse: number;
  toasts: ToastItem[];
  audioTrack: AudioTrack | null;

  setTheme: (t: ThemeMode) => void;
  toggleTheme: () => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (v: boolean) => void;
  setBackdrop: (b: AmbientBackdrop) => void;
  setAuth: (authenticated: boolean, account?: string, mustChangePassword?: boolean) => void;
  setCmdOpen: (open: boolean) => void;
  pushToast: (text: string, type?: ToastItem['type']) => void;
  removeToast: (id: number) => void;
  setAudioTrack: (track: AudioTrack | null) => void;
}

const initialTheme: ThemeMode =
  (localStorage.getItem('eridanus_theme') as ThemeMode) ||
  (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

const rawSavedBackdrop = localStorage.getItem('eridanus_backdrop');
const initialBackdrop: AmbientBackdrop =
  rawSavedBackdrop === 'jellyfish' || rawSavedBackdrop === 'clean'
    ? rawSavedBackdrop
    : 'jellyfish';

document.documentElement.setAttribute('data-theme', initialTheme);
document.documentElement.setAttribute('data-backdrop', initialBackdrop);

let toastSeq = 1;

export const useAppStore = create<AppState>((set, get) => ({
  theme: initialTheme,
  sidebarCollapsed: localStorage.getItem('eridanus_sb_collapsed') === '1',
  backdrop: initialBackdrop,
  account: '',
  authenticated: false,
  authChecked: false,
  mustChangePassword: false,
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
  setBackdrop: (b) => {
    localStorage.setItem('eridanus_backdrop', b);
    document.documentElement.setAttribute('data-backdrop', b);
    set({ backdrop: b });
  },
  setAuth: (authenticated, account = '', mustChangePassword = false) =>
    set({ authenticated, account, mustChangePassword, authChecked: true }),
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
