# Contributing to This Project

Thanks for your interest in contributing! This guide covers local setup, testing, branch and commit conventions, and the review/merge process.

## Prerequisites

- **Node.js** (LTS) and **npm**
- **Git**
- A local **PostgreSQL** instance (or a connection string to a dev database)
- Environment variables configured per the setup docs (see links below)

## Local Setup

1. Clone the repository:
   ```bash
   git clone <repo-url>
   cd <repo-name>
   ```
2. Install dependencies for the backend and frontend:
   ```bash
   cd backend && npm install
   cd ../frontend && npm install
   ```
3. Configure environment variables (copy the example env files and fill in local values).
4. Start the backend and frontend dev servers as described in the setup documentation.

See [SETUP.md](./SETUP.md) for the full, step-by-step setup guide.

## Running Tests

Run the relevant test suite before opening a PR:

```bash
# Backend
cd backend && npm test

# Frontend
cd frontend && npm test
```

See [TESTING_GUIDE.md](./TESTING_GUIDE.md) for details on test structure and coverage expectations.

## Branch Naming

Use a descriptive prefix and reference the issue number where applicable:

- `feat/<short-description>` — new features
- `fix/<short-description>` — bug fixes
- `docs/<short-description>` — documentation
- `chore/<short-description>` — maintenance

Example: `fix/1509-contributing-guide`

## Commit Message Format

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <short summary>

<optional body>
```

Common types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`.

Example: `fix(waitlist): handle expired offers on accept`

## Pull Requests

- Fill out the PR template (`.github/pull_request_template.md`).
- Keep PRs focused and reasonably small; link the related issue(s).
- Ensure tests pass and the change is covered where appropriate.
- Respond to review comments and keep the branch up to date.

## Code Review Expectations

- At least one approving review from a maintainer is required before merge.
- Reviewers check correctness, scope, tests, and adherence to coding standards.
- Address all blocking comments; resolve or justify non-blocking suggestions.

## Merge Criteria

A PR is ready to merge when:

- CI checks and tests pass
- It has the required approvals
- It is scoped to the linked issue and follows the conventions above
- No unresolved blocking review comments remain

## Architecture & Coding Standards

- [ARCHITECTURE.md](./docs/ARCHITECTURE.md) — system architecture overview
- [CODE_STYLE.md](./CODE_STYLE.md) — coding standards and style guide
- [SETUP.md](./SETUP.md) — local setup guide
- [TESTING_GUIDE.md](./TESTING_GUIDE.md) — testing guide
- `backend/docs/` — backend-specific documentation
