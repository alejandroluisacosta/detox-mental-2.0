import { MAX_JOURNAL_TOPICS, SOURCE_TOPIC_IDS } from '../data/journalTopics.js';

/** The selection that stays when `topic` is added: Books and Podcasts replace each other. */
const keptWhenAdding = (selected, topic) =>
  SOURCE_TOPIC_IDS.includes(topic)
    ? selected.filter((item) => !SOURCE_TOPIC_IDS.includes(item))
    : selected;

/** True when `topic` can be selected: room is left, or it swaps for another Source topic. */
export const canSelectJournalTopic = (selected, topic) =>
  selected.includes(topic) || keptWhenAdding(selected, topic).length < MAX_JOURNAL_TOPICS;

/**
 * Selects or deselects `topic`. Picking Books or Podcasts replaces the other
 * one, so the swap never trips the topic limit.
 */
export const toggleJournalTopic = (selected, topic) => {
  if (selected.includes(topic)) return selected.filter((item) => item !== topic);
  if (!canSelectJournalTopic(selected, topic)) return selected;
  return [...keptWhenAdding(selected, topic), topic];
};

export const sourceTopicOf = (topics) => SOURCE_TOPIC_IDS.find((id) => topics.includes(id)) ?? null;
