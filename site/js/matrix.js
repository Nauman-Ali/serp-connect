/*
 * Explore: a technique-by-facet matrix for one collection.
 *
 * Rows are the collection's entries, columns its facets, grouped under the
 * four SERP facets and under the collection's own groups (such as
 * system-related factors). Colours follow the SERP wheel on the home page.
 * Clicking column names filters the rows (an entry must have all of them),
 * clicking a group name folds it into one column, and clicking an entry
 * opens its details.
 */
$(function () {
    "use strict"

    $("#explore").addClass("current-view")

    // the SERP wheel's colours for the four facets (see util/color.js and
    // the wheel on the home page), and the light shade of each for groups
    var palette = window.util.colorScheme()
    var wheelColor = {
        EFFECT: palette('effect')(0),
        SCOPE: palette('scope')(0),
        CONTEXT: palette('context')(0),
        INTERVENTION: palette('intervention')(1)
    }
    var familyOf = {}
    var dark = fam => palette(fam.toLowerCase())(1)
    var light = fam => palette(fam.toLowerCase())(0)

    var state = { filters: {}, folded: {} }
    var db, coll, tree, entries, byEntry

    var wanted = Number((window.location.hash || "").substring(1)) || null

    window.api.load().then(function (data) {
        db = data
        coll = db.collections.filter(c => c.id === wanted)[0] || db.collections[0]
        if (!coll) return
        if (!window.location.hash) history.replaceState(null, "", "#" + coll.id)

        document.querySelector(".matrix-title").textContent = coll.name

        // the collection's taxonomy: SERP's four facets plus its own facets
        // that some entry uses
        tree = buildTree(db, coll)
        entries = coll.entryIds.map(id => db.entryById[id])

        // facet -> entity texts, per entry
        byEntry = {}
        db.edges.forEach(e => {
            var row = byEntry[e.source] = byEntry[e.source] || {}
            var key = e.type.toUpperCase()
            row[key] = row[key] || []
            row[key].push(db.entityById[e.target].text)
        })

        render()
    })

    function buildTree(db, coll) {
        var nodes = db.taxonomy.taxonomy
            .filter(f => f.parent.toLowerCase() === "root")
            .concat(coll.taxonomy.filter(f => db.used[f.id.toUpperCase()]))
            .map(f => ({ id: f.id.toUpperCase(), name: f.name, parent: f.parent.toUpperCase(), desc: f.desc, children: [] }))
        var byId = {}
        nodes.forEach(n => byId[n.id] = n)
        var roots = []
        nodes.forEach(n => {
            if (byId[n.parent]) byId[n.parent].children.push(n)
            else roots.push(n)
        })
        roots.forEach(function mark(n, top) {
            familyOf[n.id] = top || n.id
            n.children.forEach(c => mark(c, top || n.id))
        })
        return roots
    }

    // facets an entry has under a node (the node itself or anything below it)
    function valuesUnder(entryId, node) {
        var row = byEntry[entryId] || {}
        var out = []
        ;(function walk(n) {
            if (row[n.id]) out = out.concat(row[n.id])
            n.children.forEach(walk)
        })(node)
        return out
    }

    /* The columns: for each top facet, its groups (foldable) and facets.
     * A top facet's own leaf-less level (such as intervention, which holds
     * the technique names) gets no column. */
    function columns() {
        var cols = []
        tree.forEach(top => {
            top.children.forEach(child => {
                if (child.children.length === 0) {
                    cols.push({ top: top, group: null, node: child })
                } else if (state.folded[child.id]) {
                    cols.push({ top: top, group: child, node: child, folded: true })
                } else {
                    child.children.forEach(leaf => cols.push({ top: top, group: child, node: leaf }))
                }
            })
        })
        return cols
    }

    function visibleEntries() {
        var keys = Object.keys(state.filters).filter(k => state.filters[k])
        return entries.filter(entry => keys.every(k => {
            var node = findNode(k)
            return node && valuesUnder(entry.id, node).length > 0
        }))
    }

    function findNode(id) {
        var found = null
        tree.forEach(function walk(n) {
            if (n.id === id) found = n
            n.children.forEach(walk)
        })
        return found
    }

    function render() {
        var table = document.getElementById("matrix")
        while (table.firstChild) table.removeChild(table.firstChild)

        var cols = columns()
        var rows = visibleEntries()

        // header row 1: the four facets
        var spans = []
        cols.forEach(c => {
            var last = spans[spans.length - 1]
            if (last && last.top === c.top) last.n++
            else spans.push({ top: c.top, n: 1 })
        })
        var r1 = el("tr", [el("th.corner", { rowspan: 3 }, [
            el("span", [rows.length + " of " + entries.length + " techniques"])
        ])].concat(spans.map(s => {
            var th = el("th.top", { colspan: s.n, title: s.top.desc || "" }, [s.top.name])
            th.style.background = wheelColor[s.top.id] || light(s.top.id)
            if (s.top.id === "INTERVENTION") th.style.color = "#fff"
            return th
        })))

        // header row 2: groups (click to fold or unfold)
        var gspans = []
        cols.forEach(c => {
            var key = c.group ? c.group.id : "_" + c.top.id + "_" + c.node.id
            var last = gspans[gspans.length - 1]
            if (last && last.key === key) last.n++
            else gspans.push({ key: key, group: c.group, top: c.top, n: 1, folded: c.folded })
        })
        var r2 = el("tr", gspans.map(g => {
            if (!g.group) {
                var blank = el("th.group.blank", { colspan: g.n })
                blank.style.background = light(g.top.id)
                return blank
            }
            var th = el("th.group.clickable", {
                colspan: g.n,
                title: (g.folded ? "Unfold " : "Fold ") + g.group.name
            }, [(g.folded ? "▸ " : "▾ ") + g.group.name])
            th.style.background = light(g.top.id)
            th.addEventListener("click", () => {
                state.folded[g.group.id] = !state.folded[g.group.id]
                render()
            })
            return th
        }))

        // header row 3: facet names, vertical (click to filter)
        var r3 = el("tr", cols.map(c => {
            var on = !!state.filters[c.node.id]
            var label = c.folded ? c.node.name + " (any)" : c.node.name
            var th = el("th.facet.clickable" + (on ? ".on" : ""), {
                title: (on ? "Remove filter: " : "Show only techniques with: ") + c.node.name +
                    (c.node.desc ? "\n" + c.node.desc : "")
            }, [el("span", [label])])
            th.style.background = on ? dark(c.top.id) : light(c.top.id)
            th.addEventListener("click", () => {
                state.filters[c.node.id] = !state.filters[c.node.id]
                render()
            })
            return th
        }))

        var thead = el("thead", [r1, r2, r3])

        var tbody = el("tbody", rows.map(entry => {
            var name = el("th.entry", { title: "Show details" }, [entry.title || ("#" + entry.id)])
            name.addEventListener("click", () => showEntry(entry))
            return el("tr", [name].concat(cols.map(c => {
                var values = valuesUnder(entry.id, c.node)
                if (!values.length) return el("td")
                var td = el("td.hit", { title: c.node.name + ":\n" + values.join("\n") }, [el("span.dot")])
                td.firstChild.style.background = palette(c.top.id.toLowerCase())(1)
                return td
            })))
        }))

        table.appendChild(thead)
        table.appendChild(tbody)

        var active = Object.keys(state.filters).filter(k => state.filters[k])
        document.getElementById("matrix-count").textContent = active.length
            ? "Filtered by: " + active.map(k => findNode(k).name).join(" + ")
            : ""
        var clear = document.getElementById("matrix-clear")
        clear.hidden = active.length === 0
        clear.onclick = () => { state.filters = {}; render() }

        if (!rows.length) {
            tbody.appendChild(el("tr", [el("td.none", { colspan: cols.length + 1 }, [
                "No technique has all of these. Remove a filter, or try ",
                el("a.link", { href: "find.html" }, ["describing your problem"]),
                " to see near matches."
            ])]))
        }
    }

    function showEntry(entry) {
        Promise.all([
            window.api.v1.entry.get(entry.id),
            window.api.v1.entry.taxonomy(entry.id)
        ]).then(res => window.modals.entryModal(coll.id, res[0], res[1]))
    }
})
