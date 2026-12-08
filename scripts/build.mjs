// Builds the static SERP Connect site into dist/.
//
//   node scripts/build.mjs           build the site
//   node scripts/build.mjs --check   only validate the data in data/
//
// The data lives in data/: the base taxonomy (taxonomy.json) and one folder
// per collection under data/collections/, each with collection.json (name,
// taxonomy extension, how to read the spreadsheet's columns) and entries.csv.
// Any problem in the data stops the build with a message that says which
// file, row and column to fix.

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import pug from "pug"
import less from "less"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const dist = path.join(root, "dist")
const checkOnly = process.argv.includes("--check")
const site = JSON.parse(fs.readFileSync(path.join(root, "site.config.json"), "utf8"))
// on GitHub the workflow passes the repository's own address
if (process.env.REPO_URL) site.repoUrl = process.env.REPO_URL

// ---------------------------------------------------------------- CSV

// RFC 4180: commas between fields, quotes around fields that hold commas,
// quotes or line breaks, "" for a quote inside quotes.
function parseCsv(text) {
    text = text.replace(/^﻿/, "")
    const rows = []
    let row = [], field = "", quoted = false
    for (let i = 0; i < text.length; i++) {
        const c = text[i]
        if (quoted) {
            if (c === '"' && text[i + 1] === '"') { field += '"'; i++ }
            else if (c === '"') quoted = false
            else field += c
        } else if (c === '"') quoted = true
        else if (c === ",") { row.push(field); field = "" }
        else if (c === "\n" || c === "\r") {
            if (c === "\r" && text[i + 1] === "\n") i++
            row.push(field); rows.push(row); row = []; field = ""
        } else field += c
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row) }
    return rows.filter(r => r.some(f => f.trim() !== ""))
}

// ---------------------------------------------------------------- data

const errors = []
function fail(where, msg) { errors.push(`${where}: ${msg}`) }

function readJson(file) {
    try { return JSON.parse(fs.readFileSync(file, "utf8")) }
    catch (e) { fail(path.relative(root, file), `not valid JSON (${e.message})`); return null }
}

function splitValues(cell) {
    return cell.split("|").map(v => v.trim()).filter(v => v)
}

function buildData() {
    const taxonomy = readJson(path.join(root, "data", "taxonomy.json"))
    if (!taxonomy) return null
    const baseIds = new Set(taxonomy.taxonomy.map(f => f.id.toUpperCase()))

    const collDir = path.join(root, "data", "collections")
    const folders = fs.readdirSync(collDir).filter(f => fs.statSync(path.join(collDir, f)).isDirectory()).sort()

    const out = { taxonomy, collections: [], entries: [], entities: [], edges: [] }
    const usedIds = new Set()
    let nextEntry = 1, nextEntity = 100000

    for (const folder of folders) {
        const where = `data/collections/${folder}`
        const conf = readJson(path.join(collDir, folder, "collection.json"))
        if (!conf) continue
        if (!Number.isInteger(conf.id) || conf.id < 1) { fail(`${where}/collection.json`, `"id" must be a whole number above 0`); continue }
        if (usedIds.has(conf.id)) { fail(`${where}/collection.json`, `id ${conf.id} is used by another collection`); continue }
        usedIds.add(conf.id)

        // the collection's facets: base taxonomy plus its extension
        const facets = new Set(baseIds)
        const extension = conf.taxonomy || []
        const pending = [...extension]
        for (let guard = 0; pending.length && guard < 1000; guard++) {
            const f = pending.shift()
            if (!f.id || !f.name || !f.parent) { fail(`${where}/collection.json`, `taxonomy entry needs id, name and parent: ${JSON.stringify(f)}`); continue }
            if (facets.has(f.parent.toUpperCase()) || f.parent.toLowerCase() === "root") facets.add(f.id.toUpperCase())
            else pending.push(f)
        }
        pending.forEach(f => fail(`${where}/collection.json`, `facet ${f.id} has parent ${f.parent}, which is not in the taxonomy`))

        const checkFacet = (id, col) => {
            if (!facets.has(String(id).toUpperCase())) fail(`${where}/collection.json`, `column "${col}" points to facet ${id}, which is not in the taxonomy`)
        }
        for (const [col, spec] of Object.entries(conf.columns || {})) {
            if (spec.facet) checkFacet(spec.facet, col)
            for (const id of Object.values(spec.route || {})) checkFacet(id, col)
            for (const id of Object.values(spec.routeByPrefix || {})) checkFacet(id, col)
        }

        const csvFile = path.join(collDir, folder, "entries.csv")
        if (!fs.existsSync(csvFile)) { fail(where, "entries.csv is missing"); continue }
        const rows = parseCsv(fs.readFileSync(csvFile, "utf8"))
        const header = rows.shift().map(h => h.trim())
        for (const col of Object.keys(conf.columns || {}))
            if (!header.includes(col)) fail(`${where}/entries.csv`, `column "${col}" (named in collection.json) is not in the header row`)
        for (const col of header)
            if (col && !(col in (conf.columns || {}))) fail(`${where}/entries.csv`, `column "${col}" is not described in collection.json, so it would be ignored`)

        const type = conf.entryType || "research"
        const entityIds = new Map()
        const coll = { id: conf.id, name: conf.name, description: conf.description || "", taxonomy: extension, entryIds: [] }

        // optional questions for the "find research" wizard
        const wizardFile = path.join(collDir, folder, "wizard.json")
        if (fs.existsSync(wizardFile)) {
            const wizard = readJson(wizardFile)
            if (wizard) {
                coll.wizard = wizard
                for (const step of wizard.steps || [])
                    for (const opt of step.options || [])
                        if (opt.facet) checkFacet(opt.facet, `wizard step "${step.id}"`)
            }
        }

        rows.forEach((cells, i) => {
            const rowWhere = `${where}/entries.csv row ${i + 2}`
            const entry = { id: nextEntry++, type, reference: "", doi: "", description: "", contact: "", date: "", title: "", studies: "" }
            const links = []

            header.forEach((col, c) => {
                const spec = (conf.columns || {})[col]
                const cell = (cells[c] || "").trim()
                if (!spec || !cell) return
                if (spec.field) {
                    entry[spec.field] = spec.field === "reference" || spec.field === "doi"
                        ? splitValues(cell).join("; ") : cell
                    return
                }
                if (spec.alsoField) entry[spec.alsoField] = cell
                for (const value of splitValues(cell)) {
                    let facet = spec.facet, text = value
                    if (spec.route) {
                        facet = spec.route[value] || spec.route["*"]
                        if (!facet) { fail(`${rowWhere}, column "${col}"`, `"${value}" is not one of: ${Object.keys(spec.route).join(", ")}`); continue }
                    } else if (spec.routeByPrefix) {
                        const m = value.match(/^([^:]+):\s*(.+)$/)
                        facet = m && spec.routeByPrefix[m[1].trim()]
                        if (!facet) { fail(`${rowWhere}, column "${col}"`, `"${value}" should start with one of: ${Object.keys(spec.routeByPrefix).join(", ")}, then a colon`); continue }
                        text = m[2].trim()
                    }
                    links.push([facet.toUpperCase(), text])
                }
            })

            if (type === "research" && !entry.reference) fail(rowWhere, "research entries need a reference")
            if (type === "challenge" && !entry.description) fail(rowWhere, "challenge entries need a description")
            if (!links.length) fail(rowWhere, "the entry is not classified under any facet")

            for (const [facet, text] of links) {
                const key = facet + "\u0000" + text.toLowerCase()
                if (!entityIds.has(key)) {
                    const id = nextEntity++
                    entityIds.set(key, id)
                    out.entities.push({ id, text, facet, collection: conf.id })
                }
                out.edges.push({ source: entry.id, target: entityIds.get(key), type: facet })
            }
            out.entries.push(entry)
            coll.entryIds.push(entry.id)
        })
        if (coll.wizard) {
            const texts = new Set(out.entities.filter(e => e.collection === conf.id).map(e => e.text.toLowerCase()))
            for (const step of coll.wizard.steps || [])
                for (const opt of step.options || [])
                    if (opt.value && !texts.has(opt.value.toLowerCase()))
                        fail(`${where}/wizard.json`, `step "${step.id}": no entry uses the value "${opt.value}"`)
        }
        out.collections.push(coll)
    }
    out.collections.sort((a, b) => a.id - b.id)
    return out
}

// ---------------------------------------------------------------- site

function copyDir(src, dst) {
    fs.mkdirSync(dst, { recursive: true })
    for (const f of fs.readdirSync(src)) {
        const s = path.join(src, f), d = path.join(dst, f)
        if (fs.statSync(s).isDirectory()) copyDir(s, d)
        else fs.copyFileSync(s, d)
    }
}

async function buildSite(data) {
    const version = (process.env.GITHUB_SHA || Date.now().toString(36)).slice(0, 10)
    site.version = version
    // with a single collection, the search and explore links open it directly
    site.startHash = data.collections.length === 1 ? "#" + data.collections[0].id : ""
    fs.rmSync(dist, { recursive: true, force: true })
    fs.mkdirSync(path.join(dist, "data"), { recursive: true })
    fs.writeFileSync(path.join(dist, "data", "site.json"), JSON.stringify(data))

    const views = path.join(root, "site", "views")
    for (const f of fs.readdirSync(views)) {
        if (!f.endsWith(".pug") || f === "base.pug") continue
        // add the build version to local scripts and styles, so browsers
        // load the new files after every update instead of cached ones
        const html = pug.renderFile(path.join(views, f), { settings: site })
            .replace(/(src|href)="((?:js|css)\/[^"?#]+\.(?:js|css))"/g, `$1="$2?v=${version}"`)
        fs.writeFileSync(path.join(dist, f.replace(/\.pug$/, ".html")), html)
    }

    const lessFile = path.join(root, "site", "less", "all.less")
    const css = await less.render(fs.readFileSync(lessFile, "utf8"), { filename: lessFile })
    fs.mkdirSync(path.join(dist, "css"), { recursive: true })
    fs.writeFileSync(path.join(dist, "css", "all.css"), css.css)

    copyDir(path.join(root, "site", "js"), path.join(dist, "js"))
    copyDir(path.join(root, "site", "img"), path.join(dist, "img"))
    fs.copyFileSync(path.join(root, "site", "favicon.ico"), path.join(dist, "favicon.ico"))

    // third-party libraries come from npm, so updates show up in package.json
    const vendor = path.join(dist, "js", "vendor")
    fs.copyFileSync(path.join(root, "node_modules", "jquery", "dist", "jquery.min.js"), path.join(vendor, "jquery.min.js"))
    fs.copyFileSync(path.join(root, "node_modules", "d3", "d3.min.js"), path.join(vendor, "d3.v3.min.js"))

    // GitHub Pages: serve files as they are, and show 404.html for missing pages
    fs.writeFileSync(path.join(dist, ".nojekyll"), "")
}

const data = buildData()
if (errors.length || !data) {
    console.error(`The data has ${errors.length} problem(s):\n` + errors.map(e => "  - " + e).join("\n"))
    process.exit(1)
}
console.log(`Data OK: ${data.collections.length} collection(s), ${data.entries.length} entries, ${data.entities.length} classified values.`)
if (!checkOnly) {
    await buildSite(data)
    console.log(`Site built in ${path.relative(process.cwd(), dist) || "dist"}/`)
}
