export interface Hours {
  day: string;
  open: string;
}

export const hours: readonly Hours[] = [
  { day: "Tuesday to Friday", open: "08:00 to 17:00" },
  { day: "Saturday", open: "09:00 to 13:00" },
];

export function summary(entry: Hours): string {
  return `${entry.day}: ${entry.open}`;
}
