"use client";

import { useSyncExternalStore } from "react";

type Season = "standard" | "christmas" | "tet";
type Preference = "auto" | Season;

const preferenceKey = "jkc-theme";
const preferenceChanged = "jkc-theme-change";
const day = 86_400_000;
const vietNam = new Intl.DateTimeFormat("en-CA", {
  calendar: "gregory",
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

// Mùng 1 tháng Giêng theo lịch Việt Nam.
// https://www.aamlich.com/ngay-le/tet-nguyen-dan/
const lunarNewYears: Record<number, readonly [month: number, date: number]> = {
  2026: [2, 17],
  2027: [2, 6],
  2028: [1, 26],
  2029: [2, 13],
};

let temporaryPreference: Preference | undefined;

function preference(): Preference {
  if (temporaryPreference) return temporaryPreference;
  try {
    const value = window.localStorage.getItem(preferenceKey);
    return value === "christmas" || value === "tet" || value === "standard"
      ? value
      : "auto";
  } catch {
    return "auto";
  }
}

export function seasonOn(date: Date): Season {
  const parts = vietNam.formatToParts(date);
  const year = Number(parts.find(({ type }) => type === "year")?.value);
  const month = Number(parts.find(({ type }) => type === "month")?.value);
  const dateOfMonth = Number(parts.find(({ type }) => type === "day")?.value);
  if (month === 12 && dateOfMonth <= 26) return "christmas";
  const tet = lunarNewYears[year];
  if (tet) {
    const difference =
      Date.UTC(year, month - 1, dateOfMonth) -
      Date.UTC(year, tet[0] - 1, tet[1]);
    if (Math.abs(difference) <= 7 * day) return "tet";
  }
  return "standard";
}

function setPreference(value: Preference) {
  try {
    window.localStorage.setItem(preferenceKey, value);
    temporaryPreference = undefined;
  } catch {
    temporaryPreference = value;
  }
  window.dispatchEvent(new Event(preferenceChanged));
}

function subscribe(update: () => void) {
  window.addEventListener(preferenceChanged, update);
  window.addEventListener("storage", update);
  const timer = window.setInterval(update, 60_000);
  return () => {
    window.removeEventListener(preferenceChanged, update);
    window.removeEventListener("storage", update);
    window.clearInterval(timer);
  };
}

function snapshot(): `${Preference}:${Season}` {
  const value = preference();
  return `${value}:${value === "auto" ? seasonOn(new Date()) : value}`;
}

const serverSnapshot = () => "auto:standard" as const;

export function useSeasonalTheme() {
  const [preference, season] = useSyncExternalStore(
    subscribe,
    snapshot,
    serverSnapshot,
  ).split(":") as [Preference, Season];
  return { preference, season, setPreference };
}
