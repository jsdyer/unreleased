# Unreleased Worlds Index

<!-- coolcode:guide -->
Download an official CMF export, open it locally and correct its column mapping before filtering or adding rows to the research queue. A funded-project row is not proof of release or cancellation, and the imported file and queue stay in the current tab.
<!-- /coolcode:guide -->

A browser-local CoolCode workbench for private research into games, films and interactive projects supported by the Canada Media Fund.

1. Open the official [Funded Projects Database](https://cmf-fmc.ca/funded-projects/) and filter by year, program or project.
2. Select **Export Results (XLSX)** in the source. CSV exports are also supported.
3. Open the file in the Unreleased Worlds Index and search the imported rows. Use **Column settings** to correct any unmapped fields. A project title column is required.

Search covers the full imported row, including unrecognized columns. Exact phrases can be enclosed in double quotes. Filters appear for relevant columns when the export contains values. Use the fiscal-year chart, project record details, and an in-tab research queue to explore related funding stages. Original project lookup links open a matching search on CMF.

An export row describes a published funding record. One title may have multiple rows for different years or stages. Compare the original listing, production company catalogues, and archived sites to investigate whether, when, or under which name a project shipped.

## Source and rights

CMF describes CSV export on the [official project database page](https://cmf-fmc.ca/funded-projects/). Its current export control uses XLSX. The [CMF legal terms](https://cmf-fmc.ca/legal/) limit copying and printing to internal use and reserve further publishing or distribution subject to written consent.

This app serves only its own interface and import code. Your export, searches, filters, and pinned items remain in the current tab. External lookup links navigate to CMF or a search engine when clicked. The site does not distribute a dataset or fetch it on a schedule. To refresh your research, download a fresh export and reopen it.

Supported files are CSV/TSV and unencrypted XLSX, up to 50 MiB, 100,000 project rows, and 120 columns. The first visible worksheet is used. If the browser cannot unpack XLSX, save a CSV copy and use that instead. Fiscal-year trends describe the imported rows rather than every CMF project.

## Build and check

```sh
python3 scripts/build.py
node --test tests/import.test.mjs
python3 -m http.server --directory dist
```

The build uses the Python standard library and copies the four static web assets into `dist/`. GitHub Pages can serve this folder directly at `/unreleased/` under the existing CoolCode domain. No backend, browser install or third-party scripting library is required.
