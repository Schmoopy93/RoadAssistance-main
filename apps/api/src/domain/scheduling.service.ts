export const SLOT_DURATION_MINUTES = 60;
export const SCHEDULED_OFFER_TIMEOUT_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_AVAILABILITY_WINDOWS: Array<{
  dayOfWeek: number;
  startMinutes: number;
  endMinutes: number;
}> = [
  { dayOfWeek: 1, startMinutes: 9 * 60, endMinutes: 17 * 60 },
  { dayOfWeek: 2, startMinutes: 9 * 60, endMinutes: 17 * 60 },
  { dayOfWeek: 3, startMinutes: 9 * 60, endMinutes: 17 * 60 },
  { dayOfWeek: 4, startMinutes: 9 * 60, endMinutes: 17 * 60 },
  { dayOfWeek: 5, startMinutes: 9 * 60, endMinutes: 17 * 60 },
  { dayOfWeek: 6, startMinutes: 9 * 60, endMinutes: 17 * 60 },
];

export type AvailabilityWindow = {
  dayOfWeek: number;
  startMinutes: number;
  endMinutes: number;
};

const ACTIVE_SCHEDULE_STATUSES = new Set([
  "CREATED",
  "MATCHING",
  "ASSIGNED",
  "EN_ROUTE",
  "ON_SITE",
]);

export function normalizeAvailabilityWindows(
  windows: AvailabilityWindow[]
): AvailabilityWindow[] {
  return windows
    .map((window) => ({
      dayOfWeek: window.dayOfWeek,
      startMinutes: window.startMinutes,
      endMinutes: window.endMinutes,
    }))
    .filter(
      (window) =>
        window.dayOfWeek >= 0 &&
        window.dayOfWeek <= 6 &&
        window.startMinutes >= 0 &&
        window.endMinutes <= 24 * 60 &&
        window.startMinutes < window.endMinutes
    )
    .sort(
      (a, b) =>
        a.dayOfWeek - b.dayOfWeek ||
        a.startMinutes - b.startMinutes ||
        a.endMinutes - b.endMinutes
    );
}

export function resolveAvailabilityWindows(
  windows: AvailabilityWindow[]
): AvailabilityWindow[] {
  const normalized = normalizeAvailabilityWindows(windows);
  return normalized.length > 0 ? normalized : DEFAULT_AVAILABILITY_WINDOWS;
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

function overlapsBooked(
  slotStart: Date,
  bookedStarts: Date[],
  slotMinutes = SLOT_DURATION_MINUTES
): boolean {
  const slotEnd = addMinutes(slotStart, slotMinutes);
  return bookedStarts.some((booked) => {
    const bookedEnd = addMinutes(booked, slotMinutes);
    return slotStart < bookedEnd && booked < slotEnd;
  });
}

export function buildAvailableSlots(params: {
  from: Date;
  to: Date;
  windows: AvailabilityWindow[];
  bookedStarts: Date[];
  now?: Date;
  slotMinutes?: number;
}): string[] {
  const now = params.now ?? new Date();
  const slotMinutes = params.slotMinutes ?? SLOT_DURATION_MINUTES;
  const windows = resolveAvailabilityWindows(params.windows);
  const slots: string[] = [];
  const cursor = startOfLocalDay(params.from);
  const end = params.to.getTime();

  while (cursor.getTime() < end) {
    const dayWindows = windows.filter((window) => window.dayOfWeek === cursor.getDay());
    for (const window of dayWindows) {
      for (
        let minute = window.startMinutes;
        minute + slotMinutes <= window.endMinutes;
        minute += slotMinutes
      ) {
        const slot = addMinutes(cursor, minute);
        if (slot.getTime() <= now.getTime()) continue;
        if (slot.getTime() < params.from.getTime() || slot.getTime() >= end) continue;
        if (overlapsBooked(slot, params.bookedStarts, slotMinutes)) continue;
        slots.push(slot.toISOString());
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return slots;
}

export function isWithinAvailability(
  scheduledAt: Date,
  windows: AvailabilityWindow[],
  slotMinutes = SLOT_DURATION_MINUTES
): boolean {
  const resolved = resolveAvailabilityWindows(windows);
  const dayStart = startOfLocalDay(scheduledAt);
  const minutes =
    Math.round((scheduledAt.getTime() - dayStart.getTime()) / 60_000);
  return resolved.some(
    (window) =>
      window.dayOfWeek === scheduledAt.getDay() &&
      minutes >= window.startMinutes &&
      minutes + slotMinutes <= window.endMinutes &&
      (minutes - window.startMinutes) % slotMinutes === 0
  );
}

export function isActiveScheduleStatus(status: string): boolean {
  return ACTIVE_SCHEDULE_STATUSES.has(status);
}

export class ScheduleConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScheduleConflictError";
  }
}

export class InvalidScheduleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidScheduleError";
  }
}
