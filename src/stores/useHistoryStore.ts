import { create } from 'zustand';
import type { LocalTransferRecord } from '../types';

const HISTORY_KEY = 'directdrop.history.v1';
const MAX_RECORDS = 150;

function loadHistory(): LocalTransferRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalTransferRecord[]) : [];
  } catch {
    return [];
  }
}

function saveHistory(records: LocalTransferRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(records.slice(0, MAX_RECORDS)));
  } catch {
    // Ignore storage quota errors
  }
}

interface HistoryState {
  records: LocalTransferRecord[];
  addRecord: (record: Omit<LocalTransferRecord, 'id'>) => void;
  removeRecord: (id: string) => void;
  clearHistory: () => void;
}

export const useHistoryStore = create<HistoryState>((set) => ({
  records: loadHistory(),

  addRecord: (record) =>
    set((state) => {
      const next: LocalTransferRecord[] = [
        { ...record, id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` },
        ...state.records,
      ].slice(0, MAX_RECORDS);
      saveHistory(next);
      return { records: next };
    }),

  removeRecord: (id) =>
    set((state) => {
      const next = state.records.filter((r) => r.id !== id);
      saveHistory(next);
      return { records: next };
    }),

  clearHistory: () => {
    saveHistory([]);
    set({ records: [] });
  },
}));
