import { create } from 'zustand';
import {
  getOrCreateLocalDeviceLabel,
  loadStoredSettings,
  saveLocalDeviceLabel,
  saveStoredSettings,
} from '../services/storage/LocalPreferences';
import type { AppSettings, ConnectionMode, PageId } from '../types';

interface AppState {
  activePage: PageId;
  sidebarCollapsed: boolean;
  mobileDrawerOpen: boolean;
  pairingModalOpen: boolean;
  helpModalOpen: boolean;
  selectedMode: ConnectionMode;
  localDeviceLabel: string;
  settings: AppSettings;

  setActivePage: (page: PageId) => void;
  toggleSidebar: () => void;
  setMobileDrawerOpen: (open: boolean) => void;
  setPairingModalOpen: (open: boolean) => void;
  setHelpModalOpen: (open: boolean) => void;
  setSelectedMode: (mode: ConnectionMode) => void;
  setLocalDeviceLabel: (label: string) => void;
  updateSettings: (partial: Partial<AppSettings>) => void;
}

const initialSettings = loadStoredSettings();

export const useAppStore = create<AppState>((set) => ({
  activePage: 'dashboard',
  sidebarCollapsed: false,
  mobileDrawerOpen: false,
  pairingModalOpen: false,
  helpModalOpen: false,
  selectedMode: initialSettings.defaultMode,
  localDeviceLabel: getOrCreateLocalDeviceLabel(),
  settings: initialSettings,

  setActivePage: (page) => set({ activePage: page, mobileDrawerOpen: false }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setMobileDrawerOpen: (open) => set({ mobileDrawerOpen: open }),
  setPairingModalOpen: (open) => set({ pairingModalOpen: open }),
  setHelpModalOpen: (open) => set({ helpModalOpen: open }),
  setSelectedMode: (mode) => set({ selectedMode: mode }),
  setLocalDeviceLabel: (label) => {
    const cleaned = saveLocalDeviceLabel(label);
    set({ localDeviceLabel: cleaned });
  },
  updateSettings: (partial) =>
    set((s) => {
      const next = { ...s.settings, ...partial };
      saveStoredSettings(next);
      return { settings: next };
    }),
}));
