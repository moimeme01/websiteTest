/**
 * What a session is about: a course and an activity, both optional. Chosen on
 * the boarding pass (components/BoardingPass.tsx) and kept with the running
 * session. `id: null` is a new one: the server creates it.
 */
export type Job = {
  course: { id: number | null; name: string; color: string } | null;
  activity: { id: number | null; name: string } | null;
};

export const sameJob = (a: Job | null, b: Job | null) => JSON.stringify(a) === JSON.stringify(b);

/** A job with nothing in it is no job. */
export const cleanJob = (j: Job | null | undefined): Job | null => (j && (j.course || j.activity) ? j : null);
