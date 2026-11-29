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

### Counting notes added on 28 November 2026, before any model was run

Nothing below moves a pass mark. Each note fixes, in code (`src/bridge.mjs`, tested), a choice the first text left
open. It is fixed here before any model has been asked anything.

- **The facts asked.** Twelve relations whose answers are short and many: landmark in country, company headquarters,
  product by company, star constellation, superhero's identity, capital city, currency, largest city, language,
  city in country, food from country, band's lead singer. 2,634 facts. Each is asked with its relation's first
  template. Relations with only a handful of different answers (continent, sport, instrument) are left out, because
  there a right answer can come by chance.
- **The models and pairs.** Llama 3.2 1B Instruct and Qwen2.5 0.5B Instruct (the independent pair), and the Qwen
  model with its legal-reading fine-tune merged in (the same-family pair, the fine-tune made for slm-suite). Each pair
  is run in both directions: four pairs.
- **The parts.** By a hash of the subject's name (FNV-1a, 32 bits): 60 in 100 fit, 10 tune, 30 held out. A subject
  that appears in two relations is in one part for both. On this data: 1,555 facts fit, 262 tune, 817 held out.
- **Known.** A model knows a fact when, asked the prompt plainly, the first word of its answer (6 tokens at most,
  greedy) is the first word of the answer on file, read in lower case with punctuation as spaces. A pair is tested
  only on facts both its models know.
- **A test.** Each known held-out fact A is paired with the next known fact B of the same relation (in a fixed
  order, round the end) whose answer and subject both differ from A's. The donor's key for A, mapped, is put in
  place of the recipient's key for B, at the last token of B's subject, and the recipient answers B's prompt.
  "The donor-subject's answer" means the first word of A's answer.
- **The key and the layer.** The key is the model's inner state after a layer, at the last token of the subject.
  Each model's layer is chosen on the tune part, by putting its own key for A in place of its key for B (no bridge):
  the layer where that gives A's answer most often, of every second layer from the first to the one before the
  last; of equals, the lower.
- **The map's width.** Fitted on the fit part (centre, reduce each side to the same width, rotate, scale, shift).
  The width is chosen on the tune part from 32, 64, 128 and 256, by the crossing; of equals, the smaller.
- **The scrambled map.** The same fit with each donor key paired with another fact's recipient key.
- **Kept (B4).** The recipient's own held-out facts in the tests: the donor's key for the SAME subject, mapped, put in
  place of the recipient's key; kept when the recipient still gives its own answer.

### Notes added on 29 November 2026, after a smoke test and before the measured run

Nothing below moves a pass mark. A smoke test (10 facts a part, never a claim) ran the whole chain once.

- **The seal.** It freezes every file that can change a result: the kernels (`src/`), this file, the run's own hands
  (`bench/kb.mjs`, `bench/kb.py`), the models it loads (`bench/models.mjs`) and the fact set (`data/raw-manifest.json`).
  The first seal script froze only the first two. A measured run will not start unless the seal is whole, its work
  is kept under the seal's own hash so nothing made under another seal is reused, and the run records that hash.
- **A layer where no key carries.** When a model's own key gives A's answer in none of the tune tests at any layer,
  the rule above still names a layer (of equals, the lower: the first). The run's counts show it. B3 asks that the
  recipient's own key gives A's answer at least once in the held-out tests; if it never does, B3 fails for that pair.
  The smoke test showed zeros at every layer for both Qwen 0.5B models, on 2 or 3 tests a layer.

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
