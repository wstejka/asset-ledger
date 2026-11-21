<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: S-05. Automatycznie aktualny stan portfela

- **Plan**: [plan.md](../plan.md)
- **Scope**: Phase 1 of 3
- **Reviewed phases**: 1
- **Date**: 2026-11-21
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 1 observation
- **Revision**: [PR #9](https://github.com/wstejka/asset-ledger/pull/9), `ede9febacbca8ae5c1a8401023431b44db95ae14..47ba8fc51b8da1f0d28fb500ba147c2d454a3d8a`

## Verdicts

- **Plan Adherence** — PASS. Osobny PR obejmuje addytywne migracje, historię, rejestr i kontrakty.
- **Scope Discipline** — PASS. Druga migracja wydziela dane startowe, a wydzielony runner jest współdzielony z testem migracji S-03.
- **Safety & Quality** — WARNING. Obsługa wygasania blokady ma błąd przy oczekiwaniu na wiersz.
- **Architecture** — PASS. Zatwierdzone CPI można odczytać przez RPC, a zapis publikacji pozostaje funkcją prywatną.
- **Pattern Consistency** — PASS. Osobny schemat, jawne granty, RLS i pusty `search_path` dla funkcji z uprawnieniami właściciela.
- **Success Criteria** — WARNING. Wszystkie uruchomione bramki przeszły na obecnym manifeście. Test migracji zależy od jego zmiennej zawartości. Ręczny odbiór 1.4 pozostaje otwarty.

## Findings

### F1 — Test migracji zależy od bieżącej historii CPI

- **Severity**: WARNING (P2)
- **Impact**: LOW — poprawka ogranicza się do danych wejściowych testu.
- **Dimension**: Success Criteria
- **Location**: [scripts/test-portfolio-jobs-data.mjs:7](../../../../scripts/test-portfolio-jobs-data.mjs#L7)
- **Detail**: Test ładuje aktualny manifest i oczekuje, że zamrożona migracja odtworzy całą jego zawartość. Scenariusz rozszerzenia dodatkowo używa na stałe miesiąca `2026-11`. Gdy istniejący importer prawidłowo dopisze listopad, porównanie seeda przestanie się zgadzać, a scenariusz rozszerzenia przygotuje drugi wpis dla tego samego miesiąca. Migracja startowa jest poprawna dla danych z PR #9. [Porównanie z seedem](../../../../scripts/test-portfolio-jobs-data.mjs#L112-L115), [miesiąc w teście](../../../../scripts/test-portfolio-jobs-data.mjs#L24-L45), [zapis aktualnego manifestu](../../../../scripts/prepare-inflation-history.mjs#L157-L176)
- **Fix**: Porównywać seed z zatwierdzonym prefiksem kończącym się w `2026-10` i przypiętym hashem. Scenariusz dalszego importu ma rozszerzać ten prefiks o następny miesiąc.
- **Decision**: FIXED. Test porównuje seed z przypiętym prefiksem i hashem.

### F2 — Czas rozpoczęcia blokady jest pobierany przed oczekiwaniem na wiersz

- **Severity**: WARNING (P2)
- **Impact**: LOW — wystarczy zmienić położenie odczytu zegara i objąć granicę testem.
- **Dimension**: Safety & Quality
- **Location**: [supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql:243](../../../../supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql#L243)
- **Detail**: `begin_portfolio_job` pobiera `started` przed `SELECT … FOR UPDATE`. Jeśli inna transakcja blokuje wiersz do czasu po wygaśnięciu próby, funkcja może zwrócić `null` na podstawie wcześniejszego czasu. Gdy oczekująca transakcja może założyć nową blokadę, czas oczekiwania skraca przyznany okres. Test wygasania ustawia wiersz jako wygasły przed wywołaniem, więc pomija ten przypadek. [Kod](../../../../supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql#L242-L265), [test](../../../../scripts/test-portfolio-jobs-data.mjs#L191-L206), [blokady wierszy PostgreSQL 17](https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS)
- **Fix**: Pobierać czas po uzyskaniu blokady wiersza i sprawdzić przejęcie przy oczekiwaniu przekraczającym moment wygaśnięcia.
- **Decision**: FIXED. Zegar jest odczytywany po uzyskaniu blokady wiersza.

### F3 — Weryfikacja zastanej roli sprawdza tylko członkostwa wychodzące

- **Severity**: OBSERVATION (P3)
- **Impact**: LOW — kontrolę można ograniczyć do uprawnień efektywnych ról aplikacyjnych w migracji lub przy wydaniu.
- **Dimension**: Safety & Quality
- **Location**: [supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql:10](../../../../supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql#L10)
- **Detail**: Jeśli `asset_ledger_portfolio_job` już istnieje, migracja sprawdza jej atrybuty i role, do których ona należy. Nie sprawdza istniejących członków tej roli. Gdy w docelowej bazie wcześniejszy grant pozwala roli aplikacyjnej dziedziczyć jej prawa, migracja zachowa ten dostęp do RPC zadania. Test potwierdza izolację efektywnych praw w badanej bazie i możliwość `SET ROLE` dla `authenticator`. Warunku zastanej roli z nieoczekiwanym członkostwem nie zaobserwowano. [Test](../../../../scripts/test-portfolio-jobs-data.mjs#L120-L150), [członkostwo ról PostgreSQL 17](https://www.postgresql.org/docs/17/role-membership.html)
- **Fix**: Przed przyjęciem istniejącej roli sprawdzić, że role aplikacyjne nie mogą dziedziczyć jej praw ani jej przyjąć, a przewidziane prawo przyjęcia ma `authenticator`. Objąć sprawdzeniem także docelowe środowisko podczas konfiguracji tożsamości Workera.
- **Decision**: FIXED. Migracja sprawdza także granty członkostwa przy przejęciu istniejącej roli.

## Verification

- `npm run test:portfolio-jobs:data` — PASS. Izolowana baza po S-03. Porównano zakupy, rewizje, snapshot i pierwotną odpowiedź POST. Seed i ustalenia odtworzono bez różnic. Sprawdzono konflikt, powtórzenie seeda po rozszerzeniu i zapis sprawdzenia bez nowego CPI, a także uprawnienia do tabel, prywatnego importera i publicznych RPC.
- `npm run test:purchases:local -- --migration` — PASS. Współdzielony runner zachował przebieg S-03. Obie bazy testowe zostały usunięte.
- `npm run test:reference-data` — PASS, 16 testów. Dodatkowy `node scripts/validate-inflation-history.mjs --as-of=2026-11-21 --with-cache` odtworzył 134 datowane publikacje za miesiące 2015-09–2026-10 i 134 przypisania ze zweryfikowanych bajtów cache.
- `ASTRO_TELEMETRY_DISABLED=1 npm run verify:cloudflare` — PASS, 0 błędów diagnostyki Astro, testy konfiguracji i auth zaliczone.
- Uprawnienia sprawdzono w PostgreSQL, w tym efektywne granty `anon`, `authenticated`, `service_role` i roli zadania. Uwierzytelnienie rzeczywistego Workera przez PostgREST jest zaplanowane w fazie 2. [Kontrakt](../../../../docs/reference/contract-surfaces.md#scheduled-portfolio-data), [PostgREST](https://docs.postgrest.org/en/latest/references/auth.html)
- PR #9 jest otwartym draftem. Odczyt GitHuba dla sprawdzonego SHA nie wykazał uruchomionych checków. [PR #9](https://github.com/wstejka/asset-ledger/pull/9)
- Odbiór właściciela i zatwierdzenie 1.4 pozostają do wykonania po rozstrzygnięciu ustaleń. [Progress](../plan.md#progress)

## Weryfikacja poprawek PR #9

- Test migracji porównuje seed z przypiętym prefiksem do października 2026 i jego hashem. Miesiąc testowego rozszerzenia pochodzi z końca prefiksu.
- W dwusesyjnym teście w jednorazowej lokalnej bazie druga próba otrzymała blokadę po oczekiwaniu do wygaśnięcia pierwszej. Baza zapisała `lease_expired` i przyznała nowej próbie czas liczony po uzyskaniu blokady.
- Test migracji odrzucił preinstalowane członkostwo dla `authenticated` i potwierdził `SET ROLE` bez dziedziczenia uprawnień dla `authenticator`. Automatyczny grant administracyjny dla konta migracji bez dziedziczenia i `SET` jest dozwolony.
- Przeszły `npm run test:portfolio-jobs:data`, `npm run test:purchases:local -- --migration`, `npm run test:reference-data` i `ASTRO_TELEMETRY_DISABLED=1 npm run verify:cloudflare`. Ręczny odbiór 1.4 pozostaje otwarty.
