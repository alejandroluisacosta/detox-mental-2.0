import { MAX_JOURNAL_TOPICS, SOURCE_TOPIC_IDS } from '../data/journalTopics.js';

const keptWhenAdding = (selected, topic) =>
  SOURCE_TOPIC_IDS.includes(topic)
    ? selected.filter((item) => !SOURCE_TOPIC_IDS.includes(item))
    : selected;

export const canSelectJournalTopic = (selected, topic) =>
  selected.includes(topic) || keptWhenAdding(selected, topic).length < MAX_JOURNAL_TOPICS;

// Books and Podcasts replace each other, so the swap never trips the topic limit.
export const toggleJournalTopic = (selected, topic) => {
  if (selected.includes(topic)) return selected.filter((item) => item !== topic);
  if (!canSelectJournalTopic(selected, topic)) return selected;
  return [...keptWhenAdding(selected, topic), topic];
};

export const sourceTopicOf = (topics) => SOURCE_TOPIC_IDS.find((id) => topics.includes(id)) ?? null;
