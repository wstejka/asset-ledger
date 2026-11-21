# Preview z `master` i ręczne wydanie na produkcję

[Pełny plan wdrożenia](plan.md)

## Cel i punkt wyjścia

Dzisiaj `master` uruchamia osobne wdrożenia obu Workerów produkcyjnych. Dostęp do produkcyjnej aplikacji jest wyłączony, a wersję na preview aktualizuje osobny deploy. Dlatego adres używany do odbioru może pokazywać wcześniejszy kod.

Po zmianie `master` automatycznie aktualizuje stabilny adres preview za Cloudflare Access. Właściciel odbiera wersję i może ręcznie wydać ten sam pełny SHA z konfiguracją produkcyjną.

## Decyzje

- **Cloudflare Workers Builds.** Jeden build uruchamiany dla `master` wdraża z tego samego SHA kolejno `asset-ledger-jobs-preview` i `asset-ledger-preview`.
- **Migracje przed wdrożeniem.** Każde środowisko ma własny Supabase. Najpierw sprawdzamy docelową bazę, historię i dry-run, a potem stosujemy brakujące migracje i potwierdzamy wynik przed deployem obu Workerów. Na preview robi to Builds, na produkcji właściciel.
- **Stabilny adres preview.** Pozostaje za Cloudflare Access. Adresy poszczególnych wersji wyłączamy, a identyfikatory wersji weryfikujemy w Cloudflare.
- **Ręczna produkcja.** Właściciel zapisuje odbiór pełnego SHA i obu wersji Workerów. Wydanie używa czystej kopii tego SHA, sprawdza zgodność ze stanem produkcji i korzysta z lokalnych poświadczeń.

## Fazy

1. **Przygotowanie preview.** Zweryfikować, że Workers Builds może wdrożyć oba cele z ograniczonymi poświadczeniami. Przygotować sprawdzanie targetu i wyłączyć Version URLs w konfiguracji aplikacji.
2. **Migracje i przełączenie.** Dodać jeden krok migracji z blokadą dla całego przebiegu. Wstrzymać i opróżnić obie kolejki produkcyjne, a potem skierować `master` na preview. Sprawdzić merge, błąd migracji, szybkie pushe i powtórzenie po częściowym wdrożeniu.
3. **Odbiór i produkcja.** Wprowadzić zapis odbioru powiązany z SHA, lokalną procedurę migracji i wdrożenia oraz rollback do pary wersji zgodnej z aktualną bazą. Przećwiczyć tryb dry-run na produkcyjnym celu.

Do przełączenia potrzebne są dostęp do konfiguracji Builds, poświadczenie do migracji preview i odczyt początkowego stanu obu środowisk. Szacunek roboczy to 2–3 sesje, pod warunkiem że próba uprawnień przejdzie w pierwszej fazie.

## Ryzyka i granice zmiany

- Workers Builds przyjmuje w ustawieniach token użytkownika. Jeżeli dostępna konfiguracja daje buildowi prawo zapisu do produkcji, wstrzymujemy uruchomienie automatu i rozstrzygamy zakres tokenów z właścicielem. [Token Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#api-token)
- Po wykonaniu migracji poprzednia wersja aplikacji musi nadal działać. S-05 pokazuje, że zgodność może zależeć od stanu danych CPI. Plan uwzględnia sprawdzenie tej zgodności i wydawanie zmian łamiących kontrakt etapami.
- Odbiór uruchomionej produkcji, w tym dostęp Google i zaplanowane zadania, pozostaje częścią S-06. [Roadmapa S-06](../../foundation/roadmap.md#s-06-korzystanie-z-uruchomionego-portfela-na-różnych-urządzeniach)

## Kryteria odbioru

- Merge aktualizuje oba Workery preview do jednego SHA. Dostęp anonimowy trafia do Access, a wersje produkcyjne pozostają bez zmian.
- Błąd migracji zatrzymuje oba wdrożenia. Po częściowym deployu kolejny przebieg uzgadnia stan bazy i Workerów przed wznowieniem.
- Ręczne wydanie weryfikuje zapis odbioru, pełny SHA i stan produkcyjnej bazy przed dokonaniem zmian.

## Źródła

- [Plan obecnego wdrożenia](../../deployment/deploy-plan.md)
- [Próba migracji i crona na preview](../../archive/2026-11-21-automatically-current-portfolio/verification.md)
- [Migracje Supabase](https://supabase.com/docs/guides/deployment/database-migrations)
