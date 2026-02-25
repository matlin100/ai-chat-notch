import { describe, expect, it } from "vitest";
import { parseSseStream } from "./chatApi";

describe("parseSseStream", () => {
    it("parses multiple SSE events and returns leftover buffer", () => {
        const input = 'data:"שלום"\n\n' + 'data:"עולם"\n\n' + 'data:"חלקי';

        const { events, rest } = parseSseStream(input);

        expect(events.map((e) => e.event)).toEqual(["message", "message"]);
        expect(events.map((e) => e.data)).toEqual(['"שלום"', '"עולם"']);
        expect(rest).toBe('data:"חלקי');
    });

    it("parses named events and merges multi-line data", () => {
        const input = 'event:done\n' + 'data:שורה ראשונה\n' + 'data:שורה שנייה\n\n';

        const { events, rest } = parseSseStream(input);

        expect(rest).toBe("");
        expect(events).toHaveLength(1);
        expect(events[0]).toEqual({
            event: "done",
            data: "שורה ראשונה\nשורה שנייה",
        });
    });
});


