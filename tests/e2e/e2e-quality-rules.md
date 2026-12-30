# AssetLedger E2E rules

1. Use only a dedicated local test account. Keep `APP_ENV` and `EXPECTED_SUPABASE_PROJECT_REF` set to `local` in both `.env` and `.dev.vars`. Use the same public key, `http://127.0.0.1:54321` and the preview's exact `APP_ORIGIN` in both files. Never send test writes to hosted projects.
2. Wait for the form and catalog to be ready. Submit each purchase once. Do not retry the save with `toPass()`.
3. Name specs that change the portfolio `portfolio-*.spec.ts`. One worker owns the shared account totals. Use the purchase fixture to capture the app's unique `submissionId`, delete only that owner's matching purchase by ID, verify one deletion and read back to confirm absence, even on failure. Never clear the portfolio or sign out the shared session.
4. For persistence, use a matured issue such as EDO1124 with a fixed purchase date. Check the exact purchase count, nominal capital and gross interest on both the list and the summary after reload. Use fixed expected amounts independent of the application code.
5. For deletion specs, register each created submission and its returned purchase ID in deletionIds. Verify absence before cleanup, including after reload. Clean up surviving test rows by owner, submission and ID on failure. Persistence specs still require exactly one existing submitted row.
