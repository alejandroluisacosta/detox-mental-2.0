# Detox Mental

A journaling and self-reflection app. Users write journal entries and receive AI-written feedback on how they are thinking, grounded in what they wrote.

## Journaling

**Journal Entry**:
A single piece of writing a user saves in their journal, optionally tagged with topics.
_Avoid_: Note, post

**Writing Idea**:
A short line a user saves so they can write a Journal Entry about it later. It is not a Journal Entry itself.
_Avoid_: Draft, pending topic, saved prompt, note, issue

**Reflection**:
An AI-written reading of a user's own journal writing that helps them see how they are thinking. The umbrella for the three kinds below.
_Avoid_: Summary, review, report

**Weekly Reflection**:
A philosophical Reflection on a user's entries from the last seven days.
_Avoid_: Weekly summary, weekly review

**Monthly Reflection**:
A warm, encouraging Reflection on a user's entries from one calendar month, centred on Recurring Patterns and followed by recommended Journaling Exercises.
_Avoid_: Monthly summary, monthly review

**Month Facts**:
Counts about a user's month built from entry metadata only (dates, times, topics, word counts), never entry text, shown as the first slides of a Monthly Reflection.
_Avoid_: Stats, insights

**Open Month**:
The month whose Monthly Reflection can be generated now: month M from the 25th of M through the 24th of M+1, in Europe/Madrid. API routes call it `current`, like the weekly ones.

**Recurring Pattern**:
A way of thinking, feeling or acting that shows up in more than one entry within the period a Reflection covers.
_Avoid_: Recurring issue, problem, loop

**Highlighted Entry**:
An entry a Monthly Reflection points back to, either because it shows a Recurring Pattern or because it stood out on its own.
_Avoid_: Best entry, important entry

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

## Exercises

**Journaling Exercise**:
A vetted practice from a named tradition (such as Stoicism or CBT) with steps and a source, offered for self-reflection, never as treatment.
_Avoid_: Exercise (unqualified), technique, intervention, homework

**Exercise Catalog**:
The fixed, human-curated set of Journaling Exercises; the AI may only recommend Journaling Exercises from it.
_Avoid_: Exercise library

**Tradition**:
The school of thought a Journaling Exercise comes from, such as Stoicism, CBT-inspired, Mindfulness or ACT.
_Avoid_: Category, type

## Course

**Session Exercise**:
The task inside a course session whose answer unlocks the next session.
_Avoid_: Exercise (unqualified)

## Safety

**Concern Flag**:
A marker that a user's writing suggests crisis or self-harm. A flagged Monthly Reflection acknowledges the difficulty and offers support resources instead of patterns, Journaling Exercises or Compass suggestions.
_Avoid_: Risk score, alert
