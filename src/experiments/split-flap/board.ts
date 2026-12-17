const chars = (s: string) => [...s];

export const DRUMS = {
  hourTens12: chars(" 1"),
  hourTens24: chars("012"),
  tens: chars("012345"),
  ones: chars("0123456789"),
  meridiem: ["AM", "PM"],
  // Blank first: anything not on the drum lands there.
  text: chars(" ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.:-!?'/+"),
} as const;

export const TEXT_WIDTH = 16;

/** HHMMSS as six characters, plus the AM/PM flap in 12-hour mode. */
export function timeCells(
  date: Date,
  hour12: boolean,
): { digits: string; meridiem: string | null } {
  let hours = date.getHours();
  const meridiem = hour12 ? (hours < 12 ? "AM" : "PM") : null;
  if (hour12) hours = hours % 12 || 12;
  const pad = (n: number) => String(n).padStart(2, "0");
  let hh = pad(hours);
  if (hour12 && hours < 10) hh = " " + hh[1];
  return {
    digits: hh + pad(date.getMinutes()) + pad(date.getSeconds()),
    meridiem,
  };
}

const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

/** English abbreviations on purpose: every letter must exist on the drum. */
export function formatDate(date: Date): string {
  return `${DAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** Uppercase, swap unsupported characters for blanks, and centre in `width`. */
export function normalize(text: string, width = TEXT_WIDTH): string {
  const allowed = new Set<string>(DRUMS.text);
  const clean = [...text.toUpperCase()]
    .map((ch) => (allowed.has(ch) ? ch : " "))
    .join("")
    .slice(0, width);
  const left = Math.floor((width - clean.length) / 2);
  return clean.padStart(clean.length + left).padEnd(width);
}

const AT_MINUTE: Record<string, string> = {
  "00:00": "MIDNIGHT",
  "03:14": "PI O'CLOCK",
  "04:04": "TIME NOT FOUND",
  "11:11": "MAKE A WISH",
  "12:00": "HIGH NOON",
  "12:34": "1 2 3 4",
  "13:37": "LEET O'CLOCK",
  "15:14": "PI O'CLOCK",
};

const ON_DAY: Record<string, string> = {
  "01-01": "HAPPY NEW YEAR",
  "02-29": "LEAP DAY!",
  "03-14": "HAPPY PI DAY",
  "05-04": "MAY THE 4TH",
  "10-31": "HAPPY HALLOWEEN",
  "12-25": "MERRY CHRISTMAS",
};

/** How long each half of the date/holiday alternation lasts. */
const ALTERNATE_MS = 6000;

/** What the text row says when nobody is typing: easter eggs win over the date. */
export function textFor(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const h = date.getHours();
  const m = date.getMinutes();
  const s = date.getSeconds();

  if (month === 12 && day === 31 && h === 23 && m === 59 && s >= 50) {
    return String(60 - s);
  }
  const holiday = ON_DAY[`${pad(month)}-${pad(day)}`];
  // The first minute of a holiday greets it outright (the countdown ends on HAPPY NEW YEAR).
  if (holiday && h === 0 && m === 0) return holiday;
  const minute = AT_MINUTE[`${pad(h)}:${pad(m)}`];
  if (minute) return minute;

  if (holiday && Math.floor(date.getTime() / ALTERNATE_MS) % 2 === 1) {
    return holiday;
  }
  return formatDate(date);
}

export const KONAMI = [
  "ArrowUp",
  "ArrowUp",
  "ArrowDown",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowLeft",
  "ArrowRight",
  "b",
  "a",
];

/** Returns a key handler that reports true when the last keys spell `sequence`. */
export function sequenceMatcher(
  sequence: readonly string[],
): (key: string) => boolean {
  const recent: string[] = [];
  return (key) => {
    recent.push(key.length === 1 ? key.toLowerCase() : key);
    if (recent.length > sequence.length) recent.shift();
    const hit =
      recent.length === sequence.length &&
      recent.every((k, i) => k === sequence[i]);
    if (hit) recent.length = 0;
    return hit;
  };
}

export const DEPARTURES = [
  "NOW BOARDING",
  "GATE 42",
  "DEST: NOWHERE",
  "ALL ABOARD!",
];
export const DEPARTURE_MS = 4000;

export function departureText(elapsedMs: number): string {
  return DEPARTURES[Math.floor(elapsedMs / DEPARTURE_MS) % DEPARTURES.length];
}
