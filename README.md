**Live: https://sjgant80-hub.github.io/key-bridge/**

# The Key-Bridge

Can one small AI hand another what it knows, with no words and no training? Two models trained apart, one simple
map between their inner states worked out by arithmetic, and a test: put the first model's "key" for a fact into the
second, and see whether the second now gives the first one's answer.

| | |
| --- | --- |
| **sealing now** | nothing is measured yet: the six claims and their pass marks were written down first ([CLAIMS.md](CLAIMS.md)) |
| **6** | claims, each ruled on by code from the recorded run |
| **44 / 44** | planted bugs caught in the code that rules on the claims ([the record](data/gates.json)) |
| **11,089** | public facts the test draws on, each file pinned by its fingerprint ([the manifest](data/raw-manifest.json)) |

## Where it stands

- **Written down:** the six claims and how each is counted, including the controls that could prove the test wrong
  (a scrambled map must NOT carry a fact across).
- **Not built yet:** the code that reads a model's inner state, fits the map and makes the crossing.
- **Not run yet:** no model has been run for this build. No result exists.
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
