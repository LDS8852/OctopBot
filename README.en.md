# OctopBot Custom

A personal fork of [jubaoliang/OctopBot](https://github.com/jubaoliang/OctopBot)
(the official Octop mobile client, MIT), optimized for users with **many experts and many tasks**.

> Unofficial fork, not affiliated with Octop or the upstream author. Please report
> custom-build issues in this repo, not upstream. Full docs in Chinese: [README.md](README.md)

## Download

- **Android**: APK from the [latest Release](https://github.com/LDS8852/OctopBot/releases/latest).
  Package `io.github.lds8852.octopbot` coexists with the official app and upgrades in place.
- **iOS**: the author has no iPhone to test on, so no iOS build is provided for now. If you need one, comment on the iOS request issue; an unsigned IPA for self re-signing (AltStore/SideStore, free cert ~7 days, untested on device) can be provided if there is enough demand.

## Differences from upstream

- Drawer task list is **flat across experts, newest first** (Pinned / Today / Yesterday / Previous 7 days / Earlier) instead of per-expert groups.
- Each row shows title, relative time, unread count, the **expert name** in small text, and live status (**running** / **waiting for you**) with status filter chips.
- New conversation asks **which expert first**, with fuzzy + pinyin (full/initials) search and recent shortcuts.
- Task search also matches pinyin full form and initials.
- Secondary nav compressed into one compact row.

Everything else matches upstream. Companion project for the web UI:
[Octop Lite Full theme](https://github.com/LDS8852/octop-theme).

If the flat task list saves you time, a **Star** helps other many-expert users find it.
MIT licensed, see [LICENSE](LICENSE).
