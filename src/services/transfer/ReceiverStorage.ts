export interface WritableReceiverHandle {
  mode: 'opfs' | 'memory';
  writeChunk(chunk: Uint8Array): Promise<void>;
  finalize(mimeType: string, fileName?: string): Promise<{
    blob: Blob;
    file?: File;
    downloadUrl: string;
    cleanup: () => void;
  }>;
  abort(): Promise<void>;
}

const MAX_EAGER_MATERIALIZE_BYTES = 150 * 1024 * 1024; // 150 MiB

/**
 * Uses the Origin Private File System (OPFS) when supported to avoid holding
 * large received files entirely in JS heap memory during streaming; falls back to Blob chunks.
 * For files <= 150 MiB, finalize() materializes a standalone Blob/File so iOS Safari
 * (Share Sheet -> Save to Files) and Android Chrome downloads work reliably and synchronously.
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
        async finalize(mimeType: string, originalName?: string) {
          await writable.close();
          const storedFile = await fileHandle.getFile();
          const effectiveType = mimeType || 'application/octet-stream';
          const resolvedName = originalName || fileName;

          if (storedFile.size <= MAX_EAGER_MATERIALIZE_BYTES) {
            const bytes = await storedFile.arrayBuffer();
            const blob = new Blob([bytes], { type: effectiveType });
            const file = new File([blob], resolvedName, { type: effectiveType });
            const downloadUrl = URL.createObjectURL(blob);
            // Safe to delete temp OPFS file now because blob holds its own copy in memory.
            void root.removeEntry(safeName).catch(() => {});
            const cleanup = () => {
              URL.revokeObjectURL(downloadUrl);
            };
            return { blob, file, downloadUrl, cleanup };
          }

          const blob = new Blob([storedFile], { type: effectiveType });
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
    async finalize(mimeType: string, originalName?: string) {
      const effectiveType = mimeType || 'application/octet-stream';
      const resolvedName = originalName || fileName;
      const blob = new Blob(chunks, { type: effectiveType });
      const file =
        blob.size <= MAX_EAGER_MATERIALIZE_BYTES
          ? new File([blob], resolvedName, { type: effectiveType })
          : undefined;
      const downloadUrl = URL.createObjectURL(blob);
      chunks.length = 0;
      const cleanup = () => {
        URL.revokeObjectURL(downloadUrl);
      };
      return { blob, file, downloadUrl, cleanup };
    },
    async abort() {
      chunks.length = 0;
    },
  };
}
