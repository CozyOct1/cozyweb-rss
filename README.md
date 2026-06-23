# cozyweb-homepage

Personal homepage deployed on Tencent Cloud Server.

Visit: See deployment URL in your hosting dashboard.

## Project Structure

```text
.
├── index.html                  # Static entry: metadata, stylesheet, module bootstrap
├── assets/                     # Static runtime assets: maps, icons, fonts, sprites
└── src/
    ├── styles/
    │   ├── main.css            # Style entry, imports files below
    │   ├── base.css            # Reset, variables, canvas, global page shell
    │   ├── home.css            # Homepage intro, actions, drag hint
    │   ├── places.css          # Map overlays and place chat dialogs
    │   ├── loading.css         # Loading screen
    │   └── social.css          # Social links and page navigation
    └── scripts/
        ├── main.js             # App bootstrap, canvas animation, interactions
        ├── data/
        │   ├── dialogs.js      # Place dialog questions and answers
        │   ├── i18n.js         # Chinese translations
        │   └── places.js       # Place metadata, routes, map markers
        └── pages/
            ├── app-shell.js    # Mounts the page shell
            ├── home.js         # Homepage markup
            └── place-page.js   # Reusable place page and chat markup
```

## Organization Rules

- Keep `index.html` thin. New page markup should live under `src/scripts/pages/`.
- Put reusable content and configuration under `src/scripts/data/`.
- Keep visual changes in the matching stylesheet file under `src/styles/`.
- Keep static files under `assets/`; runtime code should refer to them with absolute paths such as `/assets/...`.
- This project has no build step. Serve it with any static HTTP server so ES modules and `fetch()` work correctly.
- Python scripts are managed with `uv`; see `UV_RULES.md`.
