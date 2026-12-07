# Responsible AI & Security Controls

## Implemented Foundation Controls

- **Input Validation**: All API payloads validated via strict Pydantic v2 schemas.
- **Parameterized Database Access**: SQLAlchemy 2 ORM and parameterized queries prevent SQL injection.
- **SSRF Protection (`backend/app/security/url_safety.py`)**: Rejects non-HTTP(S) schemes, `localhost`, `.local`/`.internal`, cloud metadata IPs (`169.254.169.254`), and private/loopback/reserved IP ranges.
- **Prompt-Injection Defense (`backend/app/security/prompt_guard.py`)**: Sanitizes control characters and wraps external web excerpts in `<UNTRUSTED_WEB_EVIDENCE>` data delimiters.
- **Network Isolation**: PostgreSQL is attached only to the private Docker bridge network (`marketmind_net`), and Ollama is never exposed publicly.
- **Auditability**: Business creation writes an immutable entry to `audit_logs`.

## Ethical Guardrails

- No targeting of people using sensitive personal attributes.
- No unauthorized personal data collection.
- Clear separation between observed evidence, inferred claims, estimated projections, and actual CSV metrics.
- No automatic ad publishing or external spending in the MVP.
