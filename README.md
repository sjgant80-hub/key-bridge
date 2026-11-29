**Live: https://sjgant80-hub.github.io/key-bridge/**

# The Key-Bridge

Can one small AI hand another what it knows, with no words and no training? Two models trained apart, one simple
map between their inner states worked out by arithmetic, and a test: put the first model's "key" for a fact into the
second, and see whether the second now gives the first one's answer.

| | |
| --- | --- |
| **3 of 6** | claims passed in the sealed run (29 November 2026). B1, B3 and B4 failed and stay in red ([the run](data/run.json)) |
| **15 of 149** | at best, between the two models trained apart: Llama 3.2 1B's key crossed into Qwen 0.5B in 15 of 149 tests (the bar was 25%). The other way, 0 of 149 |
| **6** | claims, each ruled on by code from the recorded run |
| **104 / 104** | planted bugs caught in the gated code: the claims, the rules of the run, the job plans and the genome cell ([the record](data/gates.json)) |
| **11,089** | public facts the test draws on, each file pinned by its fingerprint ([the manifest](data/raw-manifest.json)) |

## Where it stands

- **Written down:** the six claims and how each is counted, including the controls that could prove the test wrong
  (a scrambled map must NOT carry a fact across).
- **Built, not run (28 November 2026):** every choice that could bend a result is fixed in tested code before any
  model runs: which facts are asked (2,634, from 12 relations), which subjects are held out (by a hash of the name:
  1,555 facts fit the map, 262 tune it, 817 are held out), how a test is paired, how an answer is read, and how the
  layer and the map's width are chosen ([src/bridge.mjs](src/bridge.mjs), [src/plan.mjs](src/plan.mjs), and the
  dated notes in [CLAIMS.md](CLAIMS.md)). The model side ([bench/kb.py](bench/kb.py)) only runs models and fits the
  map. The map is checked with no model loaded by [bench/fit-check.py](bench/fit-check.py): 7 checks on made-up keys
  whose true map is known, and it caught 9 of 10 changes made to it on purpose (the tenth changes nothing the map
  can see).
- **A smoke test, 29 November 2026 (never a claim):** 10 facts a part, three models. It ran from end to end, and no
  weight file changed. It was too small to fit any map (2 or 3 facts both models knew; the narrowest map needs more
  than 32), so nothing crossed. Llama 3.2 1B's own key gave the other subject's answer 5 times in 6 at layers 5 and
  7. Both Qwen 0.5B models: 0 at every layer (2 or 3 tests a layer). Their answers changed, but not to the other
  subject's. If the full run shows the same, B3 fails for them, by its own rule. (It did not: with more tests, both
  Qwen models' own keys carried, 18 and 19 times at their best layer.)
- **The sealed run, 29 November 2026 (13:42 to 20:07, one laptop, seal `2e30774a76ce`):** 2,634 facts. Llama 3.2 1B
  knew 1,241, Qwen 0.5B 543, its legal fine-tune 492. Layers chosen on the tune part: 7, 5 and 5. Every held-out test's
  four answers are in [data/rows/](data/rows/).

  | donor → recipient | tests | crossed | scrambled map | own key | answers kept |
  | --- | --- | --- | --- | --- | --- |
  | Llama 3.2 1B → Qwen 0.5B | 149 | 15 | 0 | 41 | 101 |
  | Qwen 0.5B → Llama 3.2 1B | 149 | 0 | 1 | 65 | 96 |
  | Qwen 0.5B → its legal fine-tune | 123 | 25 | 1 | 35 | 103 |
  | the legal fine-tune → Qwen 0.5B | 123 | 27 | 0 | 36 | 102 |

  - **B1 failed:** the crossing between independent models is real one way (15 against 0 through a scrambled map) but
    far under the bar of 25%, and the other way nothing crossed.
  - **Why nothing crossed from Qwen to Llama:** the fitted map's scale was 0.0041, so it shrank every key to almost
    Llama's average key. Fitted both ways at the same width, the two scales multiply to between 0.016 and 0.028 (a
    perfect fit would give 1), so the two models' keys barely line up under this map. For Qwen and its own fine-tune
    they multiply to 0.99 or more.
  - **B2 passed:** a map fitted on wrongly paired facts carried at most 1 test in 123.
  - **B3 failed:** 15 crossed against 41 with Qwen's own key, and 0 against 65 the other way.
  - **B4 failed:** even for the same subject, a key passed through the map kept only 64% to 84% of the answers the
    recipient already had right (the bar was 90%).
  - **B5 passed:** within one family the fact crossed 20.3% and 22.0% of the time, against 10.1% at best between
    independent models.
  - **B6 passed:** no held-out subject was used to fit a map or choose a layer, and no weight file changed.
  - **What it means:** under this map, two small models trained apart cannot hand each other a fact. A model and its
    own fine-tune can, about 7 times in 10 as often as with the recipient's own key. Nothing is built on the crossing.
- **Not read:** the plan for this build calls the idea "Plato's Key". The paper was not found, so none of its
  numbers is used and nothing here is compared with it.

## The facts

The relations set of Hernandez et al., "Linearity of Relation Decoding in Transformer Language Models"
(github.com/evandez/relations, MIT licence). It is not copied into this repository. `data/raw-manifest.json` names
the commit and gives the SHA-256 of each of its 47 files.

## Run it yourself

```
node --test test/*.test.mjs     # the tests, the page build, the house standard
node scripts/make-page.mjs      # build index.html from page/ and the kernels
```

<details><summary>How it is built</summary>

Built from [the house standard](https://github.com/sjgant80-hub/house-standard): a crystal hero, receipts, a stack,
a glass that runs on your device, and limits one click away. Claims are registered in [CLAIMS.md](CLAIMS.md) before
the run, a seal freezes everything that can change a result, every kernel is mutation-gated, and the page works out
every number again in your browser.

</details>

MIT licence (holder Simon Gant). Built by Kar. Supplied by [AI Native Solutions](https://www.ai-nativesolutions.com).

Powered by the Konomi architecture, created by Thomas Frumkin.
