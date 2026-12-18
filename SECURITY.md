# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability, please report it responsibly by emailing the maintainers rather than opening a public issue. We aim to acknowledge reports within 48 hours.

## Zero-Knowledge Proof (ZKP) Flow

This project uses zero-knowledge proofs to protect sensitive appointment and identity data. The full scheme, sequence diagram, protected fields, and a local demo command are documented in [`docs/ZKP.md`](docs/ZKP.md).

### Summary

- **Circuit**: The ZKP circuit encodes the appointment/eligibility constraints (e.g., valid slot, authorized participant, non-revoked credential) without revealing the underlying private inputs.
- **Prover**: Runs client-side (or in the backend prover service) to generate a proof from private witness data and public inputs.
- **Verifier**: Verifies proofs on-chain via a Stellar smart contract, checking the proof against the public inputs before accepting state transitions.

### ZKP-Protected Data Fields

The following fields are treated as private witness inputs and are never revealed on-chain or in proof metadata:

- Patient/participant identity attributes (name, contact details, identifiers)
- Credential/eligibility secrets
- Appointment private notes and reason-for-visit
- Any field marked `private` in the appointment payload schema

### Local Proof Generation Demo

To generate and verify a proof locally for testing:

```bash
# From the repository root
npm run zkp:demo
```

See `docs/ZKP.md` for prerequisites, expected output, and verification steps.

## Supported Versions

Security fixes are applied to the latest release on the default branch.
