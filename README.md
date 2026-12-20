# pi-session-lab

A private lab for a small Pi extension that answers bounded questions about
Pi session history — lineage, usage, annotations, recall, and retro — from
Pi's native JSONL sessions as the single transcript authority.

## Scope

- Local, project-scoped, on-demand reads. No transcript upload, no
  auto-injection, no second durable transcript store.
- One versioned record/query contract shared by every view.
- All committed fixtures are synthetic.

## Status

Pilot. Feature work lands through reviewed pull requests against `main`.
