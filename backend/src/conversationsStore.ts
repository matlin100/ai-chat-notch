import { randomUUID } from 'node:crypto';

export type StoredMessage = {
  role: 'user' | 'assistant';
  content: string;
};

export type Conversation = {
  id: string;
  messages: StoredMessage[];
  createdAt: string;
};

const store = new Map<string, Conversation>();

export function createConversation(): Conversation {
  const id = randomUUID();
  const conversation: Conversation = {
    id,
    messages: [],
    createdAt: new Date().toISOString(),
  };
  store.set(id, conversation);
  return conversation;
}

export function getConversation(id: string): Conversation | undefined {
  return store.get(id);
}

export function listConversations(): Conversation[] {
  return Array.from(store.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export function appendMessages(
  conversationId: string,
  userContent: string,
  assistantContent: string,
): boolean {
  const conv = store.get(conversationId);
  if (!conv) return false;
  conv.messages.push({ role: 'user', content: userContent });
  conv.messages.push({ role: 'assistant', content: assistantContent });
  return true;
}
