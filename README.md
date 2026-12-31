# Government Scheme Eligibility Assistant with Voice and Chat Support

**Batch-16 Final Year Project | Department of CSE, Aditya College of Engineering & Technology (A), AY 2026–27**  
**Project Guide:** A. Hanumanth Rao, Assistant Professor, M.Tech, (Ph.D.)

Government Scheme Eligibility Assistant is a multilingual (**English, Telugu, Hindi**) voice-and-chat web platform that helps citizens check welfare scheme eligibility reliably against official **Central Government** and **Andhra Pradesh** rules (core scope from the final approved Abstract), extended purely through data to **Telangana** state schemes — proving new states can be added without changing application code.

## Architectural Guarantee: Hybrid AI + Deterministic Verified Rules

In full alignment with the final approved project Abstract:
- **AI / NLU Layer (Extraction Only):** Amazon Bedrock Converse (tool schema) or the local schema-driven multilingual parser ([multilingualParser.ts](apps/server/src/nlu/multilingualParser.ts)) extracts structured citizen details (age, occupation, income, land, social category, state, etc.), normalizes regional expressions (lakhs, thousands, acres, cents, hectares, compound Telugu/Hindi numbers and fractions), and drives a read-back confirmation loop (for example: *"You said you have 2 acres of land, correct?"*). AI **never** decides eligibility.
- **Deterministic Rule Engine ([ruleEvaluator.ts](apps/server/src/engine/ruleEvaluator.ts)):** Evaluates citizen attributes strictly against declarative official scheme ASTs in `data/schemes/` (`central-schemes.json`, `ap-schemes.json`, `telangana-schemes.json`). Zero scheme logic is hardcoded.
- **Fail-Closed Rule Verification Gate:** Every scheme carries `verificationStatus` (`verified` | `unverified` | `needs_review`), `officialSourceUrl`, `lastChecked`, `verifiedBy`, and `verifiedAt`. Schemes without `verified` status are automatically blocked (`blocked_unverified`) with a clear localized warning. Newly created schemes default to `unverified` until an administrator verifies them.
- **Three-State Citizen Decision Output** (for verified rules):
  1. **Eligible:** Shows qualifying schemes, required documents, step-by-step instructions, office/portal to visit, helpline, and official rule verification date.
  2. **Not Eligible:** Explains the exact failed rule **and what would make the citizen eligible** (remediation).
  3. **Need More Information:** Asks one targeted follow-up question at a time.
- **Privacy First:** No mandatory login or Aadhaar upload. Local Whisper ONNX and AWS Transcribe Streaming run in memory; temporary AWS Transcribe Batch uploads are deleted in a `finally` block right after transcription, and the S3 bucket enforces a 1-day expiry on `audio/`.

## Verified Scheme Catalog (29 Schemes, 31 Schema Fields)
- **Central Government:** 11 schemes (`data/schemes/central-schemes.json`)
- **Andhra Pradesh (Core Scope):** 9 schemes (`data/schemes/ap-schemes.json`)
- **Telangana (Data-Driven Extension):** 9 schemes (`data/schemes/telangana-schemes.json`)
- Each scheme JSON stores its official `.gov.in` / `.nic.in` source URL, `lastChecked` date, and verification metadata.

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS, Framer Motion, Lucide Icons, Recharts (EN / TE / HI UI, Larger Text accessibility toggle, printable eligibility report, live 16 kHz PCM WAV voice recorder + waveform visualizer, rule verification badges, and passcode-unlocked Admin governance panel).
- **Backend:** Node.js 22+ (tested on Node 22.17), TypeScript, Fastify 5, Zod strict validation, `@fastify/aws-lambda` serverless adapter, security headers, and timing-safe admin passcode verification.
- **AWS Cloud Services (`@aws-sdk/*` v3):** DynamoDB (`gsa-schemes`, `gsa-sessions`, `gsa-analytics`), S3 (rule datasets & temporary audio with 24h lifecycle), Bedrock Converse, Transcribe Streaming/Batch, Polly (`Kajal` neural for `en-IN`/`hi-IN`), Translate (`TranslateService` API endpoint), and CloudWatch metrics.
- **Local Development Parity (Zero-Dependency Capable):** Works with DynamoDB Local + S3rver when installed **or** automatically falls back to a persistent local JSON store (`.local-data/store.json`) with zero Java setup required. Voice uses Web Speech API → Amazon Transcribe (if enabled) → Whisper ONNX (`@huggingface/transformers` server worker or browser WASM worker). TTS uses Amazon Polly (if enabled) → `msedge-tts` neural voices (`te-IN-ShrutiNeural` for Telugu) → browser `speechSynthesis`.

## Quick Start (Local Development)

```powershell
# 1. Configure environment (defaults to AWS_MODE=local)
Copy-Item .env.example .env

# 2. Install workspace dependencies
npm install

# 3. Start API (http://localhost:4000) + React UI (http://localhost:5173)
# Uses DynamoDB Local + S3rver if present, otherwise .local-data/store.json
npm run dev
```

Admin rule authoring/verification uses `ADMIN_PASSCODE` from `.env` (default `batch16-admin-verify` for local dev only — always override in production; never hardcoded in client code).

## Verification, Testing & Evaluation

```powershell
npm run typecheck          # Type-check all workspaces
npm run build              # Production build (shared + server + client)
npm run test:unit          # Unit tests (rule engine, verification gate, security, NLU, AWS mocks)
npm run eval               # Golden NLU P/R/F1 + rule agreement % + Zod catalog audit
npm run test:integration   # Full Fastify API + DynamoDB Local + S3rver (requires Java + DynamoDBLocal.jar)
npm run test:e2e           # Playwright Chrome E2E verification
```

## Production Deployment
- **Render (Single Service Preview):** Uses [render.yaml](render.yaml) with `SERVE_CLIENT=true` and auto-generated `ADMIN_PASSCODE`.
- **Docker:** Build using [Dockerfile](Dockerfile) (`node:22-slim`).
- **AWS Serverless (SAM + Lambda):** Run `npm run build:lambda` to assemble `.lambda-bundle/` (`dist/`, `data/`, and production `node_modules/`), then deploy [infra/aws-sam/template.yaml](infra/aws-sam/template.yaml) with `sam deploy`.
