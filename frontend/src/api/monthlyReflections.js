import { apiFetch } from './client.js';

const CURRENT_PATH = '/auth/me/monthly-reflections/current';
const FACTS_PATH = `${CURRENT_PATH}/facts`;
const ACK_PATH = '/auth/me/monthly-reflections/acknowledgement';

/** The open month's facts. Throws when they can't be loaded. */
export const fetchMonthlyFacts = async () => {
  const res = await apiFetch(FACTS_PATH);
  if (!res?.ok) throw new Error('facts request failed');
  return res.json();
};

/**
 * The open month's reflection state: availability, quota, the stored
 * reflection (or null) and whether the not-therapy notice was acknowledged.
 * Throws when it can't be loaded.
 */
export const fetchCurrentMonthlyReflection = async () => {
  const res = await apiFetch(CURRENT_PATH);
  if (!res?.ok) throw new Error('current request failed');
  return res.json();
};

/**
 * Generate (or regenerate) the open month's reflection; spends one of the
 * month's generations. Resolves to the new current state and throws with the
 * server's message (or an empty one) when generating fails.
 */
export const generateMonthlyReflection = async () => {
  const res = await apiFetch(CURRENT_PATH, { method: 'POST' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || '');
  return data;
};

/** Record that the user acknowledged the not-therapy notice. Throws on failure. */
export const acknowledgeNotTherapy = async () => {
  const res = await apiFetch(ACK_PATH, { method: 'POST' });
  if (!res.ok) throw new Error('acknowledgement request failed');
};
