# pi-session-lab

A small Pi extension and a local reader that answer bounded questions about Pi
session history — lineage, usage, annotations, recall, and retro — with Pi's
native JSONL sessions as the single transcript authority.

## What this is

- **One transcript authority.** Pi's own JSONL, including child sessions. No
  mirror, no second durable transcript store.
- **One ontology.** A single versioned record/query contract shared by every
  view: task, execution run, Pi session, and evidence-backed outcome stay
  distinct.
- **Local only.** Bounded, project-scoped, on-demand reads. No transcript
  upload, no auto-injection, no model judge, no dashboard.
- **Synthetic fixtures.** Everything committed here is synthetic test data.

## Status

Early pilot. Features land through reviewed pull requests; nothing is stable
yet. No package is published from this repository and nothing is meant to be
installed globally.

## Development

Requires Node.js 26 and npm. The same three commands run in CI on pull requests
targeting `main`:

```bash
npm ci
npm run typecheck
npm test
```

All work is checked against synthetic fixtures — no model calls and no
credentials in tests.

## License

MIT — see [LICENSE](./LICENSE).
