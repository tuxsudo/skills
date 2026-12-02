# ASD-STE100 rules for agent directives

Paraphrased from the ASD-STE100 Simplified Technical English writing rules. The
numbers match the Issue 9 rule table as shown by a term-checker vendor, not the
official text. The official standard is copyrighted by ASD and is free to request
from asd-ste100.org. Cite numbers as "rule 5.1" only when the user has the
official copy. Otherwise, describe the rule in words.

Read this file before rewriting. Use the sections that match the problem.

## Contents

- 1. Words
- 2. Noun groups
- 3. Verbs
- 4. Sentences
- 5. Instructions (procedures)
- 6. Descriptive writing
- 7. Safety and warnings
- 8. Punctuation and numbers
- 9. Word use
- Grammar points
- Rewriting agent directives: patterns
- Meaning-bearing words

## 1. Words

- 1.1 Use only approved dictionary words, approved technical nouns, or approved
  technical verbs. An unknown word is a finding until it is confirmed.
- 1.2 Use an approved word only as its approved part of speech. "Oil" is a noun, so
  write "Use oil on the valve" only if the dictionary approves that verb use. Otherwise,
  rewrite with an approved verb.
- 1.3 Use an approved word only with its approved meaning. "Follow" means "come
  after", not "obey". Write "Obey the safety instructions".
- 1.4 Use only approved verb and adjective forms.
- 1.5 to 1.13 Technical names and verbs. Use names for parts and actions that the
  project already approves. Do not use a technical noun as a verb. Do not use two
  different names for the same thing. Choose one term. Keep it everywhere.
- 1.14 Spelling: follow American English unless the project's directives say
  otherwise. If the source text uses British spelling and no directive is given, keep
  the source spelling. Say so in the report. Do not change spelling silently.

## 2. Noun groups

- 2.1 A noun group has at most three nouns in a row. "Engine oil filter housing
  bolt" breaks this. Write "bolt of the filter housing for the engine oil" or split it
  into two sentences, or use a hyphen where the project allows it (rule 8.2).
- 2.2 For a long technical name, write the full name first, then a shorter name or a
  hyphenated form.

## 3. Verbs

- 3.1 Use only the verb forms that the dictionary lists.
- 3.2 Allowed forms: infinitive, imperative, simple present, simple past, simple
  future, and past participle used as an adjective.
- 3.3 The past participle is an adjective only: "the cover is removed" is an adjective
  construction. "the technician removed the cover" is simple past.
- 3.4 No auxiliary verbs in complex verb constructions. This rules out present
  perfect ("has been checked", "have run") and most progressive forms ("is running").
  Rewrite with a simple tense: "Check the draft", "The tool checked the draft."
- 3.5 Use the -ing form only as a technical noun, or as a modifier in one
  ("the cutting tool" is fine if "cutting tool" is approved). Do not use
  -ing as a verb after another verb or as a general noun: "Avoid running tests" →
  "Do not run tests."
- 3.6 Use active voice. Passive voice is allowed only in descriptive text where the
  agent is unknown. Procedures and instructions must be active: "The script loads the
  config" not "The config is loaded by the script."
- 3.7 Use an approved verb for an action, not a noun or another part of speech:
  "Adjust the controls" not "Do the adjustment of the controls".

## 4. Sentences

- 4.1 Write short, clear sentences. Procedures: see rule 5.1 for the word limit.
- 4.2 Do not omit words to save space. Do not use contractions. "Don't" →
  "Do not". "It's" → "It is".
- 4.3 Use a vertical list (numbered or bulleted) for complex text, such as a
  sequence of steps or several conditions.
- 4.4 Use connecting words or phrases between sentences on the same topic, so that the
  reader knows the relation. For example, use "If" and "Then", or "After you".
- 4.5 Use an article or demonstrative before a noun where the language needs one.
  Do not use "this" alone as a pronoun when a noun should follow it. "If you think
  that this is not correct" → "If you think that this sequence is not correct".

## 5. Instructions (procedures)

- 5.1 A procedural sentence has at most 20 words.
- 5.2 One instruction per sentence. Two actions may share one sentence only when they
  happen at the same time. "Run the tests, fix failures, and commit" → three
  sentences or a numbered list.
- 5.3 Write instructions in the imperative: "Run the tests." Do not write "You must
  run the tests" as the instruction form.
- 5.4 A comma follows an opening descriptive statement that comes before a command:
  "If the build fails, stop."
- 5.5 A note gives information only. It does not instruct. A note cannot contain
  "must" or a command.

## 6. Descriptive writing

- 6.1 to 6.3 A descriptive sentence has at most 25 words. Descriptive text states
  facts, such as what a part does or why a rule exists. Use the simple present for
  facts.

## 7. Safety and warnings

- 7.1 Use a signal word that shows the risk level, such as WARNING or CAUTION, when the
  project already uses them. Do not invent a new signal word.
- 7.2 Begin a safety instruction with a clear, accurate command or condition.
  "Before you delete a branch, confirm that its work is merged." not "The branch
  should probably be checked."
- 7.3 State the risk or the likely result in the same sentence or the next one.
  "Do not force the lid. The lid can break."

## 8. Punctuation and numbers

- 8.1 Use standard punctuation. Do not use a semicolon. Split into two sentences.
- 8.2 Use a hyphen to join words that are directly related, such as "two-step
  process". Do not hyphenate a clause.
- 8.3 Parentheses are not restricted by the STE writing rules as checked by term
  checkers. Avoid them in instructions anyway: they make the reader work harder.
- 8.4 to 8.7 Counting conventions. A vertical list item ends with a full stop for word
  counting. A parenthesized phrase counts as one word. A hyphenated word counts as one
  word.

## 9. Word use

- 9.1 When changing one word is not enough, rewrite the sentence with a different
  structure.
- 9.2 Use each approved word correctly, in its approved sense. This overlaps rules 1.2
  and 1.3.
- 9.3 Do not form a phrasal verb from two words. Examples: "put out" (use an approved
  verb such as "extinguish" if approved, or "stop"), "give off" (use "emit" if
  approved), "turn on" (use "start" or "activate" if approved). Use only what the
  dictionary lists.
- 9.4 Use consistent terminology and wording. One term for one thing.

## Grammar points

- GR-1 Do not write "make sure" or "make sure that" in a rewrite. Choose the form from
  the meaning:
  - A check before the reader acts: "Make sure that the build passes before you tag"
    becomes "Before you tag, confirm that the build passes."
  - A requirement on the result: "Make sure that every YAML file uses two-space
    indentation" becomes "Use two-space indentation in every YAML file." Do not use
    "confirm" for a requirement. "Confirm" asks the reader to check a state, not to make
    it true.
    Use "that" after "make sure" only when a dictionary shows that pattern as approved.
    Without a dictionary, avoid it.
- GR-2 Check the preposition "with" for the approved sense.
- GR-3 Pronouns: write each pronoun so that it refers clearly to one noun.
- GR-4 "this" as a pronoun: follow it with the noun it refers to.
- GR-5 False friends: a word that looks like a common word but is not approved
  (for example "disposition") needs an approved alternative.
- GR-6 Latin abbreviations: write "e.g." and "i.e." with full stops, as the
  standard requires.
- GR-7 Inclusive language: use neutral terms for people and roles.
- GR-8 Possessive form: write the possessive as the standard requires.

## Rewriting agent directives: patterns

These are examples written for this skill, not text from the standard.

| Before                                                             | After                                                                | Rules     |
| ------------------------------------------------------------------ | -------------------------------------------------------------------- | --------- |
| You should always run the linter before you open a pull request.   | Always run the linter before you open a pull request.                | 5.3, 5.1  |
| Don't commit secrets, and make sure that you don't push them.      | Do not commit secrets. Do not push secrets.                          | 4.2, 5.2  |
| Make sure that the build passes before you tag.                    | Before you tag, confirm that the build passes.                       | GR-1, 5.3 |
| Make sure that every YAML file uses two-space indentation.         | Use two-space indentation in every YAML file.                        | GR-1, 5.3 |
| If the build has failed, you have to fix it before you continue.   | If the build fails, fix it before you continue.                      | 3.4, 5.3  |
| Once the tests are passing, you can open the pull request.         | When the tests pass, open the pull request.                          | 3.4, 5.3  |
| The config file is read at startup and then it is cached.          | The process reads the config file at startup. The process caches it. | 3.6       |
| Please consider reviewing the output carefully before you send it. | Review the output carefully before you send it.                      | 5.3       |
| Run the tests, fix any failures, and then commit the result.       | 1. Run the tests. 2. Fix any failures. 3. Commit the result.         | 5.2, 4.3  |
| Never edit the lock file by hand.                                  | Never edit the lock file by hand.                                    | unchanged |

## Meaning-bearing words

Keep these exactly, or with an equal-strength equivalent. Dropping one changes the
rule:

- never, always, do not, only, unless, before, after, if, when, at least, at most
- must, must not, should, should not, prefer, avoid. Strength matters:
  - A must becomes an imperative with the same force.
  - A should becomes an imperative only if it is a default. Otherwise, use "Prefer X".
- numbers, units, and limits
- conditions and exceptions ("except for", "unless")

If an STE rewrite would lose one of these, keep the original sentence. Report it.
