## Notch AI Chat Application

This repository contains a full‑stack mini chat application where users can talk to an AI assistant.  
The project is based on the Notch coding exercise skeleton and extends it with streaming responses, basic safety, and conversation management.

### Key Features

- **AI chat**: Talk to an OpenAI‑powered assistant via a simple web UI.
- **Streaming responses (SSE)**: Messages stream token‑by‑token from the backend using Server‑Sent Events for fast feedback.
- **Safety with moderation**: All user messages are checked with OpenAI Moderation before being sent to the model.
- **Sentiment extraction (function calling)**: User sentiment (0–100) is extracted using OpenAI function calling and logged on the server.
- **Conversations**: Multiple in‑memory conversations with history, list view, and ability to re‑enter existing chats.
- **Emoji signature**: Each assistant reply is signed with a rotating emoji.

## Architecture Overview

- **Backend**: Node.js (>= 18), Express, TypeScript.
  - REST + SSE endpoints under the `backend` folder.
  - Integrates with OpenAI Chat Completions and Moderation via the official SDK.
  - In‑memory store for conversations (no external database).
- **Frontend**: React + TypeScript (Vite dev server).
  - API client in `frontend/src/chatApi.ts` consumes the SSE stream.
  - UI text is in Hebrew, code and logic are in English.

### Backend Responsibilities

- **Entry point**: `backend/src/index.ts`  
  - Boots an Express server with JSON body parsing and CORS enabled.
  - Mounts the main controller router under the configured `PORT`.

- **Routing**:
  - `backend/src/controller/index.ts`
    - `GET /healthCheck` – simple health endpoint.
    - `use('/conversations', conversationsRouter)` – conversation routes.
    - `use(chatRouter)` – main chat route.
  - `backend/src/routes/chat.ts`
    - `POST /chat` – single‑message chat endpoint.
    - Validates request body (`message` is required string).
    - Runs `moderateInput` before sending anything to OpenAI.
    - Streams the model answer via SSE using `streamChatCompletion`.
    - Appends a rotating emoji at the end and emits a `done` event.
    - Handles client disconnects via `AbortController`.
  - `backend/src/routes/conversations.ts`
    - `GET /conversations` – list existing conversations (id, createdAt, messageCount).
    - `POST /conversations` – create a new conversation (in‑memory).
    - `GET /conversations/:id` – fetch a full conversation (messages + metadata).
    - `POST /conversations/:id/chat` – chat within a specific conversation with full history.

- **OpenAI client**: `backend/src/openaiClient.ts`
  - **Moderation** – `moderateInput(input, signal)`  
    Uses `omni-moderation-latest` to flag unsafe inputs before they reach the model.
  - **Streaming chat** – `streamChatCompletion(messages, onChunk, signal)`  
    Uses `gpt-4o-mini` with `stream: true` and `temperature: 0`.  
    Iterates the server stream and calls `onChunk` with partial content.
  - **Sentiment logging** – `logSentiment(input, signal)`  
    Uses `gpt-4o-mini` and OpenAI function calling (`set_user_sentiment`) with a JSON‑schema tool definition.  
    Parses the tool arguments, clamps the score to \[0, 100\], and logs  
    `User sentiment score: <score> (0=very negative, 100=very positive)` to the console.  
    Includes a simple exponential backoff policy for HTTP 429 rate limits.

- **Conversations store**: `backend/src/conversationsStore.ts`
  - In‑memory `Map<string, Conversation>` keyed by UUID.
  - `createConversation()` – creates a new empty conversation with ISO timestamp.
  - `getConversation(id)` – retrieves a conversation or `undefined`.
  - `listConversations()` – returns conversations sorted by `createdAt` (newest first).
  - `appendMessages(conversationId, userContent, assistantContent)` – appends a user/assistant message pair.

### Frontend Responsibilities

- **API client**: `frontend/src/chatApi.ts`
  - Calculates `API_BASE_URL`:
    - In dev: uses Vite proxy (`/api`) when available.
    - In production: defaults to the backend running on port `3000`.
  - Provides helpers:
    - `getConversations()` – fetch list of conversation summaries.
    - `createConversation()` – create new conversation.
    - `getConversation(id)` – retrieve full conversation.
    - `streamChat(message, handlers)` – stream a single chat response from `/chat`.
    - `streamChatForConversation(conversationId, message, handlers)` – stream responses for a specific conversation.
  - **SSE parsing**: `parseSseStream(buffer)`  
    Splits the raw stream into `event` + `data` chunks, supports `message`, `error`, and `done` events.
  - **Streaming handlers**:
    - `onChunk(text)` – called for each streamed content piece.
    - `onDone(final)` – called on `event: done` or when the stream naturally ends.
    - `onError(message)` – called on `event: error`.

## Running the Project

### Prerequisites

- **Node.js**: version **18+**.
- **npm**: used for both backend and frontend.
- An OpenAI API key available as an environment variable.

### Environment Variables

- **Backend**
  - `OPENAI_API_KEY` – required, your OpenAI API key.
  - `PORT` – optional, defaults to `3000` (see `backend/src/config`).

You can export these in your shell or place them in a `.env` file (if configured in your environment).

### Install and Run – Backend

- **Install dependencies**
  - `cd backend`
  - `npm install`

- **Start the backend server**
  - `npm start`
  - The server will listen on `http://localhost:<PORT>` (default `3000`).

### Install and Run – Frontend

- **Install dependencies**
  - In another terminal:
    - `cd frontend`
    - `npm install`

- **Start the dev server**
  - `npm run dev`
  - Open the URL printed by Vite (typically `http://localhost:5173`).

The frontend will call the backend either through Vite’s `/api` proxy (in dev) or directly on port `3000` in other environments.

## Testing

### Backend Tests

- **Framework**: Vitest + Supertest.
- **Run tests**:
  - `cd backend`
  - `npm test`

The tests cover:
- Validation and error handling for `/chat`.
- SSE behavior and emoji signing.
- That sentiment logging is triggered for safe inputs.

### Frontend Tests

- **Framework**: Vitest (see `frontend/src/chatApi.test.ts`).
- **Run tests**:
  - `cd frontend`
  - `npm test`

Tests focus on:
- Correct parsing of SSE streams.
- Proper error handling and event routing in the streaming helpers.

## API Summary

- **`POST /chat`**
  - Body: `{ "message": string }`
  - Response: `text/event-stream` with:
    - `event: message` + `data: "<partial text>"` chunks.
    - A trailing emoji chunk.
    - `event: done` with the full signed message in `data`.

- **`GET /conversations`**
  - Response: `[{ id, createdAt, messageCount }]`

- **`POST /conversations`**
  - Response: `{ id, createdAt }`

- **`GET /conversations/:id`**
  - Response: full conversation: `{ id, createdAt, messages: [{ role, content }] }`

- **`POST /conversations/:id/chat`**
  - Body: `{ "message": string }`
  - Behavior: same streaming semantics as `/chat`, but uses and persists conversation history.

## Notes and Trade‑offs

- Conversations are stored **in memory** only:
  - A server restart clears all data.
  - This keeps the implementation simple for the exercise.
- Sentiment scores are logged to the console and not persisted.
- SSE is used instead of WebSockets for simplicity and easier server integration.

## Original Exercise Brief (for Reference)

### Background

Welcome to Notch! We're excited to meet you!  
The goal for this coding exercise is for us to see your basic coding skills:

- **Understanding requirements**
- **Implementing code that works**
- **Code maintainability**
- **Separation of architectural layers**

Also, it's a starting point for technical discussions. Things like:

- **Why did you choose library X?**
- **How would you implement Y?**
- **What would you do if you had more time?**

The most important thing is to finish **in time** with **working code**. Maintainability and cleanliness come afterwards.

The exercise instructions are deliberately partially detailed. For example, we don't always define what is considered a Bad Request. When information is missing, use your common sense and make your best guess. You may also treat your interviewer as your product manager and consult with them.

You may implement this exercise in any language, framework or library of your liking. A skeleton project is provided for you, but you may choose not to use it.

Good luck!

### Skeleton Project Instructions

- **Minimum Node version**: 18
- **Package manager**: npm (not yarn/pnpm) for simplicity.
- **Start the backend**: `cd backend; npm i; npm start`
- **Start the frontend**: `cd frontend; npm i; npm run dev`

### General Instructions

You will create a mini "chat" application where you can talk to an AI bot.  
**Please provide instructions for how to run your project from your source code** (for example: `npm install && tsc && PORT=3000 node dist`).

This exercise consists of parts. Make sure you're completely done with each part before moving on to the next. As a tip, you're advised to make a different commit/branch for every part to make sure you have a stable, working version for each part.

Make sure you don't get stuck on understanding the instructions! We want to see how you code and think. If we happen to use a term you don't recognize, or if the instructions are not clear – just ask. We want to help you be at your best.

### Exercise Parts

#### Part A – Implementing an Answer from the Server

From the skeleton project, make it so that every time a user submits a message, the server responds with an answer from OpenAI's Chat Completion feature  
(`https://platform.openai.com/docs/guides/text-generation/chat-completions-api`).

- An API key should be provided to you by the interviewer.  
- Use whichever API endpoints and parameters you see fit.

**Requirements**:

- Make sure the bot always signs each message with a different emoji.

**Tip**:  
OpenAI's API receives as an input an array of messages. Each message has one of the following roles: `user`, `assistant`, `system`.  
Usually, the first message is a "system prompt" and the rest of the messages are the current conversation.  
Use the system prompt to give the bot relevant instructions and to change the bot's behavior.

#### Part B – Implementing Extraction of Unstructured Data

For this part of the question, you will use OpenAI's **function calling** feature to extract the user's sentiment from the conversation  
(`https://platform.openai.com/docs/guides/function-calling`).

When the server receives a user's message, use OpenAI's function‑calling interface to rate the user's current sentiment from 0–100, where 0 is very negative and 100 is very positive.  
Your goal is to print the user's sentiment as a log to the console (in a real application, you would probably save this to a database).

**Tip**:  
A call to OpenAI can either return a response or use a function call. This means you would need two parallel requests to OpenAI in order to implement both Part A and Part B.

#### If Time Left: Part C – Implement the Concept of "Conversations"

For this part of the question, you will implement a new feature: **conversations**.

**Requirements**:

- As a user, in the frontend, I can see a list of ongoing conversations.
- I am able to create a new conversation or enter an existing one.
- Entering an existing conversation should lead to the page that you've been working on in Part A.
- When in an existing conversation, you should be able to go back to the list of ongoing conversations.
- Refreshing the browser should not lead to loss of data.
- Refreshing the server may lead to loss of data (no need to save data to a database).