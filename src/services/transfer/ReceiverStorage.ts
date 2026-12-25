export interface WritableReceiverHandle {
  mode: 'opfs' | 'memory';
  writeChunk(chunk: Uint8Array): Promise<void>;
  finalize(mimeType: string): Promise<{ blob: Blob; downloadUrl: string; cleanup: () => void }>;
  abort(): Promise<void>;
}

/**
 * Uses the Origin Private File System (OPFS) when supported to avoid holding
 * large received files entirely in JS heap memory; falls back to Blob chunks.
 * IMPORTANT: The temporary OPFS file must stay alive until the returned
 * cleanup() runs, because File/Blob references read from it lazily at download time.
 */
export async function createReceiverStorageHandle(
  fileId: string,
  fileName: string
): Promise<WritableReceiverHandle> {
  const safeName = `${Date.now()}_${fileId}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64)}`;

  if (typeof navigator !== 'undefined' && navigator.storage && 'getDirectory' in navigator.storage) {
    try {
      const root = await navigator.storage.getDirectory();
      const fileHandle = await root.getFileHandle(safeName, { create: true });
      const writable = await fileHandle.createWritable();

      return {
        mode: 'opfs',
        async writeChunk(chunk: Uint8Array) {
          const copy = new ArrayBuffer(chunk.byteLength);
          new Uint8Array(copy).set(chunk);
          await writable.write(copy);
        },
        async finalize(mimeType: string) {
          await writable.close();
          const storedFile = await fileHandle.getFile();
          const blob = new Blob([storedFile], { type: mimeType || 'application/octet-stream' });
          const downloadUrl = URL.createObjectURL(blob);
          const cleanup = () => {
            URL.revokeObjectURL(downloadUrl);
            void root.removeEntry(safeName).catch(() => {});
          };
          return { blob, downloadUrl, cleanup };
        },
        async abort() {
          await writable.abort().catch(() => {});
          await root.removeEntry(safeName).catch(() => {});
        },
      };
    } catch {
      // Fall through to in-memory chunk fallback
    }
  }

  const chunks: ArrayBuffer[] = [];
  return {
    mode: 'memory',
    async writeChunk(chunk: Uint8Array) {
      const copy = new ArrayBuffer(chunk.byteLength);
      new Uint8Array(copy).set(chunk);
      chunks.push(copy);
    },
    async finalize(mimeType: string) {
      const blob = new Blob(chunks, { type: mimeType || 'application/octet-stream' });
      const downloadUrl = URL.createObjectURL(blob);
      chunks.length = 0;
      const cleanup = () => {
        URL.revokeObjectURL(downloadUrl);
      };
      return { blob, downloadUrl, cleanup };
    },
    async abort() {
      chunks.length = 0;
    },
  };
}
