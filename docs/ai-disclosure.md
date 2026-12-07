# AI Disclosure — MARKETMIND AI

## Local Inference & Models

- **Runtime**: Ollama (local inference, zero paid external LLM API calls)
- **Hardware Check**: Verified local GPU is `NVIDIA GeForce RTX 4060 Laptop GPU` with `8188 MiB` (~8 GB) VRAM.
- **Recommended Primary Model**: 4-bit quantized 7B–9B instruct model (e.g., `qwen2.5:7b-instruct` or `gemma2:9b`) so weights and context fit comfortably within 8 GB VRAM without relying on 14B models.
- **Optional Small Helper Model**: `qwen2.5:3b-instruct` for lightweight formatting/classification.

## Scope & Limitations

- AI agents synthesize evidence and draft assets; deterministic Python functions handle all financial math and CSV analytics.
- In the current foundation milestone, the database schema, health probes, and business onboarding are active; LangGraph agent workflows are scheduled for Milestones 2–4.
