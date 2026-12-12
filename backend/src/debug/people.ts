/** A person in a debug answer: a name and an id, never the row (REQ-084-18, rule 7). */
export interface Person {
  id: string;
  name: string | null;
}

export const PERSON_SELECT = { id: true, firstName: true, lastName: true } as const;

export function personOf(
  user: { id: string; firstName?: string | null; lastName?: string | null } | null
): Person | null {
  if (!user) return null;
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return { id: user.id, name: name || null };
}
