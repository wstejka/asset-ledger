# Praca z roadmapą i GitHub Issues

Repozytorium: [wstejka/asset-ledger](https://github.com/wstejka/asset-ledger).

## Gdzie zapisujemy informacje

- [PRD](../context/foundation/prd.md) określa wymagania i kryteria odbioru produktu.
- [Roadmapa](../context/foundation/roadmap.md) określa zakres etapów, zależności i status każdego zadania.
- GitHub Issues zawiera kryteria odbioru zadania, dyskusję, decyzje i odnośniki do planów, PR-ów oraz wyników weryfikacji.

Ten dokument opisuje zasady pracy. Nie przechowuje listy aktualnych statusów.

## Kierunek synchronizacji statusów

`roadmap.md` jest źródłem statusów. Synchronizacja jest jednokierunkowa: `roadmap.md` → etykiety i stan issues na GitHubie.

Agent najpierw aktualizuje roadmapę, a następnie na jej podstawie ustawia etykiety i otwarty lub zamknięty stan powiązanych issues. Po aktualizacji sprawdza zgodność obu miejsc. Nie ma automatycznej synchronizacji w tle.

Zmiana etykiety, zamknięcie lub ponowne otwarcie issue na GitHubie nie zmienia statusu w roadmapie. W razie rozbieżności agent dostosowuje GitHuba do roadmapy. Dyskusje i wyniki weryfikacji z GitHuba mogą uzasadniać zmianę roadmapy, ale wymagają oceny i zapisania decyzji w dokumencie źródłowym; nie są automatycznie importowane jako status.

## Powiązanie zadania ze zgłoszeniem

Każde F-NN i S-NN ma jedno issue oraz stabilny `Change ID`. Tytuł issue zaczyna się od identyfikatora roadmapy, np. `[S-01]`. Opis zawiera `Change ID`, odniesienia PRD, zakres, kryteria odbioru, zależności, pytania i ryzyka.

Przed utworzeniem issue sprawdź istniejące zgłoszenia, także zamknięte, według `Change ID`. Zachowaj znacznik `<!-- asset-ledger-roadmap:<change-id> -->`, który pozwala rozpoznać zgłoszenie przy ponownej migracji.

Link do issue zapisujemy w `Backlog Handoff`. Zależności i możliwości pracy równoległej w opisach issues łączymy linkami do odpowiednich zgłoszeń. Elementy `Parked` nie stają się zadaniami bieżącego milestone’u.

## Aktualizacja roadmapy

1. Zmianę wymagań najpierw zapisz w PRD. Następnie zaktualizuj zakres i kryteria odbioru w roadmapie oraz issue.
2. Status zadania aktualizuj równocześnie w `At a glance` i w jego szczegółowym opisie. Sprawdź też gotowość oraz uwagi w `Backlog Handoff`.
3. Zachowuj `Change ID` i link do issue. Zmiana tytułu nie tworzy nowej tożsamości zadania.
4. Po ukończeniu zależności lub rozstrzygnięciu pytania przelicz gotowość zadań, które na nie czekały. Samo usunięcie jednej blokady nie wystarcza, jeśli pozostały inne.
5. Istotną decyzję zapisaną w dyskusji przenieś do właściwego dokumentu źródłowego. Komentarz w issue nie zmienia sam z siebie wymagań.

Cykl statusów to `proposed` → `ready` → `planning` → `in-progress` → `done`. `blocked` oznacza nierozstrzygnięte pytanie blokujące planowanie; sama niespełniona zależność zwykle oznacza `proposed`.

Narzędzia planowania, implementacji i archiwizacji mogą aktualizować status w roadmapie według `Change ID`. Po ich wykonaniu agent odzwierciedla wynik na GitHubie. Nie cofaj `planning`, `in-progress` ani `done` tylko dlatego, że ponownie wygenerowano roadmapę. Nową przeszkodę w rozpoczętej pracy zapisz w roadmapie jako pytanie lub blokadę, zachowując osiągnięty etap.

## Etykiety

- `roadmap` identyfikuje zadanie pochodzące z roadmapy.
- `documentation` opisuje pracę nad potwierdzeniem i udokumentowaniem reguł.
- `enhancement` opisuje funkcję produktu.
- `status:ready` oznacza gotowość do planowania: zależności są ukończone i nie ma pytań blokujących.
- `status:proposed` oznacza zadanie oczekujące na spełnienie zależności.
- `status:blocked` oznacza nierozstrzygniętą blokadę. W opisie lub komentarzu podaj pytanie, właściciela i warunek odblokowania.

Issue ma najwyżej jedną etykietę `status:*`. Agent dobiera ją na podstawie roadmapy:

- `ready`, `proposed` i `blocked` odpowiadają etykietom `status:ready`, `status:proposed` i `status:blocked`. Issue pozostaje otwarte.
- `planning` i `in-progress` oznaczają otwarte issue bez etykiety gotowości. Jeśli roadmapa zapisuje nową blokadę rozpoczętej pracy, agent nadaje `status:blocked` bez cofania etapu w roadmapie. Po rozwiązaniu blokady w roadmapie usuwa etykietę.
- `done` oznacza zamknięte issue bez etykiety `status:*`.

Przy każdej zmianie agent usuwa poprzednią etykietę statusu. Jeśli issue zamknięto na GitHubie, a zadanie nadal jest aktywne w roadmapie, agent ponownie je otwiera.

Zamknięte, ukończone issue nie ma etykiety `status:*`. Etykiety `roadmap` i rodzaju pracy pozostają. Nie dodawaj nowych etykiet statusu bez aktualizacji tych zasad.

## Zamykanie issues

Issue zamykamy jako ukończone dopiero po spełnieniu wszystkich kryteriów odbioru, wymaganej weryfikacji i zakończeniu wszystkich zmian realizujących dane zadanie. Sam merge PR-a ani udany build nie wystarczają, jeśli wymagane są jeszcze testy, wdrożenie lub odbiór.

1. Uzupełnij checklistę odbioru i dodaj odnośniki do PR-ów oraz wyników weryfikacji. Nie publikuj sekretów ani prywatnych danych portfela.
2. Zarchiwizuj ukończoną zmianę właściwym procesem. Archiwizacja aktualizuje status zadania na `done` w roadmapie i dodaje wpis w `Done`; sprawdź, czy dopasowanie po `Change ID` się powiodło. Jeśli zadanie obejmuje kilka zmian, zamknij je dopiero po ukończeniu całego zakresu.
3. Dopiero po potwierdzeniu `done` w roadmapie agent usuwa etykietę `status:*` i zamyka issue jako ukończone.
4. Sprawdź zadania zależne. Najpierw zaktualizuj ich gotowość w roadmapie, potem agent dostosowuje etykiety i stan issues na GitHubie.

Do czasu pełnego odbioru używaj w PR-ach odnośników typu `Refs #<numer>`, aby merge nie zamknął issue przedwcześnie. Porzucenie lub zastąpienie zadania najpierw zapisz w roadmapie jako jawną decyzję o zmianie zakresu, zachowując powód i ewentualny link do następcy. Dopiero na tej podstawie agent zamyka issue z odpowiednim powodem i wyjaśnieniem. Porzuconego zadania nie oznaczaj jako `done`; udokumentowane wyłączenie z zakresu jest wyjątkiem od reguły ponownego otwierania aktywnych zadań.

## Milestone

Milestone odpowiada etapowi opisującemu wynik produktu. Przypisuj do niego wszystkie issues tego etapu. Po ukończeniu wszystkich zadań i spełnieniu dodatkowych warunków odbioru najpierw zapisz zamknięcie etapu w roadmapie i jej `Milestone History`. Następnie agent zamyka odpowiadający mu milestone na GitHubie.

Brak otwartych issues nie dowodzi ukończenia etapu, jeśli część zgłoszeń porzucono lub usunięto ich zakres. Przed zamknięciem porównaj wynik z PRD i warunkami etapu.

## Ochrona gałęzi master

Reguły [Protect master](https://github.com/wstejka/asset-ledger/settings/rules/30901608) obejmują również administratorów. GitHub blokuje bezpośredni push, force push i usunięcie gałęzi `master`.

- Wypychaj commity na gałąź roboczą. Każda zmiana trafia do `master` przez pull request.
- Do scalenia wymagany jest wynik joba `PR checks` z GitHub Actions. Testy mutacyjne Stryker i akceptacja drugiej osoby nie są wymagane.
- Jeśli `master` zmieni się po udanej kontroli, sama ta zmiana nie wymusza aktualizacji gałęzi PR. Po każdym nowym commicie na gałęzi PR sprawdź wynik ponownie.

## Kontrole PR do master

[Workflow CI](../.github/workflows/pr-checks.yml) uruchamia w GitHub Actions jeden job `PR checks` dla PR-ów do `master`. Obsługuje otwarcie (`opened`), ponowne otwarcie (`reopened`), aktualizację gałęzi źródłowej (`synchronize`) i oznaczenie PR jako gotowego do przeglądu (`ready_for_review`). Ostatnie zdarzenie wystarcza do uruchomienia kontroli bez nowego commita. Draft pomija job. PR do innej gałęzi oraz sam push na `master` nie uruchamiają tego workflow.

Przed scaleniem sprawdź wynik `PR checks` dla najnowszego commita PR w zakładce Checks lub poleceniem `gh pr checks <numer> --repo wstejka/asset-ledger --required --watch`. Poczekaj na `success`. Jeśli job się nie pojawia, sprawdź, czy PR jest gotowy do przeglądu i czy wskazuje na `master`.

| Wynik     | Znaczenie                                                                                                      |
| --------- | -------------------------------------------------------------------------------------------------------------- |
| `success` | Wszystkie cztery kontrole zakończyły się powodzeniem.                                                          |
| `failure` | Sprawdź log pierwszego nieudanego kroku, także instalacji zależności. Po poprawce wypchnij commit na gałąź PR. |
| `skipped` | Job został pominięty. Dla draftu oznacz PR jako gotowy, gdy chcesz uruchomić kontrole.                         |

Aby odtworzyć przebieg w czystej kopii, użyj Node z `.nvmrc` i npm z pola `packageManager` w `package.json`. Nie potrzebujesz plików `.env` ani `.dev.vars`. Uruchom kolejno poniższe polecenia i zatrzymaj się na pierwszym błędzie.

```sh
export CI=1 ASTRO_TELEMETRY_DISABLED=1
npm ci
npm run verify:cloudflare
npm run test:purchases:unit
npm run test:portfolio-jobs:unit
npm run test:preview-release
```

Job ma limit 15 minut i uprawnienie `contents: read`. Działa bez sekretów aplikacji i niczego nie wdraża. Po zmianie `master` Cloudflare Workers Builds wdraża preview. Po odbiorze właściciel ręcznie wydaje ten sam SHA na produkcję zgodnie z [planem wdrożenia](../context/deployment/deploy-plan.md).

## GH CLI

Operacje dla tego projektu wykonuj na koncie osobistym `wstejka`, jawnie wskazując repozytorium `wstejka/asset-ledger`. Sprawdź tożsamość używaną przez proces; token ze zmiennej środowiskowej może wybrać inne konto niż zapisane logowanie. Nie zmieniaj globalnie konta firmowego na potrzeby pojedynczej operacji i nie zapisuj tokenów w dokumentach ani poleceniach.
