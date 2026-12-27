# SevaSetu — Government Scheme Eligibility Assistant with Voice and Chat Support

**Batch 16 Final Year Project | Department of CSE, Aditya College of Engineering & Technology (A)**

SevaSetu is a production-ready, multilingual (English, Telugu, Hindi) voice-and-chat platform that checks citizen eligibility against official Central Government, Andhra Pradesh State, and Telangana State welfare schemes.

## Architectural Guarantee: Hybrid AI + Deterministic Official Rules

A core design principle of this system is strict separation of concerns:
- **AI / NLU Layer (Amazon Bedrock Converse / Multilingual Schema NLU)** is used strictly for understanding natural speech and text in English, Telugu, and Hindi, normalizing regional numeric expressions (lakhs, thousands, acres, cents, hectares), and maintaining a confirmation loop for critical numbers (for example: *"You said you have 2 acres of land, correct?"*).
- **Deterministic Rule Engine (`apps/server/src/engine/ruleEvaluator.ts`)** evaluates citizen attributes strictly against verified official scheme rules stored as composable JSON ASTs (`data/schemes/central-schemes.json`, `data/schemes/ap-schemes.json`, and `data/schemes/telangana-schemes.json`). Zero eligibility decisions are guessed by an LLM, and zero scheme logic is hardcoded in application code.
- **Three-State Decision Output**:
  1. **Eligible**: Lists qualifying schemes, mandatory documents, step-by-step instructions, exact office/portal to visit, and official rule verification date.
  2. **Not Eligible**: Explains the exact rule that failed alongside concrete guidance on what would make the citizen eligible.
  3. **Need More Information**: Asks one targeted follow-up question at a time to resolve candidate schemes.

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide Icons, Recharts (English / Telugu / Hindi UI, 16kHz PCM WAV voice recorder + live waveform visualizer + neural voice playback).
- **Backend**: Node.js 24, TypeScript, Fastify (with `@fastify/aws-lambda` adapter for serverless deployment).
- **AWS Cloud Services (`@aws-sdk/*` v3)**:
  - **Amazon DynamoDB**: Stores scheme rule catalogs (`gsa-schemes`), conversation sessions (`gsa-sessions`), and atomic analytics counters (`gsa-analytics`).
  - **Amazon S3**: Stores versioned scheme JSON datasets, field schemas, and synthesized/uploaded voice clips with presigned URLs.
  - **Amazon Bedrock** (`BedrockRuntimeClient` Converse API): Schema-driven multilingual slot extraction via dynamic tool schemas.
  - **Amazon Transcribe Streaming / Batch**: Speech-to-text for Indian English (`en-IN`), Telugu (`te-IN`), and Hindi (`hi-IN`).
  - **Amazon Polly** (`en-IN` / `hi-IN` neural voices) paired with neural Telugu voice synthesis (`te-IN-ShrutiNeural`) for spoken responses.
  - **Amazon Translate** & **Amazon CloudWatch**: Multilingual text translation and operational telemetry.
- **Local Development Parity**: Runs completely locally with **AWS DynamoDB Local** (`.local-tools/dynamodb-local/DynamoDBLocal.jar`), **S3 Local (`S3rver`)**, local multilingual schema NLU, local Whisper ONNX (`@huggingface/transformers`), and neural TTS.

## Quick Start (Local Development)

1. Copy `.env.example` to `.env` (defaults to `AWS_MODE=local`):
   ```powershell
   Copy-Item .env.example .env
   ```

2. Install dependencies (if not already installed):
   ```powershell
   npm install
   ```

3. Start the complete local stack (DynamoDB Local + S3 Local + Fastify API + React UI):
   ```powershell
   npm run dev
   ```
   - Frontend UI: `http://localhost:5173`
   - Backend API: `http://localhost:4000`
   - DynamoDB Local: `http://127.0.0.1:8000`
   - S3 Local: `http://127.0.0.1:4569`

## Verification & Testing

Run unit, integration (against live DynamoDB Local & S3 Local), and Playwright E2E browser tests:

```powershell
# Typecheck and production build across all workspaces
npm run typecheck
npm run build

# Unit tests (Rule Engine, Multilingual NLU EN/TE/HI, AWS SDK Mock Adapters)
npm run test:unit

# Integration tests (Full Fastify API + DynamoDB Local + S3rver)
npm run test:integration

# End-to-End browser verification (Playwright + Chrome)
npm run test:e2e
```

## Switching to Live AWS Services & Production Deployment

When ready to audit or deploy against a live AWS account:
1. Configure valid AWS credentials (`aws configure` or environment variables) with permissions for DynamoDB, S3, Bedrock, Transcribe, Polly, Translate, and CloudWatch.
2. Update `.env` to set `AWS_MODE=aws`, set your target `AWS_REGION` (e.g., `ap-south-1` or `us-east-1`), and remove local endpoint overrides.
3. Deploy the backend stack using the included AWS SAM template at [infra/aws-sam/template.yaml](file:///c:/Users/muram/Desktop/FYP/infra/aws-sam/template.yaml).
