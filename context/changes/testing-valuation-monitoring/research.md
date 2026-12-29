---
date: 2026-12-29T10:54:25+01:00
researcher: Codex
git_commit: d62997ce8281b27a0db804ef4a5fa6807248b5dc
branch: test/valuation-monitoring
repository: wstejka/asset-ledger
topic: "Monitoring wycen S-08, odbiór alertu i aktualność CPI"
tags: [research, codebase, portfolio-jobs, monitoring, supabase, cpi]
status: complete
last_updated: 2026-12-29
last_updated_by: Codex
---

# Research — monitoring wycen

**Data** 2026-12-29T10:54:25+01:00 · **Autor** Codex · **Repozytorium** wstejka/asset-ledger · **Gałąź** `test/valuation-monitoring` · **Commit** `d62997ce8281b27a0db804ef4a5fa6807248b5dc`

## Research Question

Jak wykryć brak zapisu dziennej wyceny nawet wtedy, gdy po wdrożeniu Worker w ogóle się nie uruchomi? Co potwierdza doręczenie alertu bez logowania i odzyskanie po zapisie? Jakie dowody mamy dla zwykłego CSV, wariantu `_2.csv` oraz limitu 24 h od publikacji CPI? Zakres wyznaczają [karta zmiany](change.md), [plan testów](../../foundation/test-plan.md#L33-L44) i [S-08](https://github.com/wstejka/asset-ledger/issues/11).

## Summary

- **Zapis na preview działał w badanym dniu.** Dla 29 grudnia 2026 rejestr zawiera `completed` z godziną zakończenia 02:00:11 UTC. Aktywna wersja Workera nie miała ustawień heartbeat, a rozszerzenia Cron i pg_net w bazie były wyłączone. [Odczyty preview](#odczyty-preview)
- **Odbiór S-08 pozostaje otwarty.** Do rozpoznania sukcesu służy zatwierdzony wpis dla oczekiwanej daty warszawskiej. Brakuje dowodu niezależnego wykrycia pominięcia, odbioru e-maila przez właściciela i potwierdzenia odzyskania przez monitor. [Kryteria S-08](../../foundation/roadmap.md#L202-L215) · [dowody i luki](#dowody-i-luki)
- **Ryzyko zmiany nazwy CSV ma pokrycie kontraktowe.** Obie nazwy dają ten sam miesiąc i indeks w teście GUS. Opóźnienie po pominięciu przebiegu nadal może przekroczyć 24 h. [Wyniki dla CPI](#nazwa-csv-i-czas-uwzględnienia-cpi)

## Detailed Findings

### Odczyty preview

Odczyty wykonano 29 grudnia 2026, bez zmiany harmonogramu, danych ani konfiguracji. Zakres obejmował Workera `asset-ledger-jobs-preview` i projekt preview wskazany w [konfiguracji](../../../workers/jobs/wrangler.jsonc#L17-L28).

- **Cloudflare.** Wrangler `deployments status` i `versions view` wskazały wersję `44a53375-fb5f-4cac-a306-74d5eb1dc70f` ze 100% ruchu i tagiem `66807f734bcb95e9bb3924998735c1780a9c3737`. Wersja miała `JOBS_ENABLED=true` i nazwę sekretu `SUPABASE_JOB_JWT`. Na liście ustawień nie było `JOBS_HEARTBEAT_URL`, `JOBS_HEARTBEAT_FROM_UTC` ani `JOBS_PREVIEW_FAIL_AT`. [Odczyt harmonogramów](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/schedules/methods/get/) o 09:54:10 UTC zwrócił jeden wpis `0 2 * * *`. Odpowiada to [kontrolom wydania](../../../scripts/release-preview.mjs#L101-L122) i [weryfikacji crona](../../../scripts/release-preview.mjs#L152-L176).
- **Supabase.** O 09:52:29 UTC zapytanie do `portfolio_jobs.portfolio_job_runs` po `valuation_date = 2026-12-29` zwróciło jeden wiersz. Pola UTC miały wartości `scheduled_at = 02:00:08` i `finished_at = 02:00:11.091789`, status `completed`, błąd `null`. W `pg_available_extensions` dla `pg_cron` i `pg_net` pole `installed_version` było puste. [Schemat rejestru](../../../supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql#L61-L98)

Godzina jest zgodna z harmonogramem. Wiersz nie identyfikuje inicjatora wywołania. Odczyty potwierdzają zapis i konfigurację, a ich zakres nie pozwala wykluczyć innej usługi monitorującej poza tymi systemami. Nie przeprowadzano kontrolowanego pominięcia ani wysyłki.

### Co potwierdza zapis

1. Worker wyznacza dzień z czasu zdarzenia. Baza przypisuje próbę do `Europe/Warsaw`. Zakończony dzień lub ważna rezerwacja blokują kolejne przejęcie. Po błędzie tego samego dnia ponowienie dostaje nowy numer próby. [Worker](../../../workers/jobs/index.ts#L186-L213) · [przydział próby](../../../supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql#L237-L282)
2. Udana kontrola GUS zostawia `source_checked_at` przed obliczeniem wycen. Funkcja `publish_portfolio_job` sprawdza aktualność próby, dzień, wersję CPI i rewizje zakupów. W tej samej transakcji zapisuje wyceny, ewentualny nowy CPI i `completed`. Pusty portfel lub pozycja z `missing_cpi` mogą wystąpić w ukończonym przebiegu. [Kolejność RPC](../../../workers/jobs/index.ts#L219-L237) · [obowiązująca definicja SQL](../../../supabase/migrations/20261121153000_guard_valuation_freshness.sql#L16-L91)
3. **Warunkiem sukcesu jest widoczny po zatwierdzeniu wpis z oczekiwanym `valuation_date` i statusem `completed`.** Brak wpisu, wczorajszy wynik, `running` i `failed` nie spełniają warunku. `finished_at` zapisuje zegar bazy wewnątrz transakcji. Przy badaniu granicy okna trzeba również zapisać czas, kiedy niezależny odczyt zobaczył wynik. [Pola i warunki](../../../supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql#L61-L88) · [finalizacja](../../../supabase/migrations/20261121153000_guard_valuation_freshness.sql#L77-L91)

**Dlaczego warto czytać rejestr niezależnie.** Po udanej odpowiedzi RPC Worker z prawidłową konfiguracją heartbeat sprawdza dolną granicę UTC i zgodność daty warszawskiej. Jeśli oba warunki są spełnione, wysyła POST z samym `valuationDate`. Nie odmierza tolerancji na brak wywołania. Po utracie odpowiedzi RPC mimo zatwierdzenia transakcji może zabraknąć sygnału. Osobno może zawieść sam POST. W obu przypadkach duplikat ukończonego dnia zakończy się jako `unclaimed` bez ponowienia sygnału. Brak sygnału oznacza więc brak potwierdzenia, a przyczyna wymaga sprawdzenia w bazie. [Obsługa błędu i duplikatu](../../../workers/jobs/index.ts#L193-L259) · [heartbeat](../../../workers/jobs/heartbeat.ts#L25-L57) · [zapis błędu](../../../supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql#L311-L333)

**Granice okna.** Jeśli kontrola wystartuje z opóźnieniem i zobaczy już spóźniony sukces, porównanie `finished_at` z terminem pozwoli zachować informację o przekroczeniu okna i późniejszym odzyskaniu. Samo pytanie o istnienie dzisiejszego sukcesu ukryłoby opóźnienie. Drugi przypadek graniczny to ręczny zapis przed początkiem okna. [Heartbeat](../../../workers/jobs/heartbeat.ts#L38-L42) go pominie, a [baza](../../../supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql#L254-L262) zablokuje ponowne przejęcie dnia. Dlatego próba pominięcia wymaga dnia bez wcześniejszego sukcesu.

**Odczyt użytkownika.** Dashboard rozpoznaje brak przebiegu od 04:30 UTC i osobno sprawdza wiek kontroli źródła. Lista zakupów przelicza wartości przy odczycie. Zgodny GET lub SSR uzupełnia dowód z bazy, ponieważ widok może pokazać bieżącą wycenę mimo braku dziennego zapisu. [Stan dashboardu](../../../src/lib/portfolio-summary.ts#L32-L51) · [przeliczenie listy](../../../src/lib/services/purchases.ts#L157-L206)

### Czy wystarczy bezpłatny Supabase

**Wykrycie pominięcia Cloudflare jest technicznie możliwe.** [Supabase Cron](https://supabase.com/docs/guides/cron) wykonuje zapytania SQL w Postgresie niezależnie od harmonogramu Workera. Na preview rozszerzenie jest dostępne do [włączenia](https://supabase.com/docs/guides/cron/install). Przy zatrzymaniu tej samej bazy kontrola również stanie. [Plan Free](https://supabase.com/pricing) przewiduje wstrzymywanie nieaktywnych projektów. Nie sprawdzano rozliczeń konta.

**Dostarczenie e-maila wymaga osobnego rozwiązania.** [Poczta Supabase Auth](https://supabase.com/docs/guides/auth/auth-email-templates) obsługuje uwierzytelnianie i bezpieczeństwo konta. W opisanej przez Supabase ścieżce [Cron → Edge Function](https://supabase.com/docs/guides/functions/schedule-functions) funkcja ma [bezpłatny limit wywołań](https://supabase.com/docs/guides/functions/pricing), a [przykład wysyłki](https://supabase.com/docs/guides/functions/examples/send-emails) używa zewnętrznego Resend. Nie potwierdzono kompletnej usługi alertów S-08 w samym Supabase Free. Przyjęcie żądania przez dostawcę nie potwierdza doręczenia do skrzynki.

**Wariant do oceny przez właściciela.** Supabase może niezależnie odczytywać rejestr i po potwierdzonym zapisie wysyłać sygnał do zewnętrznego monitora. Przykładowo [Healthchecks.io](https://healthchecks.io/docs/) obsługuje alarm przy braku sygnału i e-mail przy zmianach stanu, [harmonogram z tolerancją](https://healthchecks.io/docs/configuring_checks/) oraz [plan bez opłat](https://healthchecks.io/pricing/). Pozwala to odnotować brak potwierdzenia również przy niedostępnej bazie. [API odbiorcy](https://healthchecks.io/docs/http_api/) może zapisać treść POST. Za sprawdzenie daty przed wysyłką odpowiada nadawca. Przy opóźnieniu transportu trzeba wykluczyć zamknięcie dzisiejszego alarmu wczorajszym sygnałem. Wybór usługi pozostaje otwarty zgodnie z [roadmapą](../../foundation/roadmap.md#L210-L215).

### Dowody i luki

| Przypadek                    | Co obejmuje bieżący kod                                                                                                                                                                                                     | Czego wymaga odbiór                                                                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Poprawny zapis w oknie       | [Lokalna integracja](../../../scripts/test-portfolio-jobs.mjs#L208-L246) porównuje dzień, status, wersję CPI i zapisane wyceny.                                                                                             | Niezależna kontrola potwierdza zapis bez alarmu.                                                                  |
| Brak wywołania po wdrożeniu  | [Runner](../../../scripts/test-portfolio-jobs.mjs#L285-L324) sam wywołuje zdarzenie.                                                                                                                                        | Aktywny monitor przy braku zdarzenia i sukcesie z wczoraj. Sprawdzić stan przed terminem i po jego upływie.       |
| Awaria przed zapisem         | [Testy SQL](../../../scripts/test-portfolio-jobs-data.mjs#L203-L254) rozróżniają kontrolę CPI i ukończenie. [Test Workera](../../../scripts/portfolio-jobs-monitor.test.mjs#L173-L204) symuluje błąd i konflikt publikacji. | Po błędzie źródła i po odrzuconym zapisie alarm pozostaje aktywny.                                                |
| Utrata odpowiedzi po zapisie | [Atrapy RPC i monitora](../../../scripts/portfolio-jobs-monitor.test.mjs#L41-L153) obejmują awarię POST po sukcesie.                                                                                                        | Rozróżnić zatwierdzenie z utraconą odpowiedzią od wycofania transakcji. Uzgodnić stan z bazą.                     |
| Odbiór bez logowania         | [Adresat został wskazany](../../deployment/deploy-plan.md#L761-L762). W [lokalnej bazie](../../../scripts/isolated-cpi-supabase.mjs#L114-L125) pominięto Mailpit i Edge Runtime.                                            | Potwierdzenie właściciela po celowym pominięciu na preview, czas wykrycia i odbioru, brak danych portfela.        |
| Powrót do działania          | [Testy sygnału](../../../scripts/portfolio-jobs-monitor.test.mjs#L109-L190) sprawdzają granicę dnia, ponowienie i duplikat.                                                                                                 | Dla tej samej daty wykazać kolejność zapisu, odczytu i odzyskania. Duplikat nie powoduje kolejnego potwierdzenia. |

### Nazwa CSV i czas uwzględnienia CPI

- Dla [tych samych danych testowych](../../../scripts/fixtures/portfolio-jobs-gus.ts#L3-L38) test odwiedza osobno zwykły plik i `_2.csv`. Oczekuje serii ogólnopolskiej rok do roku, miesiąca `2026-10`, indeksu `103,5` i powiązania z okresem od grudnia 2026. Przy równoczesnym wskazaniu obu różnych adresów źródło jest niejednoznaczne. [Kontrakt](../../../scripts/portfolio-jobs-gus.test.mjs#L31-L51) · [odrzucenie dwóch adresów](../../../scripts/portfolio-jobs-gus.test.mjs#L141-L161)
- Parser wymaga wiersza dla miesiąca komunikatu. Jeśli poprawna liczba w tabeli różni się od datowanej publikacji, Worker loguje rozbieżność i zachowuje wartość z komunikatu. Lokalna integracja workerd korzysta z wariantu `_2.csv`. [Selekcja serii](../../../scripts/inflation-source.mjs#L257-L292) · [porównanie](../../../workers/jobs/gus.ts#L189-L218) · [źródło dla workerd](../../../scripts/fixtures/portfolio-jobs-worker.ts#L17-L32)
- W [symulacji](../../../scripts/portfolio-jobs-freshness.test.mjs#L52-L116) publikacja następuje 30 listopada 2026 o 02:00:01 UTC. [Pierwszy zgodny odczyt wersji CPI i wyceny](../../../scripts/portfolio-jobs-freshness.test.mjs#L157-L211) po 24 h mieści się w limicie. Po 24 h 1 s oraz po 48 h przy pominięciu przebiegu limit jest przekroczony. Odrzucony zapis pozostawia wynik niepotwierdzony. Parser zapisuje [datę publikacji i czas pobrania](../../../scripts/inflation-source.mjs#L186-L208), więc brakuje dokładnej godziny rzeczywistej publikacji do pomiaru produkcyjnego. [Pytanie 3 dla S-06](../../foundation/roadmap.md#L262-L264) pozostaje otwarte.

## Code References

- [Polecenia testowe](../../../package.json#L38-L43) rozdzielają `test:portfolio-jobs:unit`, `test:portfolio-jobs:data` i `test:portfolio-jobs:local`. Badanie objęło kod testów oraz odczyty preview. Nie uruchamiano nowej próby awarii.
- [Uprawnienia rejestru](../../../supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql#L94-L98) ograniczają bezpośredni odczyt. [get_portfolio_cpi](../../../supabase/migrations/20261121125307_cpi_publications_and_job_runs.sql#L216-L235) zwraca historię CPI i najnowszą próbę. Do monitora wystarczy informacja o ukończeniu dla zadanej daty, bez dostępu do zakupów, identyfikatorów użytkowników lub JWT Workera.

## Architecture Insights

- **Warunki próby.** [Plan wdrożenia](../../deployment/deploy-plan.md#L774-L777) określa docelowe okno produkcyjne od 02:00 UTC z tolerancją 150 minut do 04:30 UTC. Preview wymaga uzgodnionej minuty i tolerancji oraz daty bez ukończonego przebiegu. Dzień 29 grudnia 2026 jest już zajęty. [Cloudflare](https://developers.cloudflare.com/workers/configuration/cron-triggers/#update-configuration) przewiduje do 15 minut na propagację zmiany harmonogramu.
- **Przywrócenie preview.** [Stara procedura](../../deployment/deploy-plan.md#L778) wyłącza zadanie i usuwa JWT. Koliduje to z [aktualną konfiguracją](../../../workers/jobs/wrangler.jsonc#L10-L28) i [kontrolą przed wdrożeniem](../../../scripts/release-preview.mjs#L34-L45), która [odrzuca ustawienia próby](../../../scripts/release-preview.mjs#L101-L122). Podczas przyszłej próby trzeba [wstrzymać Builds i utrzymać blokadę](../../deployment/deploy-plan.md#L456-L461), przywrócić zweryfikowany harmonogram i wymagany sekret, usunąć ustawienia tymczasowe i sprawdzić stan przed wznowieniem. Stały heartbeat Workera wymagałby również zmiany kontroli wydania.

## Historical Context

- [Próba S-05 z 21 listopada](../../archive/2026-11-21-automatically-current-portfolio/verification.md#L13-L20) potwierdziła kontrolowaną awarię i późniejszy zapis na preview. Odbiór alertu przeniesiono do S-08. Opisane wówczas wyłączenie harmonogramu było zgodne z ówczesną konfiguracją.
- [Zapis z 28 grudnia](../preview-first-release-pipeline/plan.md#L167-L177) rozdziela ręczne przeliczenie po zmianie nazwy CSV i włączenie codziennego crona. [Dzisiejszy odczyt](#odczyty-preview) uzupełnia tę historię o trwały wynik kolejnego dnia. Opis wyłączonego preview w [CLAUDE.md](../../../CLAUDE.md#L75) jest nieaktualny. Konfiguracja produkcyjna w repozytorium nadal ma pusty harmonogram.

## Related Research

[Analiza S-05](../../archive/2026-11-21-automatically-current-portfolio/research.md#L48) · [ryzyko utraty odpowiedzi RPC](../../archive/2026-11-21-automatically-current-portfolio/reviews/impl-review.md#L76) · [wcześniejsza luka w kontrakcie CPI](https://github.com/wstejka/asset-ledger/blob/d62997ce8281b27a0db804ef4a5fa6807248b5dc/context/changes/testing-cpi-freshness/research.md#L22-L26), obecnie pokryta testem obu nazw.

## Open Questions

- Która usługa ma dostarczyć e-mail właścicielowi i potwierdzić odzyskanie? Czy przy niedostępności Supabase właściciel ma dostać osobny komunikat o braku możliwości sprawdzenia zapisu? [S-08](https://github.com/wstejka/asset-ledger/issues/11)
- Jakie okno zarezerwować na preview, aby po celowym pominięciu zdążyć odebrać e-mail, wykonać nieudaną próbę i ponowić zapis przed zmianą daty warszawskiej? [Warunki odbioru](../../deployment/deploy-plan.md#L774-L777)
