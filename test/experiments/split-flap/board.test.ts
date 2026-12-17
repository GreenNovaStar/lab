import { describe, expect, it } from "vitest";
import {
  DEPARTURES,
  DEPARTURE_MS,
  DRUMS,
  KONAMI,
  TEXT_WIDTH,
  departureText,
  formatDate,
  normalize,
  sequenceMatcher,
  textFor,
  timeCells,
} from "../../../src/experiments/split-flap/board";

const at = (y: number, mo: number, d: number, h = 9, mi = 30, s = 0) =>
  new Date(y, mo - 1, d, h, mi, s);

describe("drums", () => {
  it("never repeat a character, so lookups are unambiguous", () => {
    for (const drum of Object.values(DRUMS)) {
      expect(new Set(drum).size).toBe(drum.length);
    }
  });

  it("start with the blank where they have one", () => {
    expect(DRUMS.text[0]).toBe(" ");
    expect(DRUMS.hourTens12[0]).toBe(" ");
  });
});

describe("timeCells", () => {
  it("formats 24-hour time with seconds", () => {
    expect(timeCells(at(2026, 1, 1, 9, 5, 7), false)).toEqual({
      digits: "090507",
      meridiem: null,
    });
    expect(timeCells(at(2026, 1, 1, 23, 59, 59), false).digits).toBe("235959");
  });

  it("formats 12-hour time with a blank leading digit and AM/PM", () => {
    expect(timeCells(at(2026, 1, 1, 0, 0, 0), true)).toEqual({
      digits: "120000",
      meridiem: "AM",
    });
    expect(timeCells(at(2026, 1, 1, 13, 7, 9), true)).toEqual({
      digits: " 10709",
      meridiem: "PM",
    });
    expect(timeCells(at(2026, 1, 1, 12, 0, 0), true).meridiem).toBe("PM");
  });

  it("only produces characters that exist on each cell's drum", () => {
    const drums = [DRUMS.tens, DRUMS.ones, DRUMS.tens, DRUMS.ones];
    for (let h = 0; h < 24; h++) {
      for (const hour12 of [true, false]) {
        const { digits } = timeCells(at(2026, 1, 1, h, 59, 59), hour12);
        const tens = hour12 ? DRUMS.hourTens12 : DRUMS.hourTens24;
        expect(tens).toContain(digits[0]);
        expect(DRUMS.ones).toContain(digits[1]);
        [...digits.slice(2)].forEach((ch, i) => expect(drums[i]).toContain(ch));
      }
    }
  });
});

describe("text row", () => {
  it("formats the date in drum-safe English", () => {
    expect(formatDate(at(2026, 12, 16))).toBe("WED 16 DEC 2026");
  });

  it("normalizes to a centred, fixed-width line of drum characters", () => {
    const line = normalize("hi! café");
    expect(line).toHaveLength(TEXT_WIDTH);
    expect(line.trim()).toBe("HI! CAF");
    expect(line.indexOf("H")).toBe(4);
    for (const ch of line) expect(DRUMS.text).toContain(ch);
    expect(normalize("x".repeat(40))).toBe("X".repeat(TEXT_WIDTH));
  });

  it("shows the date on an ordinary day", () => {
    expect(textFor(at(2026, 12, 16, 9, 30))).toBe("WED 16 DEC 2026");
  });

  it.each([
    [11, 11, "MAKE A WISH"],
    [13, 37, "LEET O'CLOCK"],
    [4, 4, "TIME NOT FOUND"],
    [0, 0, "MIDNIGHT"],
  ])("has a message at %i:%i", (h, m, message) => {
    expect(textFor(at(2026, 6, 10, h, m, 30))).toBe(message);
  });

  it("counts down the last ten seconds of the year", () => {
    expect(textFor(at(2026, 12, 31, 23, 59, 49))).not.toBe("11");
    expect(textFor(at(2026, 12, 31, 23, 59, 50))).toBe("10");
    expect(textFor(at(2026, 12, 31, 23, 59, 59))).toBe("1");
    expect(textFor(at(2027, 1, 1, 0, 0, 0))).toBe("HAPPY NEW YEAR");
    expect(textFor(at(2027, 1, 1, 0, 0, 59))).toBe("HAPPY NEW YEAR");
  });

  it("alternates the date with a holiday greeting", () => {
    const shown = new Set<string>();
    for (let s = 0; s < 30; s++) shown.add(textFor(at(2026, 12, 25, 10, 0, s)));
    expect(shown).toEqual(new Set(["FRI 25 DEC 2026", "MERRY CHRISTMAS"]));
  });

  it("fits every message on the board", () => {
    for (let h = 0; h < 24; h++) {
      for (let m = 0; m < 60; m++) {
        const text = textFor(at(2026, 12, 25, h, m, 7));
        expect(normalize(text).trim()).toBe(text);
      }
    }
    for (const text of DEPARTURES) expect(normalize(text).trim()).toBe(text);
  });
});

describe("sequenceMatcher", () => {
  it("fires on the Konami code, even after a false start", () => {
    const match = sequenceMatcher(KONAMI);
    const keys = ["ArrowUp", ...KONAMI.slice(0, 3), ...KONAMI];
    const hits = keys.map((k) => match(k));
    expect(hits.filter(Boolean)).toHaveLength(1);
    expect(hits.at(-1)).toBe(true);
  });

  it("accepts uppercase letters and resets after a hit", () => {
    const match = sequenceMatcher(["a", "b"]);
    expect(match("A")).toBe(false);
    expect(match("B")).toBe(true);
    expect(match("b")).toBe(false);
  });

  it("cycles departure messages", () => {
    expect(departureText(0)).toBe(DEPARTURES[0]);
    expect(departureText(DEPARTURE_MS)).toBe(DEPARTURES[1]);
    expect(departureText(DEPARTURE_MS * DEPARTURES.length)).toBe(DEPARTURES[0]);
  });
});
