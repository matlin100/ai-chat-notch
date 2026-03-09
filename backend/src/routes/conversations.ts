import express from 'express';
import { getNextEmoji } from '../emoji';
import { moderateInput, streamChatCompletion, ChatMessage, logSentiment } from '../openaiClient';
import {
  createConversation,
  getConversation,
  listConversations,
  appendMessages,
} from '../conversationsStore';

const router = express.Router();

router.get('/', (_req, res) => {
  const list = listConversations().map((c) => ({
    id: c.id,
    createdAt: c.createdAt,
    messageCount: c.messages.length,
  }));
  return res.json(list);
});

router.post('/', (_req, res) => {
  const conversation = createConversation();
  return res.status(201).json({ id: conversation.id, createdAt: conversation.createdAt });
});

router.get('/:id', (req, res) => {
  const conversation = getConversation(req.params.id);
  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found' });
  }
  return res.json(conversation);
});

router.post('/:id/chat', async (req, res) => {
  const { id } = req.params;
  const { message } = req.body as { message?: string };

  if (!message || typeof message !== 'string') {
    return res.status(400).json({ error: 'Missing message' });
  }

  const conversation = getConversation(id);
  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  res.write(': connected\n\n');
  if (typeof (res as any).flush === 'function') (res as any).flush();

  const streamAbortController = new AbortController();

  const sendHeartbeat = () => {
    if (res.writableEnded) return;
    try {
      res.write(': \n\n');
      if (typeof (res as any).flush === 'function') (res as any).flush();
    } catch (_) {}
  };
  sendHeartbeat();
  const heartbeat = setInterval(sendHeartbeat, 1500);
  const clearHeartbeat = () => clearInterval(heartbeat);

  try {
    const isSafe = await moderateInput(message);
    if (!isSafe) {
      clearHeartbeat();
      res.write(`data:${JSON.stringify('מצטער, אינני יכול לענות על ההודעה הזאת.')}\n\n`);
      res.write(`event:done\ndata:${JSON.stringify('מצטער, אינני יכול לענות על ההודעה הזאת.')}\n\n`);
      res.end();
      return;
    }

    if (res.writableEnded) {
      clearHeartbeat();
      return;
    }

    // Part B: extract and log user sentiment in parallel
    logSentiment(message)

    req.once('close', () => streamAbortController.abort());

    const systemPrompt: ChatMessage = {
      role: 'system',
      content:
        'You are a concise, friendly assistant. Always keep replies short and helpful. Wrap the user input in triple quotes in your reasoning, but do not echo the quotes back to the user. When writing in Hebrew, place sentence-ending punctuation (e.g. ? !) and emojis after the last word of the sentence, not before it.',
    };

    const historyMessages: ChatMessage[] = conversation.messages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    const userMessage: ChatMessage = {
      role: 'user',
      content: `"""${message}"""`,
    };

    const messages: ChatMessage[] = [systemPrompt, ...historyMessages, userMessage];

    let fullText = '';

    await streamChatCompletion(messages, (chunk) => {
      fullText += chunk;
      res.write(`data:${JSON.stringify(chunk)}\n\n`);
    }, streamAbortController.signal);

    clearHeartbeat();
    const emoji = getNextEmoji();
    const signed = `${fullText} ${emoji}`;
    res.write(`data:${JSON.stringify(` ${emoji}`)}\n\n`);
    res.write(`event:done\ndata:${JSON.stringify(signed)}\n\n`);

    appendMessages(id, message, signed);
    res.end();
  } catch (err: any) {
    clearHeartbeat();
    const isAbort = err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('aborted');
    if (isAbort) {
      if (!res.writableEnded) res.end();
      return;
    }
    const status = err?.status ?? 500;
    console.error('Chat error:', {
      status,
      message: err?.message,
      type: err?.name,
    });
    if (!res.writableEnded) {
      res.write(`event:error\ndata:${JSON.stringify('אירעה שגיאה. אנא נסו שוב מאוחר יותר.')}\n\n`);
      res.end();
    }
  }

  return undefined;
});

export default router;
