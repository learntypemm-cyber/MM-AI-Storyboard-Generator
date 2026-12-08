import { describe, expect, it } from "vitest";
import { z } from "zod";
import { formatUserFacingError } from "./errorFormat";
import { screenplayChoicesSchema } from "./screenplayWorkflow";

describe("formatUserFacingError", () => {
  it("converts a live ZodError for screenplay choices into plain readable language without raw JSON", () => {
    const parsed = screenplayChoicesSchema.safeParse({ choices: [] });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const formattedMy = formatUserFacingError(parsed.error, "my", "Fallback");
      const formattedEn = formatUserFacingError(parsed.error, "en", "Fallback");
      expect(formattedMy).not.toContain('"origin"');
      expect(formattedMy).not.toContain('"too_small"');
      expect(formattedMy).toContain("ဇာတ်ညွှန်း");
      expect(formattedEn).toContain("incomplete screenplay choices");
    }
  });

  it("parses serialized Zod issues JSON strings into clean readable messages", () => {
    const serialized = JSON.stringify([
      {
        origin: "array",
        code: "too_small",
        minimum: 3,
        inclusive: true,
        exact: true,
        path: ["choices"],
        message: "Too small: expected array to have exactly 3 items",
      },
    ]);
    const formatted = formatUserFacingError(new Error(serialized), "my", "Fallback");
    expect(formatted).not.toContain('"origin"');
    expect(formatted).not.toContain("too_small");
    expect(formatted).toContain("ဇာတ်ညွှန်း");
  });

  it("preserves ordinary Error messages and falls back safely on unknown values", () => {
    expect(formatUserFacingError(new Error("Network offline"), "en", "Fallback")).toBe("Network offline");
    expect(formatUserFacingError(null, "en", "Fallback")).toBe("Fallback");
  });
});

describe("screenplayChoicesSchema resilience", () => {
  it("accepts 1, 2, or 3 choices and trims >3 choices to 3", () => {
    const one = screenplayChoicesSchema.parse({ choices: [{ title: "One", screenplay: "1. INT. ROOM - DAY\nAction." }] });
    expect(one.choices).toHaveLength(1);

    const four = screenplayChoicesSchema.parse({
      choices: [1, 2, 3, 4].map((n) => ({ title: `Opt ${n}`, screenplay: `${n}. INT. ROOM - DAY\nAction.` })),
    });
    expect(four.choices).toHaveLength(3);
  });

  it("normalizes alternate wrapper keys and bare arrays", () => {
    const wrapped = screenplayChoicesSchema.parse({
      screenplays: [
        { name: "Alt 1", script: "1. EXT. STREET - DAY\nWalk." },
        { heading: "Alt 2", story: "1. INT. CAFE - NIGHT\nSit." },
      ],
    });
    expect(wrapped.choices).toEqual([
      { title: "Alt 1", screenplay: "1. EXT. STREET - DAY\nWalk." },
      { title: "Alt 2", screenplay: "1. INT. CAFE - NIGHT\nSit." },
    ]);

    const bareArray = screenplayChoicesSchema.parse([
      { title: "Solo", screenplay: "1. INT. DESK - DAY\nType." },
    ]);
    expect(bareArray.choices).toHaveLength(1);
    expect(bareArray.choices[0].title).toBe("Solo");
  });

  it("still rejects empty choices lists cleanly", () => {
    expect(() => screenplayChoicesSchema.parse({ choices: [] })).toThrow(z.ZodError);
    expect(() => screenplayChoicesSchema.parse({})).toThrow(z.ZodError);
  });
});
