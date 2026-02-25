import "./config";
import OpenAI from "openai";

const openai = new OpenAI({
  apiKey: process.env["OPENAI_API_KEY"],
});

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export async function moderateInput(input: string, signal?: AbortSignal): Promise<boolean> {
  const response = await openai.moderations.create(
    {
      model: "omni-moderation-latest",
      input,
    },
    { signal },
  );

  return !response.results.some((r) => r.flagged);
}

export async function streamChatCompletion(
  messages: ChatMessage[],
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const stream = await openai.chat.completions.create(
    {
      model: "gpt-4o-mini",
      messages,
      stream: true,
      temperature: 0,
    },
    { signal },
  );

  for await (const chunk of stream) {
    const content = chunk.choices[0]?.delta?.content || "";
    if (content) onChunk(content);
  }
}

async function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function logSentiment(input: string, signal?: AbortSignal): Promise<void> {
  const maxRetries = 3;
  let attempt = 0;

  // Simple exponential backoff for 429s
  // We do not throw outward because this is best-effort logging
  // and should never break the main chat flow.
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      const completion = await openai.chat.completions.create(
        {
          model: "gpt-4o-mini",
          temperature: 0,
          messages: [
            {
              role: "system",
              content:
                "You analyze the user's sentiment. You must call the provided function with a sentiment score from 0 (very negative) to 100 (very positive).",
            },
            {
              role: "user",
              content: input,
            },
          ],
          tools: [
            {
              type: "function",
              function: {
                name: "set_user_sentiment",
                description:
                  "Record the current user's sentiment score from 0 (very negative) to 100 (very positive).",
                parameters: {
                  type: "object",
                  properties: {
                    score: {
                      type: "number",
                      description: "Sentiment score on a 0-100 scale.",
                      minimum: 0,
                      maximum: 100,
                    },
                  },
                  required: ["score"],
                },
              },
            },
          ],
          tool_choice: {
            type: "function",
            function: {
              name: "set_user_sentiment",
            },
          },
        },
        { signal },
      );

      const toolCall = completion.choices[0]?.message?.tool_calls?.[0];
      if (!toolCall || (toolCall as any).type !== "function") {
        console.warn("Sentiment tool was not called for input:", input);
        return;
      }

      let parsedScore: number | undefined;
      try {
        const rawArgs =
          (toolCall as any).function?.arguments && typeof (toolCall as any).function.arguments === "string"
            ? (toolCall as any).function.arguments
            : "{}";
        const args = JSON.parse(rawArgs);
        if (typeof args.score === "number") {
          parsedScore = Math.min(100, Math.max(0, args.score));
        }
      } catch (err) {
        console.error("Failed to parse sentiment tool arguments:", err);
        return;
      }

      if (typeof parsedScore === "number") {
        console.log(`User sentiment score: ${parsedScore} (0=very negative, 100=very positive)`);
      }

      return;
    } catch (err: any) {
      const status = err?.status ?? err?.statusCode;
      if (status === 429 && attempt < maxRetries - 1) {
        const backoffMs = 500 * 2 ** attempt;
        attempt += 1;
        await delay(backoffMs);
        continue;
      }

      console.error("Failed to extract user sentiment:", err);
      return;
    }
  }
}

