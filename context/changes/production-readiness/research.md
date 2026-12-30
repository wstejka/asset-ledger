---
date: 2026-12-30T16:11:42+01:00
researcher: Codex
git_commit: c033585b2f4606ed0a581455dc3978cd78ba5408
branch: feat/production-readiness
repository: wstejka/asset-ledger
topic: "Gotowość AssetLedger do produkcji z Google OAuth i chronionym preview"
tags: [research, codebase, cloudflare, supabase, oauth, release]
status: partial
last_updated: 2026-12-30
last_updated_by: Codex
---

# Gotowość AssetLedger do produkcji

2026-12-30T16:11:42+01:00 · Codex · wstejka/asset-ledger · `feat/production-readiness` · `c033585b2f4606ed0a581455dc3978cd78ba5408`

## Pytanie

Jak przygotować wydanie produkcyjne AssetLedger z logowaniem Google, zachowując Cloudflare Access na preview? [Zlecenie](change.md)

## Wniosek

Można przygotować zamknięte wydanie próbne. Publiczny start pozostaje zablokowany. Skrypt wymaga zamkniętego routingu i wyłączonych zadań także przy odczycie **już działającej** produkcji. Po jej otwarciu ta kontrola zatrzyma kolejną aktualizację. Odbiór Google wymaga dostępu do docelowego hosta. Trzeba więc uzgodnić sposób kontrolowanego testu i reguły aktualizacji po starcie. [Kontrola wersji](../../../scripts/release-production.mjs#L207-L255) · [Odbiór](../../deployment/s01-s02-production-release.md#L21-L23)

Status badania jest częściowy. Nie ma wyniku kompletnej próby wydania dla badanego SHA, powrotu z Google ani potwierdzenia aktualnych kolejek Builds. Badanie nie zmieniło usług, nie zleciło publikacji i nie utworzyło kont.

## Dowody ze środowisk

Odczyty z 30 grudnia 2026 r. obejmują audyt poprzedzający utworzenie zmiany i uzupełniające kontrole w jej katalogu. Wyniki opisują moment pomiaru. Przed wydaniem trzeba powtórzyć odczyty dla wybranego SHA.

- **HTTP.** Bez cookies i bez śledzenia przekierowań sprawdzono `/`, `/auth/signin`, `/dashboard`, `/api/purchases` i `/auth/callback`. Na tych ścieżkach produkcja zwróciła 404, preview zwróciło 302 do strony logowania Cloudflare Access. Hosty określa [deployment-config.ts:9–19](../../../src/lib/deployment-config.ts#L9-L19). Kontrola w [preview-release.mjs:167–182](../../../scripts/preview-release.mjs#L167-L182) dotyczy trzech ostatnich ścieżek.
- **Cloudflare.** Odczyt Wrangler deployments status dla aplikacji i zadań preview wskazał tag `c033585`, zgodny z GitHub master. Na produkcji wersje aplikacji `a4a094ab…` i zadań `dc1bfd32…` nie miały tagu SHA. Pełne ID są zgodne z [planem wydania:226–228](../preview-first-release-pipeline/plan.md#L226-L228). Wrangler secret list zwrócił nazwy SUPABASE_URL i SUPABASE_KEY dla aplikacji, bez nazw dla zadań. Odczyt wersji zadań pokazał JOBS_ENABLED=false. Dla asset-ledger-catalog Wrangler zgłosił brak Workera. [Wymagane ustawienia](../../../workers/jobs/index.ts#L14-L22) · [Katalog](../../../workers/catalog/import.ts#L63-L66)
- **Supabase Auth.** Produkcyjne GET /auth/v1/settings zwróciło google=true, email=true, disable_signup=false i anonymous_users=false. Początek autoryzacji przez Supabase zwrócił 302 do accounts.google.com z klientem zgodnym z zapisanym klientem produkcyjnym i adresem zwrotnym Supabase. To próba pierwszego przekierowania, bez zgody Google. [Adresy i klient](../../deployment/deploy-plan.md#L76-L96)
- **Baza.** Odczyt wersji z supabase_migrations.schema_migrations odpowiada 12 plikom [migracji](../../../supabase/migrations). Tabela purchases ma RLS i polityki SELECT, INSERT, UPDATE, DELETE. Odczyt przez Supabase CLI z użyciem zapytań [release-migrations.mjs:112–156](../../../scripts/release-migrations.mjs#L112-L156) zwrócił true dla 7 warunków CPI i 4 warunków katalogu. To sprawdza m.in. granty, funkcje, triggery i obecność danych. Pozostaje osobny dry-run migracji przez połączenie wydaniowe oraz próba izolacji użytkowników. [Zakres walidacji](../../../scripts/release-migrations.mjs#L178-L205)
- **Świeżość danych.** Produkcyjne MAX(data_month) w portfolio_jobs.cpi_publications wskazało październik 2026. MAX(sale_end) w bond_catalog.issues dla EDO, ROS i ROD wyniosło 30 listopada 2026. COUNT(*) w portfolio_jobs.portfolio_job_runs i bond_catalog.import_runs wyniosło po 0, MAX(source_checked_at) było puste. [Pola CPI](../../../supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql#L39-L71) · [Pola emisji](../../../supabase/migrations/20261121180000_create_bond_catalog.sql#L37-L47) · [Historia importów](../../../supabase/migrations/20261121180002_bond_catalog_import_runs.sql#L1-L14)

## Wydanie i powrót do poprzedniej wersji

**Odbiór preview.** Zachować kontrole Access przed publikacją i po niej. Skrypt może ponownie użyć wersji Workera z tym samym SHA. Identyfikator bieżącego buildu z potwierdzenia może więc różnić się od identyfikatora buildu tworzącego wersję. Kontrola produkcyjna porównuje ID wersji, SHA i format wiadomości. Wymuszenie równości samych identyfikatorów buildów mogłoby odrzucić poprawne ponowienie. [release-preview.mjs:42–76](../../../scripts/release-preview.mjs#L42-L76) · [release-production.mjs:337–365](../../../scripts/release-production.mjs#L337-L365)

**Warunki próby.** Dla [PR #33](https://github.com/wstejka/asset-ledger/pull/33) w odczytanych komentarzach właściciela brak wpisu z appVersionId. Potrzebny jest komentarz odbioru z potwierdzeniem buildu, listą migracji i wersjami sprzed testu oraz po nim. Przy zmianie kandydata należy odebrać odpowiednią wersję. Sprawdzić wstrzymanie połączeń produkcyjnych i stan kolejek. Skrypt kontroluje flagi połączeń, kolejki pozostają do sprawdzenia przez operatora. [Procedura](../../deployment/deploy-plan.md#L400-L434) · [Walidacja](../../../scripts/release-production.mjs#L33-L80)

W procesie badania nie były ustawione zmienne dostępu do API produkcji, wersji preview, GitHuba i bazy wymienione w [release-production.mjs:266–278](../../../scripts/release-production.mjs#L266-L278) oraz [linii 307](../../../scripts/release-production.mjs#L307). Nie przesądza to o dostępności poświadczeń u właściciela. Odczyt przez CLI nie sprawdza dostępu z procesu wydania. Wymagany jest czysty checkout, także bez nieśledzonych plików. Skrypt pobiera master przez sztywny URL HTTPS, lokalne origin używa SSH. [Kontrola checkoutu](../../../scripts/preview-release.mjs#L102-L116) · [Pobranie master](../../../scripts/release-production.mjs#L317-L332)

**Pierwsze wydanie.** Dla obecnej pary bez tagów potrzebny jest zewnętrzny plik `--baseline` w próbie i przy zatwierdzonym zastosowaniu. Git potwierdza, że historyczny `1d1d213` jest przodkiem `c033585`. Porównanie tych rewizji nie wykazało zmian w supabase/migrations, wykazało m.in. zmiany obsługi usuwania i odczytu GUS. ID produkcji można powiązać z [logami zapisanymi w planie](../preview-first-release-pipeline/plan.md#L226-L230). Ponownie sprawdzić logi i zgodność pary przed użyciem. [Reguły baseline](../../../scripts/release-production.mjs#L83-L117)

**Awaria wydania.** Po sprawdzeniu zgodności planu skrypt stosuje migracje, wdraża zadania, potem aplikację i ponownie odczytuje wersje. Przy częściowym błędzie zachować plan, zweryfikować schemat i aktywne wersje. Przywrócić zgodną parę albo wydać poprawkę, pozostawiając zastosowane migracje. Importer katalogu wymaga osobnego sprawdzenia. [Kolejność](../../../scripts/release-production.mjs#L128-L171) · [Odzyskiwanie](../../deployment/deploy-plan.md#L463-L469)

## Dostęp i późniejsze aktualizacje

- Rozdzielić warunki wydania zamkniętego, kontrolowanego odbioru i aktualizacji po otwarciu. Dla zadanego stanu jawnie sprawdzać dozwolony host aplikacji, prywatność Workerów pomocniczych, flagi i harmonogramy. Kontrole dotyczą konfiguracji zbudowanej oraz odczytu działającej wersji. [check-worker-build.mjs:9–21](../../../scripts/check-worker-build.mjs#L9-L21) · [release-production.mjs:371–400](../../../scripts/release-production.mjs#L371-L400)
- Docelowy origin musi odpowiadać konfiguracji. Alternatywny host może zakończyć żądanie kodem 503 przed OAuth. Google wraca do Supabase, następnie aplikacja wymienia kod w /auth/callback i otwiera /dashboard. Sprawdzić odbiorców Google, Site URL, listę powrotów Supabase i sesję na właściwym hoście. Formularze hasłowe są lokalne, dostawca e-mail w produkcyjnym Supabase jest włączony. Ustalić, czy polityka Google ma dotyczyć również bezpośredniego API Auth. [Middleware](../../../src/middleware.ts#L9-L49) · [Google](../../../src/pages/api/auth/google.ts#L7-L31) · [Callback](../../../src/pages/auth/callback.ts#L6-L17) · [Widok](../../../src/pages/auth/signin.astro#L21-L31)
- Playwright używa konta lokalnego z hasłem. Do odbioru produkcyjnego potrzebne są syntetyczny zakup, ponowne wejście, wylogowanie, dostęp tego samego użytkownika na różnych urządzeniach, odmowa anonimowa i izolacja drugiego konta w API. [Test lokalny](../../../tests/e2e/auth.setup.ts#L4-L23) · [Odbiór](../../deployment/s01-s02-production-release.md#L21-L23) · [RLS](../../../supabase/migrations/20261117190000_create_purchases.sql#L23-L38)

## Dane i warunki uruchomienia

- **Katalog.** Import cykliczny wybiera bieżący i następny miesiąc w Warszawie. Jeśli luka grudniowa utrzyma się do stycznia, zwykły przebieg jej nie uzupełni. Istnieje ścieżka operatora weryfikująca oficjalny list przed zapisem. [Zakres miesięcy](../../../workers/catalog/import.ts#L238-L248) · [Import operatora](../../../workers/catalog/import.ts#L275-L288)
- **CPI.** Kod potrafi pobrać pośrednie publikacje z archiwum GUS. Brak odnośnika lub miesiąca w tabeli porównawczej zatrzymuje przetwarzanie. [gus.ts:164–205](../../../workers/jobs/gus.ts#L164-L205)
- **Limit 24 godzin.** Po ukończeniu wyceny dla danej daty funkcja SQL odmawia kolejnego przydziału dla tej daty. Worker kończy wtedy przed odczytem GUS. Ponowienie wewnątrz zadania obsługuje wybrane konflikty zapisu. Dodatkowy cron nie wystarczy do spełnienia [PRD:74](../../foundation/prd.md#L74). Rozważyć osobne sprawdzanie publikacji z ponawianiem po awarii i zachować idempotencję wyceny. [Warunek SQL](../../../supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql#L254-L262) · [Worker](../../../workers/jobs/index.ts#L193-L204) · [Ponowienia](../../../workers/jobs/index.ts#L238-L258)
- **Monitoring.** S-08 wymaga wykrycia pominiętego przebiegu niezależnie od harmonogramu, odebrania alertu i dowodu odzyskania. Zacząć od oceny mechanizmów Supabase. Kontrola wdrożenia preview odrzuca tymczasowe ustawienia heartbeat. [Roadmapa](../../foundation/roadmap.md#L202-L215) · [Weryfikacja](../../archive/2026-12-29-testing-valuation-monitoring/verification.md#L33-L37) · [Warunki preview](../../../scripts/release-preview.mjs#L113-L122)
- **Odbiór produktu.** S-06 pozostaje zablokowane. Wymaga m.in. rzeczywistego zakończenia zaplanowanej wyceny i porównania z aplikacją. Plan testów podaje 0 z 9 porównań względem PKO przy rocznicach. Nie sprawdzano prywatnych danych bankowych. [Roadmapa](../../foundation/roadmap.md#L217-L236) · [Testy](../../foundation/test-plan.md#L102-L106) · [Odbiór produkcji](../../deployment/deploy-plan.md#L465-L469)

## Zależności i historia

- Dla [package-lock.json](../../../package-lock.json) z badanego SHA wynik `npm audit --omit=dev` z 30 grudnia to 6 pozycji high, 5 moderate i 0 critical. Wśród zależności bezpośrednich raport wymienia Wrangler, Astro i adapter Cloudflare. Wynik dotyczy drzewa pakietów. Wymaga przeglądu aktualizacji i ustalenia, co trafia do wdrażanego pakietu. Historyczna liczba z [planu:568](../../deployment/deploy-plan.md#L568) nie opisuje obecnego stanu. [Deklaracje](../../../package.json#L54-L99)
- Poprzedni opis oczekujących migracji dotyczył starszego odczytu. W aktualnej bazie są już wersje z tamtej listy. Zapis o wyłączonym preview w [instrukcji:441](../../deployment/deploy-plan.md#L441) jest sprzeczny z [konfiguracją zadań:8–28](../../../workers/jobs/wrangler.jsonc#L8-L28). Produkcja ma wyłączone zadania, preview ma harmonogram 02:00 UTC. Harmonogram nie stanowi dowodu wykonania.
- W [planie poprzedniego procesu](../preview-first-release-pipeline/plan.md#L198-L215) pozostają otwarte próba współbieżności i pełna próba produkcyjna. [Workflow PR](../../../.github/workflows/pr-checks.yml#L35-L39) wywołuje testy wydania preview. Osobny skrypt [test:production-release](../../../package.json#L25-L26) warto objąć kontrolą zmian procesu wydawania.

## Granice planowania

W ramach production-readiness proponuję objąć przegląd zależności, zgodność kontroli przed i po aktywacji, próbę wydania bez zapisu, potwierdzenie wersji do odzyskania i opis kontrolowanego odbioru Google. Oddzielnie pozostają S-08, uzupełnienie danych, uruchomienie harmonogramów oraz publiczne otwarcie w S-06. Nie zmieniać wymagań PRD ani ochrony preview.

Do ustalenia pozostają sposób ograniczenia dostępu podczas odbioru na docelowym hoście, polityka dostawców logowania oraz sposób spełnienia limitu aktualności po awarii. Do potwierdzenia operacyjnego pozostają stan kolejek, uprawnienia procesu wydania i akceptacja konkretnego SHA przez właściciela.

Powiązane badania obejmują [aktualność CPI](../../archive/2026-12-28-testing-cpi-freshness/research.md) i [automatyczny katalog](../../archive/2026-11-21-automatically-current-bond-catalog/research.md).
