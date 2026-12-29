# Monitoring wycen — skrót planu

[Pełny plan](plan.md) · [Research](research.md)

## What & Why

Krótka kontrola ma wykryć brak dziennej wyceny i regresję odczytu CPI. Wykorzystuje istniejące narzędzia.

## Starting Point

Testy obejmują obie nazwy CSV i symulowany monitor. Na preview potwierdzono zapis z 29 grudnia 2026. Faktyczny odbiór e-maila pozostaje niezweryfikowany.

## Desired End State

W jednym raporcie widać wynik testów, terminowość zapisu na preview oraz brakujące dowody S-08.

## Key Decisions Made

| Decyzja | Wybór                                | Powód                                         | Źródło     |
| ------- | ------------------------------------ | --------------------------------------------- | ---------- |
| Nakład  | Jedna krótka kontrola                | Właściciel odrzucił wielogodzinną próbę       | Właściciel |
| Zapis   | Odczyt rejestru dla konkretnego dnia | Dashboard może przeliczyć wynik przy odczycie | Research   |
| E-mail  | Odbiór pozostaje otwarty             | Symulacja nie potwierdza doręczenia           | Roadmapa   |

## Scope

W zakresie są istniejące testy i odczyt preview. Poza zakresem pozostają nowe usługi, zmiany harmonogramu, wymuszanie awarii i produkcja.

## Architecture / Approach

Uruchomić `npm run test:portfolio-jobs:unit` i sprawdzić ostatni dzień warszawski, którego termin 04:30 UTC już upłynął. Porównać zapis z oknem 02:00–04:30 UTC.

## Phases at a Glance

| Etap                  | Wynik                  | Ryzyko                          |
| --------------------- | ---------------------- | ------------------------------- |
| 1. Krótka weryfikacja | Trzy kontrole i raport | Brak dowodu dostarczenia alertu |

**Warunki** Przygotowane zależności i dostęp odczytowy do preview.

**Szacunek** Kilka minut bez oczekiwania na cron.

## Open Risks & Assumptions

Bez celowego pominięcia i potwierdzenia właściciela pełny odbiór S-08 pozostaje otwarty. Symulacja nie gwarantuje aktualności CPI na produkcji.

## Success Criteria (Summary)

- Testy obejmują zachowanie Workera, oba pliki CSV i granicę 24 h.
- Raport pokazuje stan wyceny dla wybranego dnia i odrębny status odbioru alertu.
