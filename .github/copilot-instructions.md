# Alien RPG – Motion Tracker Module (Copilot Instructions)

This document mirrors the comprehensive module usage & development guide, provided under the requested filename `copilot-instructions.md`.

## 1. Overview
Recreates an Alien-style Motion Tracker: scans from a reference token and displays pings for nearby tokens, with shader effects, audio cues, fake signals, visibility sharing, themes, and status-based filtering.

## 2. Compatibility
* Foundry VTT min 11, verified 13.
* No hard system dependency.
* Dynamic path detection supports renamed module folders.

## 3. Install
Manifest (upstream):
```
https://raw.githubusercontent.com/pplans/foundry-vtt-module-motion-tracker/main/module.json
```
Manual: unzip into `Data/modules/<any-folder>` and enable.

## 4. First Run
Per-user welcome whisper + version update whisper (flags prevent repeats).

## 5. Opening the Tracker
* Scene Controls button (token group or dedicated group).
* Floating draggable fallback button.
* Keybinding Alt+M (if registered).

## 6. Reference Token
Selected token’s actor ID defines center. Fast Token Change (FTC) auto-updates if enabled.

## 7. Visibility Control
GM / Assistant can broadcast open/close to all or specific players. Color marks owner. Grey = disconnected.

## 8. Distance Logic
Distance uses scene grid distance & units. `maxDistance` (default 80) bounds radial detection.

## 9. Status Filtering & Inversion
Filtered if token has any mandatory + configured statuses. Inverse mode flips inclusion logic (only those with statuses if enabled; otherwise normal exclusion list).

## 10. Fake Signals
Adds random decoy pings up to `signalsMax` (20 total). Shared to clients when broadcast. Toggle in window.

## 11. Screen Glitch
Shader-based distortion toggle; optional postprocess (Arious theme) when rendering.enablePostProcess = true.

## 12. Themes
* M314 (orange, bottom-center distance text)
* Arious (green, bottom-left, optional postprocess)

## 13. Audio
Four short clips (wave, close, medium, far). Timing locks avoid overlap. Effective volume = master * clip volume. User mute or per-setting mute halts playback.

## 14. UI Elements & Fallbacks
Priority: Toolbar button -> Dedicated group -> DOM fallback injection -> Floating button -> Alt+M.

## 15. Permissions
`gmOnly` restricts operation to Assistant+. `seePlayers` toggles inclusion of player-owned tokens.

## 16. World Settings (Baselines)
* gmOnly
* seePlayers
* size (64–512)
* maxDistance (5–100)
Config menu adds: speed, theme, fake signals default, screen glitch default, FTC, inverse status, status filters, postprocess, audio (volumes + paths), reset.

## 17. Runtime Toggles
Panel icons toggle: fake signals, glitch, mute, FTC, inverse status, options collapse. Icons swap CSS classes accordingly.

## 18. Networking
Socket channel: `module.motion_tracker` with message types: `init`, `open`, `close`, `changeTarget`, `fakeSignals`, `applyScreenGlitch` plus payload (`fakedSignals`, etc.).

## 19. Performance
* Max 20 active sprite pings.
* Single filter instance for ping wave.
* GPU-driven shaders; modest CPU overhead.

## 20. Extending Themes
1. Add name to `THEME_LIST`.
2. Provide background texture(s).
3. Add data entry to `THEMES_DATA` (colors, text position, shaders).
4. (Optional) new audio defaults + localization.

## 21. Localization
JSON files: `lang/en.json`, `es.json`, `fr.json`. Add new entry in `module.json` for more languages.

## 22. Injected Status Effect
Adds/updates `MotionTracker.motionless` with icon `textures/motion_tracker_status_ico.webp` for filtering.

## 23. Troubleshooting Quick Table
Issue | Fix
-----|----
No button | Wait fallback, check role, use floating button or Alt+M.
No pings | Select token; adjust maxDistance; verify statuses; `seePlayers` setting.
All empty | Inverse status on with no relevant statuses present.
Audio silent | Unmute, confirm volumes, browser autoplay policy.
Glitch absent | Theme doesn’t use postprocess or postprocess disabled.

## 24. Updating Safely
Settings merged (non-destructive). Reopen window after update. Clear cache for shader changes if stuck.

## 25. Dev Notes
* Lazy references to avoid circular imports (settings vs main class).
* Handlebars helper `ife` reintroduced.
* Dynamic module folder detection scans loaded script tags.
* Socket contract centralized in `sendCommand` / `recvCommand`.

## 26. Constraints
No LOS occlusion; fake signals static between recomputations; only nearest distance shown.

## 27. Gameplay Tips
Combine glitch + decoys for tension. Use inverse mode to highlight only “status-bearing” tokens (e.g., wounded). Mark hidden threats motionless to hide.

## 28. Removal
Disable in Manage Modules, optionally delete folder. World & user flags persist until manually cleared.

## 29. Credits
See `README.md` for acknowledgements; this file targets contributor / maintainer clarity.

---
File generated for clarity under the requested name. Update both this and `README.md` if feature surface changes.
