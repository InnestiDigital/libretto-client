# Build a static Astro catalogue

This example turns one published Libretto collection in one approved locale into a static page. The [Astro content loader](src/content.config.ts) reads the catalogue at build time with `@librettocms/client`. The [page](src/pages/index.astro) displays each title, excerpt and original public path as escaped text. It makes no browser requests to Libretto.

## Run the example

Use Node.js 24.24.0 and run the commands below from `examples/astro`. The example pins Astro 7.5.2.

Look for `librettocms-client-0.2.1-rc.0.tgz` in [Innesti Digital’s GitHub Releases](https://github.com/InnestiDigital/libretto-client/releases). If the candidate is missing, [build it from this source revision](../../README.md#build-from-source). Place the unopened archive beside this folder’s `package.json`. The lockfile verifies the archive. **The old npm name `@libretto/client` belongs to an unrelated project.**

In Libretto, ask a site administrator to approve the collection and locale in Public delivery. Use the application origin, public installation ID and public collection alias from those settings. Replace all four example values before building. No account credentials or preview links are needed.

```sh
npm ci --ignore-scripts
export LIBRETTO_ORIGIN='https://cms.example.com'
export LIBRETTO_INSTALLATION_ID='500a9c8b-7daa-42ec-b8e9-7487d968684c'
export LIBRETTO_COLLECTION='catalogue'
export LIBRETTO_LOCALE='en-US'
npm run build
```

Inspect `dist/index.html` or run `npm run dev` for a local preview. To try Italian, choose a collection approved for `it` and run `LIBRETTO_LOCALE=it npm run build`. The heading and empty state are Italian for `it` and its regional variants, and English otherwise. Each article uses the requested language.

## Pagination and refresh

The [inline loader](https://docs.astro.build/en/reference/content-loader-reference/) follows each cursor with the same collection and locale. It requests up to 50 summaries per page. Set `LIBRETTO_PAGE_SIZE=1` with a collection of at least two items to exercise pagination. The valid range is 1–50. Smaller pages use more requests.

The entry ID is the percent-encoded public path. A title edit preserves that ID. A path change gives the entry a new ID. Use `data.path` for the exact published path, including any locale or mount prefix. The loader makes no additional requests for detail, media or SEO.

Rebuild after publication or a change to the approved resources. Duplicate paths, failed requests and invalid responses stop the build. A changed listing can return `stale_cursor`. Restart the whole build to read it afresh. A missing grant or a collection with no visible items can return `not_found`. Check the approval and published items before retrying.

Deploy only a successful build. **Withdrawing access cannot recall HTML already deployed.** To remove content promptly, take the affected output offline or replace it with a fresh build and purge any cached copies. A failed build leaves previously deployed copies in place.
