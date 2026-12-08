(function(scope) {
	scope.CATEGORY_FACET = 0
	scope.CATEGORY_RESEARCH = 1
	scope.CATEGORY_CHALLENGE = 2
	scope.CATEGORY_HEADER = 3
})(window);

/* visualisation conf: window.explore_conf */
(function (scope) {

	var conf = {}

	/* The entries form a column in the middle (challenges, if a collection
	 * has any, slightly to its left); the taxonomy is laid out around them
	 * in graph-parse.js: effect on top, scope and context on the left,
	 * intervention on the right. */
	var baseX = d3.scale.ordinal()
		.domain(["challenge", "research"])
		.range([0.44, 0.5])

	/* entries run from below the effect row to the bottom */
	var baseY = d3.scale.linear()
		.range([0.2, 1])

	conf.x = (c, p) => baseX(c)
	conf.y = (c, p) => baseY(p)

	/* where the clusters go: [x, top y, bottom y] for the side columns */
	conf.layout = {
		top: { y: 0.06, x0: 0.14, x1: 0.68 },
		left: { x: 0.06, y0: 0.16, y1: 1 },
		right: { x: 0.8, y0: 0.16, y1: 1 }
	}

	/* node color: either yellowish or gray */
	conf.color = d3.scale.ordinal()
		.domain(["challenge", "research"])
		.range(["#BAF", "#FAB"])

	conf.pruneUnused = false

	/* vertical space between the facet clusters (effect, scope, ...) */
	conf.clusterGap = 0.05

	/* export */
	scope.explore_conf = conf

})(window); // safety
