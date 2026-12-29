# Kontrole przed wydaniem — skrót planu

[Pełny plan](plan.md)

## What & Why

Jedno polecenie pozwoli przed wydaniem sprawdzić wyceny, obsługę zakupów, odświeżanie portfela, zadania i konfigurację. Osobna lista wskaże, co wymaga działającej bazy i preview.

## Starting Point

Sześć istniejących zestawów przeszło lokalnie w 5,6 s. To 184 testy, w tym 30 testów portfela i 8 konfiguracji wdrożenia.

## Desired End State

Po implementacji wystarczy `npm run test:release:quick`. Z katalogu nadrzędnego użyj `npm --prefix asset_ledger run test:release:quick`.

## Key Decisions Made

| Decyzja | Wybór | Powód |
| --- | --- | --- |
| Zakres | Sześć istniejących zestawów | Bez nowych zależności i powielania testów. |
| Kolejność | Szeregowo, zatrzymanie po błędzie | Widać, który zestaw trzeba powtórzyć. |
| Czas | Cel poniżej 10 s po instalacji | Zostaje zapas na uruchomienie npm. |
| Odbiór | Osobne dowody dla wydawanego SHA | Lokalne atrapy nie potwierdzają stanu bazy i wdrożenia. |

## Scope

Zmiany w `package.json` oraz §3 i §6.4 planu testów. Bez zmian CI, automatycznego wdrożenia, Dockera i przeglądarki w szybkim przebiegu.

## Architecture / Approach

Skrót połączy `test:bonds`, `test:purchases:unit`, `test:portfolio-jobs:unit`, `test:preview-release`, `test:portfolio-ui` i `test:deployment`. Każde polecenie pozostanie dostępne oddzielnie.

## Phases at a Glance

| Faza | Rezultat | Ryzyko |
| --- | --- | --- |
| 1. Szybka komenda i lista kontroli wydania | Jeden skrót npm oraz instrukcja odbioru w §6.4 | Uznanie wyniku lokalnego za pełny odbiór |

Wymagane są Node.js z `.nvmrc` i zależności projektu. Szacowany nakład to jedna krótka sesja implementacji.

## Open Risks & Assumptions

Przed dopuszczeniem wydania nadal wymagane są kontrole CI, workerd, zapisu i izolacji kont, przejście od logowania do sumy po odświeżeniu oraz potwierdzenie wersji, harmonogramu i obecności sekretu na preview. Brak dowodu pozostaje jawny.

## Success Criteria (Summary)

- Wszystkie sześć zestawów przechodzi, a symulowany błąd drugiego zatrzymuje kolejne.
- Plan testów podaje wynik, czas i sposób ponowienia. Lista kontroli wydania oddziela dowody lokalne od odbioru preview.

## References

[Strategia testów](../../foundation/test-plan.md) · [Odbiór preview](../../deployment/deploy-plan.md#record-preview-acceptance)
