const fs = require("fs");
const path = require("path");
const { DateTime } = require("luxon");

const pluginRss = require("@11ty/eleventy-plugin-rss");
const { EleventyHtmlBasePlugin } = require("@11ty/eleventy");

const matter = require("gray-matter");

const pluginDrafts = require("./eleventy.config.drafts.js");
const metadata = require("./_data/metadata.js");
const i18n = require("./_data/i18n.js");
const terms = require("./_data/terms.js");
const categoryInfo = require("./_data/categoryInfo.js");

const POSTS_GLOB = "content/blog/**/*.md";
const POSTS_PER_PAGE = 7;

// Russian is the original language and keeps the old WordPress URLs; English pages live under `/en/`.
const LANGS = ["ru", "en"];
const DATE_FORMATS = { ru: "dd.LL.yyyy", en: "LLL d, yyyy" };

/** @param {import('@11ty/eleventy').UserConfig} eleventyConfig */
module.exports = function(eleventyConfig) {
	// Copy the contents of the `public` folder to the output folder
	// For example, `./public/style.css` ends up in `_site/style.css`
	eleventyConfig.addPassthroughCopy({
		"./public/": "/",
	});
	eleventyConfig.addPassthroughCopy("content/CNAME");

	// Posts and pages live in their own folder (`2014-01-07-slug/2014-01-07-slug.md`) together with
	// their assets (images, pdf). The assets are copied next to the generated page,
	// so relative links like `images/photo.jpg` keep working.
	eleventyConfig.on("eleventy.after", copyPageAssets);
	eleventyConfig.addWatchTarget("content/**/*.{jpg,jpeg,png,gif,pdf,doc}");

	// Post images: lazy loading, and those with a full-resolution copy in `images/full/` open it in the lightbox.
	// An English translation has no assets of its own: its relative links point to the Russian page's folder.
	eleventyConfig.addTransform("postImages", function(content) {
		if (!this.page.outputPath || !this.page.outputPath.endsWith(".html")) return content;
		const fullDir = path.join(path.dirname(this.page.inputPath), "images", "full");
		const hasFull = fs.existsSync(fullDir);
		const html = content.replace(/<img src="images\/((?:en\/)?[^"\/]+)"([^>]*)>/g, (tag, name, attrs) => {
			let extra = "";
			if (hasFull && !attrs.includes("data-full") && fs.existsSync(path.join(fullDir, decodeURIComponent(name)))) {
				extra += ` data-full="images/full/${name}"`;
			}
			if (!attrs.includes("loading=")) extra += ` loading="lazy" decoding="async"`;
			return `<img src="images/${name}"${attrs}${extra}>`;
		});
		const bundle = bundleInfo(this.page.inputPath);
		return bundle && bundle.lang === "en" ? rebaseAssets(html, ruUrlOf(this.page.inputPath)) : html;
	});

	// Language of every page: `lang` (English pages set `lang: en`; no `lang` means Russian),
	// `t` (interface strings), `site` (metadata in that language), `assetBase` (URL of the folder with the page's images)
	eleventyConfig.addGlobalData("eleventyComputed.t", () => data => i18n[data.lang] || i18n.ru);
	eleventyConfig.addGlobalData("eleventyComputed.site", () => data => data.lang === "en" ? { ...metadata, ...metadata.en } : metadata);
	eleventyConfig.addGlobalData("eleventyComputed.assetBase", () => data => {
		const bundle = bundleInfo(data.page.inputPath);
		return bundle && bundle.lang === "en" ? ruUrlOf(data.page.inputPath) : data.page.url;
	});

	// App plugins
	eleventyConfig.addPlugin(pluginDrafts);

	// Official plugins
	eleventyConfig.addPlugin(pluginRss);
	eleventyConfig.addPlugin(EleventyHtmlBasePlugin);

	// Collections
	eleventyConfig.addCollection("posts", collectionApi => postsOf(collectionApi, "ru"));
	eleventyConfig.addCollection("postsEn", collectionApi => postsOf(collectionApi, "en"));

	// One item per listing page in both languages: home `/page/N/`, `/category/<slug>/page/N/`, `/tag/<slug>/page/N/`
	eleventyConfig.addCollection("listingPages", listingPages);

	// Posts and pages by bundle folder name: { "<key>": { ru: { url, title }, en: { url, title } } }
	eleventyConfig.addCollection("translations", collectionApi => {
		const map = {};
		for (const item of collectionApi.getAll()) {
			const bundle = bundleInfo(item.inputPath);
			if (!bundle) continue;
			map[bundle.key] = map[bundle.key] || {};
			map[bundle.key][bundle.lang] = { url: item.url, title: item.data.title };
		}
		return map;
	});

	// Filters
	eleventyConfig.addFilter("readableDate", (dateObj, lang) => {
		// Formatting tokens for Luxon: https://moment.github.io/luxon/#/formatting?id=table-of-tokens
		lang = lang || "ru";
		return DateTime.fromJSDate(dateObj, { zone: "utc" }).setLocale(lang).toFormat(DATE_FORMATS[lang]);
	});

	eleventyConfig.addFilter("htmlDateString", (dateObj) => {
		// dateObj input: https://html.spec.whatwg.org/multipage/common-microsyntaxes.html#valid-date-string
		return DateTime.fromJSDate(dateObj, { zone: "utc" }).toFormat("yyyy-LL-dd");
	});

	// Comment dates are stored as strings in the site's local time, e.g. "2014-02-27 10:15:00"
	eleventyConfig.addFilter("commentDate", (value) => {
		return DateTime.fromSQL(value).setLocale("ru").toFormat("dd MMMM yyyy, HH:mm");
	});

	eleventyConfig.addFilter("postExcerpt", (content) => {
		const readmore = "<!-- READMORE -->";
		if (content.includes(readmore)) {
			return content.split(readmore)[0];
		}
		return content.split("\n")[0];
	});

	eleventyConfig.addFilter("termName", (term, lang) => (terms[term] && terms[term][lang || "ru"]) || term);
	eleventyConfig.addFilter("termUrl", (term, kind, lang) => listingUrl(lang || "ru", kind, term, 0));
	eleventyConfig.addFilter("rebaseAssets", rebaseAssets);

	// Translations keep the original's links to other posts (`/ru-slug/`): on English pages they lead to the
	// translation when there is one, and to the Russian original until then
	eleventyConfig.addFilter("localizeLinks", (html, lang) => lang === "en" ? localizeLinks(html) : html);
	eleventyConfig.on("eleventy.before", () => { enUrls = null; });

	// Meta description of a post or page without its own: the first paragraph of its text, cut to ~160 characters
	eleventyConfig.addFilter("summary", (html, maxLength = 160) => {
		const text = html.split('<div class="text">')[1] || "";
		for (const [, paragraph] of text.matchAll(/<p>([\s\S]*?)<\/p>/g)) {
			const plain = decodeEntities(paragraph.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
			if (plain.length < 40) continue;
			if (plain.length <= maxLength) return plain;
			return plain.slice(0, maxLength).replace(/\s+\S*$/, "") + "…";
		}
		return "";
	});

	// URLs of a post or page in each language: { ru: "/slug/", en: "/en/english-slug/" }
	eleventyConfig.addFilter("alternatesOf", (inputPath, translations) => {
		const bundle = bundleInfo(inputPath);
		const versions = (bundle && translations[bundle.key]) || {};
		return Object.fromEntries(LANGS.filter(lang => versions[lang]).map(lang => [lang, versions[lang].url]));
	});

	// Page numbers for WordPress-like pagination: 1 … 4 5 [6] 7 8 … 11
	// (same as WP `paginate_links` with end_size = 1, mid_size = 2)
	eleventyConfig.addFilter("paginationItems", (pageNumber, total) => {
		const current = pageNumber + 1;
		const items = [];
		let dots = false;
		for (let n = 1; n <= total; n++) {
			if (n === 1 || n === total || Math.abs(n - current) <= 2) {
				items.push(n);
				dots = false;
			} else if (!dots) {
				items.push("…");
				dots = true;
			}
		}
		return items;
	});

	eleventyConfig.addShortcode("currentBuildDate", () => {
		return (new Date()).toISOString();
	});

	eleventyConfig.setServerPassthroughCopyBehavior("passthrough");

	return {
		// Control which files Eleventy will process
		templateFormats: [
			"md",
			"njk",
			"html",
		],

		// Posts are archived WordPress content: don't run a template engine over them
		markdownTemplateEngine: false,

		htmlTemplateEngine: "njk",

		dir: {
			input: "content",
			includes: "../_includes",
			data: "../_data",
			output: "_site"
		},

		pathPrefix: "/",
	};
};

const ENTITIES = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", laquo: "«", raquo: "»", mdash: "—", ndash: "–", hellip: "…" };
function decodeEntities(text) {
	return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code) => {
		if (code[0] === "#") return String.fromCodePoint(code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10));
		return ENTITIES[code.toLowerCase()] || entity;
	});
}

// Russian posts and pages: `<key>/<key>.md`; their English translations: `<key>/<key>.en.md`
function bundleInfo(inputPath) {
	if (!inputPath) return null;
	const key = path.basename(path.dirname(inputPath));
	const name = path.basename(inputPath);
	if (name === `${key}.md`) return { key, lang: "ru" };
	if (name === `${key}.en.md`) return { key, lang: "en" };
	return null;
}

// URL of the Russian original of an English translation (its folder holds the images)
const ruUrls = new Map();
function ruUrlOf(inputPath) {
	const dir = path.dirname(inputPath);
	if (!ruUrls.has(dir)) {
		const file = path.join(dir, `${path.basename(dir)}.md`);
		const permalink = fs.existsSync(file) && matter.read(file).data.permalink;
		if (!permalink) throw new Error(`No Russian original with a permalink for ${inputPath}`);
		ruUrls.set(dir, permalink);
	}
	return ruUrls.get(dir);
}

// Relative links to the page's own assets (`images/…`) → absolute links into `base`
function rebaseAssets(html, base) {
	return html.replace(/(src|href|data-full)="images\//g, `$1="${base}images/`);
}

// Russian URL → English URL of every translated post or page, read from the files' front matter
let enUrls = null;
function englishUrls() {
	if (enUrls) return enUrls;
	enUrls = new Map([["/", "/en/"]]);
	for (const file of fs.readdirSync("content", { recursive: true })) {
		const bundle = bundleInfo(path.join("content", file));
		if (!bundle || bundle.lang !== "en") continue;
		const enUrl = matter.read(path.join("content", file)).data.permalink;
		if (enUrl) enUrls.set(ruUrlOf(path.join("content", file)), enUrl);
	}
	return enUrls;
}

function localizeLinks(html) {
	const urls = englishUrls();
	return html.replace(/href="(?:https?:\/\/svobodaiznutri\.(?:com|ru))?(\/[^"#?]*)([#?][^"]*)?"/g, (link, url, rest) => {
		const enUrl = urls.get(url.endsWith("/") ? url : `${url}/`);
		return enUrl ? `href="${enUrl}${rest || ""}"` : link;
	});
}

function postsOf(collectionApi, lang) {
	return collectionApi.getFilteredByGlob(POSTS_GLOB).filter(item => (item.data.lang || "ru") === lang);
}

function termSlug(term, lang) {
	if (lang === "ru") return term;
	if (!terms[term]) throw new Error(`Term "${term}" is missing in _data/terms.js`);
	return terms[term].slug;
}

// URL of listing page `index` (0-based) of the home page (`term` null), a category or a tag
function listingUrl(lang, kind, term, index) {
	const prefix = lang === "ru" ? "" : `/${lang}`;
	const base = kind === "home" ? "/" : `/${kind}/${termSlug(term, lang)}/`;
	return `${prefix}${base}${index ? `page/${index + 1}/` : ""}`;
}

function listingPages(collectionApi) {
	// The home page lists posts oldest first, so the story reads in order; categories and tags list them newest first
	const groups = [];
	for (const lang of LANGS) {
		const posts = [...postsOf(collectionApi, lang)].reverse();
		if (!posts.length) continue;
		groups.push({ lang, kind: "home", term: null, posts: [...posts].reverse() });
		for (const [kind, dataKey] of [["category", "categories"], ["tag", "tags"]]) {
			const byTerm = new Map();
			for (const post of posts) {
				for (const term of post.data[dataKey] || []) {
					if (!byTerm.has(term)) byTerm.set(term, []);
					byTerm.get(term).push(post);
				}
			}
			for (const [term, termPosts] of byTerm) groups.push({ lang, kind, term, posts: termPosts });
		}
	}
	const pageCount = group => Math.ceil(group.posts.length / POSTS_PER_PAGE);

	const pages = [];
	for (const group of groups) {
		const { lang, kind, term } = group;
		const total = pageCount(group);
		const hrefs = Array.from({ length: total }, (_, i) => listingUrl(lang, kind, term, i));
		const others = groups.filter(other => other.lang !== lang && other.kind === kind && other.term === term);
		const info = kind === "category" && categoryInfo[term] ? categoryInfo[term][lang] || {} : {};
		for (let i = 0; i < total; i++) {
			const alternates = { [lang]: hrefs[i] };
			for (const other of others) {
				if (i < pageCount(other)) alternates[other.lang] = listingUrl(other.lang, kind, term, i);
			}
			pages.push({
				lang,
				kind,
				term,
				url: hrefs[i],
				title: kind === "home" ? undefined : info.name || (terms[term] && terms[term][lang]) || term,
				description: info.description,
				alternates,
				posts: group.posts.slice(i * POSTS_PER_PAGE, (i + 1) * POSTS_PER_PAGE),
				pager: { pageNumber: i, hrefs, previous: hrefs[i - 1], next: hrefs[i + 1] },
			});
		}
	}
	return pages;
}

function copyPageAssets({ dir, results }) {
	for (const { inputPath, outputPath } of results) {
		if (!inputPath.endsWith(".md") || !outputPath) continue;

		const srcDir = path.dirname(inputPath);
		if (path.basename(srcDir) !== path.basename(inputPath, ".md")) continue;

		const destDir = path.dirname(outputPath);
		for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
			if (entry.name.endsWith(".md") || entry.name.endsWith(".json")) continue;
			fs.cpSync(path.join(srcDir, entry.name), path.join(destDir, entry.name), { recursive: true });
		}
	}
}
