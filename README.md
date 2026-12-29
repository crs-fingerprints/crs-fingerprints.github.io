# CRS Fingerprints

**Tell from the weights alone whether two open-weight language models share ancestry.**

Companion website for the EACL 2027 paper
**[Training Leaves Traces: Centered Residual Signatures for Language Model Lineage Verification](https://arxiv.org/abs/2608.14929)**
by Aman Singh Thakur and Rayan Khoury.

**→ Explore it at [crs-fingerprints.github.io](https://crs-fingerprints.github.io/)** · Paper: [arXiv:2608.14929](https://arxiv.org/abs/2608.14929)

---

## Why lineage verification matters

Open-weight models are fine-tuned, merged, pruned, distilled, quantized and re-released every day, and a model card is
only as trustworthy as whoever wrote it. When someone publishes a checkpoint, can you check where it came from without
taking their word for it? The existing tools each fail somewhere:

| Method | Key limitation |
|---|---|
| Cryptographic hash | Breaks after any weight change |
| Metadata / logs | Requires an honest distributor |
| Watermarking | Must be inserted before release |
| Behavioral tests (CKA, etc.) | Need data and forward passes |
| Raw weight similarity | Breaks under reparameterization (reordered or rescaled hidden units) |
| Re-Basin alignment | O(d³) alignment per pair |
| **CRS (ours)** | **Needs similar residual architectures** |

## What is a Centered Residual Signature?

**Training leaves a trace in every residual block.** Multiply a block's two MLP weight matrices,
**M = W<sub>out</sub> W<sub>in</sub>**. At initialization this product is random. During training it develops a strong
identity component, measured by its *trace concentration*, |tr M| / ‖M‖<sub>F</sub>. It appears only when the block has a skip
connection (a network without one stays random), and it shows up in every language-model family the paper tests.

**The cause is gradient coupling, not dynamical isometry.** The two matrices of a residual branch are the two ends of
one correction, so their updates are coupled through the same branch, and small coordinated corrections pile up along
the identity. Individual gradients are not diagonal (their diagonality stays near 0.15) while the weight score climbs
to about 4. Shuffling gradients across blocks cuts the fingerprint by 68%. Injecting synthetic identity-aligned updates
builds it with no backpropagation at all.

**But the shared part says nothing about lineage.** Every trained model has the identity component, so as a lineage
score trace concentration alone reaches only AUROC 0.417. A **Centered Residual Signature (CRS)** removes it and keeps
what is specific to one checkpoint:

1. **Center:** R = M − (tr M / d)·I for every block, then normalize to unit length.
2. **Compare block by block:** take the cosine between the two models' signatures. Blocks are matched on the diagonal
   when the depths are equal, and with a rectangular Hungarian matching otherwise (for example after depth up-scaling or
   layer pruning).
3. **Handle different widths:** when the residual widths differ (for example after width pruning), a coordinate-matching
   partial permutation fitted on shared-token embeddings maps the wider model into the narrower one's frame first
   (App. F of the paper).
4. **Calibrate:** call a pair *related* only if its score beats every independently trained model scored the same way
   against the same reference. That maximum is the **null threshold τ**.

**What makes it robust.** Reordering or reciprocally rescaling hidden units cancels inside every branch product, so the
signature is unchanged by that kind of laundering. CRS needs only the weights: no data, no forward passes, no
watermark planted in advance. The score is **symmetric**: it says that two models share weight ancestry, not which one
came first.

## Results from the paper

- **Robust where raw similarity collapses.** Several weight-space methods reach AUROC 1.00 on clean benchmarks. When
  checkpoints are laundered by permuting and rescaling hidden units, the raw baselines collapse. Only CRS and
  Re-Basin+scale stay at 1.00, and **CRS runs 76× faster** than Re-Basin+scale on GPT-2.
- **Real descendants are far above the null.** CodeLlama-7B, the weakest LLaMA-2-7B descendant in the paper, scores
  **0.337**. Independently trained models of the same shape score under 6×10⁻⁵.
- **Architecture-changing reuse is still caught.** SOLAR-10.7B vs Mistral-7B scores **0.847** after depth up-scaling.
  Llama-3.1-8B vs Minitron-4B-Width scores **0.674**, and vs Minitron-4B-Depth **0.840**.
- **Laundering does not hide lineage.** On public LLaMA-2, Llama-3.1, Mistral and Qwen2.5 derivatives, permuting and
  rescaling hidden units changes the score by less than 10⁻⁷, while plain weight cosine loses over 93% of its signal.
  Permuting the residual stream itself lowers AUROC to 0.39 on GPT-2; one extra matching step restores it to 1.00
  (App. B.3).
- **Distillation gets no credit for imitation.** Students trained from fresh weights reach 79% top-1 agreement with
  their teacher, yet score about 0.002, inside the range of independent models.
- **Known limits.** A gradient-based attack on small MLPs can push a descendant into the null range, at a 1.5% utility
  cost (12% to go below every null). Rotate-and-slice compression, which changes the residual basis block by block, is
  still open. CRS compares models with similar residual architectures only.

## What this website does

The site applies CRS to **125 public checkpoints from 17 model families** and shows **all 4,900 same-architecture pairs**.
Every score comes from the weights; nothing is computed in your browser.

### Compare two models
Pick a family and a model on each side. You get:
- **The CRS score and verdict:** related, shared initialization, inconclusive or not related.
- **The threshold:** the null threshold τ the score was compared against, and where the score comes from.
- **The fingerprints:** a picture of each model's fingerprint, and of what the two share.

Pairs from different architecture classes (LLaMA-style vs GPT-NeoX/Pythia) are shown as *not comparable*, because CRS
does not compare them. Pairs can be linked directly, for example
[Mistral-7B vs SOLAR-10.7B](https://crs-fingerprints.github.io/#compare?a=mistral-7b&b=solar-10.7b).

### Centered Residual Signature Model Lineage Trees
A grid of twelve small trees, one per family, with the family's base model in the centre. Relatives sit at their true
distance (inner disc = score 1, dashed ring = score 0) and are joined by their strongest links, so fine-tuning chains
show. Every family with no relative of the base is one grey packet on the ring, sized by how many models it has. Click a
tree to open that model in the SpiderWeb.

### Centered Residual Signature Model Lineage SpiderWeb
- **An interactive web for any model:** that model sits in the centre, and every model of the same architecture hangs on
  its own thread at a distance of **1 − CRS score**. Relatives sit close to the hub and strangers on the outer strand.
  Each family sits in its own shaded sector. Reading clockwise from 12 o'clock, the centre's own family comes first, then
  the families most related to it, with the closest model first inside each family. Threads between surrounding models
  show their strongest links. Click any model to put it in the centre.
- **Trace concentration:** each model's trace concentration per block, the identity component that CRS removes.
- **The full table:** every score for the centre model.

### Where the scores come from
- **From the paper:** scores the paper measured are shown as reported.
- **Computed for this site:** every other pair of compatible models, scored with the paper's method (the same
  centering, block matching, width map and null calibration), and marked as such. This covers the 70 checkpoints added
  after the paper: six new families (OLMo-3, IBM Granite, Falcon3, DeepSeek 7B, SmolLM, MiniCPM5), Qwen3, and 25 public
  fine-tunes of Llama-3.1-8B, Llama-2-7B, Qwen2.5-1.5B and DeepSeek-Math-7B (Tulu, Hermes-3, NuminaMath and others).
- **Coordinate-matched:** for a few equal-width pairs, the coordinate-matching step was also applied, to catch residual
  coordinates that were reordered (App. B.3). These are marked separately.
- **Site verdict rules:**
  - **Related:** score > τ and score ≥ 0.05.
  - **Width-mapped pairs below 0.05:** not related.
  - **Equal-width pairs above τ but below 0.05:** inconclusive only if the score is at least 5 × τ.

### Some pairs worth opening
| Pair | CRS | What it shows |
|---|---|---|
| [Llama-2-7B vs Llama-2-7B-Chat](https://crs-fingerprints.github.io/#compare?a=llama2-7b&b=llama2-7b-chat) | 0.995 | SFT + RLHF leaves the signature almost intact |
| [Llama-2-7B vs CodeLlama-7B](https://crs-fingerprints.github.io/#compare?a=llama2-7b&b=codellama-7b) | 0.337 | Survives long continued pretraining on code |
| [Mistral-7B vs SOLAR-10.7B](https://crs-fingerprints.github.io/#compare?a=mistral-7b&b=solar-10.7b) | 0.847 | Depth up-scaling |
| [Falcon3-7B vs Falcon3-10B](https://crs-fingerprints.github.io/#compare?a=falcon3-7b&b=falcon3-10b) | 0.847 | Depth up-scaling, as its model card states |
| [DeepSeek-LLM-7B vs DeepSeek-Coder-7B-v1.5](https://crs-fingerprints.github.io/#compare?a=deepseek-llm-7b&b=deepseek-coder-7b-v1.5) | 0.245 | Continued pretraining on 2T tokens, as its model card states |
| [DeepSeek-Coder-7B-v1.5 vs DeepSeek-Math-7B](https://crs-fingerprints.github.io/#compare?a=deepseek-coder-7b-v1.5&b=deepseek-math-7b) | 0.575 | Math model initialized from the coder (DeepSeekMath paper) |
| [OLMo-3-7B vs OLMo-3-7B-Instruct](https://crs-fingerprints.github.io/#compare?a=olmo3-7b&b=olmo3-7b-instruct) | 0.926 | Base → SFT → DPO → Instruct, each declared on Hugging Face |
| [Llama-3.1-8B vs Tulu-3-8B](https://crs-fingerprints.github.io/#compare?a=llama31-8b&b=tulu3-8b) | 0.998 | A full SFT → DPO → RL post-training recipe |
| [Qwen2.5-1.5B-Instruct vs TinySwallow-1.5B](https://crs-fingerprints.github.io/#compare?a=qwen2.5-1.5b-instruct&b=tinyswallow-1.5b) | 0.925 | Trained by knowledge distillation (TAID); Qwen2.5-1.5B-Instruct is its declared base |
| [Qwen2.5-1.5B vs Qwen2.5-Math-1.5B](https://crs-fingerprints.github.io/#compare?a=qwen2.5-1.5b&b=qwen2.5-math-1.5b) | 0.183 | Heavy math pretraining wears the signature down, far above the null |
| [Qwen2.5-Math-1.5B vs DeepSeek-R1-Distill-Qwen-1.5B](https://crs-fingerprints.github.io/#compare?a=qwen2.5-math-1.5b&b=r1-distill-qwen-1.5b) | 0.959 | R1 distillation on top of Qwen2.5-Math |
| [Llama-2-7B vs OpenLLaMA-7B](https://crs-fingerprints.github.io/#compare?a=llama2-7b&b=openllama-7b) | 0.0001 | Same architecture and shape, trained independently: not related |

Explore the trees at [crs-fingerprints.github.io/#trees](https://crs-fingerprints.github.io/#trees) and the SpiderWeb at [crs-fingerprints.github.io/#atlas](https://crs-fingerprints.github.io/#atlas).

### Models on the site
| Family | Checkpoints | Family | Checkpoints |
|---|---|---|---|
| LLaMA-2 (incl. 13B, CodeLlama, Vicuna, Tulu-2, Orca-2) | 10 | OLMo-3 | 7 |
| Llama-3.1 (incl. Minitron, R1-Distill, Tulu-3, Hermes-3) | 13 | IBM Granite (3.x, 4.x) | 7 |
| Mistral (incl. SOLAR) | 3 | Falcon3 | 6 |
| Qwen (1.5, 2.5, 3, incl. Coder, Math, TinySwallow) | 18 | DeepSeek 7B (LLM, Coder, Math, NuminaMath, DART-Math) | 10 |
| OpenLLaMA | 2 | SmolLM (1, 2, 3) | 8 |
| Baichuan | 2 | MiniCPM5 | 5 |
| LLM360 Amber, InternLM, Yi, TinyLlama | 1 each | Pythia-160M (incl. re-seeds, RLHF and chess fine-tunes) | 30 |

Every checkpoint is pinned to a fixed Hugging Face revision.

### The data
Everything the site shows is in [`data/catalog.json`](data/catalog.json), with one file per model in
[`data/models/`](data/models/). For each model it holds the repo and revision, the Hugging Face-declared base, the shape
(blocks, width), trace concentration per block and a 40-coordinate fingerprint sample. For each pair it holds the score,
the null threshold, the number of null comparisons, the map and matching used, the verdict and the source.
[`llms.txt`](llms.txt) describes the data for language-model agents.

The fingerprint pictures are a CountSketch (k = 4096, public seed 0) of each block's centered signature, showing the
first 40 coordinates. They are for looking at; the scores are always computed on the full signatures.

## How to read a verdict

- **Related:** the two checkpoints share weight ancestry: one descends from the other, or both from a common parent.
- **Shared initialization:** trained separately from the same initial weights, as with Pythia's sibling runs. This
  counts as related.
- **Not related:** within the range of independently trained models.
- **Inconclusive:** far above the independent models but weaker than any relative the paper confirmed. Treat it as
  unknown.
- **Not comparable:** different residual architecture classes. CRS gives no score.

A score says nothing about direction (which model came first), licensing, or intent.

## Cite

If you use CRS or this website, please cite:

```bibtex
@inproceedings{thakur2027traces,
  title         = {Training Leaves Traces: Centered Residual Signatures for Language Model Lineage Verification},
  author        = {Thakur, Aman Singh and Khoury, Rayan},
  booktitle     = {Proceedings of EACL 2027},
  year          = {2027},
  eprint        = {2608.14929},
  archivePrefix = {arXiv},
  url           = {https://arxiv.org/abs/2608.14929}
}
```

## Coming next

- **More models:** fingerprints for more of the open-weight models people build on.
- **Open-source code:** a tool that fingerprints a checkpoint on your own machine and compares it with others.
- **Stress tests:** new ways of disguising a model's weights, such as rotating or slicing the residual stream.
- **Cross-family lineage:** models with different architectures, which CRS cannot compare today.
- **Closed models:** ways to check lineage when the weights are not public.

## Contact

Aman Singh Thakur · [singh96aman@gmail.com](mailto:singh96aman@gmail.com)
Rayan Khoury · [rkhoury@alum.mit.edu](mailto:rkhoury@alum.mit.edu)

If one of the directions above is close to your work, we would like to hear from you.
