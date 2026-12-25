import { motion } from 'framer-motion';
import { FolderUp, Upload } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import { cn } from '../../utils/cn';
import { Button } from '../ui/Button';

interface DropZoneProps {
  onFilesAdded: (files: FileList | File[]) => void;
}

export function DropZone({ onFilesAdded }: DropZoneProps) {
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      onFilesAdded(event.dataTransfer.files);
    }
  };

  return (
    <motion.div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      animate={{ scale: dragging ? 1.01 : 1 }}
      transition={{ duration: 0.16 }}
      className={cn(
        'relative rounded-2xl border-2 border-dashed p-8 sm:p-10 text-center transition-colors',
        dragging
          ? 'border-accent-cyan bg-accent-cyan-soft/40'
          : 'border-border-strong bg-surface-card hover:border-accent-violet/50'
      )}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            onFilesAdded(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        directory=""
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            onFilesAdded(e.target.files);
            e.target.value = '';
          }
        }}
      />

      <div className="mx-auto h-12 w-12 rounded-2xl bg-accent-violet-soft border border-accent-violet/20 flex items-center justify-center mb-4">
        <Upload className={cn('h-5 w-5', dragging ? 'text-accent-cyan' : 'text-accent-violet')} />
      </div>

      <h3 className="text-base font-semibold text-content-primary">
        {dragging ? 'Drop files to stage them' : 'Drag and drop files here'}
      </h3>
      <p className="text-sm text-content-secondary mt-1.5 max-w-md mx-auto">
        Files stay strictly in your browser memory until streamed directly to your paired peer over AES-256-GCM.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Button variant="primary" size="md" onClick={() => fileInputRef.current?.click()}>
          <Upload className="h-4 w-4" />
          <span>Choose Files</span>
        </Button>
        <Button variant="secondary" size="md" onClick={() => folderInputRef.current?.click()}>
          <FolderUp className="h-4 w-4" />
          <span>Select Folder</span>
        </Button>
      </div>
    </motion.div>
  );
}
