import { create } from 'zustand';
import type { SelectedLocalFile } from '../types';
import { detectFileCategory } from '../utils/formatters';

interface TransferQueueState {
  stagedFiles: SelectedLocalFile[];
  addFiles: (fileList: FileList | File[]) => number;
  removeFile: (id: string) => void;
  clearFiles: () => void;
}

export const useTransferStore = create<TransferQueueState>((set, get) => ({
  stagedFiles: [],

  addFiles: (fileList) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return 0;

    const existingKeys = new Set(
      get().stagedFiles.map((f) => `${f.relativePath}:${f.sizeBytes}:${f.file.lastModified}`)
    );

    const added: SelectedLocalFile[] = [];
    for (const file of incoming) {
      // Skip macOS/folder metadata pseudo-entries
      if (file.name === '.DS_Store' || file.name === 'Thumbs.db') continue;
      const relPath =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const dedupeKey = `${relPath}:${file.size}:${file.lastModified}`;
      if (existingKeys.has(dedupeKey)) continue;
      existingKeys.add(dedupeKey);

      const category = detectFileCategory(file.name, file.type);
      const previewUrl =
        category === 'image' && file.size < 15 * 1024 * 1024
          ? URL.createObjectURL(file)
          : undefined;

      added.push({
        id: `f_${crypto.randomUUID().slice(0, 10)}`,
        file,
        name: file.name,
        relativePath: relPath,
        sizeBytes: file.size,
        mimeType: file.type || 'application/octet-stream',
        category,
        previewUrl,
      });
    }

    if (added.length > 0) {
      set((state) => ({ stagedFiles: [...state.stagedFiles, ...added] }));
    }
    return added.length;
  },

  removeFile: (id) => {
    set((state) => {
      const target = state.stagedFiles.find((f) => f.id === id);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return { stagedFiles: state.stagedFiles.filter((f) => f.id !== id) };
    });
  },

  clearFiles: () => {
    for (const item of get().stagedFiles) {
      if (item.previewUrl) {
        URL.revokeObjectURL(item.previewUrl);
      }
    }
    set({ stagedFiles: [] });
  },
}));
