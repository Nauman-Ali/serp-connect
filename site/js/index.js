$(document).ready(function() {
    $("#home").addClass("current-view");

    var serpWheel = $.Deferred()
    Dataset.loadDefault(data => {
		api.v1.serpTaxonomy().then(serp => {
			var taxonomy = new window.Taxonomy(serp.taxonomy)
			window.overview.renderGraph('#taxonomy', data, taxonomy)
			serpWheel.resolve()
		})
	})

	// a second wheel: the regression testing collection's own taxonomy
	var rt = document.getElementById('taxonomy-rt')
	if (rt) {
		var cid = 1
		Promise.all([
			api.v1.collection.graph(cid),
			api.v1.collection.wheelTaxonomy(cid),
			serpWheel
		]).then(res => {
			var data = new Dataset(res[0])
			var taxonomy = new window.Taxonomy(res[1].taxonomy)
			window.overview.renderGraph('#taxonomy-rt', data, taxonomy, {
				suffix: '-rt',
				labels: 'full',
				colorAll: true,
				// the same colours as the SERP wheel: its four facets as they
				// are drawn there, and the light shade of each facet's colour
				// (as on the SERP wheel's outer ring) for everything below
				fill: (d, color) => {
					if (d.depth === 0) return color('root')(0)
					var same = document.querySelector('#taxonomy path#path' + d.name)
					if (d.depth === 1 && same) return same.style.fill
					return color(d.name)(0)
				},
				total: data.nodes().length,
				searchUrl: id => 'search.html?facet=' + encodeURIComponent(id) + '#' + cid
			})
		})
	}
})

