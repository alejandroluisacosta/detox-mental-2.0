# Detox Mental

A journaling and self-reflection app. Users write journal entries and receive AI-written feedback on how they are thinking, grounded in what they wrote.

## Journaling

**Journal Entry**:
A single piece of writing a user saves in their journal, optionally tagged with topics.
_Avoid_: Note, post

**Topic**:
A label a user tags a Journal Entry with to say what it is about. An entry has at most three.
_Avoid_: Tag, category

**Built-in Topic**:
A Topic every user has, such as Work, Meditations or Private. Some change how the app treats the entries tagged with it, and users cannot rename or delete them.

**Custom Topic**:
A Topic a user names themselves. Users can rename or delete it; deleting it removes it from their entries but keeps the entries.

**Source**:
The book or podcast episode a Journal Entry draws on: a book's title and author, or a podcast's show and episode. An entry has at most one, and only while it is tagged Books or Podcasts: removing the topic removes the Source.
_Avoid_: Resource, reference, citation

**Writing Idea**:
A short line a user saves so they can write a Journal Entry about it later. It is not a Journal Entry itself.
_Avoid_: Draft, pending topic, saved prompt, note, issue

**On This Day**:
The Journal Entries a user wrote exactly a month or a year ago, shown to them again in the journal.
_Avoid_: Memory (a Compass item), recuerdo

**Idea Thread**:
A straight line of Journal Entries that takes one idea forward a small step at a time: each new Step continues the latest one, and a thread never branches. It starts from a Journal Entry the user has already written, never from a Writing Idea. The user gives it a short name. It has Topics of its own, taken at the start from the entry it starts from, and every Step carries them. A Journal Entry belongs to at most one Idea Thread. Deleting a thread keeps its entries as ordinary Journal Entries.
_Avoid_: Thread (unqualified), series, chain

**Step**:
A Journal Entry in an Idea Thread that continues the entry before it. Its Topics are its thread's. It is an ordinary Journal Entry in every other way.
_Avoid_: Follow-up, reply, child entry

**Reflection**:
An AI-written reading of a user's own journal writing that helps them see how they are thinking. The umbrella for the two kinds below.
_Avoid_: Summary, review, report

**Weekly Reflection**:
A philosophical Reflection on a user's entries from the last seven days.
_Avoid_: Weekly summary, weekly review

**Recurring Pattern**:
A way of thinking, feeling or acting that shows up in more than one entry within the period a Reflection covers.
_Avoid_: Recurring issue, problem, loop

**Socratic Question**:
A single open question, in the voice of Socrates, that closes a Reflection and invites the user to examine one of their own assumptions.

**Machiavellian Challenge**:
An optional, deliberately provocative observation, in the voice of Machiavelli, about what the user may be avoiding.

**First Reflection**:
A one-off Reflection on a single entry written by a visitor who has not signed in; a preview of the Weekly Reflection.
_Avoid_: Guest summary, trial reflection

## Compass

**Compass**:
A user's short, self-curated list of Goals and Memories that the AI uses as background about their life.

**Goal**:
A Compass item describing where the user wants to go.
_Avoid_: Objective, target

**Memory**:
A Compass item stating a stable fact about the user's life right now, such as their work, home or people.
_Avoid_: Fact, context item

## Course

**Session Exercise**:
The task inside a course session whose answer unlocks the next session.
_Avoid_: Exercise (unqualified)
