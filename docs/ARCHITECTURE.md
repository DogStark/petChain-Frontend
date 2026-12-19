# Architecture Overview

This document provides a high-level view of how the components of this platform interact. It is intended as an onboarding aid for new contributors.

## System Context

The platform is composed of a Next.js frontend, a NestJS backend, supporting data stores (PostgreSQL, Redis, Elasticsearch), object storage (S3), and the Stellar network for blockchain-backed records.

```mermaid
flowchart LR
    User([User / Browser])

    subgraph Client
        FE[Next.js Frontend]
    end

    subgraph Backend
        API[NestJS Backend]
    end

    subgraph Data Stores
        PG[(PostgreSQL)]
        RD[(Redis)]
        ES[(Elasticsearch)]
    end

    subgraph External
        S3[(S3 Object Storage)]
        ST[Stellar Network]
    end

    User -->|HTTPS| FE
    FE -->|REST / GraphQL| API
    API -->|SQL| PG
    API -->|Cache / Queues| RD
    API -->|Search Indexing| ES
    API -->|Store / Retrieve Files| S3
    API -->|Submit / Verify Transactions| ST
```

### Component Responsibilities

- **Next.js Frontend** — Renders the UI, handles client-side routing, and communicates with the backend API.
- **NestJS Backend** — Exposes the API, enforces authentication/authorization, orchestrates business logic, and coordinates with data stores and external services.
- **PostgreSQL** — Primary relational store for users, appointments, and medical record metadata.
- **Redis** — Caching layer and backing store for queues/rate limiting.
- **Elasticsearch** — Full-text search and indexing over records and related entities.
- **S3** — Durable object storage for uploaded files and attachments.
- **Stellar Network** — Blockchain layer used to anchor and verify medical record integrity.

## Data Flow: Creating a Medical Record

A typical medical record creation follows this path:

```mermaid
sequenceDiagram
    actor User
    participant FE as Next.js Frontend
    participant API as NestJS Backend
    participant PG as PostgreSQL
    participant S3 as S3
    participant ST as Stellar Network
    participant ES as Elasticsearch

    User->>FE: Fill and submit record form
    FE->>API: POST /records (with auth token)
    API->>API: Validate payload & authorize user
    API->>S3: Upload attachments (if any)
    S3-->>API: Object keys / URLs
    API->>PG: Insert record metadata
    PG-->>API: Persisted record
    API->>ST: Anchor record hash on-chain
    ST-->>API: Transaction hash
    API->>PG: Update record with tx hash
    API->>ES: Index record for search
    API-->>FE: 201 Created (record + tx hash)
    FE-->>User: Show confirmation
```

1. The user submits the record form in the Next.js frontend.
2. The frontend sends an authenticated request to the NestJS backend.
3. The backend validates the payload and authorizes the user.
4. Any attachments are uploaded to S3, and their object keys are stored.
5. Record metadata is persisted in PostgreSQL.
6. A hash of the record is anchored on the Stellar network, and the resulting transaction hash is stored with the record.
7. The record is indexed in Elasticsearch for search.
8. The backend returns the created record and transaction hash to the frontend.

## Authentication Flow

```mermaid
sequenceDiagram
    actor User
    participant FE as Next.js Frontend
    participant API as NestJS Backend
    participant PG as PostgreSQL
    participant RD as Redis

    User->>FE: Enter credentials
    FE->>API: POST /auth/login
    API->>PG: Look up user by email
    PG-->>API: User record
    API->>API: Verify password hash
    API->>RD: Store session / refresh token
    API-->>FE: Access token + refresh token
    FE->>FE: Store tokens securely
    FE->>API: Subsequent requests with Bearer token
    API->>API: Validate token (JWT / session)
    API-->>FE: Authorized response
```

1. The user submits credentials through the Next.js frontend.
2. The backend looks up the user in PostgreSQL and verifies the password hash.
3. A session/refresh token is stored in Redis, and access/refresh tokens are returned.
4. The frontend stores tokens securely and attaches the access token to subsequent requests.
5. The backend validates the token on each request before serving protected resources.
