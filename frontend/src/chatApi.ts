export type SseEvent = {
    event: string;
    data: string;
};

// In dev, use Vite proxy (/api -> backend) to avoid CORS.
const isDev = typeof import.meta !== "undefined" && (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true;
export const API_BASE_URL =
    (import.meta as any).env?.VITE_API_BASE_URL ??
    (typeof window !== "undefined" && isDev
        ? "/api"
        : typeof window !== "undefined"
          ? `${window.location.origin.replace(/:\d+$/, ":3000")}`
          : "http://localhost:3000");

export function parseSseStream(buffer: string): { events: SseEvent[]; rest: string } {
    const rawEvents = buffer.split("\n\n");
    const rest = rawEvents.pop() ?? "";

    const events: SseEvent[] = [];

    for (const raw of rawEvents) {
        if (!raw.trim()) continue;
        const lines = raw.split("\n");
        let eventName = "message";
        const dataLines: string[] = [];

        for (const line of lines) {
            if (line.startsWith("event:")) {
                eventName = line.slice("event:".length).trim() || "message";
            } else if (line.startsWith("data:")) {
                dataLines.push(line.slice("data:".length).trimStart());
            }
        }

        if (dataLines.length > 0) {
            events.push({ event: eventName, data: dataLines.join("\n") });
        }
    }

    return { events, rest };
}

function safeJsonParse(input: string): unknown {
    try {
        return JSON.parse(input);
    } catch {
        return input;
    }
}

type StreamHandlers = {
    onChunk: (text: string) => void;
    onDone?: (final: string) => void;
    onError?: (message: string) => void;
};

export type ConversationSummary = {
    id: string;
    createdAt: string;
    messageCount: number;
};

export type Conversation = {
    id: string;
    messages: { role: "user" | "assistant"; content: string }[];
    createdAt: string;
};

export async function getConversations(): Promise<ConversationSummary[]> {
    const response = await fetch(`${API_BASE_URL}/conversations`);
    if (!response.ok) throw new Error("Failed to fetch conversations");
    return response.json();
}

export async function createConversation(): Promise<{ id: string; createdAt: string }> {
    const response = await fetch(`${API_BASE_URL}/conversations`, { method: "POST" });
    if (!response.ok) throw new Error("Failed to create conversation");
    return response.json();
}

export async function getConversation(id: string): Promise<Conversation> {
    const response = await fetch(`${API_BASE_URL}/conversations/${id}`);
    if (!response.ok) throw new Error("Failed to fetch conversation");
    return response.json();
}

function isAbortError(err: unknown): boolean {
    if (err instanceof Error) {
        return err.name === "AbortError" || err.message.toLowerCase().includes("aborted");
    }
    return String(err).toLowerCase().includes("aborted");
}

const STREAM_TIMEOUT_MS = 90_000;

export async function streamChat(message: string, handlers: StreamHandlers): Promise<void> {
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), STREAM_TIMEOUT_MS);

    const cleanup = () => clearTimeout(timeoutId);

    const response = await fetch(`${API_BASE_URL}/chat`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ message }),
        signal: abortController.signal,
    });

    if (!response.ok || !response.body) {
        cleanup();
        throw new Error("Failed to connect to chat server");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let fullText = "";

    try {
        // eslint-disable-next-line no-constant-condition
        while (true) {
            const { value, done } = await reader.read();
            if (done) {
                if (value) buffer += decoder.decode(value, { stream: true });
                const { events: finalEvents } = parseSseStream(buffer);
                for (const event of finalEvents) {
                    if (event.event === "done") {
                        const payload = safeJsonParse(event.data);
                        fullText = typeof payload === "string" ? payload : fullText;
                        break;
                    }
                }
                cleanup();
                handlers.onDone?.(fullText);
                return;
            }

            buffer += decoder.decode(value, { stream: true });
            const { events, rest } = parseSseStream(buffer);
            buffer = rest;

            for (const event of events) {
                if (event.event === "error") {
                    cleanup();
                    const payload = safeJsonParse(event.data);
                    const messageText = typeof payload === "string" ? payload : "אירעה שגיאה. אנא נסו שוב מאוחר יותר.";
                    handlers.onError?.(messageText);
                    return;
                }

                if (event.event === "done") {
                    cleanup();
                    const payload = safeJsonParse(event.data);
                    const final = typeof payload === "string" ? payload : fullText;
                    handlers.onDone?.(final);
                    return;
                }

                const payload = safeJsonParse(event.data);
                if (typeof payload === "string" && payload.length > 0) {
                    fullText += payload;
                    handlers.onChunk(payload);
                }
            }
        }
    } catch (err) {
        cleanup();
        if (isAbortError(err)) {
            handlers.onDone?.(fullText);
            return;
        }
        throw err;
    }
}

export class ChatRequestError extends Error {
    constructor(
        message: string,
        public status: number,
        public body?: string,
    ) {
        super(message);
        this.name = "ChatRequestError";
    }
}

export async function streamChatForConversation(
    conversationId: string,
    message: string,
    handlers: StreamHandlers,
): Promise<void> {
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), STREAM_TIMEOUT_MS);
    const cleanup = () => clearTimeout(timeoutId);

    const response = await fetch(`${API_BASE_URL}/conversations/${conversationId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
        signal: abortController.signal,
    });
    if (!response.ok) {
        cleanup();
        const body = await response.text();
        throw new ChatRequestError(
            response.status === 404 ? "השיחה לא נמצאה" : "Failed to connect to chat server",
            response.status,
            body,
        );
    }
    if (!response.body) {
        cleanup();
        throw new ChatRequestError("Failed to connect to chat server", 0);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let fullText = "";
    try {
        // eslint-disable-next-line no-constant-condition
        while (true) {
            const { value, done } = await reader.read();
            if (done) {
                if (value) buffer += decoder.decode(value, { stream: true });
                const { events: finalEvents } = parseSseStream(buffer);
                for (const event of finalEvents) {
                    if (event.event === "done") {
                        const payload = safeJsonParse(event.data);
                        fullText = typeof payload === "string" ? payload : fullText;
                        break;
                    }
                }
                cleanup();
                handlers.onDone?.(fullText);
                return;
            }
            buffer += decoder.decode(value, { stream: true });
            const { events, rest } = parseSseStream(buffer);
            buffer = rest;
            for (const event of events) {
                if (event.event === "error") {
                    cleanup();
                    const payload = safeJsonParse(event.data);
                    const messageText =
                        typeof payload === "string" ? payload : "אירעה שגיאה. אנא נסו שוב מאוחר יותר.";
                    handlers.onError?.(messageText);
                    return;
                }
                if (event.event === "done") {
                    cleanup();
                    const payload = safeJsonParse(event.data);
                    handlers.onDone?.(typeof payload === "string" ? payload : fullText);
                    return;
                }
                const payload = safeJsonParse(event.data);
                if (typeof payload === "string" && payload.length > 0) {
                    fullText += payload;
                    handlers.onChunk(payload);
                }
            }
        }
    } catch (err) {
        cleanup();
        if (isAbortError(err)) {
            handlers.onDone?.(fullText);
            return;
        }
        throw err;
    }
}
