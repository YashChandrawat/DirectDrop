import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { useHistoryStore } from '../stores/useHistoryStore';
import type { FileCategory, TransferDirection } from '../types';
import { cn } from '../utils/cn';
import { formatBytes, formatDurationSeconds, formatRelativeTime } from '../utils/formatters';

export function History() {
  const records = useHistoryStore((s) => s.records);
  const removeRecord = useHistoryStore((s) => s.removeRecord);
  const clearHistory = useHistoryStore((s) => s.clearHistory);

  const [query, setQuery] = useState('');
  const [direction, setDirection] = useState<'all' | TransferDirection>('all');
  const [category, setCategory] = useState<'all' | FileCategory>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((r) => {
      if (direction !== 'all' && r.direction !== direction) return false;
      if (category !== 'all' && r.category !== category) return false;
      if (q && !r.fileName.toLowerCase().includes(q) && !r.peerLabel.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [records, query, direction, category]);

  const totalTransferred = useMemo(
    () => records.reduce((acc, r) => acc + (r.status === 'completed' ? r.sizeBytes : 0), 0),
    [records]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-content-primary tracking-tight">
            Transfer history
          </h2>
          <p className="text-sm text-content-secondary mt-1 tabular-nums">
            Stored strictly in this browser's local storage · {records.length} record{records.length === 1 ? '' : 's'} · {formatBytes(totalTransferred)} total
          </p>
        </div>

        {records.length > 0 ? (
          <Button variant="danger" size="sm" onClick={clearHistory}>
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear Local History</span>
          </Button>
        ) : null}
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="h-4 w-4 text-content-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by file name or device…"
            className="w-full h-10 rounded-xl bg-surface-card border border-border-subtle pl-10 pr-4 text-sm text-content-primary placeholder:text-content-muted focus:outline-none focus:ring-2 focus:ring-accent-violet/50"
          />
        </div>

        <div className="inline-flex p-1 rounded-xl bg-surface-elevated border border-border-subtle self-start">
          {(['all', 'sent', 'received'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setDirection(tab)}
              className={cn(
                'h-8 px-3 rounded-lg text-xs font-medium capitalize cursor-pointer transition-colors whitespace-nowrap',
                direction === tab
                  ? 'bg-surface-card text-content-primary border border-border-subtle shadow-sm'
                  : 'text-content-secondary hover:text-content-primary'
              )}
            >
              {tab}
            </button>
          ))}
        </div>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as 'all' | FileCategory)}
          aria-label="Filter by file category"
          className="h-10 rounded-xl bg-surface-card border border-border-subtle px-3 text-xs font-medium text-content-primary focus:outline-none focus:ring-2 focus:ring-accent-violet/50 cursor-pointer"
        >
          <option value="all">All types</option>
          <option value="image">Images</option>
          <option value="video">Videos</option>
          <option value="audio">Audio</option>
          <option value="document">Documents</option>
          <option value="archive">Archives</option>
          <option value="code">Code</option>
          <option value="other">Other</option>
        </select>
      </div>

      <Card className="overflow-hidden">
        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-subtle text-xs font-medium text-content-muted">
                  <th className="py-3.5 px-5">File</th>
                  <th className="py-3.5 px-4">Peer</th>
                  <th className="py-3.5 px-4">Size</th>
                  <th className="py-3.5 px-4">Duration</th>
                  <th className="py-3.5 px-4">When</th>
                  <th className="py-3.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle text-sm">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-surface-elevated/40 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3 min-w-0 max-w-xs">
                        {item.direction === 'sent' ? (
                          <ArrowUpRight className="h-4 w-4 text-accent-violet shrink-0" />
                        ) : (
                          <ArrowDownLeft className="h-4 w-4 text-accent-cyan shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-content-primary truncate">
                              {item.fileName}
                            </span>
                            {item.verified ? (
                              <ShieldCheck className="h-3.5 w-3.5 text-accent-success shrink-0" />
                            ) : null}
                          </div>
                          <span className="text-[11px] font-mono text-content-muted">
                            {item.sha256.slice(0, 12)}…
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-content-secondary whitespace-nowrap">
                      {item.peerLabel}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-content-primary tabular-nums whitespace-nowrap">
                      {formatBytes(item.sizeBytes)}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-content-secondary tabular-nums whitespace-nowrap">
                      {formatDurationSeconds(item.durationSeconds)}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-content-secondary whitespace-nowrap">
                      {formatRelativeTime(item.completedAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => removeRecord(item.id)}
                        aria-label={`Delete record for ${item.fileName}`}
                        className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-content-muted hover:text-accent-danger hover:bg-surface-card cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={Clock}
            title={records.length === 0 ? 'No local transfer history' : 'No matching transfers'}
            description={
              records.length === 0
                ? 'DirectDrop keeps zero server-side transfer logs. Completed peer transfers will appear here on this device.'
                : 'Try adjusting your search or filter selection.'
            }
          />
        )}
      </Card>
    </div>
  );
}
