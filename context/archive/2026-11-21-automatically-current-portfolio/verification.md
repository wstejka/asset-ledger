# Weryfikacja S-05, faza 3

Stan z 21 listopada 2026.

## Preview

- Właściciel potwierdził, że oba istniejące zakupy są testowe, i zatwierdził osobną próbę crona bez monitora. Dry-run wskazał pięć migracji od `20261120190000` do `20261121153000`. Migracje zastosowano w projekcie preview. Odczyt po migracji potwierdził dwa zakupy, historię CPI do października 2026, pusty rejestr oraz zgodne uprawnienia publikacji dla roli Workera i zwykłego użytkownika.
- Build aplikacji S-05 dla preview przeszedł kontrolę i zastąpił wersję konserwacyjną `e89880c0-a823-400e-bcb4-0ac73b8c4650`. Cloudflare wdrożył wersję `d67184ce-611c-4ff2-946a-1a5f75957edb`. Anonimowe wejście na dashboard, GET zakupów i logowanie trafiło do Cloudflare Access (HTTP 302). W okresie próby aplikacja jest dostępna pod stałym adresem preview, a adresy poszczególnych wersji są wyłączone.
- Worker zadań preview został przygotowany w wersji `6544e636-d79c-414f-a5a7-bf3749b929e2`. Po korekcie źródła GUS wdrożono wersję `00dc896f-5873-4f58-a65b-e0ec6d7e1eb7`. API Cloudflare potwierdziło `JOBS_ENABLED=false`, pustą listę harmonogramów i wyłączone adresy workers.dev oraz wersji. Worker ma bindingi URL i klucza publicznego preview. Do uruchomienia nadal potrzebuje krótkotrwałego `SUPABASE_JOB_JWT` dla roli zadania.
- Automatyczna kontrola uprawnień odrzuciła wcześniejszą próbę pobrania poświadczenia Supabase CLI z Pęku kluczy. Do właściwej próby właściciel udostępnił klucz preview jednorazowo lokalnie. Supabase zaakceptował krótkotrwały token roli zadania w odczytowym `get_portfolio_cpi`. Odbiór alertu pozostaje osobnym krokiem. [Procedura preview](../../deployment/deploy-plan.md#s-05-preview-cron-rehearsal)
- Kontrola publicznego GUS wykazała, że poprzedni CSV kończył się na wrześniu 2026, a najnowszy datowany artykuł obejmował październik. Worker odnajduje teraz aktualny plik na oficjalnej stronie tabeli i sprawdza jego adres. Lokalna próba z rzeczywistym GUS odczytała w aktualnym CSV październikowy indeks 103,5 i potwierdziła brak nowej publikacji względem zatwierdzonej historii. Dostęp z hostowanego Workera potwierdzi dopiero cron. [Aktualna tabela GUS](https://publikacje.new.stat.gov.pl/portal-publikacje/miesieczne-wskazniki-cen-towarow-i-uslug-konsumpcyjnych-od-1982-r)

## Przebieg crona 21 listopada 2026

- **17:56 czasu warszawskiego.** Cron uruchomił kontrolowaną awarię. Log Workera i rejestr Supabase pokazały próbę nr 1 ze statusem `failed` i kodem `source_unavailable`. Pole ostatniego udanego sprawdzenia CPI pozostało puste, a obie zapisane wyceny zachowały datę 20 listopada.
- **18:14 czasu warszawskiego.** Po potwierdzeniu awarii pierwszy harmonogram zastąpiono cronem ponowienia i usunięto ustawienie wymuszające błąd. Próba nr 2 zakończyła się statusem `completed`. GUS zwrócił dane, które dały wynik `unchanged`. W bazie zapisano dwie dostępne wyceny na 21 listopada. Obie mają aktywną wersję CPI. Cloudflare odnotował 7,062 s czasu ściennego i 68 ms CPU. Worker zliczył 9 subrequestów.
- **Sprzątanie.** Wdrożono kanoniczną konfigurację preview. Odczyt konfiguracji z Cloudflare potwierdził `JOBS_ENABLED=false`, pustą listę cronów, brak ustawienia kontrolowanej awarii i brak sekretu `SUPABASE_JOB_JWT`. Usunięto też lokalne kopie tokenu. Operacje dotyczyły wyłącznie preview.
- **Dashboard po ponowieniu.** Właściciel potwierdził, że na preview dla 21 listopada widzi obie kwoty zgodne z bazą: 85,40 zł dla EDO0236 i 75,44 zł dla EDO0632.
- **Odczyt przez API.** Właściciel potwierdził zgodność obu kwot z uwierzytelnionego `GET /api/purchases` z zapisanymi wycenami oraz zgodność `datasetVersion` z odczytanym z bazy aktywnym zestawem CPI do października 2026. Punkt 3.1 jest zaliczony.
- **Decyzja o odbiorze 3.4.** W trakcie awarii Cloudflare Access wymagał ponownego logowania. Po zalogowaniu właściciela przebieg na 21 listopada był już ukończony. Właściciel zrezygnował z ręcznego sprawdzenia komunikatu na preview. Odbiór 3.4 obejmuje potwierdzoną zgodność wycen. Odbiór alertu po pominiętym przebiegu przeniesiono do [S-08](../../foundation/roadmap.md#s-08-alert-o-braku-dziennej-aktualizacji-portfela).

## Lokalne sprawdzenia

- `npm run test:portfolio-jobs:unit` sprawdza sygnał po trwałej publikacji, ochronę przed wysłaniem po zmianie dnia, pominięcie powtórnego przebiegu, błąd dostawy i błędną konfigurację, kontrolowaną awarię preview oraz ograniczone ponowienie publikacji.
- `npm run test:portfolio-jobs:local` przeszło na izolowanym Supabase i rzeczywistym workerd. Próba objęła awarię GUS, odzyskanie, przeliczenie przy niezmienionym CPI i odczyt przez SSR i API.
- Przeszły `verify:cloudflare`, `test:purchases:unit` i `test:portfolio-ui`. W osobnej kopii usunięcie warunku blokującego heartbeat przed oknem wykrył test monitora. Po przywróceniu warunku wszystkie testy monitora przeszły.
- Po zmianie adresu CSV ponownie przeszły 27 testów `test:portfolio-jobs:unit`, `verify:cloudflare` oraz integracja `test:portfolio-jobs:local` na osobnym Supabase.

## Pomiar workerd, punkt 3.2

Lokalny workerd przeliczył **1001 syntetycznych zakupów EDO** na izolowanym Supabase. Atrapy obsłużyły zewnętrzne odpowiedzi GUS i monitora. Zapis jednej zmiany tuż przed pierwszą publikacją wywołał rzeczywisty konflikt rewizji w bazie. Worker ponowił zadanie raz i zapisał 1001 dostępnych wycen.

- Cały przebieg z ponowieniem zajął **512 ms** według zegara runnera. Próbkowanie DevTools co 100 µs dało około **456 ms** aktywnego CPU. Najwyższa z 21 próbek pamięci to **53,5 MiB** raportowanych przez DevTools, w tym **52,3 MiB** zajętego heapu V8.
- Log Workera wykazał **13 subrequestów** do końca odrzuconej próby i **26 łącznie** po ukończeniu, w tym sygnał do atrapy monitora. Dodatkowe wywołanie wprowadzające zmianę zakupu należało do testu. Ponowne wywołanie ukończonego dnia skończyło się po **1 subrequeście** i bez drugiego sygnału.
- Dla Workers Paid cron ma do 15 min czasu ściennego. Dokumentacja podaje 15 min CPU dla interwałów co najmniej godzinnych, 128 MB na izolat i domyślnie 10 000 subrequestów na wywołanie. Lokalne próbki pokazują zapas przy tym zbiorze. Czas odpowiedzi prawdziwego GUS oraz użycie zasobów na hostowanym preview wymagają właściwego przebiegu. [Limity Cloudflare Workers](https://developers.cloudflare.com/workers/platform/limits/)
