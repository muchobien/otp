# otp repository instructions

Read README.md before changes. Use the pinned pnpm version and the project-local
Vite+ and Wrangler commands. Regenerate Worker types with `pnpm typegen` after
editing bindings; they are not checked in.

The CLI in `bin/otp.mjs` has no dependencies and runs straight from a Git
install, so keep it plain JavaScript checked by TypeScript. Keep the Worker API,
the CLI and the README in step.

Pushing a `v*` tag runs the release workflow, which compiles the CLI with
Bun and attaches binaries to a GitHub release. Bump `version` in package.json
to match the tag.

Do not commit `.dev.vars`, `wrangler.deploy.jsonc` or tokens. Use Conventional
Commits.

Run `pnpm check`, `pnpm typecheck` and `git diff --check` before finishing.
