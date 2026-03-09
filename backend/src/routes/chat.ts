import express from 'express';
import { getNextEmoji } from '../emoji';
import { moderateInput, streamChatCompletion, ChatMessage, logSentiment } from '../openaiClient';

const router = express.Router();

router.post('/chat', async (req, res) => {
  console.log('[chat] POST /chat received');
  const { message } = req.body as { message?: string };

  if (!message || typeof message !== 'string') {
    console.log('[chat] 400 Missing message');
    return res.status(400).json({ error: 'Missing message' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  res.write(': connected\n\n');
  if (typeof (res as any).flush === 'function') (res as any).flush();

  // Abort only the stream, not moderation (avoids abort during slow moderation when client may appear to close)
  const streamAbortController = new AbortController();

  // Keep connection alive during slow moderation/stream (some clients/proxies close on idle)
  const heartbeatInterval = 1500;
  const sendHeartbeat = () => {
    if (res.writableEnded) return;
    try {
      res.write(': \n\n');
      if (typeof (res as any).flush === 'function') (res as any).flush();
    } catch (_) {}
  };
  sendHeartbeat(); // first keepalive immediately so we don't appear idle during moderation
  const heartbeat = setInterval(sendHeartbeat, heartbeatInterval);

  const clearHeartbeat = () => {
    clearInterval(heartbeat);
  };

  const sendError = (text: string) => {
    clearHeartbeat();
    if (res.writableEnded) return;
    try {
      res.write(`data:${JSON.stringify(text)}\n\n`);
      res.write(`event:error\ndata:${JSON.stringify(text)}\n\n`);
      if (typeof (res as any).flush === 'function') (res as any).flush();
    } catch (_) {}
    res.end();
  };

  try {
    console.log('[chat] calling moderateInput...');
    const isSafe = await moderateInput(message); // no abort during moderation
    console.log('[chat] moderateInput done, isSafe:', isSafe);
    if (!isSafe) {
      clearHeartbeat();
      res.write(`data:${JSON.stringify('מצטער, אינני יכול לענות על ההודעה הזאת.')}\n\n`);
      res.write(`event:done\ndata:${JSON.stringify('מצטער, אינני יכול לענות על ההודעה הזאת.')}\n\n`);
      res.end();
      return;
    }

    if (res.writableEnded) {
      console.log('[chat] client already gone after moderation, skipping stream');
      clearHeartbeat();
      return;
    }

    // Part B: extract and log user sentiment in parallel (does not block the stream)
    logSentiment(message)
    req.once('close', () => {
      console.log('[chat] client closed connection');
      streamAbortController.abort();
    });

    const systemPrompt: ChatMessage = {
      role: 'system',
      content:
        'You are a concise, friendly assistant. Always keep replies short and helpful. Wrap the user input in triple quotes in your reasoning, but do not echo the quotes back to the user. When writing in Hebrew, place sentence-ending punctuation (e.g. ? !) and emojis after the last word of the sentence, not before it.',
    };

    const userMessage: ChatMessage = {
      role: 'user',
      content: `"""${message}"""`,
    };

    let fullText = '';

    const flush = () => { if (typeof (res as any).flush === 'function') (res as any).flush(); };
    await streamChatCompletion([systemPrompt, userMessage], (chunk) => {
      fullText += chunk;
      res.write(`data:${JSON.stringify(chunk)}\n\n`);
      flush();
    }, streamAbortController.signal);

    clearHeartbeat();
    const emoji = getNextEmoji();
    const signed = `${fullText} ${emoji}`;
    res.write(`data:${JSON.stringify(` ${emoji}`)}\n\n`);
    res.write(`event:done\ndata:${JSON.stringify(signed)}\n\n`);
    res.end();
  } catch (err: any) {
    clearHeartbeat();
    const isAbort = err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('aborted');
    console.log('[chat] catch:', { isAbort, name: err?.name, message: err?.message });
    if (isAbort) {
      if (!res.writableEnded) res.end();
      return;
    }
    const status = err?.status ?? 500;
    const errMsg = err?.message ?? String(err);
    console.error('Chat error:', { status, message: errMsg, type: err?.name });
    sendError('אירעה שגיאה. אנא נסו שוב מאוחר יותר.');
  }

  return undefined;
});

export default router;

