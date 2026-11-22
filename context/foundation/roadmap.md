---
project: AssetLedger
version: 1
status: draft
created: 2026-11-18
updated: 2026-11-22
prd_version: 1
main_goal: speed
top_blocker: time
milestone_id: usable-bond-portfolio
milestone_seq: 1
milestone_status: open
---

# Roadmap: AssetLedger

> Źródło zakresu: PRD v1 oraz sprawdzony kod i potwierdzony przez użytkownika stan projektu.
> Dokument rozwijamy w miejscu. Kolejny etap kontynuuje ten plik.
> Zadania są zapisane w kolejności zależności. Indeks znajduje się w sekcji At a glance.

## Milestone

**M-1: Użytkownik prowadzi prywatny portfel z odsetkami na dziś**. Status: open

- **GitHub milestone:** [M-1](https://github.com/wstejka/asset-ledger/milestone/1)

- **Intent:** Dostarczyć prywatny portfel z ręcznym zapisem zakupów, odsetkami na dziś, podsumowaniem, edycją, filtrowaniem i automatycznie aktualizowanym katalogiem emisji. Kolejność prowadzi najkrótszą drogą do uruchomienia, z zachowaniem wymaganej dokładności i izolacji danych.
- **Source materials:** `context/foundation/prd.md` v1. Uzupełnienia: `context/foundation/shape-notes.md`, `context/foundation/tech-stack.md`, `context/foundation/infrastructure.md`, `context/foundation/lessons.md` oraz aktualne wyniki i warunki odbioru w `context/deployment/deploy-plan.md`. Późniejsze checkpointy planu wdrożenia mają pierwszeństwo przed jego historycznymi opisami.
- **Done when:** każde F-NN i S-NN poniżej ma status `done`; działający produkt spełnia kryteria odbioru PRD, a publiczne uruchomienie i rzeczywista aktualizacja automatyczna mają potwierdzone wyniki zgodnie z planem wdrożenia. Rozstrzygnięto pytania blokujące odbiór, bez milczącego osłabienia wymagań.
- **Scope anchors:** FR-001, FR-002, FR-003, FR-004, FR-005, FR-007, FR-008, US-01; sekcje Business Logic, Calculation rules, Access Control i Non-Functional Requirements w PRD.

Priorytet `speed` i ograniczenie `time` wybrał użytkownik. Większa uwaga trafia w dane i obliczenia ze względu na wymagany wynik względem PKO; interfejs, obsługa żądań i infrastruktura pozostają możliwie proste. Nie rozszerzamy zakresu o elementy spoza PRD.

## Vision recap

Właściciel portfela polskich obligacji skarbowych rejestruje zakupy w dedykowanym arkuszu Excel. Przy sprawdzaniu wartości i odsetek brakuje mu informacji poza miesięcznymi snapshotami.

Uzgodnione MVP ogranicza się do stanu na dziś: listy zakupów, ich odsetek i podsumowania portfela. Historia wycen, wykres i prognozy są poza pierwszą wersją.

## North star

North star oznacza tutaj najmniejszy działający przebieg od zapisu danych do wyniku widocznego dla użytkownika, który potwierdza przydatność aplikacji.

**S-01: Użytkownik dodaje zakup i widzi go na prywatnej liście z odsetkami na dziś.** To przebieg wybrany przez użytkownika, łączący FR-002 z US-01. Powstaje przed podsumowaniem, edycją i filtrem, aby szybko sprawdzić zapis, prywatność i poprawność wyniku w jednym działającym przebiegu.

## At a glance

| ID   | Change ID                           | Outcome (user can …)                                                                                                                   | Prerequisites                | PRD refs                                                                                                               | Status  |
| ---- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------- |
| F-01 | verified-bond-calculation-rules     | (foundation) Potwierdzono reguły i przypadki odniesienia potrzebne do pierwszej wyceny.                                                | —                            | FR-002, FR-003, US-01; Business Logic / Calculation rules; Non-Functional Requirements: dokładność; Open Questions 1–2 | done    |
| S-01 | add-purchase-with-current-interest  | Użytkownik dodaje zakup ROS, EDO lub ROD i po zalogowaniu widzi własną listę z odsetkami na dziś.                                      | F-01                         | FR-001, FR-002, FR-003, US-01; Business Logic / Calculation rules; Access Control                                      | done    |
| S-02 | current-portfolio-summary           | Użytkownik widzi nad listą datę stanu, sumę kapitału i sumę odsetek na dziś, z jawną informacją o niepełnych wynikach.                 | S-01                         | FR-007, US-01; Business Logic                                                                                          | done    |
| S-03 | edit-purchase-and-refresh-portfolio | Użytkownik otwiera własny zakup, poprawia dane i po zapisie widzi aktualne odsetki oraz podsumowanie.                                  | S-02                         | FR-005, FR-003, FR-007; Access Control; Business Logic                                                                 | done    |
| S-04 | filter-purchases-by-date            | Użytkownik zawęża własną listę zakupów według daty zakupu i wraca do pełnej listy.                                                     | S-01                         | FR-004, FR-003                                                                                                         | done    |
| S-05 | automatically-current-portfolio     | Użytkownik widzi stan na dziś po automatycznej aktualizacji inflacji i wycen, a przy awarii rozpoznaje nieaktualny lub niepełny wynik. | S-02                         | FR-003, FR-007, US-01; Non-Functional Requirements: aktualność inflacji; Business Logic                                | done    |
| S-07 | automatically-current-bond-catalog  | Użytkownik może wybrać nową emisję ROS, EDO lub ROD i zapisać jej zakup po automatycznym uzupełnieniu katalogu.                        | S-01                         | FR-008                                                                                                                 | done    |
| S-08 | monitor-portfolio-job-completion    | Właściciel otrzymuje alert, gdy dzienna aktualizacja portfela nie zakończy się w uzgodnionym oknie.                                    | S-05                         | Non-Functional Requirements: aktualność inflacji; plan wdrożenia                                                       | ready   |
| S-06 | use-production-portfolio            | Użytkownik korzysta z uruchomionej aplikacji i własnego aktualnego portfela przez Google na różnych urządzeniach.                      | S-03, S-04, S-05, S-07, S-08 | FR-001, US-01; Access Control; Non-Functional Requirements                                                             | blocked |

## Streams

Pomoc w czytaniu równoległych prac. Wiążące pozostają pola Prerequisites; przynależność do strumienia nie dodaje zależności.

| Stream | Theme                             | Chain                                      | Note                                                                     |
| ------ | --------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------ |
| A      | Pierwszy wynik i obsługa portfela | `F-01` → `S-01` → `S-02` → `S-03` → `S-06` | S-06 łączy wyniki strumieni B, C i D.                                    |
| B      | Filtrowanie zakupów               | `S-04`                                     | Odgałęzienie po S-01, niezależne od podsumowania i automatyzacji.        |
| C      | Aktualność portfela               | `S-05` → `S-08`                            | Po S-02. Monitoring ma osobny odbiór po S-05.                            |
| D      | Aktualność katalogu emisji        | `S-07`                                     | Korzysta z przebiegu dodawania zakupu z S-01 i trafia do odbioru w S-06. |

## Baseline

Stan na 2026-11-18, sprawdzony w kodzie i zapisanych wynikach weryfikacji, następnie potwierdzony przez użytkownika. Ta sesja nie powtarzała testów ani zdalnej weryfikacji wdrożeń. Wybrany stos pozostaje zgodny z tech-stack.md; deklaracja wyboru technologii nie oznacza ukończenia funkcji.

- **Frontend:** partial. Ekrany logowania i chroniony dashboard istnieją, ale dashboard pokazuje tylko konto i wylogowanie. Brak interfejsu zakupów, filtra i podsumowania. Dowód: `src/pages/dashboard.astro:7`.
- **Backend / API:** partial. Istnieją ścieżki logowania Google i wymiany kodu na sesję oraz ochrona dashboardu. Brak obsługi zakupów, inflacji i wycen. Zadanie cykliczne jest wyłączonym szkieletem. Dowody: `src/pages/api/auth/google.ts:7`, `src/pages/auth/callback.ts:6`, `src/middleware.ts:35`, `workers/jobs/index.ts:5`.
- **Data:** partial. Tabela zakupów ROS/EDO/ROD i polityki izolacji właściciela są gotowe lokalnie i na preview. Plan dokumentuje po 25 poprawnych asercji izolacji w obu środowiskach. Brak inflacji i wycen; migracja produkcyjna pozostaje do wykonania. Dowody: `supabase/migrations/20261117190000_create_purchases.sql:3`, `scripts/test-rls.mjs:47`, `context/deployment/deploy-plan.md:548`.
- **Auth:** present. Logowanie Google, sesje i ochrona dashboardu istnieją. Preview ma potwierdzony przebieg logowania, wylogowanie i odświeżenie po bezczynności; lokalnie sprawdzono faktyczne wygaśnięcie tokenów i rozdzielenie sesji. Odbiór nowych funkcji portfela i produkcji pozostaje osobny. Dowody: `src/lib/supabase.ts:14`, `src/middleware.ts:35`, `context/deployment/deploy-plan.md:548`.
- **Deploy / infra:** partial. Automatyczne wdrożenia z master oraz przywracanie zgodnych wersji aplikacji i zadań mają zapisane wyniki weryfikacji. Produkcja pozostaje niepubliczna, bez produkcyjnej konfiguracji dostępu do bazy i migracji; zadania są wyłączone. Dowody: `wrangler.jsonc:8`, `workers/jobs/wrangler.jsonc:10`, `context/deployment/deploy-plan.md:698`.
- **Observability:** partial. Logi wykonania są włączone; brak potwierdzonej ewidencji zakończonych zadań, niezależnego wykrywania pominiętego uruchomienia i dostarczenia alertu. Odbiorca został wybrany. Dowody: `wrangler.jsonc:20`, `context/deployment/deploy-plan.md:284`, `context/deployment/deploy-plan.md:709`.

## Foundations

### F-01: Potwierdzone reguły wyceny i przypadki odniesienia

- **Outcome:** (foundation) Potwierdzono reguły i przypadki odniesienia potrzebne do pierwszej wyceny.
- **Change ID:** verified-bond-calculation-rules
- **PRD refs:** FR-002, FR-003, US-01; Business Logic / Calculation rules; Non-Functional Requirements: dokładność; Open Questions 1–2
- **Unlocks:** S-01 i S-05; rozstrzygnięcie pytań 1–2; ścieżka sprawdzenia kapitału i odsetek osobno względem PKO.
- **Prerequisites:** —
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:** Pytania 1–2 mają odpowiedzi w materiale F-01. Końcowy odbiór pięciu kryteriów i przekazania do S-01 pozostaje ręcznym kryterium fazy 3 w `## Progress` planu.
- **Evidence:** [Rejestr zasad](../../docs/reference/bond-calculation-rules.md) przypisuje 389 emisji do trzech grup, z jawnym ograniczeniem EDO1125 do cache. Najwcześniejszy CPI to 2015-09. [JSON v1](../../docs/reference/bond-calculation-cases.json) zawiera 36 wycen i 12 przypadków daty; [raport](../archive/2026-11-19-verified-bond-calculation-rules/verification.md) mapuje pięć kryteriów issue na dowody, w tym dwie kontrole PKO zgodne do grosza osobno dla kapitału i odsetek. Właściciel zaakceptował interpretację D6 i wymaganie właściwej wersji publikacji CPI z D8.
- **Risk:** Dowody reguł i przypadków nie potwierdzają działania przyszłego silnika. S-01 musi sprawdzić rzeczywistą implementację i konwersję dat, także w workerd; nowe emisje wymagają sprawdzenia warunków. Zakończenie i przeliczenie gotowości zależnych zadań następuje odrębnym procesem odbioru i archiwizacji.
- **Status:** done

### Granice fundamentów

Nie powstają osobne zadania na ponowne logowanie, całą bazę, całe API ani konfigurację wdrożeń. Minimalne uzupełnienia danych, obliczeń i zabezpieczeń należą do pierwszej funkcji, która ich używa. S-01 nadal integruje i sprawdza zapis, wycenę oraz odczyt w rzeczywistym przebiegu użytkownika.

## Slices

### S-01: Dodanie zakupu z odsetkami na dziś

- **Outcome:** Użytkownik dodaje zakup ROS, EDO lub ROD i po zalogowaniu widzi własną listę z odsetkami na dziś.
- **Change ID:** add-purchase-with-current-interest
- **PRD refs:** FR-001, FR-002, FR-003, US-01; Business Logic / Calculation rules; Access Control
- **Prerequisites:** F-01
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:** —. Reguły i zakres danych z pytań 1–2 zostały potwierdzone w odebranym i zarchiwizowanym F-01.
- **Risk:** Pierwszy widoczny wynik musi być wiarygodny; zapis zakupu pozostaje możliwy przy braku danych, lecz odsetki są wtedy jawnie niedostępne.
- **Status:** done

Zakres obejmuje obowiązkowe parametry z FR-002, nominał 100 PLN, obsługiwane zakupy od 2014-11-15 i trwałość danych po ponownym logowaniu. Istniejące logowanie oraz izolacja właściciela są użyte przez nową funkcję i ponownie sprawdzone dla jej przebiegu. Lista pokazuje wszystkie wymagane kolumny i przycisk "Dodaj nowe".

Pierwsza wycena integruje zweryfikowaną historię GUS z własnym obliczeniem dla ROS, EDO i ROD. Obowiązują reguły kapitalizacji, deflacji, końca emisji i początku dzisiejszego dnia w Europe/Warsaw. Dodanie przelicza wynik od razu. Odbiór obejmuje tolerancję PKO i dokładne zero wskazane w PRD. Nie odkładamy wszystkich rodzajów poza jednym do niejawnego późniejszego etapu.

Kontraktem wejściowym są [zasady F-01](../../docs/reference/bond-calculation-rules.md), [JSON v1](../../docs/reference/bond-calculation-cases.json) i [rejestr kontraktów](../../docs/reference/contract-surfaces.md#bond-calculation-reference-contract). Historia zaczyna się od CPI 2015-09 i zachowuje publikacje właściwe przy ustalaniu stóp, bez nadpisywania ustalonych okresów późniejszymi rewizjami CSV zgodnie z D8. Zestaw odniesienia ma sprawdzać rzeczywisty silnik i wybór daty, także w workerd.

Na tym etapie wystarcza zweryfikowane zasilenie historią i sprawdzenie daty wyniku przy odczycie; automatyczne odnawianie źródła oraz obsługa cyklicznych uruchomień należą do S-05. Wynik sprzed dzisiejszego dnia nie może być podpisany jako dzisiejszy. Podsumowanie portfela pozostaje w S-02.

Odbiór fazy 1 dnia 2026-11-20: katalog zawiera 389 emisji, a pakiet CPI 134 publikacje od 2015-09 do 2026-10 z zachowaniem właściwych wersji. Kontrole automatyczne i raport pokrycia zostały odebrane. Faza 2 została odebrana 2026-11-20: rzeczywisty silnik przeszedł 36 wycen i 12 przypadków daty F-01 w Node i lokalnym workerd oraz testy walidacji i providera CPI. Potwierdzono brak CPI, zaokrąglenie na sztukę i zatrzymanie naliczania po końcu. Faza 3 została odebrana 2026-11-20: migrację zastosowano lokalnie bez resetu danych, a API i RPC przeszły testy atomowego zapisu, współbieżnych ponowień, pełnej listy ponad 1000 rekordów oraz izolacji właściciela. Odebrano punkt 3.5, w tym ponowienie bez podwójnego zapisu i oddzielenie klucza uprzywilejowanego od aplikacji. Faza 4 została odebrana 2026-11-20. Sprawdzono w lokalnym Chrome zapis EDO, ROS i ROD, walidację, ponowienie po utracie odpowiedzi i widok mobilny. Brak CPI i zmianę daty Warszawy sprawdzono w symulacji przeglądarkowej. Fazę 5 odebrano 2026-11-20. Kontrole automatyczne preview przeszły, właściciel odebrał przebieg na dwóch urządzeniach i potwierdził zgodność kapitału oraz odsetek z PKO. Dowody: [raport CPI](../../docs/reference/inflation-coverage.md) i [Progress planu](../archive/2026-11-19-add-purchase-with-current-interest/plan.md#progress).

### S-02: Podsumowanie stanu portfela na dziś

- **Outcome:** Użytkownik widzi nad listą datę stanu, sumę kapitału i sumę odsetek na dziś, z jawną informacją o niepełnych wynikach.
- **Change ID:** current-portfolio-summary
- **PRD refs:** FR-007, US-01; Business Logic
- **Prerequisites:** S-01
- **Parallel with:** S-04
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Brak wyceny pojedynczego zakupu nie może zamienić się w pozornie pełną sumę ani zostać ukryty przez wartość zero.
- **Status:** done

Suma kapitału obejmuje wszystkie zarejestrowane zakupy bez odsetek, także zakończone. Odsetki pozostają brutto, po końcu emisji nie rosną i pozostają w sumie. Dodanie zakupu aktualizuje podsumowanie od razu. Brak danych oznacza niepełną sumę odsetek, zgodnie z PRD.

### S-03: Poprawienie zakupu z aktualnym wynikiem

- **Outcome:** Użytkownik otwiera własny zakup, poprawia dane i po zapisie widzi aktualne odsetki oraz podsumowanie.
- **Change ID:** edit-purchase-and-refresh-portfolio
- **PRD refs:** FR-005, FR-003, FR-007; Access Control; Business Logic
- **Prerequisites:** S-02
- **Parallel with:** S-04, S-05
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Po korekcie nie mogą pozostać odsetki ani suma policzone ze starych parametrów.
- **Status:** done

Edycja jest zawsze dostępna dla właściciela zakupu. Zapis od razu aktualizuje listę i podsumowanie lub jawnie pokazuje niedostępność obliczeń. Odbiór obejmuje odmowę zmiany cudzego zakupu. Historia zmian nie wchodzi w zakres.

### S-04: Filtrowanie listy według daty zakupu

- **Outcome:** Użytkownik zawęża własną listę zakupów według daty zakupu i wraca do pełnej listy.
- **Change ID:** filter-purchases-by-date
- **PRD refs:** FR-004, FR-003
- **Prerequisites:** S-01
- **Parallel with:** S-02, S-03, S-05
- **Blockers:** —
- **Unknowns:**
  - Jaką najprostszą formę wyboru dat przyjmie filtr? Do rozstrzygnięcia podczas planowania, bez rozszerzania funkcji poza datę zakupu. Owner: osoba implementująca. Block: no.
- **Risk:** Filtr dat zakupu nie może zostać pomylony z historyczną datą wyceny, która pozostaje poza zakresem.
- **Status:** done

Filtrowanie dotyczy listy zakupów. Podsumowanie nadal przedstawia cały portfel na dziś, zgodnie z FR-007. Funkcja może być realizowana równolegle do S-02 po ukończeniu S-01; wspólne miejsca interfejsu wymagają uzgodnienia przy łączeniu zmian.

### S-05: Automatycznie aktualny stan portfela

- **Outcome:** Użytkownik widzi stan na dziś po automatycznej aktualizacji inflacji i wycen, a przy awarii rozpoznaje nieaktualny lub niepełny wynik.
- **Change ID:** automatically-current-portfolio
- **PRD refs:** FR-003, FR-007, US-01; Non-Functional Requirements: aktualność inflacji; Business Logic
- **Prerequisites:** S-02
- **Parallel with:** S-03, S-04, S-07
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Nieudana lub częściowa aktualizacja nie może zostać pokazana jako kompletny stan na dziś.
- **Status:** done

Sprawdzanie zatwierdzonej serii GUS i przeliczanie odbywają się raz dziennie. Funkcja używa tej samej zweryfikowanej logiki co zapis i edycja. Obejmuje zachowanie ostatnich poprawnych danych, wykrycie braków, kontrolowany ponowny przebieg i ochronę przed nadpisaniem nowszej edycji. Po zmianie dnia wynik jest przeliczany albo jawnie niedostępny, również przed wykonaniem zadania automatycznego.

S-05 obejmuje ewidencję ukończenia oraz odbiór błędu i odzyskania działania na preview. Wykrywanie pominiętego przebiegu i potwierdzenie odbioru alertu należą do [S-08](#s-08-alert-o-braku-dziennej-aktualizacji-portfela). S-06 potwierdza później rzeczywiste zaplanowane wykonanie w produkcji. Jedno sprawdzanie dziennie samo nie dowodzi bezwarunkowego limitu aktualności; pytanie 3 blokuje końcowy odbiór.

### S-07: Automatycznie aktualny katalog emisji

- **Outcome:** Użytkownik może wybrać nową emisję ROS, EDO lub ROD i zapisać jej zakup po automatycznym uzupełnieniu katalogu.
- **Change ID:** automatically-current-bond-catalog
- **PRD refs:** FR-008
- **Prerequisites:** S-01
- **Parallel with:** S-05
- **Blockers:** —
- **Unknowns:**
  - Z którego źródła i jak często pobierać dane nowych emisji? Do ustalenia podczas planowania. Owner: użytkownik i osoba implementująca. Block: no.
- **Risk:** Niekompletne warunki emisji mogą skutkować błędną wyceną zakupu.
- **Status:** done

Przenieść istniejący katalog z JSON do bazy danych i korzystać z niego w formularzu oraz przy walidacji zakupu. Cyklicznie sprawdzać publikacje na nowy miesiąc. Dla każdej brakującej emisji zapisać jej nazwę, oprocentowanie pierwszego roku i zasady oprocentowania w kolejnych latach, w tym marżę dodawaną do inflacji.

Odbiór obejmuje zapis zakupów dotychczasowych emisji, wybór i zapis zakupu nowej emisji po automatycznym pobraniu jej warunków oraz ponowny odczyt tej samej publikacji bez duplikatów.

### S-08: Alert o braku dziennej aktualizacji portfela

- **Outcome:** Właściciel otrzymuje alert, gdy dzienna wycena nie została zapisana w uzgodnionym oknie, i widzi powrót do działania po udanym ponowieniu.
- **Change ID:** monitor-portfolio-job-completion
- **PRD refs:** Non-Functional Requirements: aktualność inflacji; plan wdrożenia
- **Prerequisites:** S-05
- **Parallel with:** S-07
- **Blockers:** —
- **Unknowns:**
  - Czy da się użyć darmowych mechanizmów Supabase, łącznie z dostarczeniem powiadomienia? Najpierw sprawdzić tę ścieżkę. Osobna usługa wymaga decyzji właściciela. Owner: użytkownik i osoba implementująca. Block: no.
- **Risk:** Monitor zależny od tego samego harmonogramu nie wykryje braku wywołania Workera.
- **Status:** ready

Odbiór na preview obejmuje celowo pominięty przebieg, otrzymany alert i potwierdzony powrót do działania po skutecznym zapisie. Monitor działa poza harmonogramem Workera i sprawdza ukończenie dla oczekiwanej daty warszawskiej. Powiadomienie i sygnał monitora nie zawierają danych portfela.

### S-06: Korzystanie z uruchomionego portfela na różnych urządzeniach

- **Outcome:** Użytkownik korzysta z uruchomionej aplikacji i własnego aktualnego portfela przez Google na różnych urządzeniach.
- **Change ID:** use-production-portfolio
- **PRD refs:** FR-001, US-01; Access Control; Non-Functional Requirements
- **Prerequisites:** S-03, S-04, S-05, S-07, S-08
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:**
  - Jak zostanie spełniony wymagany limit aktualności inflacji przy zatwierdzonym sprawdzaniu raz dziennie, także po awarii? Rozstrzygnięcie pytania 3 wymaga dowodów zgodności albo jawnej zmiany PRD przez właściciela. Owner: użytkownik i osoba implementująca. Block: yes.
- **Risk:** Sukces wdrożenia kodu nie potwierdza działania pełnego produktu w produkcji.
- **Status:** blocked

To końcowy odbiór funkcji z FR-001 i US-01 w docelowym środowisku. Obejmuje właściwy zakres dostępu Google, przygotowane dane i konfigurację, sprawdzenie prywatnego portfela na różnych urządzeniach oraz rzeczywiste ukończone automatyczne przeliczenie zgodne z widokiem aplikacji. Oddzielnie sprawdzamy dostęp anonimowy i drugiego użytkownika.

Wydanie na potrzeby S-06 korzysta z planowanego pipeline’u. Merge do `master` wdraża wersję na preview za Cloudflare Access, a po odbiorze właściciel ręcznie wdraża ten sam SHA na produkcję. W każdym środowisku migracje jego bazy Supabase poprzedzają wdrożenie Workerów. [Plan zmiany pipeline’u](../changes/preview-first-release-pipeline/plan.md)

Odbiór S-06 obejmuje również działanie cyklicznej aktualizacji katalogu emisji w środowisku docelowym.

Przed udostępnieniem należy rozstrzygnąć zapisany w planie wdrożenia warunek dotyczący zależności na podstawie aktualnego przeglądu, zamiast traktować dawny wynik skanowania jako dzisiejszy stan. Odbiór dokładności, aktualności, alarmowania i odzyskania działania odbywa się według istniejącego planu wdrożenia. Sam zapis roadmapy nie uruchamia produkcji.

## Backlog Handoff

| Roadmap ID | Change ID                           | Suggested issue title                                         | Ready for `/10x-plan` | Notes                                                                                                                            | GitHub issue                                             |
| ---------- | ----------------------------------- | ------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| F-01       | verified-bond-calculation-rules     | Potwierdzić reguły wyceny i przypadki odniesienia             | no                    | Zakończone i zarchiwizowane; wszystkie pięć kryteriów odebrane. Plan i raport w archiwum.                                        | [#1](https://github.com/wstejka/asset-ledger/issues/1)   |
| S-01       | add-purchase-with-current-interest  | Dodać zakup i zobaczyć prywatną listę z odsetkami na dziś     | no                    | Fazy 1–5 odebrane. [Raport weryfikacji](../archive/2026-11-19-add-purchase-with-current-interest/verification.md).               | [#2](https://github.com/wstejka/asset-ledger/issues/2)   |
| S-02       | current-portfolio-summary           | Pokazać kompletne lub jawnie niepełne podsumowanie portfela   | yes                   | S-01 zakończone. Można planować równolegle z S-04.                                                                               | [#3](https://github.com/wstejka/asset-ledger/issues/3)   |
| S-03       | edit-purchase-and-refresh-portfolio | Poprawić zakup i od razu zobaczyć aktualny portfel            | no                    | Po S-02; równolegle z S-04 i S-05.                                                                                               | [#4](https://github.com/wstejka/asset-ledger/issues/4)   |
| S-04       | filter-purchases-by-date            | Filtrować listę według daty zakupu                            | yes                   | S-01 zakończone. Można planować równolegle z S-02.                                                                               | [#5](https://github.com/wstejka/asset-ledger/issues/5)   |
| S-05       | automatically-current-portfolio     | Automatycznie aktualizować portfel i jawnie obsługiwać awarie | no                    | Zarchiwizowany po odbiorze preview. [Raport weryfikacji](../archive/2026-11-21-automatically-current-portfolio/verification.md). | [#6](https://github.com/wstejka/asset-ledger/issues/6)   |
| S-07       | automatically-current-bond-catalog  | Automatycznie uzupełniać katalog emisji ROS, EDO i ROD        | yes                   | Źródło i częstotliwość sprawdzania do ustalenia podczas planowania.                                                              | [#10](https://github.com/wstejka/asset-ledger/issues/10) |
| S-08       | monitor-portfolio-job-completion    | Otrzymać alert po pominiętym dziennym przebiegu               | yes                   | S-05 zakończony. Najpierw ocenić darmowe mechanizmy Supabase.                                                                    | [#11](https://github.com/wstejka/asset-ledger/issues/11) |
| S-06       | use-production-portfolio            | Uruchomić i odebrać prywatny portfel na różnych urządzeniach  | no                    | Po S-03, S-04, S-05, S-07, S-08 oraz rozstrzygnięciu pytania 3.                                                                  | [#7](https://github.com/wstejka/asset-ledger/issues/7)   |

## Open Roadmap Questions

1. Rozstrzygnięte w F-01: najwcześniejszy wymagany CPI to **2015-09**, ogłoszony 2015-10-15, dla pierwszej indeksacji EDO1124 kupionej 2014-11-15, rozpoczynającej się 2015-11-15. ROS i ROD występują od października 2016 i nie przesuwają dolnej granicy. Źródła i wyprowadzenie: [Inflation coverage](../../docs/reference/bond-calculation-rules.md#inflation-coverage). D8 wymaga zachowania publikacji właściwej przy ustalaniu okresu, także gdy bieżący CSV zawiera późniejszą korektę.

   Owner: osoba implementująca. Wynik przejmują S-01 i S-05. F-01 odebrane i zarchiwizowane; S-01 po odbiorze faz 1–5 czeka na archiwizację. Pytanie 3 o aktualność danych pozostaje otwarte.

2. Rozstrzygnięte w F-01 w zakresie reguł i odniesień: [rejestr](../../docs/reference/bond-calculation-rules.md) obejmuje 389 emisji w trzech grupach, [JSON v1](../../docs/reference/bond-calculation-cases.json) ma 36 wycen i 12 przypadków daty, a [raport](../archive/2026-11-19-verified-bond-calculation-rules/verification.md) wiąże pięć kryteriów z dowodami. Oficjalne tabele EDO/ROS/ROD potwierdzają granice i HALF_UP, a dwie prywatne kontrole PKO dały zgodność do grosza osobno dla kapitału i odsetek. Zachowano ograniczenie cache EDO1125, zaakceptowaną interpretację D6 i właściwe wersje publikacji CPI z D8.

   Owner: użytkownik i osoba implementująca. Wynik przejmują S-01, S-02, S-03 i S-05. F-01 odebrane i zarchiwizowane. Testy rzeczywistego silnika i konwersji UTC w Node i lokalnym workerd odebrano w fazie 2 S-01 dnia 2026-11-20. Pełny przebieg S-01 na preview i osobne porównanie kapitału oraz odsetek z PKO zostały odebrane w fazie 5. PKO nadal rozstrzyga odbiór, tolerancja wynosi najwyżej 0,1% osobno dla kapitału i odsetek, a odniesienie 0,00 PLN wymaga dokładnego zera. Prywatne dane zakupów i kwoty pozostają poza repozytorium.

3. Jak spełnić wymaganie uwzględnienia nowych danych inflacji najwyżej 24 godziny po publikacji przy zatwierdzonym sprawdzaniu raz dziennie, również gdy wystąpi awaria lub pominięte uruchomienie?

   Owner: użytkownik i osoba implementująca. Block: S-06. Źródło: napięcie między Non-Functional Requirements PRD a warunkiem odbioru aktualności w fazie 4 planu wdrożenia. Sam alert i ponowienie nie dowodzą tego limitu. Zachowujemy wymaganie PRD; ewentualną zmianę częstotliwości lub gwarancji trzeba jawnie zatwierdzić i zapisać w źródłowym dokumencie przed odbiorem.

4. Z którego źródła i jak często pobierać informacje o nowych emisjach? Do ustalenia podczas planowania S-07 zgodnie z FR-008.

## Parked

- **Historyczna data wyceny i wykres zmian.** Poza zakresem według PRD Non-Goals; pierwsza wersja pokazuje stan na dziś.
- **Import zakupów z arkusza.** Poza zakresem według PRD Non-Goals; wystarcza ręczne dodawanie.
- **Prognozy przyszłych wartości.** Poza zakresem według PRD Non-Goals; brak założeń przyszłej inflacji.
- **Widok aktualnej oferty dla użytkownika i rekomendacje zamian.** Poza zakresem według PRD Non-Goals.
- **Obligacje 4-letnie.** Poza zakresem według PRD Non-Goals; wymagają obsługi corocznych wypłat.
- **Wcześniejszy wykup i podatek.** PRD Non-Goals i Business Logic ograniczają zakres do utrzymania do terminu oraz wartości brutto.
- **Historia zmian zakupu.** Poza zakresem według PRD Non-Goals; wystarcza możliwość poprawienia danych.
- **Współdzielenie portfeli i dodatkowe role.** Poza zakresem według PRD Non-Goals; każdy obsługuje własny portfel.

Priorytet szybkiego uruchomienia nie usuwa żadnego wymagania koniecznego z PRD. Dodatkowy zakres wymaga najpierw aktualizacji źródłowego dokumentu.

## Milestone History

## Done

- **F-01: (foundation) Potwierdzono reguły i przypadki odniesienia potrzebne do pierwszej wyceny.** — Archived 2026-11-19 → `context/archive/2026-11-19-verified-bond-calculation-rules/`. Lesson: —.
- **S-01: Użytkownik dodaje zakup ROS, EDO lub ROD i po zalogowaniu widzi własną listę z odsetkami na dziś.** — Archived 2026-11-20 → `context/archive/2026-11-19-add-purchase-with-current-interest/`. Lesson: —.
- **S-02: Użytkownik widzi nad listą datę stanu, sumę kapitału i sumę odsetek na dziś, z jawną informacją o niepełnych wynikach.** — Archived 2026-11-20 → `context/archive/2026-11-20-current-portfolio-summary/`. Lesson: —.
- **S-03: Użytkownik otwiera własny zakup, poprawia dane i po zapisie widzi aktualne odsetki oraz podsumowanie.** — Archived 2026-11-20 → `context/archive/2026-11-20-edit-purchase-and-refresh-portfolio/`. Lesson: —.
- **S-04: Użytkownik zawęża własną listę zakupów według daty zakupu i wraca do pełnej listy.** — Archived 2026-11-20 → `context/archive/2026-11-20-filter-purchases-by-date/`. Lesson: —.
- **S-05: Użytkownik widzi stan na dziś po automatycznej aktualizacji inflacji i wycen, a przy awarii rozpoznaje nieaktualny lub niepełny wynik.** — Archived 2026-11-21 → `context/archive/2026-11-21-automatically-current-portfolio/`. Lesson: —.
- **S-07: Użytkownik może wybrać nową emisję ROS, EDO lub ROD i zapisać jej zakup po automatycznym uzupełnieniu katalogu.** — Archived 2026-11-22 → `context/archive/2026-11-21-automatically-current-bond-catalog/`. Lesson: —.
