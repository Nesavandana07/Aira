import type { TaskPriority } from '../types/app';

export interface ParsedTaskDraft {
  title: string;
  dueAt: string | null;
  priority: TaskPriority;
  notes: string;
}

/** Deterministic local fallback parser mirroring `backend/nlp.py`. */
export function parseTaskLocally(text: string, now = new Date()): ParsedTaskDraft {
  const raw = text.trim();
  const lower = raw.toLowerCase();

  let priority: TaskPriority = 'normal';
  if (/(urgent|asap|high priority|important|critical)/.test(lower)) {
    priority = 'high';
  } else if (/(low priority|whenever|someday|maybe)/.test(lower)) {
    priority = 'low';
  }

  const target = new Date(now.getTime());
  let dateMatched = false;

  if (lower.includes('tomorrow')) {
    target.setDate(target.getDate() + 1);
    dateMatched = true;
  } else if (lower.includes('today') || lower.includes('tonight')) {
    dateMatched = true;
  }

  let dueAt: string | null = null;
  const relMatch = lower.match(/\bin\s+(\d+)\s*(min|mins|minute|minutes|hr|hrs|hour|hours)\b/);
  if (relMatch) {
    const amount = Number(relMatch[1]);
    const isMin = relMatch[2].startsWith('min');
    const due = new Date(now.getTime() + amount * (isMin ? 60_000 : 3_600_000));
    due.setSeconds(0, 0);
    dueAt = due.toISOString();
  } else {
    const timeMatch = lower.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
    if (timeMatch) {
      let hour = Number(timeMatch[1]);
      const minute = Number(timeMatch[2] ?? '0');
      const meridiem = timeMatch[3];
      if (meridiem === 'pm' && hour !== 12) hour += 12;
      if (meridiem === 'am' && hour === 12) hour = 0;
      target.setHours(hour, minute, 0, 0);
      if (!dateMatched && target.getTime() <= now.getTime()) {
        target.setDate(target.getDate() + 1);
      }
      dueAt = target.toISOString();
    } else if (lower.includes('tonight')) {
      target.setHours(20, 0, 0, 0);
      dueAt = target.toISOString();
    } else if (dateMatched) {
      target.setHours(9, 0, 0, 0);
      dueAt = target.toISOString();
    }
  }

  let title = raw
    .replace(
      /^(?:hey\s+aira[,!]?\s*)?(?:remind\s+me\s+to|please\s+|add\s+(?:a\s+)?task\s+(?:to\s+)?|set\s+(?:a\s+)?reminder\s+(?:to\s+|for\s+)?)/i,
      ''
    )
    .replace(
      /\b(?:today|tomorrow|tonight|in\s+\d+\s*(?:min|mins|minute|minutes|hr|hrs|hour|hours)|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/gi,
      ''
    )
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.-]+|[\s,.-]+$/g, '');

  if (!title) title = raw;
  title = title.charAt(0).toUpperCase() + title.slice(1);

  return {
    title,
    dueAt,
    priority,
    notes: `Created from: "${raw}"`,
  };
}
