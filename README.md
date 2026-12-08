# MarketMind AI
MarketMind AI turns market research into smarter strategies, campaigns, and growth decisions—all locally, securely, and with your approval.

**A local-first, evidence-led marketing intelligence platform for turning market research into strategies, audiences, campaign drafts, budgets, and measurable performance insights.**

MarketMind AI combines a Next.js workspace, a FastAPI backend, PostgreSQL, LangGraph-style agents, and Ollama to keep AI inference local while preserving a clear human approval trail.

---

## Highlights

- **Evidence-led market research** - Discover market, competitor, and trend insights from public sources and founder notes.
- **AI growth strategy** - Generate positioning, recommended channels, key messages, assumptions, risks, and budget guidance.
- **Audience segmentation** - Create audience segments grounded in the business profile and saved research.
- **Campaign Studio** - Generate editable campaign concepts, headlines, copy, calls to action, and creative briefs.
- **Approval Center** - Review strategies and campaign drafts before they become approved actions.
- **Performance analytics** - Import CSV campaign metrics or connect advertising accounts to track spend, revenue, CTR, CPC, conversions, and ROAS.
- **Human-in-the-loop controls** - Publishing, spending, and external campaign changes require explicit confirmation.
- **Local AI** - Run inference through Ollama instead of paid external LLM APIs.
- **Auditable workflow** - Persist findings, approvals, agent runs, and audit activity in PostgreSQL.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS, Recharts |
| Backend | FastAPI, Pydantic, SQLAlchemy 2, Python 3.12 |
| Database | PostgreSQL 16 |
| AI runtime | Ollama |
| Agent orchestration | LangGraph |
| Ad integrations | Meta, LinkedIn, and Google Ads configuration |
| Deployment | Docker Compose |

## Application Modules

| Module | Purpose |
| --- | --- |
| Dashboard | View businesses, findings, plans, approvals, ad connections, and performance at a glance |
| Market Intelligence | Run cited market, competitor, and trend research |
| Audience | Generate audience segments from evidence and business context |
| Growth Strategy | Build a positioning-led strategy with channels, messages, risks, and assumptions |
| Campaign Studio | Create campaign drafts for review |
| Approval Center | Approve or reject AI-generated recommendations |
| Budget | Plan allocations using saved evidence and deterministic budget rules |
| Analytics | Import metrics and visualize campaign performance |
| Integrations | Connect, sync, and manage advertising accounts |
| AI Guide | Ask questions about using the local workspace |

## Architecture

```mermaid
flowchart LR
    User[User] --> Frontend[Next.js on :3000]
    Frontend -->|REST JSON| Backend[FastAPI on :8000]
    Backend --> Database[(PostgreSQL)]
    Backend -->|Local HTTP| Ollama[Ollama on :11434]
    Backend --> LangGraph[Agents and Deterministic Engine]
```

The backend separates AI-generated recommendations from deterministic calculations. Campaign metrics and financial formulas such as CTR, CPC, CAC, and ROAS are calculated in Python rather than delegated to the language model.

For detailed design notes, see:

- [Architecture](docs/architecture.md)
- [Responsible AI](docs/responsible-ai.md)
- [AI Disclosure](docs/ai-disclosure.md)
- [Time-Saved Report](docs/time-saved-report.md)

## Quick Start with Docker

### Prerequisites

- Docker Desktop or Docker Engine with Compose
- Ollama installed on the host
- At least 8 GB of available VRAM recommended for larger local models

### 1. Install and start Ollama

Install Ollama, then pull the default models:

```powershell
ollama pull llama3.2:1b
```

For stronger local reasoning on capable hardware:

```powershell
ollama pull qwen2.5:7b-instruct
ollama pull qwen2.5:3b-instruct
```

Ollama must listen on `http://localhost:11434`.

### 2. Configure the environment

Copy the example environment file:

```powershell
Copy-Item .env.example .env
```

Set at least these values in `.env`:

```dotenv
SECRET_KEY=<a-long-random-secret>
POSTGRES_PASSWORD=<a-strong-password>
OLLAMA_BASE_URL=http://host.docker.internal:11434
OLLAMA_MAIN_MODEL=llama3.2:1b
OLLAMA_FAST_MODEL=llama3.2:1b
```

Never commit `.env` or real provider credentials.

### 3. Start the application

```powershell
docker compose up --build
```

Open:

- Frontend: <http://localhost:3000>
- Backend: <http://localhost:8000>
- Interactive API documentation: <http://localhost:8000/docs>
- Health endpoint: <http://localhost:8000/health>

### 4. Stop the application

```powershell
docker compose down
```

To remove the PostgreSQL and encrypted token volumes as well:

```powershell
docker compose down -v
```

## Local Development Without Docker

### Backend

From the project root:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
alembic upgrade head
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

The backend defaults to a SQLite database for local development in `backend/.env.example`. Change `DATABASE_URL` only when using a specific database.

### Frontend

In another terminal:

```powershell
cd frontend
npm install
npm run dev
```

The frontend uses `NEXT_PUBLIC_API_BASE_URL`, defaulting to `http://localhost:8000`.

## Environment Variables

### Core

| Variable | Purpose | Default |
| --- | --- | --- |
| `APP_NAME` | Application name | `MARKETMIND AI` |
| `APP_ENV` | Runtime environment | `development` |
| `APP_DEBUG` | Debug mode | `false` |
| `SECRET_KEY` | Application secret | Replace before use |
| `DATABASE_URL` | SQLAlchemy database URL | SQLite in backend template |
| `CORS_ORIGINS` | Allowed frontend origins | Localhost ports 3000 |

### AI and Research

| Variable | Purpose |
| --- | --- |
| `OLLAMA_BASE_URL` | Ollama server URL |
| `OLLAMA_MAIN_MODEL` | Primary generation model |
| `OLLAMA_FAST_MODEL` | Smaller helper model |
| `OLLAMA_TIMEOUT_SECONDS` | Ollama request timeout |
| `LANGSEARCH_API_KEY` | LangSearch API credential for source discovery |
| `RESEARCH_FETCH_TIMEOUT_SECONDS` | Public source fetch timeout |
| `MAX_CSV_UPLOAD_BYTES` | Maximum campaign CSV size |

### Advertising Integrations

| Variable | Purpose |
| --- | --- |
| `FRONTEND_BASE_URL` | Frontend origin for OAuth redirects |
| `OAUTH_CALLBACK_BASE_URL` | Backend origin for OAuth callbacks |
| `META_APP_ID` / `META_APP_SECRET` | Meta app credentials |
| `LINKEDIN_CLIENT_ID` / `LINKEDIN_CLIENT_SECRET` | LinkedIn app credentials |
| `LINKEDIN_REDIRECT_URI` | HTTPS callback URL required by LinkedIn |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth credentials |
| `GOOGLE_ADS_DEVELOPER_TOKEN` | Google Ads developer token |

OAuth providers require callback URLs to be registered in their developer consoles. LinkedIn callbacks require HTTPS.

## Testing

Run the backend test suite:

```powershell
cd backend
pytest
```

Run the frontend build:

```powershell
cd frontend
npm run build
```

Optional frontend lint:

```powershell
npm run lint
```

## Security and Responsible AI

- Public URLs are checked for SSRF risks before fetching.
- Private, loopback, reserved, metadata, `.local`, and `.internal` destinations are rejected.
- External evidence is wrapped and isolated from instructions.
- SQLAlchemy parameterized queries and Pydantic validation protect application boundaries.
- PostgreSQL and local AI traffic remain private through Docker networking.
- Financial calculations and analytics are kept out of model prompts.
- Campaign drafts remain drafts until reviewed.
- Live ad publishing or changes require confirmation.
- Sensitive personal targeting and unauthorized data collection are outside the MVP scope.

See [Responsible AI & Security Controls](docs/responsible-ai.md) for more detail.

## Database

Docker Compose runs migrations automatically before starting the backend. The application models include businesses, products, market research, audience segments, strategies, budgets, campaigns, campaign metrics, approvals, agent runs, users, and audit logs.

## Project Structure

```text
marketmind-ai/
├── backend/
│   ├── app/
│   │   ├── api/routes/     # REST API route modules
│   │   ├── core/           # Settings and shared configuration
│   │   ├── db/             # Database setup
│   │   ├── models/         # SQLAlchemy entities
│   │   ├── security/       # URL safety and prompt guards
│   │   └── services/       # Agents, research, planning, and integrations
│   ├── migrations/         # Alembic migrations
│   └── tests/              # Backend pytest suite
├── frontend/
│   └── src/
│       ├── app/            # Next.js pages
│       ├── components/     # Shared UI
│       └── lib/            # API client and types
├── docs/                   # Architecture and governance documentation
├── docker-compose.yml      # Complete application stack
└── .env.example            # Environment template
```

## Current Limitations

- Ollama availability and performance depend on the host machine.
- Source discovery and ad-provider support depend on configured credentials.
- Some ad-provider integrations may require approved developer access.
- AI results can be incomplete or incorrect and should be reviewed by a human.
- Market and campaign recommendations are decision-support tools, not guarantees of performance.

## Contributing

1. Create a focused branch.
2. Keep API changes, database migrations, and UI changes coherent.
3. Add or update tests for changed behavior.
4. Run the relevant backend tests and frontend build before submitting.
5. Never commit credentials, API keys, local databases, or personal data.

## License

Add your preferred license before distribution. Until a license is added, all rights remain with the project author.
