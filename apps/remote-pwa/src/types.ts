export type Page = 'home' | 'chat' | 'tasks' | 'notes' | 'note-editor' | 'routines';
export type AudioRoute = 'Speaker' | 'Bluetooth earbuds' | 'Phone';
export type LinkStatus = 'idle' | 'connecting' | 'ready' | 'offline';

export interface NoteItem {
  id: string;
  kind: 'note' | 'todo';
  title: string;
  body: string;
  due_at: number | null;
  all_day?: boolean;
  recurrence?: string | null;
  focus?: boolean;
  done: boolean;
  pinned?: boolean;
  updated_at: number;
  deleted_at: number | null;
  rev: number;
  origin_device: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  attachmentNames?: string[];
  streaming?: boolean;
}

export interface PendingAttachment {
  id: string;
  file: File;
  name: string;
  kind: 'image' | 'document';
  mime: string;
  preview?: string;
  state: 'ready' | 'preparing' | 'uploading' | 'sent' | 'failed';
  progress: number;
  base64?: string;
}

export interface ConfirmRequest {
  confirmId: string;
  risk: string;
  action: string;
  target: string;
  expiresAt: number;
}

export interface CharacterItem {
  id: string;
  character?: string;
  name?: string;
  role?: string;
  voiceName?: string;
  gender?: 'female' | 'male';
}

export interface RoutineItem {
  id: string;
  name: string;
  prompt: string;
  schedule: 'daily' | 'weekly';
  runTime: string; // HH:MM
  weekday: number; // 0..6
  status: 'active' | 'paused';
  templateId?: string;
  lastRunAt?: number | null;
  lastError?: string | null;
}

export interface UndoState {
  id: number;
  message: string;
  until: number;
  undo: () => void;
}

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
