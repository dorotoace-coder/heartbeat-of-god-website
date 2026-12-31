# Design tools

For website facts, brand constraints, roles and authorization, follow AGENTS.md and the canonical Brain. Tool recommendations are advisory.

## Installed tools

- UI UX Pro Max: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill. Available as a skill for Codex and Claude Code. Use its local Python search for a design brief; keep approved brand decisions ahead of generated suggestions.
- Impeccable: https://github.com/pbakaus/impeccable. Installed for Codex and Claude Code. Automatic per-edit and end-of-turn design hooks are enabled for the installed coding tools; the project keeps their enabled setting in .impeccable/config.json. Global Codex hooks were trusted using the official installer, and the active Hermes profile has the design-hook plugin enabled. Existing agent sessions may need to reload settings. `npm run design:audit` runs the pinned 4.13.22 CLI on the trial files. Exit 0 means no primary findings, 2 means findings, 1 means a scan failure. Browser checks remain necessary.
- React Bits: https://reactbits.dev. The free registry is configured in components.json. Select a component and use its documented installation command, for example `npx shadcn@latest add @react-bits/FadeContent-TS-CSS`. Review dependencies, destination and license before adding. This trial vendors the official FadeContent source in src/components/react-bits; it uses GSAP and no remote service at runtime.

## Preview workflow

1. Capture the unchanged page at the same screen sizes used for the proposed page.
2. Use UI UX Pro Max for recommendations, then implement a scoped change in an isolated worktree.
3. Run the Impeccable detector and inspect real renders, keyboard behavior, images, narrow widths, normal/reduced motion and no-JavaScript output.
4. Run lint, type checking, production build and the public-safe check. Preserve evidence outside the public repository.
5. Show before/after evidence to the owner. Keep the page unpublished until release is authorized.

Global tools are reusable across projects; project copies of installed skill payloads are local tooling, not product source. The shared doroto-web-design skill describes the handoff across coding tools and the active Hermes profile. A new agent turn may be needed for skill discovery; no gateway restart is part of setup.
