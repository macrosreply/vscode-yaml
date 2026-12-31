# eBuilder YAML for VS Code

This fork owns the editor experience. The companion `yaml-language-server` fork owns language intelligence. Editor-only work can proceed in this root alone. Identify any companion workspace root by its Git remotes, not by a developer-specific path.

## Choose the workflow

- For language registration, TextMate, editor UX or root `style` completion, read [ebuilder-vscode-feature](.agents/skills/ebuilder-vscode-feature/SKILL.md).
- For the installed server, copied language-service files or bundle compatibility, read [ebuilder-server-parity](.agents/skills/ebuilder-server-parity/SKILL.md). The dependency and the copies are separate.
- For upstream sync, open `yaml-language-server/.agents/skills/ebuilder-yaml-sync/SKILL.md` in the verified server root. It coordinates **both** repos, preview first. If that root is unavailable, report the missing prerequisite; do not run a partial sync here.

## Git boundaries

- `origin` = `redhat-developer/vscode-yaml` (read only). `forked` = `macrosreply/vscode-yaml`. Check fetch and push URLs and the current worktree before making changes.
- `forked/main` mirrors `origin/main` by fast-forward only. Never put custom changes, instructions or conflict resolutions on `main`.
- Start new custom work on a topic branch from `forked/ebuilder-yaml`. Preserve existing work. Never force-push or push directly to `ebuilder-yaml`. Keep features separate from upstream syncs.
- Only commit, push or open PRs when requested. Follow [CONTRIBUTING.md](CONTRIBUTING.md) and the [PR template](.github/pull_request_template.md). Target `macrosreply/vscode-yaml`, base `ebuilder-yaml`, not Red Hat. Do not merge or publish as part of setup or sync.

## Where changes belong

- **Editor:** keep `eBuilder.yaml` and `source.eBuilder.yaml` consistent across `package.json`, `language-configuration.json`, `syntaxes/yaml.tmLanguage.json`, client selectors and `src/schema-status-bar-item.ts`. Preserve ordinary YAML support.
- **Root styles:** `src/extension.ts` delegates completion to a virtual LESS document using `src/eBuilderYaml.ts`. Its parser and offset helpers come from the local `src/languageservice/` copies, not the installed package.
- **Server:** `package.json` selects `github:macrosreply/yaml-language-server#ebuilder-yaml`; `package-lock.json` resolves a commit. Do not replace it with upstream `next`. Check `webpack.config.js` for desktop and web inputs. Sibling debug runs do not validate the installed server.

Read [package.json](package.json) for current scripts. Use `npm run compile` for bundling, `npm test` for extension-host tests and `npm run build` for production bundles. Run relevant desktop/web smoke checks when integration changes. Report commands, results and unverified environments.
