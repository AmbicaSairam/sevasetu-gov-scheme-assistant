# System Architecture

## Overview

```
+-------------------------------------------------------------------------+
|                        React Frontend (apps/client)                     |
|  - Multilingual UI (EN / TE / HI) with Framer Motion & Recharts         |
|  - 16kHz PCM WAV Recorder + Live Waveform + Audio Playback              |
|  - Profile Inspector, Confirmation Loop, Scheme Explorer, Admin View    |
+------------------------------------+------------------------------------+
                                     | HTTP / Multipart Audio
                                     v
+-------------------------------------------------------------------------+
|                Node.js + Fastify API (apps/server)                      |
|                  [Local Server] or [AWS Lambda Handler]                 |
|                                                                         |
|  1. Speech Layer:                                                       |
|     - ASR: Amazon Transcribe Streaming/Batch | Local Whisper ONNX       |
|     - TTS: Amazon Polly (en-IN/hi-IN) + Neural Telugu (te-IN)           |
|                                                                         |
|  2. NLU Layer (Extraction Only - Never Decides Eligibility):            |
|     - Amazon Bedrock Converse (Dynamic Tool Schema)                     |
|     - Local Schema-Driven Multilingual Parser (EN / TE / HI)            |
|                                                                         |
|  3. Deterministic Rule Engine (apps/server/src/engine):                 |
|     - Evaluates AST rules (all, any, not, when, weighted_sum_lt)       |
|     - Computes Eligible / Not Eligible / Needs More Info + Remediation  |
|                                                                         |
|  4. Storage & Telemetry (apps/server/src/storage):                      |
|     - Amazon DynamoDB (Schemes, Sessions, Atomic Analytics)             |
|     - Amazon S3 (JSON Datasets, Field Schema, Audio Assets)             |
|     - Amazon CloudWatch (Operational Metrics)                           |
+-------------------------------------------------------------------------+
```

## Zero-Hardcoding Rule Pipeline

1. `data/field-schema.json` defines every citizen attribute, type, unit, confirmation prompt, follow-up question, and multilingual synonyms (English, Telugu, Hindi).
2. `data/schemes/central-schemes.json` and `data/schemes/ap-schemes.json` store declarative scheme eligibility rule trees along with official `.gov.in` citations and verification dates.
3. On startup, `dynamoBootstrap.ts` syncs these JSON files to Amazon S3 and Amazon DynamoDB.
4. Adding new schemes or expanding to other Indian states requires only adding JSON definitions (via `data/schemes/` or `POST /api/schemes`) without modifying rule engine, NLU, or frontend code.
