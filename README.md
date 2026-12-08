# SERP Connect

SERP Connect links practical challenges with research results in software
engineering, using taxonomies built on the SERP architecture (Petersen and
Engström, 2014) such as SERP-test.

This is a static version of the original site. The original
(github.com/serpconnect) ran on a Java and Neo4j server that is no longer
maintained. Here there is no server and no database: the entries are kept as
spreadsheets in this repository, and GitHub rebuilds and publishes the site
whenever they change. Searching, exploring and browsing work as before;
accounts, submitting entries online and editing collections are gone.

## Adding or correcting entries

Each collection is a folder under `data/collections/` with two files:

- `entries.csv`: one row per entry. Where a cell holds several values,
  separate them with `|`, for example `Selection | Prioritization`.
- `collection.json`: the collection's id, name and description, the facets it
  adds to the SERP taxonomy, and what each spreadsheet column means.

To correct or add entries to an existing collection:

1. Open `entries.csv` in a spreadsheet program, edit it, and save it as CSV
   (UTF-8). Keep the header row as it is.
2. On GitHub, open the collection's folder, choose **Add file > Upload files**,
   upload the new `entries.csv`, and commit.
3. The **Build and publish the site** action runs. After a minute or two the
   site shows the change. If the spreadsheet has a mistake, the action fails
   and its log says which row and column to fix; the live site is left as it
   was.

To add a new collection, copy an existing folder, give it a new `id` in
`collection.json`, and adapt the columns to your spreadsheet.

### How columns are read

In `collection.json`, `columns` maps each header in `entries.csv` to one of:

| Setting | Meaning |
| --- | --- |
| `{"field": "reference"}` | An entry field: `reference`, `doi`, `description`, `contact`, `date`, `studies` |
| `{"facet": "SUT"}` | Each value is classified under that facet |
| `{"route": {"Selection": "RT_SELECTION", "*": "OTHER"}}` | Each value goes to the facet named for it; `*` catches the rest |
| `{"routeByPrefix": {"Test cases": "RT_INFO_TESTCASES"}}` | Values look like `Test cases: Age`, and the part before the colon picks the facet |

Research entries need a reference and challenge entries a description, and
every entry must be classified under at least one facet.

The base SERP taxonomy is in `data/taxonomy.json`.

### The "find research" questions

`data/collections/regression-testing/wizard.json` holds the questions on the
find research page. Each option has a plain-language `label`, the paper's
`term`, and either a `facet` (a taxonomy id) or a `value` (a text that appears
in entries.csv). The build stops with an error if a facet or value does not
exist, so a renamed value in the spreadsheet is caught before it goes live.

## Running it locally

Needs Node.js 20 or later.

```bash
npm install
npm run check   # validate the data only
npm run build   # build the site into dist/
npm run serve   # build and serve it at http://localhost:8181
```

## How it works

`scripts/build.mjs` reads the data, checks it, and writes `dist/data/site.json`,
then renders the pages in `site/views` (Pug), compiles `site/less` to CSS and
copies the scripts. `site/js/api.js` answers the old site's API calls from
`site.json`, so the original pages run unchanged in the browser.

## Credits

SERP Connect was developed at Lund University and Blekinge Institute of
Technology, with support from ELLIIT. See `CONTRIBUTORS` for the people who
built the original site. BSD 2-Clause licence, see `LICENSE`.
