/*
 * Read-only stand-in for the old SERP Connect HTTP API.
 *
 * The original site talked to a Java/Neo4j backend. This version is a static
 * site: everything is loaded once from data/site.json (built from the
 * spreadsheets in the repository's data/ folder) and the old API functions are
 * answered from it, so the existing pages keep working unchanged.
 *
 * Every function returns a jQuery promise, as $.ajax did, so callers can keep
 * using .done/.fail/.always/.then. Anything that needed an account (logging in,
 * editing, submitting) is rejected.
 */
(function () {
    "use strict";

    var dataUrl = "data/site.json" + (window.SITE_VERSION ? "?v=" + window.SITE_VERSION : "")
    var loaded = null

    function load() {
        if (!loaded)
            loaded = $.getJSON(dataUrl).then(index)
        return loaded
    }

    // Precompute lookups once the data is in.
    function index(data) {
        var db = {
            taxonomy: data.taxonomy,
            collections: data.collections,
            entries: data.entries,
            entities: data.entities,
            edges: data.edges,
            entryById: {},
            entityById: {},
            collById: {},
            parentOf: {},
            baseIds: {}
        }
        data.entries.forEach(e => db.entryById[e.id] = e)
        data.entities.forEach(e => db.entityById[e.id] = e)
        data.collections.forEach(c => db.collById[c.id] = c)

        // parent links across the base taxonomy and every extension,
        // used to roll extension facets up to the nearest base facet
        data.taxonomy.taxonomy.forEach(f => {
            db.parentOf[f.id.toUpperCase()] = f.parent.toUpperCase()
        })
        data.collections.forEach(c => c.taxonomy.forEach(f => {
            db.parentOf[f.id.toUpperCase()] = f.parent.toUpperCase()
        }))

        // The facets the pages show: the SERP top-level facets plus, at
        // the second level, only facets that some entry is classified under
        // (directly or below them), whether they come from SERP or from a
        // collection's own taxonomy. Unused SERP facets are left out, and
        // deeper collection facets stay in that collection's extension.
        var used = {}
        data.edges.forEach(e => {
            var id = e.type.toUpperCase()
            while (id && id !== "ROOT" && !used[id]) {
                used[id] = true
                id = db.parentOf[id]
            }
        })
        var all = data.taxonomy.taxonomy.slice()
        data.collections.forEach(c => all = all.concat(c.taxonomy))
        var depth = id => {
            var d = 0
            while (id && id !== "ROOT") { d++; id = db.parentOf[id] }
            return d
        }
        var shown = {}
        db.displayTaxonomy = {
            version: data.taxonomy.version,
            taxonomy: all.filter(f => {
                var id = f.id.toUpperCase()
                var keep = (f.parent.toLowerCase() === "root") || (used[id] && depth(id) <= 2)
                if (keep && !shown[id]) { shown[id] = true; return true }
                return false
            })
        }
        db.baseIds = shown
        db.used = used
        // a collection's extension, minus what the display taxonomy holds
        // already and minus facets no entry uses
        data.collections.forEach(c => {
            c.extension = c.taxonomy.filter(f => {
                var id = f.id.toUpperCase()
                return used[id] && !shown[id]
            })
        })
        return db
    }

    function baseFacet(db, facet) {
        var id = facet.toUpperCase()
        while (id && !db.baseIds[id] && db.parentOf[id])
            id = db.parentOf[id]
        return db.baseIds[id] ? id : null
    }

    function ok(fn) {
        return load().then(db => fn(db))
    }

    function notAvailable() {
        // mimic a failed $.ajax call: (xhr, textStatus, errorThrown)
        var xhr = { status: 404, responseText: "Not available on the static site" }
        return $.Deferred().reject(xhr, "error", xhr.responseText).promise()
    }

    function missing(what) {
        var xhr = { status: 404, responseText: what + " not found" }
        return $.Deferred().reject(xhr, "error", xhr.responseText).promise()
    }

    function graphFor(db, entries, rollUp) {
        var ids = {}
        entries.forEach(e => ids[e.id] = true)
        var edges = []
        db.edges.forEach(edge => {
            if (!ids[edge.source]) return
            var type = rollUp ? baseFacet(db, edge.type) : edge.type
            if (type) edges.push({ source: edge.source, target: edge.target, type: type })
        })
        return { nodes: entries.map(e => Object.assign({}, e)), edges: edges }
    }

    // {FACET: [texts]} for one entry, under the facets it was classified in
    function entryTaxonomy(db, id) {
        var out = {}
        db.edges.forEach(edge => {
            if (edge.source !== id) return
            var text = db.entityById[edge.target].text
            var key = edge.type.toUpperCase()
            out[key] = out[key] || []
            if (out[key].indexOf(text) === -1) out[key].push(text)
        })
        return out
    }

    function inCollection(db, cid) {
        var c = db.collById[Number(cid)]
        return c ? c.entryIds.map(id => db.entryById[id]) : null
    }

    function collectionCall(cid, fn) {
        return load().then(db => {
            var c = db.collById[Number(cid)]
            return c ? fn(db, c) : missing("collection")
        })
    }

    window.api = {
        host: "",
        ajax: notAvailable,
        json: notAvailable,
        load: load
    }

    var v1 = window.api.v1 = {
        account: {},
        entry: {},
        collection: {},
        admin: {},
        project: {}
    }

    // Accounts do not exist on the static site.
    ;["resetPassword", "changePassword", "self", "loggedIn", "invites",
      "friends", "lookup", "projects", "register", "delete", "logout", "login",
      "confirmNewPassword"].forEach(fn => v1.account[fn] = notAvailable)

    // Lists every published collection, so the collection pickers fill up.
    v1.account.collections = function () {
        return ok(db => db.collections.map(c => ({ id: c.id, name: c.name })))
    }

    // Collections
    ;["create", "project", "invite", "kick", "leave", "addEntry", "members",
      "memberOf"].forEach(fn => v1.collection[fn] = notAvailable)

    v1.collection.isOwner = function () { return $.Deferred().resolve(false).promise() }
    v1.collection.url = function () { return "" }

    v1.collection.stats = function (cid) {
        return collectionCall(cid, (db, c) => ({ members: 0, entries: c.entryIds.length }))
    }

    v1.collection.entries = function (cid) {
        return collectionCall(cid, (db, c) => inCollection(db, cid))
    }

    v1.collection.graph = function (cid) {
        return collectionCall(cid, (db, c) => graphFor(db, inCollection(db, cid), false))
    }

    v1.collection.taxonomy = function (cid, extension) {
        if (extension) return notAvailable()
        return collectionCall(cid, (db, c) => ({ version: 1, taxonomy: c.extension }))
    }

    // The collection's own taxonomy as one tree, for its wheel: the SERP
    // top-level facets plus every facet of the collection that is used
    v1.collection.wheelTaxonomy = function (cid) {
        return collectionCall(cid, (db, c) => ({
            version: 1,
            taxonomy: db.taxonomy.taxonomy
                .filter(f => f.parent.toLowerCase() === "root")
                .concat(c.taxonomy.filter(f => db.used[f.id.toUpperCase()]))
        }))
    }

    // [{id, text}] for the entities used in a collection
    v1.collection.entities = function (cid) {
        return collectionCall(cid, (db, c) => db.entities
            .filter(e => e.collection === c.id)
            .map(e => ({ id: e.id, text: e.text })))
    }

    // [{facetId, text: [...]}]
    v1.collection.classification = function (cid) {
        return collectionCall(cid, (db, c) => {
            var byFacet = {}
            db.entities.filter(e => e.collection === c.id).forEach(e => {
                byFacet[e.facet] = byFacet[e.facet] || []
                byFacet[e.facet].push(e.text)
            })
            return Object.keys(byFacet).map(f => ({ facetId: f, text: byFacet[f] }))
        })
    }

    // Admin
    ;["acceptEntry", "rejectEntry", "collectionsOwnedBy", "deleteUser",
      "deleteEntry", "users", "pending", "isCollectionOwner",
      "deleteCollection"].forEach(fn => v1.admin[fn] = notAvailable)

    // Entries: everything, with facets rolled up to the base taxonomy
    v1.entry.all = function () {
        return ok(db => graphFor(db, db.entries, true))
    }

    v1.entry.get = function (id) {
        return load().then(db => {
            var e = db.entryById[Number(id)]
            return e ? Object.assign({}, e) : missing("entry")
        })
    }

    v1.entry.taxonomy = function (id) {
        return ok(db => entryTaxonomy(db, Number(id)))
    }

    v1.entry.collection = function (id) {
        // the old API answered with the one collection that holds the entry
        return load().then(db => {
            var c = db.collections.filter(c => c.entryIds.indexOf(Number(id)) !== -1)[0]
            return c ? { id: c.id, name: c.name } : missing("collection")
        })
    }

    // Project
    // What the search and explore pages build on: see displayTaxonomy above
    v1.project.taxonomy = v1.taxonomy = function (proj, taxonomy) {
        if (taxonomy) return notAvailable()
        return ok(db => db.displayTaxonomy)
    }

    // The full SERP taxonomy, for the overview wheel on the home page
    v1.serpTaxonomy = function () {
        return ok(db => db.taxonomy)
    }

    ;["create", "update", "delete", "get", "all"].forEach(fn => v1.project[fn] = notAvailable)

    // deprecated aliases kept for old callers
    v1.getEntry = v1.entry.get
    v1.getTaxonomyEntry = v1.entry.taxonomy
})()
