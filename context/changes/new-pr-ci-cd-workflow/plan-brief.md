# AssetLedger — walidacja PR w GitHub Actions

> [Pełny plan i lista kontrolna](plan.md)

## What & Why

Autor PR zobaczy przed scaleniem, czy zmiana przechodzi cztery kontrole wykonywane przed wydaniem preview.
W razie błędu nazwa kroku wskaże polecenie do powtórzenia lokalnie.

## Starting Point

Starter jest wyłączony. Oprócz kontroli zawiera build z sekretami i smoke test z Supabase.
Projekt ma już gotowe skrypty weryfikujące zmiany przed wdrożeniem na Cloudflare.

## Desired End State

Gotowy PR do `master` pokazuje wynik `PR checks`.
Po poprawce kolejny push daje nowy wynik. Draft pomija kontrole.
Autor może scalić PR także przy czerwonym wyniku tego joba.

## Key Decisions Made

| Decyzja | Wybór | Uzasadnienie |
| --- | --- | --- |
| Gałąź docelowa | Tylko `master` | Kontrole obejmują zmiany kierowane do wydania. |
| Moment | Otwarcie, ponowne otwarcie, aktualizacja gotowego PR i przejście do review | Draft oszczędza minuty, a gotowość uruchamia job także bez commita. |
| Zakres | Cztery kontrole preview | Autor dostaje te same wyniki wcześniej. |
| Merge | Wynik informacyjny | Awaria nowego workflow nie zatrzyma scalania. |

## Scope

W zakresie są cztery polecenia, dokumentacja i odbiór na GitHubie.

- `npm run verify:cloudflare` sprawdzi lint, diagnostykę Astro, konfigurację i auth.
- `npm run test:purchases:unit` sprawdzi zakupy i nadzór procesów.
- `npm run test:portfolio-jobs:unit` sprawdzi CPI i monitoring.
- `npm run test:preview-release` sprawdzi logikę wydania.

Poza zakresem pozostają build aplikacji, osobny `test:bonds`, Supabase, smoke testy,
migracje, wdrożenia i zmiany ochrony gałęzi.

## Architecture / Approach

W `.github/workflows/pr-checks.yml` jeden job z dostępem do odczytu instaluje zależności raz przez `npm ci`.
Cztery kroki działają kolejno bez sekretów aplikacji. Pierwszy błąd zatrzymuje job.
Cloudflare nadal obsługuje preview po zmianie `master`. Produkcja pozostaje ręczna.

## Phases at a Glance

| Faza | Rezultat | Główne ryzyko |
| --- | --- | --- |
| 1. Walidacja PR | Konfiguracja sprawdzona lokalnie w czystej kopii | Ukryta zależność od lokalnych zmiennych |
| 2. Odbiór i dokumentacja | Dowody z PR i aktualne zasady pracy | Pominięcie przejścia z draftu bez commita |

Potrzebne będą Node i npm zgodne z repozytorium, actionlint oraz dostęp do Actions i upoważnienie do prób na GitHubie.
Szacunek obejmuje dwie krótkie sesje plus czas oczekiwania na przebiegi.

## Open Risks & Assumptions

- Dostępność Actions i draftów w repozytorium wymaga potwierdzenia przed odbiorem.
- Początkowy limit 15 minut należy ocenić na podstawie rzeczywistego przebiegu.

## Success Criteria (Summary)

- Gotowość do review uruchamia kontrole bez dodatkowego commita. Draft i inna baza nie uruchamiają kroków.
- Błąd i poprawka dają odpowiednio czerwony i zielony wynik dla właściwych wersji zmian.
- Nowy status pozostaje opcjonalny. Workflow nie wdraża aplikacji.
