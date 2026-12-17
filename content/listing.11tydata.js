module.exports = {
	eleventyComputed: {
		lang: data => data.listing.lang,
		title: data => data.listing.title,
		description: data => data.listing.description,
		alternates: data => data.listing.alternates,
	},
};
