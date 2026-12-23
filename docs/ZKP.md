# Zero-Knowledge Proof (ZKP) Flow

PetChain uses zero-knowledge proofs to let a pet owner prove facts about their pet's medical record (for example, that a vaccination is current) without revealing the underlying sensitive data on-chain. This document explains the scheme, the proof generation and verification flow, the protected data fields, and how to run a local demo.

## Scheme Overview

| Component | Responsibility |
|-----------|----------------|
| **Circuit** | Encodes the statement being proven (e.g. "this pet has a valid rabies vaccination issued within the last 12 months"). Private inputs are the medical record fields; public inputs are the commitment and the predicate parameters. |
| **Prover** | Runs client-side (or via the backend when WebCrypto is unavailable). Takes the private witness + public inputs and produces a proof plus public signals. |
| **Verifier** | Runs on-chain (Stellar smart contract) and off-chain (backend `/api/zkp/verify`). Checks the proof against the public inputs and the stored commitment without learning the witness. |

Commitments are generated from the sensitive fields and stored on-chain; the raw fields never leave the client/backend boundary.

## Proof Generation Sequence

```mermaid
sequenceDiagram
    participant C as Client (Browser)
    participant B as Backend (/api/zkp/*)
    participant S as Stellar Network

    C->>C: Load private medical record fields
    C->>C: Build witness + public inputs
    C->>B: POST /api/zkp/generate (commitment, public inputs)
    B->>B: Validate request, run prover circuit
    B-->>C: Return proof + public signals
    C->>B: POST /api/zkp/verify (proof, public signals)
    B->>S: Submit verification transaction
    S->>S: Verifier contract checks proof
    S-->>B: Verification result (tx hash)
    B-->>C: Return verified status + tx hash
```

## ZKP-Protected Data Fields

The following fields are treated as private witness data and are never written to the chain in plaintext:

- Pet owner identity (name, contact details)
- Pet medical history (diagnoses, treatments, prescriptions)
- Vaccination records (dates, vaccine lot numbers, administering vet)
- Lab results and reference ranges
- Appointment and surgery details
- Clinic/attending veterinarian identifiers

Only commitments, public predicate parameters, and the resulting proof/public signals are shared with the backend and Stellar.

## Local Test / Demo

Generate and verify a proof locally against the running dev server:

```bash
# Start the app (frontend + backend)
npm run dev

# Generate a proof for a sample vaccination predicate
curl -X POST http://localhost:3000/api/zkp/generate \
  -H "Content-Type: application/json" \
  -d '{"predicate":"vaccination_current","petId":"demo-pet","publicInputs":{"validForDays":365}}'

# Verify the returned proof
curl -X POST http://localhost:3000/api/zkp/verify \
  -H "Content-Type: application/json" \
  -d '{"proof":"<proof-from-previous-step>","publicSignals":["<signals>"]}'
```

A successful verification returns `{ "verified": true, "txHash": "..." }`.
