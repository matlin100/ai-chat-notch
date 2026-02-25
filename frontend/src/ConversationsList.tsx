import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getConversations, createConversation, type ConversationSummary } from "./chatApi";
import "./ConversationsList.css";

function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString("he-IL", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

export function ConversationsList() {
    const [list, setList] = useState<ConversationSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [creating, setCreating] = useState(false);
    const navigate = useNavigate();

    useEffect(() => {
        let cancelled = false;
        getConversations()
            .then((data) => {
                if (!cancelled) setList(data);
            })
            .catch(() => {
                if (!cancelled) setError("טעינת השיחות נכשלה");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const handleNewConversation = async () => {
        if (creating) return;
        setCreating(true);
        setError(null);
        try {
            const { id } = await createConversation();
            navigate(`/conversations/${id}`);
        } catch {
            setError("יצירת שיחה חדשה נכשלה");
        } finally {
            setCreating(false);
        }
    };

    if (loading) {
        return (
            <main className="conversations-shell">
                <div className="conversations-card">
                    <h1 className="conversations-title">שיחות Notch</h1>
                    <p className="conversations-loading">טוען...</p>
                </div>
            </main>
        );
    }

    return (
        <main className="conversations-shell">
            <div className="conversations-card">
                <h1 className="conversations-title">שיחות Notch</h1>
                {error && (
                    <p className="conversations-error" role="alert">
                        {error}
                    </p>
                )}
                <button
                    type="button"
                    className="conversations-new-btn"
                    onClick={handleNewConversation}
                    disabled={creating}
                >
                    {creating ? "יוצר..." : "שיחה חדשה"}
                </button>
                <ul className="conversations-list" aria-label="רשימת שיחות">
                    {list.length === 0 ? (
                        <li className="conversations-empty">אין עדיין שיחות. צור שיחה חדשה כדי להתחיל.</li>
                    ) : (
                        list.map((c) => (
                            <li key={c.id}>
                                <Link to={`/conversations/${c.id}`} className="conversations-item">
                                    <span className="conversations-item-meta">
                                        {formatDate(c.createdAt)} · {c.messageCount} הודעות
                                    </span>
                                </Link>
                            </li>
                        ))
                    )}
                </ul>
            </div>
        </main>
    );
}
