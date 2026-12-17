# svobodaiznutri.com — static archive

Archived copy of the «Свобода Изнутри» blog (2013–2018), originally on WordPress.
Built with [Eleventy](https://www.11ty.dev/) 2.x. The site is read-only: no comment, subscription or contact forms; old comments are shown as they were.

## Commands

```sh
npm install
npm start        # dev server with live reload (drafts included)
npm run build    # build into _site/ (drafts excluded)
```

Deployment: every push to `master` runs `.github/workflows/build.yml`, which builds the site and
publishes `_site/` to the `gh-pages` branch (GitHub Pages).

## English version

Russian is the original and keeps the old WordPress URLs; the machine-translated English version lives under `/en/`.

- A translation sits next to its original: `content/blog/2015/2015-04-17-fire/2015-04-17-fire.en.md`
  translates `2015-04-17-fire.md`. Its front matter: `lang: en`, an English `permalink: "/en/<english-slug>/"`,
  and the original's `date`, `categories`, `tags`, `coverImage` (and `draft`, `noReadModeButton` if set).
- The translation has no assets of its own: `images/…` links resolve to the Russian page's folder.
  Translated images go to `images/en/` in the same folder and are linked as `images/en/<name>`.
- Comments are shown only on the Russian pages.
- Interface strings: `_data/i18n.js`; site name, slogan, notices: `en` in `_data/metadata.js`;
  tag and category names and English slugs: `_data/terms.js` and `_data/categoryInfo.js`.
- Both versions of a page link to each other: `hreflang` links, the RU / EN switch, and `xhtml:link` entries in the sitemap.
- `public/images/logoname-en.png` is rendered from `scripts/logo-en.html` (Chromium screenshot at 2×, 235×49 CSS px).



The content is licensed under CC BY 4.0. The source code for page structure, CSS and JS is licensed under MIT.
