# kb.py — the Key-Bridge's hands: run a model, read its keys, put a key in, fit a map. It decides nothing. Every job
# comes from bench/kb.mjs, and every output is read there, by src/bridge.mjs.
#
#   python -I bench/kb.py know  <job.json> <out.json>
#       job: { model: { name, dir }, newTokens, keys: <path to write the keys>, facts: [{ id, prompt, upto }] }
#       For each fact: the model's plain greedy answer, and its inner state at the last token of the subject after
#       every layer (the key). out: { answers: { id: text }, skipped: [{ id, why }], weights: [{ file, before, after }] }
#   python -I bench/kb.py patch <job.json> <out.json>
#       job: { model: { name, dir }, newTokens, keys: { <model name>: <keys path> },
#              maps: [{ name, from, to, fromLayer, toLayer, width, pairs: [[donor fact id, recipient fact id], ...] }],
#              runs: [{ tag, prompt, upto, layer, key: { of, id, layer, map } }] }
#       Each run: the model answers the prompt greedily with its state after `layer`, at the last token of `upto`, put
#       in place of the given key (the key of fact `id` in model `of` at `layer`, through map `map` when one is named).
#       out: { answers: { tag: text }, maps: { name: { n, width, scale } }, skipped: [{ tag, why }], weights: [...] }
#
# The key at layer l is the residual stream after decoder block l (hidden_states[l]; hidden_states[0] is the
# embedding). Putting a key in replaces that state at one position during the prompt's pass; every later position and
# every generated token reads from it through the cache, as they would if the state had been there all along.
# The map (closed form, nothing trained): centre each side; reduce each to `width` by its own principal directions;
# rotate one onto the other (orthogonal Procrustes); scale; shift by the recipient's mean. Float64 throughout.
import hashlib, json, os, sys, glob
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

torch.manual_seed(0)
cmd, job_path, out_path = sys.argv[1:4]
job = json.load(open(job_path, encoding="utf-8"))
M = job["model"]
NEW = int(job.get("newTokens", 6))


def sha256_file(path, chunk=1 << 22):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(chunk), b""):
            h.update(b)
    return h.hexdigest()


weight_files = sorted(glob.glob(os.path.join(M["dir"], "*.safetensors")))
before = {f: sha256_file(f) for f in weight_files}
tok = AutoTokenizer.from_pretrained(M["dir"])
model = AutoModelForCausalLM.from_pretrained(M["dir"], dtype=torch.float32).eval()
blocks = model.model.layers
EOS = set([model.config.eos_token_id] if isinstance(model.config.eos_token_id, int) else (model.config.eos_token_id or []))


def ids(text):
    return tok(text)["input_ids"]                     # with the model's own special tokens (Llama: begin_of_text)


def position(prompt, upto):
    """the index of the subject's last token in the prompt, or None when the prompt's tokens do not begin with upto's"""
    p, u = ids(prompt), ids(upto)
    return (p, len(u) - 1) if len(u) >= 1 and p[: len(u)] == u else (p, None)


state = {"armed": False, "pos": None, "vec": None}


def hook(module, inputs, output):
    if state["armed"]:
        hs = output[0] if isinstance(output, tuple) else output
        hs[:, state["pos"], :] = state["vec"].to(hs.dtype)
        state["armed"] = False                        # the prompt's pass only: generated tokens read it from the cache
    return output


@torch.no_grad()
def answer(prompt_ids, patch=None, want_keys=False):
    """greedy, NEW tokens at most; patch = (layer, pos, vec) puts vec in after block layer at pos during the prompt's pass"""
    handle = None
    if patch:
        layer, pos, vec = patch
        state.update(armed=True, pos=pos, vec=vec)
        handle = blocks[layer - 1].register_forward_hook(hook)
    try:
        x = torch.tensor([prompt_ids])
        out = model(input_ids=x, use_cache=True, output_hidden_states=want_keys)
        hidden = out.hidden_states if want_keys else None
        past, new = out.past_key_values, []
        nxt = int(out.logits[0, -1].argmax())
        for _ in range(NEW):
            if nxt in EOS:
                break
            new.append(nxt)
            out = model(input_ids=torch.tensor([[nxt]]), past_key_values=past, use_cache=True)
            past, nxt = out.past_key_values, int(out.logits[0, -1].argmax())
        return tok.decode(new, skip_special_tokens=True), hidden
    finally:
        if handle:
            handle.remove()
        state["armed"] = False


def fit(X, Y, width):
    """the closed-form map from rows of X to rows of Y (one row each per fact pair)"""
    X, Y = X.double(), Y.double()
    mx, my = X.mean(0), Y.mean(0)
    Xc, Yc = X - mx, Y - my
    Vx = torch.linalg.svd(Xc, full_matrices=False).Vh[:width].T
    Vy = torch.linalg.svd(Yc, full_matrices=False).Vh[:width].T
    A, B = Xc @ Vx, Yc @ Vy
    U, S, Wh = torch.linalg.svd(A.T @ B)
    R, scale = U @ Wh, float(S.sum() / (A * A).sum())
    return lambda x: my + scale * (((x.double() - mx) @ Vx) @ R) @ Vy.T, scale


out = {"answers": {}, "skipped": []}
if cmd == "know":
    keys, kept = [], []
    for f in job["facts"]:
        p, pos = position(f["prompt"], f["upto"])
        if pos is None:
            out["skipped"].append({"id": f["id"], "why": "the prompt's tokens do not begin with the subject's"})
            continue
        text, hidden = answer(p, want_keys=True)
        out["answers"][f["id"]] = text
        keys.append(torch.stack([h[0, pos] for h in hidden]).to(torch.float16))
        kept.append(f["id"])
        if len(kept) % 100 == 0:
            print(f"{M['name']}: {len(kept)} of {len(job['facts'])}", flush=True)
    torch.save({"model": M["name"], "ids": kept, "keys": torch.stack(keys) if keys else torch.zeros(0)}, job["keys"])
elif cmd == "patch":
    K = {}
    for name, path in job["keys"].items():
        k = torch.load(path, weights_only=True)
        K[name] = (dict((i, n) for n, i in enumerate(k["ids"])), k["keys"])

    def key(of, fid, layer):
        index, tensor = K[of]
        return None if fid not in index else tensor[index[fid], layer].float()

    maps, out["maps"] = {}, {}
    for m in job.get("maps", []):
        rows = [(key(m["from"], d, m["fromLayer"]), key(m["to"], r, m["toLayer"])) for d, r in m["pairs"]]
        rows = [(x, y) for x, y in rows if x is not None and y is not None]
        if len(rows) <= m["width"]:
            out["maps"][m["name"]] = {"n": len(rows), "width": m["width"], "scale": None, "why": "fewer fact pairs than the width"}
            continue
        maps[m["name"]], scale = fit(torch.stack([x for x, _ in rows]), torch.stack([y for _, y in rows]), m["width"])
        out["maps"][m["name"]] = {"n": len(rows), "width": m["width"], "scale": scale}
    for i, r in enumerate(job["runs"]):
        k = r["key"]
        vec = key(k["of"], k["id"], k["layer"])
        if vec is None:
            out["skipped"].append({"tag": r["tag"], "why": "no key for that fact"}); continue
        if k.get("map"):
            if k["map"] not in maps:
                out["skipped"].append({"tag": r["tag"], "why": "the map could not be fitted"}); continue
            vec = maps[k["map"]](vec).float()
        p, pos = position(r["prompt"], r["upto"])
        if pos is None:
            out["skipped"].append({"tag": r["tag"], "why": "the prompt's tokens do not begin with the subject's"}); continue
        out["answers"][r["tag"]], _ = answer(p, patch=(r["layer"], pos, vec))
        if (i + 1) % 100 == 0:
            print(f"{M['name']}: {i + 1} of {len(job['runs'])} runs", flush=True)
else:
    raise SystemExit("usage: kb.py know|patch <job.json> <out.json>")
out["weights"] = [{"file": os.path.basename(f), "before": before[f], "after": sha256_file(f)} for f in weight_files]
json.dump(out, open(out_path, "w", encoding="utf-8", newline="\n"), indent=1)
print(f"{cmd} {M['name']}: {len(out['answers'])} answers, {len(out['skipped'])} skipped", flush=True)
