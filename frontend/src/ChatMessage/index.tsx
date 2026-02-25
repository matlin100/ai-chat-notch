import React from "react";
import styled from "styled-components";

export type ChatRole = "user" | "agent";

export interface IChatMessage {
    id: string;
    content: string;
    role: ChatRole;
    timestamp: string;
}

const MessageRow = styled.article<{ $role: ChatRole }>`
    display: flex;
    justify-content: ${({ $role }) => ($role === "user" ? "flex-end" : "flex-start")};
    padding-inline: 8px;
`;

const Bubble = styled.div<{ $role: ChatRole }>`
    position: relative;
    max-width: 70%;
    padding: 10px 12px 6px;
    border-radius: 18px;
    border-bottom-right-radius: ${({ $role }) => ($role === "user" ? "4px" : "18px")};
    border-bottom-left-radius: ${({ $role }) => ($role === "user" ? "18px" : "4px")};
    background: ${({ $role }) =>
            $role === "user" ? "linear-gradient(135deg, #00a884, #008069)" : "linear-gradient(135deg, #202c33, #111b21)"};
    color: #f9f9f9;
    word-wrap: break-word;
    box-shadow: 0 1px 0 rgba(0, 0, 0, 0.3);
    font-size: 0.95rem;
    direction: ${({ $role }) => ($role === "agent" ? "rtl" : "ltr")};
    unicode-bidi: ${({ $role }) => ($role === "agent" ? "isolate" : "normal")};
`;

const ContentSpan = styled.span<{ $role: ChatRole }>`
    unicode-bidi: ${({ $role }) => ($role === "agent" ? "embed" : "normal")};
`;

const MetaRow = styled.div`
    display: flex;
    justify-content: flex-end;
    gap: 4px;
    margin-top: 4px;
    font-size: 0.75rem;
    opacity: 0.75;
`;

const SenderLabel = styled.span`
    font-weight: 600;
`;

const Timestamp = styled.time`
    direction: ltr;
`;

export const ChatMessage: React.FC<IChatMessage> = ({ content, role, timestamp }) => {
    return (
        <MessageRow $role={role} aria-label={role === "user" ? "הודעת משתמש" : "הודעת בוט"}>
            <Bubble $role={role}>
                <SenderLabel>{role === "user" ? "את/ה" : "סוכן"}</SenderLabel>
                <span>: </span>
                <ContentSpan $role={role}>
                    {content || (role === "agent" ? "…" : "")}
                    {role === "agent" && content && "\u200F"}
                </ContentSpan>
                <MetaRow>
                    <Timestamp>{timestamp}</Timestamp>
                </MetaRow>
            </Bubble>
        </MessageRow>
    );
};

