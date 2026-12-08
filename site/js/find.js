/*
 * "Find research": a short questionnaire about a practitioner's regression
 * testing problem and setting, followed by a ranked list of techniques with
 * the reasons for each one's place. The questions, and their plain-language
 * wording with the paper's terms, come from the collection's wizard.json.
 */
$(function () {
    "use strict"

    $("#find").addClass("current-view")

    var db, coll, wizard, entries
    var answers = {}      // step id -> { option index: true }
    var current = 0       // step index; steps.length means results
    var info = {}         // per entry: { facets: {ID: true}, texts: {text: true}, byFacet: {ID: [texts]} }

    var wanted = Number((window.location.hash || "").substring(1)) || null

    window.api.load().then(function (data) {
        db = data
        coll = db.collections.filter(c => c.wizard && (!wanted || c.id === wanted))[0]
        if (!coll) {
            document.querySelector(".wizard-body").textContent = "No collection has questions set up yet."
            return
        }
        wizard = coll.wizard
        entries = coll.entryIds.map(id => db.entryById[id])
        entries.forEach(e => info[e.id] = { facets: {}, texts: {}, byFacet: {} })
        db.edges.forEach(e => {
            var i = info[e.source]
            if (!i) return
            var text = db.entityById[e.target].text
            var f = e.type.toUpperCase()
            i.facets[f] = true
            i.texts[text.toLowerCase()] = true
            ;(i.byFacet[f] = i.byFacet[f] || []).push(text)
        })
        document.querySelector(".wizard-intro").textContent = wizard.intro || ""
        show(0)
    })

    // ---------------------------------------------------------------- steps

    function chosen(step) {
        var a = answers[step.id] || {}
        return step.options.filter((o, i) => a[i])
    }

    function show(index) {
        current = index
        renderSteps()
        var body = document.querySelector(".wizard-body")
        while (body.firstChild) body.removeChild(body.firstChild)
        body.appendChild(index < wizard.steps.length ? stepView(wizard.steps[index]) : resultsView())
        window.scrollTo({ top: 0, behavior: "smooth" })
    }

    function renderSteps() {
        var ol = document.querySelector(".wizard-steps")
        while (ol.firstChild) ol.removeChild(ol.firstChild)
        wizard.steps.concat([{ title: "Results" }]).forEach((s, i) => {
            var n = s.options ? chosen(s).length : 0
            var li = el("li" + (i === current ? ".current" : "") + (i < current ? ".done" : ""), [
                el("span.num", [String(i + 1)]),
                el("span.name", [s.short || shortTitle(s.title)]),
                n ? el("span.count", [String(n)]) : []
            ])
            li.addEventListener("click", () => show(i))
            ol.appendChild(li)
        })
    }

    function shortTitle(t) {
        return ({
            "What decision are you facing?": "Decision",
            "What do you want to achieve?": "Goals",
            "What is your system like?": "System",
            "How do you test, and who does it?": "Testing and team",
            "What information can you get hold of?": "Information",
            "Results": "Results"
        })[t] || t
    }

    function stepView(step) {
        var a = answers[step.id] = answers[step.id] || {}
        var options = step.options.map((o, i) => {
            var box = el("input", { type: "checkbox" })
            box.checked = !!a[i]
            box.addEventListener("change", () => { a[i] = box.checked; renderSteps() })
            return el("label.option", [
                box,
                el("span.text", [
                    el("span.label", [o.label]),
                    el("span.term", ["In the paper: " + o.term])
                ])
            ])
        })
        var back = el("button.btn-secondary", { type: "button" }, ["Back"])
        back.disabled = current === 0
        back.addEventListener("click", () => show(current - 1))
        var skip = el("button.btn-secondary", { type: "button" }, ["Skip this question"])
        skip.addEventListener("click", () => { answers[step.id] = {}; show(current + 1) })
        var next = el("button.btn-primary", { type: "button" },
            [current === wizard.steps.length - 1 ? "Show matching research" : "Next"])
        next.addEventListener("click", () => show(current + 1))

        return el("div.step", [
            el("h2", [step.title]),
            el("p.help", [step.help || ""]),
            el("div.options", options),
            el("div.buttons", [back, skip, next])
        ])
    }

    // -------------------------------------------------------------- results

    function matches(entryInfo, opt) {
        return opt.facet ? !!entryInfo.facets[opt.facet.toUpperCase()]
                         : !!entryInfo.texts[opt.value.toLowerCase()]
    }

    function assess(entry) {
        var i = info[entry.id]
        var r = { entry: entry, decision: { asked: false, hit: [], miss: [] },
                  goals: { asked: false, hit: [], miss: [] },
                  context: { asked: false, hit: [], miss: [] },
                  information: { asked: false, uses: [], missing: [] } }
        wizard.steps.forEach(step => {
            var picked = chosen(step)
            if (step.kind === "information") {
                r.information.asked = picked.length > 0
                var have = {}
                picked.forEach(o => have[o.facet.toUpperCase()] = true)
                step.options.forEach(o => {
                    var f = o.facet.toUpperCase()
                    if (!i.facets[f]) return
                    var use = { opt: o, details: i.byFacet[f] || [] }
                    r.information.uses.push(use)
                    if (r.information.asked && !have[f]) r.information.missing.push(use)
                })
                return
            }
            var bucket = step.kind === "decision" ? r.decision : step.kind === "goal" ? r.goals : r.context
            if (picked.length) bucket.asked = true
            picked.forEach(o => (matches(i, o) ? bucket.hit : bucket.miss).push(o))
        })
        // decisions this technique supports, whatever was asked
        var decisionStep = wizard.steps.filter(s => s.kind === "decision")[0]
        r.supports = decisionStep ? decisionStep.options.filter(o => matches(i, o)) : []

        r.decisionOk = !r.decision.asked || r.decision.hit.length > 0
        r.score = r.goals.hit.length * 3 + r.context.hit.length - r.information.missing.length * 2.5
        if (!r.decisionOk) r.tier = 3
        else if (r.information.missing.length <= 1 &&
                 (!r.goals.asked || r.goals.hit.length > 0) &&
                 (!r.context.asked || r.context.hit.length > 0)) r.tier = 1
        else r.tier = 2
        return r
    }

    function resultsView() {
        var results = entries.map(assess)
            .sort((a, b) => (a.tier - b.tier) || (b.score - a.score) || a.entry.title.localeCompare(b.entry.title))
        var tiers = [
            { n: 1, title: "Good matches", note: "Support your decision, target at least one of your goals, were evaluated in a setting like yours, and need at most one kind of information you don't have." },
            { n: 2, title: "Partial matches", note: "Support your decision, but miss some of your goals or your setting, or need two or more kinds of information you don't have." },
            { n: 3, title: "For other decisions", note: "These address a different regression testing decision than the one you picked." }
        ]
        var anyAnswer = wizard.steps.some(s => chosen(s).length)

        var summary = el("div.summary", [
            el("h2", ["Your answers"]),
            el("ul", wizard.steps.map((s, i) => {
                var picked = chosen(s)
                var change = el("a.link", { href: "#" }, ["change"])
                change.addEventListener("click", ev => { ev.preventDefault(); show(i) })
                return el("li", [
                    el("strong", [shortTitle(s.title) + ": "]),
                    picked.length ? picked.map(o => o.label).join("; ") : el("em", ["skipped"]),
                    " (", change, ")"
                ])
            })),
            el("p.how", [
                "How the list is ordered: techniques that support your decision come first. Within that, ",
                "each goal a technique targets counts most, then each part of your setting it was evaluated in. ",
                "A technique that needs information you said you don't have moves down and is marked, but is not hidden. ",
                "\"Not evaluated for\" means the paper did not report it, not that the technique cannot work there."
            ])
        ])

        var restart = el("button.btn-secondary", { type: "button" }, ["Start again"])
        restart.addEventListener("click", () => { answers = {}; show(0) })

        var sections = tiers.map(t => {
            var list = results.filter(r => r.tier === t.n)
            if (!list.length) return []
            var cards = list.map(card)
            if (t.n === 3) {
                return el("details.tier", [
                    el("summary", [t.title + " (" + list.length + ")"]),
                    el("p.tier-note", [t.note]),
                    cards
                ])
            }
            return el("section.tier", [
                el("h2", [t.title + " (" + list.length + ")"]),
                el("p.tier-note", [t.note]),
                cards
            ])
        })

        return el("div.results", [
            anyAnswer ? [] : el("p.notice", ["You skipped every question, so all techniques are listed in alphabetical order."]),
            summary,
            sections,
            el("div.buttons", [restart])
        ])
    }

    function line(cls, mark, parts) {
        return el("li." + cls, [el("span.mark", [mark]), parts])
    }

    function withTerm(o) {
        return [o.label, el("span.term-inline", [" (" + o.term + ")"])]
    }

    function card(r) {
        var e = r.entry
        var lines = []

        if (r.supports.length)
            lines.push(line(r.decisionOk ? "ok" : "no", r.decisionOk ? "✓" : "✗",
                ["Helps with: ", r.supports.map(o => o.term.toLowerCase()).join(", ")]))

        r.goals.hit.forEach(o => lines.push(line("ok", "✓", ["Targets: ", withTerm(o)])))
        r.goals.miss.forEach(o => lines.push(line("gap", "–", ["Not reported for: ", withTerm(o)])))
        r.context.hit.forEach(o => lines.push(line("ok", "✓", ["Evaluated in: ", withTerm(o)])))
        r.context.miss.forEach(o => lines.push(line("gap", "–", ["Not evaluated for: ", withTerm(o)])))

        if (r.information.uses.length) {
            var have = r.information.uses.filter(u => r.information.missing.indexOf(u) < 0)
            if (have.length)
                lines.push(line(r.information.asked ? "ok" : "info", r.information.asked ? "✓" : "•", [
                    r.information.asked ? "Uses information you have: " : "Uses: ",
                    have.map(u => u.opt.term + " (" + u.details.join(", ") + ")").join("; ")
                ]))
            r.information.missing.forEach(u => lines.push(line("no", "✗", [
                "Needs information you don't have: ", el("strong", [u.opt.term]),
                " (" + u.details.join(", ") + ")"
            ])))
        }

        var refs = (e.reference || "").split(/\s*;\s*(?=\[S\d+\])/).filter(x => x)
        var dois = (e.doi || "").split(/\s*[;|]\s*/).filter(x => x)

        return el("article.card.tier-" + r.tier, [
            el("h3", [e.title || ("#" + e.id)]),
            el("ul.reasons", lines),
            e.description ? el("details.more", [
                el("summary", ["Description and papers"]),
                el("p", [e.description]),
                el("ul.refs", refs.map(x => el("li", [x]))),
                dois.length ? el("p.dois", ["DOI: ", dois.map((d, k) => [
                    k ? ", " : "",
                    el("a.link", { href: "https://doi.org/" + d, target: "_blank", rel: "noopener" }, [d])
                ])]) : []
            ]) : []
        ])
    }
})
