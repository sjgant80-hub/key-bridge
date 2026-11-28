# The Key-Bridge: the claims, registered before any model was run

This file and `src/claims.mjs` were committed before a single model was run for this build. The verdicts are worked
out by `src/claims.mjs` from the recorded run (`data/run.json`), and the bars in that file are the bars below, word
for word. A claim that fails stays on the page, failed, in red. No bar is moved after a run. When the code is complete
and before the measured run, `SEAL.json` freezes every file that can change a result.

## What is tested

Two small language models, trained apart, each read the same fact as a short prompt, such as "The capital city of
France is". The **key** of a fact is the model's inner state at the last word of its subject, at one layer.

1. **Fit a map, in closed form.** From facts both models already answer right, a map between the two models' keys is
   worked out by arithmetic alone: centre, reduce both to a shared width, rotate (orthogonal Procrustes, by SVD), one
   scale, shift. Nothing is trained and no weight changes.
2. **Cross.** The donor reads a prompt about subject A. Its key is taken, mapped, and put in place of the recipient's
   own key while the recipient reads the same kind of prompt about another subject, B. The recipient's own weights
   finish the answer. The crossing worked if the recipient now gives A's answer.

Controls, on the same tests: a **scrambled map** (fitted on wrongly paired facts: it should carry nothing); the
recipient's **own key** for A (no bridge at all: the most a perfect bridge could do); and the mapped key of the
**same** subject (which should change nothing).

## Whose idea, and what was not read

The build follows a specification that calls this "Plato's Key". **The paper it comes from has not been found or
read**, so its definitions and its numbers are not used here, and nothing here is compared with it. Related published
work is mixed: some pairs of models are reported to align well under a simple map, and others to fail sharply. This
build measures its own models on its own bench.

## The data and the models

- **Facts:** the relations set of Hernandez et al., "Linearity of Relation Decoding in Transformer Language Models"
  (github.com/evandez/relations, MIT licence): 47 files, 11,089 facts, pinned by SHA-256 in `data/raw-manifest.json`.
- **Models, all on one laptop:** Qwen2.5 0.5B Instruct and Llama 3.2 1B Instruct (trained apart, and of different
  widths: the independent pair), and a fine-tune of the Qwen model (the same-family pair).
- **Held out by subject.** Every subject is put in one of three sets by a fixed rule on its name alone: fit, tune,
  or held-out. A map is fitted on the first, the layer is chosen on the second, and every claim is ruled on the third.

## The claims

**B1 · The crossing works.** Between the two independently trained models, in each direction: the recipient gives the donor-subject's answer in at least 25% of the held-out tests, and at least 5 times as often as it does through a scrambled map.

**B2 · A broken map does not cross.** Through a map fitted on wrongly paired facts, the recipient gives the donor-subject's answer in at most 2% of the tests, for every pair.

**B3 · The bridge keeps half.** Between the two independent models, in each direction: the crossing succeeds at least half as often as putting in the recipient's own key for the same subject.

**B4 · It does no harm.** When the mapped key of the SAME subject is put in, the recipient keeps at least 90% of the answers it already had right, for every pair.

**B5 · Same family is easier.** The weakest pair of a model and its own fine-tune crosses at least as often as the strongest pair of independent models.

**B6 · Kept apart, and nothing trained.** No held-out subject was used to fit a map or to choose a layer, and no weight file changed during the run.

A pair is ruled on only with at least 100 held-out tests, and B4 only with at least 50 answers the recipient had right.

## The rule

If B1 fails, the bridge between these two models dissolves: nothing is built on it, and the result is published with
the failed claim in red. Later builds that would stand on the bridge (finding facts a model holds but cannot say,
models passing inner states to each other) are started only if B1 passes.

## What is not claimed

- **Not every model.** Three small models on one laptop. A pair that fails here says nothing of other pairs, and a
  pair that passes says nothing of larger models.
- **Not every kind of knowledge.** One key, at one position, at one layer, for facts of the form "subject, relation,
  answer".
- **Not the paper's result.** See above: it has not been read.
- **"Right" is read by code:** a model's answer counts when its first word is the first word of the fact's answer,
  with case and punctuation ignored. The same rule is used for every model and every control.
