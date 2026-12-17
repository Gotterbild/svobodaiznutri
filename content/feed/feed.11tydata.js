module.exports = {
	eleventyExcludeFromCollections: true,
	eleventyComputed: {
		lang: data => data.feed.lang,
	},
}
