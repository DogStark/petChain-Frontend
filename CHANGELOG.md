# Changelog

All notable changes to PetChain are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Releases are published by the `Release` workflow when a `vX.Y.Z` tag is pushed.
Release notes come from the titles and labels of merged pull requests, and the
tag must match the most significant change:

| PR label          | Section          | Version bump |
| ----------------- | ---------------- | ------------ |
| `breaking-change` | Breaking changes | major        |
| `enhancement`     | Added / Changed  | minor        |
| `bug`             | Fixed            | patch        |
| `documentation`   | Documentation    | patch        |

## [Unreleased]

### Breaking changes

- **List endpoints are paginated.** These endpoints used to return a bare JSON
  array and now return `{ data, total, page, limit, hasNextPage, nextCursor }`.
  They accept `?page=` and `?limit=` (default 20, max 100) or a cursor with
  `?after=<nextCursor>`. Clients that read the array directly must read `data`.
  - `GET /medical-records`
  - `GET /vaccinations`
- `GET /pets` now defaults to 20 items per page (was 10), caps `limit` at 100,
  and adds `hasNextPage` to its response.
- `GET /notifications/:userId` adds `page`, `limit`, `hasNextPage` and
  `nextCursor` to its existing `{ data, total, unreadCount }` response.

### Added

- Pagination for list endpoints, with "Load more" in the notifications list and
  page-by-page fetching for medical records in the web app.
- Web Push: notification clicks open the related page, appointment reminders,
  security alerts and lost pet alerts can be turned on or off individually, and
  the browser's push subscription is removed on logout.
- Clinic appointment slot management for vet admins: weekly slot templates per
  vet, blocked periods (holiday, training, surgery), slot length per appointment
  type, and a weekly occupancy overview. The booking calendar uses the slots.
- This changelog and the tag-triggered release workflow.
