import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChatMessage, type ChatRole, type IChatMessage } from "./ChatMessage";
import {
    getConversation,
    streamChatForConversation,
    ChatRequestError,
} from "./chatApi";

const formatNow = () =>
    new Date().toLocaleTimeString("he-IL", {
        hour: "2-digit",
        minute: "2-digit",
    });

const createMessage = (params: {
    id: string;
    role: ChatRole;
    content: string;
}): IChatMessage => ({
    ...params,
    timestamp: formatNow(),
});

function conversationToMessages(conv: { messages: { role: "user" | "assistant"; content: string }[] }): IChatMessage[] {
    return conv.messages.map((m, i) =>
        createMessage({
            id: `loaded-${i}`,
            role: m.role as ChatRole,
            content: m.content,
        }),
    );
}

export function ChatPage() {
    const { id } = useParams<{ id: string }>();
    const [chatMessages, setChatMessages] = useState<IChatMessage[]>([]);
    const [inputValue, setInputValue] = useState("");
    const [isStreaming, setIsStreaming] = useState(false);
    const [streamError, setStreamError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const messagesEndRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (!id) {
            setLoading(false);
            setLoadError("חסר מזהה שיחה");
            return;
        }
        let cancelled = false;
        setLoading(true);
        setLoadError(null);
        getConversation(id)
            .then((conv) => {
                if (!cancelled) {
                    setChatMessages(conversationToMessages(conv));
                }
            })
            .catch(() => {
                if (!cancelled) setLoadError("טעינת השיחה נכשלה");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [id]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }, [chatMessages]);

    const sendMessage = async (value: string) => {
        if (!id || !value.trim() || isStreaming) return;
        const trimmed = value.trim();

        setStreamError(null);
        let assistantId = "";
        setChatMessages((current) => {
            const userId = `u-${Date.now()}`;
            assistantId = `a-${Date.now()}`;
            const userMessage = createMessage({ id: userId, role: "user", content: trimmed });
            const assistantMessage = createMessage({ id: assistantId, role: "agent", content: "" });
            return current.concat(userMessage, assistantMessage);
        });
        setIsStreaming(true);

        try {
            await streamChatForConversation(id, trimmed, {
                onChunk: (chunk) => {
                    setStreamError(null);
                    setChatMessages((current) =>
                        current.map((msg) =>
                            msg.id === assistantId && msg.role === "agent"
                                ? { ...msg, content: msg.content + chunk }
                                : msg,
                        ),
                    );
                },
                onError: (message) => {
                    setChatMessages((current) =>
                        current.map((msg) =>
                            msg.id === assistantId && msg.role === "agent"
                                ? { ...msg, content: message }
                                : msg,
                        ),
                    );
                    setStreamError(message);
                    setIsStreaming(false);
                },
                onDone: (final) => {
                    const text = typeof final === "string" ? final : "";
                    const fallback = !text.trim() ? "לא התקבלה תשובה. ייתכן שהחיבור נותק." : text;
                    if (!text.trim()) setStreamError("לא התקבלה תשובה. ייתכן שהחיבור נותק.");
                    setChatMessages((current) =>
                        current.map((msg) =>
                            msg.id === assistantId && msg.role === "agent"
                                ? { ...msg, content: fallback }
                                : msg,
                        ),
                    );
                    setIsStreaming(false);
                },
            });
        } catch (err) {
            let message = "אירעה שגיאה. אנא נסו שוב מאוחר יותר.";
            if (err instanceof ChatRequestError) {
                message =
                    err.status === 404
                        ? "השיחה לא נמצאה. ייתכן שהשרת אותחל. לחץ על 'רשימת שיחות' למעלה לפתוח שיחה חדשה."
                        : err.message;
            }
            setChatMessages((current) =>
                current.map((msg) =>
                    msg.id === assistantId && msg.role === "agent" ? { ...msg, content: message } : msg,
                ),
            );
            setStreamError(message);
            setIsStreaming(false);
        }
    };

    const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const value = inputValue.trim();
        if (!value) return;
        setInputValue("");
        sendMessage(value);
    };

    const handleRetry = () => {
        if (!id || isStreaming || !streamError) return;
        const lastUser = [...chatMessages].reverse().find((m) => m.role === "user");
        if (!lastUser?.content.trim()) return;
        setChatMessages((current) => current.slice(0, -2));
        setStreamError(null);
        sendMessage(lastUser.content.trim());
    };

    if (!id) {
        return (
            <main className="app-shell">
                <div className="chat-container">
                    <p className="conversations-error">חסר מזהה שיחה.</p>
                    <Link to="/">חזרה לרשימת השיחות</Link>
                </div>
            </main>
        );
    }

    if (loading) {
        return (
            <main className="app-shell">
                <div className="chat-container">
                    <p className="conversations-loading">טוען שיחה...</p>
                </div>
            </main>
        );
    }

    if (loadError) {
        return (
            <main className="app-shell">
                <div className="chat-container">
                    <p className="conversations-error" role="alert">
                        {loadError}
                    </p>
                    <Link to="/">חזרה לרשימת השיחות</Link>
                </div>
            </main>
        );
    }

    return (
        <main className="app-shell">
            <section className="chat-container" aria-label="חלון צ׳אט Notch">
                <header className="chat-header">
                    <div className="chat-header-title">
                        <Link to="/" className="chat-back-link">
                            ← רשימת שיחות
                        </Link>
                        <span className="chat-contact-name">Notch ✦</span>
                        <span className="chat-contact-status">מחובר</span>
                    </div>
                </header>

                <section className="chat-messages" aria-live="polite">
                    {(() => {
                        const last = chatMessages[chatMessages.length - 1];
                        const hideEmptyAgentBubble =
                            isStreaming && last?.role === "agent" && !(last?.content?.trim());
                        return chatMessages
                            .filter((msg) => !(hideEmptyAgentBubble && msg.id === last?.id))
                            .map((msg) => <ChatMessage {...msg} key={msg.id} />);
                    })()}
                    {isStreaming && (() => {
                        const last = chatMessages[chatMessages.length - 1];
                        const waitingForFirstChunk = last?.role === "agent" && !(last?.content?.trim());
                        return waitingForFirstChunk ? (
                            <div className="chat-typing-indicator-row" aria-label="הסוכן מקליד">
                                <div className="chat-typing-indicator">
                                    <span className="chat-typing-label">הסוכן מקליד</span>
                                    <span className="chat-typing-dots" aria-hidden="true">
                                        <span className="chat-typing-dot" />
                                        <span className="chat-typing-dot" />
                                        <span className="chat-typing-dot" />
                                    </span>
                                </div>
                            </div>
                        ) : null;
                    })()}
                    <div ref={messagesEndRef} className="chat-messages-end" />
                </section>

                {streamError && (
                    <div className="chat-retry-bar" role="alert">
                        <span className="chat-retry-message">{streamError}</span>
                        <button
                            type="button"
                            className="chat-retry-button"
                            onClick={handleRetry}
                            disabled={isStreaming}
                            aria-label="נסה שוב"
                        >
                            נסה שוב
                        </button>
                    </div>
                )}

                <form className="chat-input-bar" onSubmit={handleSubmit}>
                    <input
                        className="chat-input"
                        type="text"
                        placeholder="כתוב הודעה..."
                        value={inputValue}
                        onChange={(e) => setInputValue(e.target.value)}
                        aria-label="שדה קלט להודעה"
                    />
                    <button
                        className="chat-send-button"
                        type="submit"
                        disabled={!inputValue.trim() || isStreaming}
                    >
                        <span className="chat-send-icon">➤</span>
                    </button>
                </form>
            </section>
        </main>
    );
}
