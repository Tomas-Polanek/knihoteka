export function goalProgress(input: {
  target: number;
  finished: number;
  year: number;
  todayIso: string;
}): { pct: number; done: boolean; text: string };

export function parseGoal(text: string): number | null;
