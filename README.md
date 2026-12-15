# herdr-plugin-portfolio

A site showing off my [herdr](https://herdr.dev) plugins: a landing page that
lists them, and a page per plugin with an interactive, simulated herdr pane,
its keys and how it works:

- [agent-monitor](https://github.com/m3-welch/agent-monitor): a dashboard for a coding agent and its subagents
- [aidlc-dashboard](https://github.com/m3-welch/aidlc-dashboard): the live state of an AI-DLC workflow
- [github-pr-viewer](https://github.com/m3-welch/github-pr-viewer): read and review GitHub pull requests through `gh`

Plain HTML, CSS and JavaScript: no build step, no dependencies.

## Run it locally

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

(It has to be served: the demos are ES modules, which browsers won't load from `file://`.)

## Layout

| File | What it is |
| --- | --- |
| `index.html` | Landing page: hero and a card per plugin. Old `#plugin` links redirect to the plugin's page |
| `<plugin>/index.html` | A plugin's page (`/agent-monitor/`, `/aidlc-dashboard/`, `/github-pr-viewer/`): features, install, demo, keys, more plugins |
| `assets/css/site.css` | Palette (pastel pink and peach), type, and the fake terminal theme |
| `assets/js/term.js` | Shared plumbing for the demos: keyboard, tap-able keys, ticking, scroll |
| `assets/js/agent-monitor.js` | The Agent Monitor simulation: a scripted, made-up Claude Code session |
| `assets/js/aidlc-dashboard.js` | The AI-DLC simulation: the plugin's V2 "widget cart" fixture, with working gates and questions |
| `assets/js/github-pr-viewer.js` | The PR Viewer simulation: the plugin's demo PR (`acme/rocket#42`) with tabs, a diff, threads, reviews, and an agent that pushes a fix |
| `assets/js/site.js` | The copy buttons |

The plugins draw with the terminal's 16 named colours, so the demos show them
as they'd look under a pastel terminal theme (the `--t-*` variables in `site.css`).

### Adding a plugin

1. Copy a plugin's folder (e.g. `github-pr-viewer/`) to `<plugin>/` and change its text.
   Alternate the `peach` / `pink` colour of the hero and section.
2. Add a card to the "Pick a plugin" grid in `index.html` and to the "More plugins"
   grid on each plugin page, and a link to every page's nav.
3. For a demo, write `assets/js/<plugin>.js` exporting a sim object
   (`reset`, `render`, `key`, `tick`; see the top of `term.js`) and call
   `mountSim(document.querySelector("#demo-<plugin>"), sim)`.

## Deploying to GitHub Pages

The workflow in `.github/workflows/pages.yml` publishes the repo root on every push to `main`.

One-time setup: in the repo on GitHub, **Settings → Pages → Build and deployment → Source:
GitHub Actions**. The site is then at `https://m3-welch.github.io/herdr-plugin-portfolio/`.

## Using your own domain

1. **DNS**, at your domain registrar:
   - Subdomain (e.g. `plugins.example.com`): add a `CNAME` record pointing to `m3-welch.github.io`.
   - Apex domain (e.g. `example.com`): add `A` records to `185.199.108.153`, `185.199.109.153`,
     `185.199.110.153` and `185.199.111.153` (and optionally `AAAA` records to
     `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`).
     Add a `www` `CNAME` to `m3-welch.github.io` too.
2. **GitHub**: Settings → Pages → Custom domain, enter the domain and save. With the Actions
   workflow, this setting is what counts; a `CNAME` file in the repo is not needed.
3. Once the DNS check passes, tick **Enforce HTTPS** (the certificate can take up to an hour).
4. Recommended: verify the domain under your GitHub account's **Settings → Pages** so no one
   else can claim it for their repo.

All links in the pages are relative, so it works both at `/herdr-plugin-portfolio/` and at the root of a custom domain.

## License

[MIT](LICENSE)
