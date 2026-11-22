# Recover an issue after a missed catalog run

Check the private `bond_catalog.import_coverage` view in the target project's SQL editor. It shows `latestOutcome` for the most recent attempt and `latestDefinitiveOutcome` for the most recent publication, comparison or review. A temporary fetch or format failure leaves an earlier conflict or review visible. `import_runs` records the outcomes of both source checks. `import_results` links each issue outcome to its run and includes document evidence when available.

```sql
select sale_month, status, issues
from bond_catalog.import_coverage
where status <> 'complete'
order by sale_month;
```

Find the letter on the official issue page. Pass its direct PDF URL or the UUID attachment URL from the Ministry's offer. Start with validation:

```sh
npm run import:catalog -- --month YYYY-MM --letter '<official PDF URL>'
```

For a write, use the intended project's public API key and a short-lived JWT with the `asset_ledger_catalog_job` role. Supply `APP_ENV`, `EXPECTED_SUPABASE_PROJECT_REF`, `SUPABASE_URL`, `SUPABASE_KEY` and `SUPABASE_CATALOG_JWT` through the environment, then repeat the same command with `--apply`. Enable writes only after the deployed app and valuation Worker can both read the database catalog. The importer records a conflict if verified terms disagree with an existing issue and keeps the published terms.

For a month without a surviving offer, recovered issues appear in the coverage view. The month remains a gap until its full set of announced issues is known.
