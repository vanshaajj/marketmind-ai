# MARKETMIND AI — Architecture Overview

## System Layers

```mermaid
flowchart LR
  Founder["Founder (Browser)"] --> FE["Next.js Frontend (localhost:3000)"]
  FE -->|"REST JSON"| API["FastAPI Backend (localhost:8000)"]
  API --> DB[("PostgreSQL 16 (Internal Network)")]
  API -->|"Local HTTP"| Ollama["Ollama Local AI (host:11434)"]
  API -->|"LangGraph + Python"| Agents["Multi-Agent & Deterministic Engine"]
```

## Core Design Principles

1. **Local-First & Zero Paid APIs**: All inference runs through a local Ollama instance.
2. **Deterministic Math Separation**: Financial formulas (`Clicks`, `Conversions`, `CTR`, `CPC`, `CAC`, `ROAS`) run in Python, never inside LLM prompts.
3. **Human-in-the-Loop Checkpoints**: Strategies, budgets, and campaign drafts require explicit approval recorded in `approvals` and `audit_logs`.
4. **Database Schema (12 Tables)**:
   `users`, `businesses`, `products`, `market_research`, `audience_segments`, `marketing_strategies`, `budgets`, `campaigns`, `campaign_metrics`, `approvals`, `agent_runs`, `audit_logs`.
