import { API_BASE, authHeaders } from './apiClient';

export interface GlobalChatMessage {
  id: number;
  userId: number;
  username: string;
  message: string;
  createdAt: number;
}

export interface GlobalChatPage {
  messages: GlobalChatMessage[];
  hasMore: boolean;
}

export async function getGlobalChatMessages(afterId?: number): Promise<GlobalChatPage> {
  const url = afterId
    ? `${API_BASE}/api/global-chat?after=${afterId}`
    : `${API_BASE}/api/global-chat`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('Failed to fetch global chat messages');
  return response.json();
}

export async function getGlobalChatMessagesBefore(beforeId: number): Promise<GlobalChatPage> {
  const response = await fetch(`${API_BASE}/api/global-chat?before=${beforeId}`);
  if (!response.ok) throw new Error('Failed to fetch earlier messages');
  return response.json();
}

export class GlobalChatError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'GlobalChatError';
  }
}

export async function sendGlobalChatMessage(message: string): Promise<GlobalChatMessage> {
  const response = await fetch(`${API_BASE}/api/global-chat`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ message }),
  });
  if (!response.ok) {
    let message = 'Failed to send global chat message';
    try {
      const data = await response.json();
      if (typeof data.error === 'string') message = data.error;
    } catch {
      // Keep the default error for non-JSON responses.
    }
    throw new GlobalChatError(response.status, message);
  }
  return response.json();
}
