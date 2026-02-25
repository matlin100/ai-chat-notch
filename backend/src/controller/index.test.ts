import express from 'express';
import request from 'supertest';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import controller from './index';

vi.mock('../openaiClient', () => {
  const logSentiment = vi.fn().mockResolvedValue(undefined);
  return {
    moderateInput: vi.fn(),
    streamChatCompletion: vi.fn(),
    logSentiment,
  };
});

vi.mock('../emoji', () => ({
  getNextEmoji: vi.fn(),
}));

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(controller);
  return app;
}

describe('controller /chat route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 400 when message is missing', async () => {
    const app = createApp();

    const res = await request(app).post('/chat').send({});

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Missing message' });
  });

  it('streams moderation failure message when input is unsafe', async () => {
    const app = createApp();
    const { moderateInput } = await import('../openaiClient');
    const moderateMock = moderateInput as unknown as ReturnType<typeof vi.fn>;

    (moderateMock as any).mockResolvedValueOnce(false);

    const res = await request(app)
      .post('/chat')
      .send({ message: 'bad content' })
      .expect(200);

    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.text).toContain('מצטער, אינני יכול לענות על ההודעה הזאת.');
  });

  it('streams chunks and final emoji when input is safe', async () => {
    const app = createApp();
    const { moderateInput, streamChatCompletion } = await import('../openaiClient');
    const { getNextEmoji } = await import('../emoji');

    (moderateInput as any).mockResolvedValueOnce(true);
    (streamChatCompletion as any).mockImplementationOnce(
      async (_messages: any[], onChunk: (text: string) => void) => {
        onChunk('Hello');
        onChunk(' world');
      },
    );
    (getNextEmoji as any).mockReturnValueOnce('🙂');

    const res = await request(app)
      .post('/chat')
      .send({ message: 'hello' })
      .expect(200);

    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.text).toContain('data:"Hello"');
    expect(res.text).toContain('data:" world"');
    expect(res.text).toContain('event:done');
    expect(res.text).toContain('🙂');
  });

  it('triggers sentiment logging when input is safe', async () => {
    const app = createApp();
    const { moderateInput, streamChatCompletion, logSentiment } = await import('../openaiClient');

    (moderateInput as any).mockResolvedValueOnce(true);
    (streamChatCompletion as any).mockImplementationOnce(async () => {});

    await request(app)
      .post('/chat')
      .send({ message: 'check sentiment' })
      .expect(200);

    expect(logSentiment).toHaveBeenCalledTimes(1);
    expect((logSentiment as any).mock.calls[0][0]).toBe('check sentiment');
  });
});

