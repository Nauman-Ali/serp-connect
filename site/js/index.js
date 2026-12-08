$(document).ready(function() {
    $("#home").addClass("current-view");

    Dataset.loadDefault(data => {
		api.v1.serpTaxonomy().then(serp => {
			var taxonomy = new window.Taxonomy(serp.taxonomy)
			window.overview.renderGraph('#taxonomy', data, taxonomy)
		})
	})

	// a second wheel: the regression testing collection's own taxonomy
	var rt = document.getElementById('taxonomy-rt')
	if (rt) {
		var cid = 1
		Promise.all([
			api.v1.collection.graph(cid),
			api.v1.collection.wheelTaxonomy(cid)
		]).then(res => {
			var data = new Dataset(res[0])
			var taxonomy = new window.Taxonomy(res[1].taxonomy)
			window.overview.renderGraph('#taxonomy-rt', data, taxonomy, {
				suffix: '-rt',
				labels: 'full',
				colorAll: true,
				total: data.nodes().length,
				searchUrl: id => 'search.html?facet=' + encodeURIComponent(id) + '#' + cid
			})
		})
	}
})

