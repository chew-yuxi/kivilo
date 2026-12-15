# Kivilo Google Colab Ultra Lab

Offline QA, architecture-drift evaluation, and unit-cost benchmarking for Kivilo virtual staging (`src/lib/marketing-media.ts`), built to run on Google AI Ultra Colab GPU runtimes (2,000 CCUs/mo + 24h background execution + 20 to 30 TB Google Drive).

## Files
- `kivilo_staging_eval_and_cost_lab.ipynb`: Self-contained Colab notebook (zero repo clone required inside Colab).

## 3-Minute Setup in Google Colab
1. Open [Google Colab](https://colab.research.google.com/) signed into your Google AI Ultra account and upload `scripts/colab/kivilo_staging_eval_and_cost_lab.ipynb`.
2. Go to **Runtime > Change runtime type > GPU** (L4, A100, or RTX Pro recommended; T4 works for Tracks A to C).
3. Open **Secrets** (key icon in the left sidebar) and add:
   - `GEMINI_API_KEY` (required for Tracks A, B, C and the Gemini architecture verifier; draws from your claimed Ultra AI Studio credits).
   - `HF_TOKEN` (optional, only if you enable Track D open-weight gated models like `FLUX.1-Kontext-dev`).
4. Drop 3 to 10 SG/MY room photos into Google Drive at `MyDrive/kivilo-colab/inputs/` (for an instant starter pack, copy `public/marketing-demo/*-before.jpg` from this repo).
5. Click **Runtime > Run all**.

## Optional `MyDrive/kivilo-colab/inputs/manifest.json`
Override room labels, styles, and pin-adjust test cases per image:

```json
{
  "living-before.jpg": {
    "room_label": "Living room",
    "styles": ["MODERN_CONDO", "JAPANDI"],
    "adjust_cases": [
      {
        "note": "Restore the original window grille color from the real unit.",
        "focus_point": [0.72, 0.35]
      }
    ]
  }
}
```

## Outputs (Saved to Google Drive)
Every run writes a timestamped folder under `MyDrive/kivilo-colab/runs/<YYYYMMDD-HHMMSS>/`:
- `track_a_results.csv`: Pass/fail, retry rate, window counts, `arch_score`, Depth Anything V2 `depth_corr` & `upper_depth_mae`, `edge_f1`, `upper_ssim`, `upper_lpips`, latency, and estimated API cost.
- `track_b_pin_adjust.csv`: `Adjust this look` pin precision (`locality_ratio`) and automated `#DB2777` magenta ring leak detection.
- `track_c_prompt_ab.csv`: Baseline vs candidate prompt deltas when `RUN_PROMPT_AB = True`.
- `track_d_open_weight.csv`: Self-hosted GPU latency, quality, and `$/1,000 stagings` comparison when `RUN_OPEN_WEIGHT_BENCHMARK = True`.
- `kivilo_staging_proof_board.png`: 4-column visual contact sheet (`Original | Staged | Depth Diff | Edge Overlay`).
