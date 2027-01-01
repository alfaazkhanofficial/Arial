import React, { useMemo, useState } from 'react';
import { BellIcon, ShieldAlertIcon, AlarmClockIcon } from './NotificationIcons';
import { ChevronLeftIcon, ListTodoIcon } from './Icons';
import type { PushNotificationItem } from '../types';

export interface NotificationsPageProps {
  items: PushNotificationItem[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  offline: boolean;
  paired: boolean;
  onBack: () => void;
  onRefresh: () => void;
  onMarkAllRead: () => void;
  onOpenNotification: (item: PushNotificationItem) => void;
  onOpenSettings: () => void;
}

function formatRelTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function typeLabel(type: PushNotificationItem['type']): string {
  switch (type) {
    case 'task_finished':
      return 'Task done';
    case 'task_failed':
      return 'Task failed';
    case 'approval_needed':
      return 'Approval';
    case 'reminder':
      return 'Reminder';
    default:
      return 'PC alert';
  }
}

export const NotificationsPage: React.FC<NotificationsPageProps> = ({
  items,
  unreadCount,
  loading,
  error,
  offline,
  paired,
  onBack,
  onRefresh,
  onMarkAllRead,
  onOpenNotification,
  onOpenSettings,
}) => {
  const [filter, setFilter] = useState<'all' | 'unread' | 'urgent'>('all');

  const filtered = useMemo(() => {
    if (filter === 'unread') return items.filter((i) => !i.readAt);
    if (filter === 'urgent') return items.filter((i) => i.urgent || i.type === 'approval_needed' || i.type === 'task_failed');
    return items;
  }, [items, filter]);

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#05090c] px-5 pt-safe pb-safe">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col min-h-0">
      <div className="flex items-center justify-between gap-2 py-3 border-b border-white/10">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-white/75 hover:text-white py-1.5 pr-2"
        >
          <ChevronLeftIcon className="w-4 h-4" />
          <span>Notifications</span>
          {unreadCount > 0 && <span className="np-badge-count">{unreadCount}</span>}
        </button>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="px-3 py-1.5 rounded-full text-xs border border-white/15 bg-white/5 text-white/80 hover:bg-white/10"
            >
              Mark all read
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3 py-1.5 rounded-full text-xs border border-white/15 bg-white/5 text-white/80 hover:bg-white/10"
          >
            Push settings
          </button>
        </div>
      </div>

      {offline && (
        <div className="mt-3 rounded-2xl px-3.5 py-2.5 glass-panel border np-pill-warn text-xs">
          Network looks offline — showing cached notifications until connection returns.
        </div>
      )}

      {!paired ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-12">
          <BellIcon className="w-10 h-10 text-white/35 mb-3" />
          <p className="text-base font-medium text-white/90">Pair this phone first</p>
          <p className="text-xs text-white/50 mt-1 max-w-xs">
            Open Settings or scan your PC pairing QR code to receive push alerts and view notification history.
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 pt-3 pb-2">
            <div className="flex items-center gap-2">
              {(['all', 'unread', 'urgent'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={filter === tab ? 'np-switch np-switch-on' : 'np-switch'}
                >
                  {tab === 'all' ? `All (${items.length})` : tab === 'unread' ? `Unread (${unreadCount})` : 'Urgent'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="px-3 py-1.5 rounded-full text-xs border border-white/15 bg-white/5 text-white/75 hover:bg-white/10 disabled:opacity-40"
            >
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>

          {error && (
            <div className="mb-2 rounded-2xl px-3.5 py-2.5 glass-panel np-pill-err text-xs">
              {error}
            </div>
          )}

          <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2.5 pb-6">
            {loading && items.length === 0 ? (
              <div className="glass-panel p-5 text-center text-xs text-white/55">Loading notification history…</div>
            ) : filtered.length === 0 ? (
              <div className="glass-panel p-6 text-center space-y-2">
                <BellIcon className="w-8 h-8 text-white/30 mx-auto" />
                <p className="text-sm font-medium text-white/85">No notifications here</p>
                <p className="text-xs text-white/50">
                  Finished tasks, approval prompts, PC alerts, and scheduled reminders will appear here.
                </p>
              </div>
            ) : (
              filtered.map((item) => {
                const isUrgent = item.urgent || item.type === 'approval_needed' || item.type === 'task_failed';
                const cardClass = [
                  'w-full text-left glass-panel p-3.5 transition-colors hover:bg-white/10 flex items-start gap-3',
                  !item.readAt ? 'np-item-unread' : '',
                  isUrgent && !item.readAt ? 'np-item-urgent' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <button
                    key={item.eventId}
                    type="button"
                    onClick={() => onOpenNotification(item)}
                    className={cardClass}
                  >
                    <div className="mt-0.5 shrink-0 text-white/80">
                      {item.type === 'approval_needed' || item.type === 'task_failed' ? (
                        <ShieldAlertIcon className="w-5 h-5 text-amber-300" />
                      ) : item.type === 'reminder' ? (
                        <AlarmClockIcon className="w-5 h-5 text-cyan-300" />
                      ) : item.type === 'task_finished' ? (
                        <ListTodoIcon className="w-5 h-5 text-emerald-300" />
                      ) : (
                        <BellIcon className="w-5 h-5 text-white/75" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-white/95 truncate">{item.title}</span>
                        <span className="text-[11px] font-mono text-white/45 shrink-0">
                          {formatRelTime(item.createdAt)}
                        </span>
                      </div>
                      {item.body && (
                        <p className="text-xs text-white/70 mt-1 line-clamp-2 break-words">{item.body}</p>
                      )}
                      <div className="mt-2 flex items-center gap-2">
                        <span className={isUrgent ? 'np-pill np-pill-warn' : 'np-pill'}>
                          {typeLabel(item.type)}
                        </span>
                        {!item.readAt && <span className="np-pill np-pill-cyan">New</span>}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </>
      )}
      </div>
    </div>
  );
};
