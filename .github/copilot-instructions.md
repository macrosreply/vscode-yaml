Start with the [extension rules](../AGENTS.md). Use **eBuilder VS Code Planner** for a read-only plan.

In coding mode, open the [editor feature skill](../.agents/skills/ebuilder-vscode-feature/SKILL.md) or [server parity skill](../.agents/skills/ebuilder-server-parity/SKILL.md) directly if not auto-discovered. For upstream sync use only `yaml-language-server/.agents/skills/ebuilder-yaml-sync/SKILL.md` in the verified server root. Do not start a second workflow here.

For both sets of slash commands in Copilot CLI, start the session with `COPILOT_SKILLS_DIRS` pointing to the verified server's `.agents/skills` directory. Check discovery with `copilot skill list`.
