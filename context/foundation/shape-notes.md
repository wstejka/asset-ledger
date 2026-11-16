---
project: AssetLedger
context_type: greenfield
created: 2026-11-14
updated: 2026-11-15
product_type: web-app
target_scale:
  users: small
timeline_budget:
  mvp_weeks: 5
  hard_deadline: 2026-12-20
  after_hours_only: false
checkpoint:
  current_phase: 8
  phases_completed: [1, 2, 3, 4, 5, 6, 7]
  gray_areas_resolved:
    - topic: Context type
      decision: Użytkownik potwierdził budowę od zera, w trybie greenfield.
    - topic: Główna potrzeba
      decision: Wartość portfela i odsetki na dowolny dzień oraz wykres zmian w czasie, bez ograniczenia do miesięcznych snapshotów.
    - topic: Zakres dat w pierwszej wersji
      decision: Przyszłe prognozy poza pierwszą wersją. Wybór historycznego dnia usunięty z MVP wraz z FR-006; w MVP stan i odsetki są zawsze liczone na dziś.
    - topic: Dostęp do aplikacji
      decision: Logowanie przez Google. Jeden rodzaj użytkownika, wyłącznie własny portfel dostępny na różnych urządzeniach, bez współdzielenia. Model potwierdzony przez użytkownika.
    - topic: Zakres MVP
      decision: Ręczne dodawanie zakupów, lista od razu po logowaniu, filtr daty zakupu, edycja zakupu, podsumowanie nad listą z datą stanu portfela, sumą aktywów i sumą odsetek. Bez FR-006, wykresu i importu. W MVP stan i odsetki są zawsze liczone na dziś.
    - topic: Obsługiwane obligacje
      decision: W pierwszej wersji tylko wskazane przez użytkownika obligacje indeksowane inflacją o okresach 6, 10 i 12 lat.
    - topic: Dokładność
      decision: PKO jest rozstrzygającym źródłem odbioru, tolerancja 0,1% osobno dla odsetek i kapitału tych samych zakupów na ten sam dzień. Arkusz może służyć pomocniczo.
    - topic: Bezpieczeństwo
      decision: Inny użytkownik i osoba niezalogowana nie mogą odczytać ani zmienić danych portfela.
    - topic: Budżet czasu
      decision: Pięć tygodni. Użytkownik świadomie zaakceptował związany z tym wysiłek.
    - topic: Dzień wyceny w MVP
      decision: Podsumowanie i odsetki na liście są zawsze liczone na dziś. Użytkownik potwierdził brak wyboru daty w MVP.
    - topic: Zawężenie rodzajów obligacji
      decision: Użytkownik wyłączył obligacje 4-letnie z MVP, aby nie obejmować corocznych wypłat. Pozostają 6-, 10- i 12-letnie.
    - topic: Wynik po edycji
      decision: Po dodaniu i po zapisaniu edycji zakupu odsetki i podsumowanie muszą być od razu aktualne.
    - topic: Kwoty w podsumowaniu
      decision: Suma aktywów to wartość zakupionych obligacji bez odsetek. Suma odsetek to wypracowane odsetki wszystkich zakupionych emisji. Wszystkie kwoty brutto. Po zakończeniu emisji odsetki nie rosną i nie są obniżane o podatek.
    - topic: Kapitał zakończonych emisji
      decision: Suma aktywów obejmuje wszystkie zarejestrowane zakupy, także zakończone.
    - topic: Główna reguła
      decision: Użytkownik potwierdził jednozdaniową regułę w sekcji Business Logic.
    - topic: Oprocentowanie kolejnych okresów
      decision: Aktualne ustalenie zastępuje wcześniejszą automatyzację parametrów emisji. Użytkownik ręcznie podaje oprocentowanie pierwszego roku i marżę na kolejne lata, a aplikacja korzysta z cyklicznie pobieranej miesięcznej historii inflacji z linku użytkownika.
    - topic: Brak danych do obliczeń
      decision: Zakup można zapisać. Odsetki są oznaczone jako niedostępne, a ich suma jako niepełna.
    - topic: Sposób obliczania
      decision: Własna funkcja wyliczająca odsetki. Parametry oprocentowania wpisuje użytkownik, miesięczna historia inflacji jest pobierana cyklicznie ze wskazanego przez niego linku, którego jeszcze nie podał.
    - topic: Algorytm odsetkowy
      decision: Zgodność z właściwymi listami emisyjnymi ROS, EDO i ROD; szczegóły do weryfikacji przed implementacją.
    - topic: Aktualizacja inflacji
      decision: Sprawdzanie GUS raz dziennie, z akceptowanym opóźnieniem do 24 godzin po publikacji.
    - topic: Pozostałe wymagania jakości
      decision: Użytkownik nie wskazał dodatkowych wymagań poza dokładnością i izolacją danych.
    - topic: Skala pierwszej wersji
      decision: Tylko pomysłodawca lub kilka osób. Przy stu razy większej skali reguły obliczeń i prywatnych portfeli bez zmian; większa skala później.
    - topic: Twardy termin
      decision: Pięć tygodni, twardy termin 2026-12-20. Praca częściowo zawodowa, częściowo po godzinach.
    - topic: Nazwa projektu
      decision: AssetLedger.
    - topic: Szczegółowe reguły obliczeń
      decision: Użytkownik zatwierdził sześć zasad w sekcji Calculation rules, w tym wycenę na początek dnia Europe/Warsaw. Sprawdzenie zgodności dla obsługiwanych emisji i przypadków granicznych pozostaje wymagane przed implementacją.
    - topic: Historia zakupów
      decision: MVP obejmuje zakupy od 2014-11-15 włącznie. Stała data początkowa, zakres rośnie z czasem; zapisane zakupy nie wypadają z obsługi.
    - topic: Granica historii zakupów
      decision: Od 2014-11-15 włącznie, stały początek i rosnący zakres.
    - topic: Odbiór dokładności
      decision: PKO rozstrzygające, tolerancja 0,1% osobno dla odsetek i kapitału tych samych zakupów na ten sam dzień. Arkusz pomocniczy.
    - topic: Zerowa wartość odniesienia
      decision: Gdy PKO pokazuje 0,00 zł odsetek, aplikacja musi pokazać dokładnie 0,00 zł. Dla niezerowych kwot błąd względny najwyżej 0,1%.
  frs_drafted: 6
  quality_check_status: accepted
---

## Seed idea

> Chcę zbudować aplikację webową do rejestrowania zakupów polskich obligacji skarbowych, obliczania odsetek na dany dzień i prezentowania wartości portfela w czasie. Docelowo ma sprawdzać aktualną ofertę i proponować zamiany. Do ustalenia pozostają zakres pierwszej wersji, obsługiwane obligacje, źródła danych i zasady obliczeń.

## Vision & Problem Statement

Właściciel portfela polskich obligacji skarbowych rejestruje zakupy w dedykowanym arkuszu Excel. Apps Script uruchamiany na początku każdego miesiąca oblicza odsetki i zapisuje snapshot wartości portfela. Przy sprawdzaniu wartości i odsetek na wybrany dzień oraz porównywaniu zmian w czasie brakuje mu informacji poza miesięcznymi snapshotami.

Docelowa wizja obejmuje sprawdzanie wartości i odsetek na dowolny dzień oraz wykres zmian. Uzgodnione MVP ogranicza się do stanu na dziś: listy zakupów, ich odsetek i podsumowania portfela. Historia wycen, wykres i prognozy są poza pierwszą wersją.

## User & Persona

Pierwszym odbiorcą jest sam pomysłodawca, właściciel portfela polskich obligacji skarbowych. Sięga po aplikację, aby sprawdzić wartość portfela i odsetki na wybrany dzień lub porównać wartości w czasie. Obecnie korzysta z arkusza i comiesięcznych automatycznych snapshotów.

## Success Criteria

### Primary

- Po zalogowaniu przez Google użytkownik od razu widzi pełną listę swoich zarejestrowanych zakupów. Może filtrować ją według daty zakupu, użyć przycisku "Dodaj nowe", wejść w konkretny zakup i zmodyfikować jego dane.
- Użytkownik ręcznie podaje emisję, liczbę obligacji, oprocentowanie pierwszego roku i marżę dodawaną do inflacji w kolejnych latach. Wartość jednej obligacji wynosi według ustalenia użytkownika 100 PLN. Data zakupu pozostaje obowiązkowa. Pierwsza wersja obsługuje wskazane obligacje indeksowane inflacją o okresach 6, 10 i 12 lat. Lista pokazuje numer emisji, datę zakupu, kwotę zakupu i odsetki na dany dzień. Nad listą znajduje się podsumowanie stanu portfela na dzień, z sumą wszystkich aktywów i sumą wszystkich zgromadzonych odsetek. FR-006 dotyczące wyboru dnia zostało usunięte z MVP. Podsumowanie i odsetki na liście są w MVP zawsze liczone na dziś.

### Secondary

- Nie ustalono dodatkowego efektu. Użytkownik potwierdził skupienie MVP na podstawowym przebiegu, dokładności i bezpieczeństwie.

### Guardrails

- Rozstrzygającym odniesieniem odbioru są wartości z PKO. Błąd wynosi najwyżej 0,1%, osobno dla kwoty odsetek i kapitału tych samych zakupów na ten sam dzień. Obecny arkusz może służyć pomocniczo. Dla niezerowej wartości odniesienia błąd względny to różnica bezwzględna podzielona przez kwotę PKO, pomnożona przez 100%. Gdy PKO pokazuje 0,00 zł, aplikacja musi również pokazać dokładnie 0,00 zł.
- Inny użytkownik i osoba niezalogowana nie mogą odczytać ani zmienić danych portfela właściciela.

## User Stories

### US-01: Lista wcześniej zarejestrowanych zakupów

- **Given** użytkownik ma wcześniej wprowadzony zakup obligacji
- **When** użytkownik loguje się do aplikacji
- **Then** widzi zakup na liście z numerem emisji, datą zakupu, kwotą zakupu i odsetkami policzonymi na dziś

## Functional Requirements

Runda kontrargumentów zakończona dla wszystkich sześciu wymagań. FR-006 usunięte z MVP na polecenie użytkownika, pozostałe identyfikatory zachowane. FR-007 rozszerzone o podsumowanie nad listą. Użytkownik potwierdził, że podsumowanie i odsetki na liście są zawsze liczone na dziś.

- FR-001: Użytkownik może zalogować się przez Google i korzystać wyłącznie z własnego portfela na różnych urządzeniach. Priority: must-have
  > Socrates: Rozważono koszt logowania i dostępu z różnych urządzeń. Logowanie obowiązkowe; aplikacja przeglądarkowa dostępna publicznie, z prywatnymi danymi po zalogowaniu. Użytkownik zapytał o zasadność kontrargumentu i warunkowo dopuścił limit jednej aktywnej sesji, jeśli upraszczałby wymagania. Limit nie jest zatwierdzonym wymaganiem.
- FR-002: Użytkownik może ręcznie dodać zakup obligacji indeksowanych inflacją o okresie 6, 10 lub 12 lat, podając datę zakupu, emisję, liczbę obligacji, oprocentowanie pierwszego roku i marżę dodawaną do inflacji w kolejnych latach. Priority: must-have
  > Socrates: Rozważono ograniczenie liczby rodzajów obligacji ze względu na koszt obliczeń i weryfikacji. Użytkownik pozostawił wymaganie bez zmian.
- FR-003: Użytkownik może od razu po zalogowaniu zobaczyć pełną listę zakupów z numerem emisji, datą zakupu, kwotą zakupu i odsetkami na dziś oraz przycisk "Dodaj nowe". Priority: must-have
  > Socrates: Rozważono czytelność pełnej listy. Użytkownik dopuścił zbiorcze przeliczanie odsetek raz dziennie dla wszystkich emisji i wyświetlanie zapisanych wyników na dziś. Przy dodaniu i zapisaniu nowej emisji odsetki mają być obliczone od razu i zapisane. Lista pozostaje. Użytkownik następnie potwierdził natychmiastowe przeliczenie odsetek i podsumowania także po edycji.
- FR-004: Użytkownik może filtrować listę według daty zakupu obligacji. Priority: must-have
  > Socrates: Rozważono małą korzyść filtra przy niewielkiej liczbie zakupów. Użytkownik pozostawił wymaganie bez zmian.
- FR-005: Użytkownik może wejść w szczegóły konkretnego zakupu i zmodyfikować jego dane, a po zapisie zobaczyć aktualne odsetki i podsumowanie. Priority: must-have
  > Socrates: Rozważono utrudnione wyjaśnianie zmian wyliczeń po edycji danych. Edycja musi być zawsze możliwa, ponieważ użytkownik może popełnić błąd. Historia zmian nie jest potrzebna.
- FR-007: Użytkownik może zobaczyć nad listą zakupów sekcję podsumowania stanu portfela na dziś, zawierającą datę tego stanu, sumę wszystkich aktywów oraz sumę wszystkich odsetek zgromadzonych na dziś. Priority: must-have
  > Socrates: Rozważono niejasne znaczenie aktywów i odsetek. Podsumowanie pozostaje; użytkownik potwierdził doprecyzowanie definicji w fazie zasad obliczeń.

## Non-Functional Requirements

- Dopuszczalny błąd wynosi najwyżej 0,1% względem PKO, osobno dla odsetek i kapitału tych samych zakupów na ten sam dzień. PKO jest rozstrzygającym odniesieniem, arkusz może służyć pomocniczo. Dla niezerowej wartości odniesienia błąd względny to różnica bezwzględna podzielona przez kwotę PKO, pomnożona przez 100%. Gdy PKO pokazuje 0,00 zł, aplikacja musi również pokazać dokładnie 0,00 zł.
- Inny użytkownik ani osoba niezalogowana nie mogą odczytać ani zmienić danych portfela właściciela.
- Nowe opublikowane dane inflacji mają być uwzględniane z opóźnieniem nie większym niż 24 godziny. Użytkownik wybrał sprawdzanie źródła raz dziennie.

Użytkownik nie wskazał dodatkowych wymagań jakości na tym etapie.

## Business Logic

Na podstawie zarejestrowanych zakupów obligacji 6-, 10- i 12-letnich aplikacja pokazuje na dziś osobno wartość zakupionych obligacji bez odsetek oraz sumę wypracowanych odsetek brutto, zatrzymując ich naliczanie z końcem danej emisji.

Suma aktywów obejmuje wartość wszystkich zarejestrowanych zakupów bez odsetek, także zakończonych. Suma odsetek obejmuje wypracowane odsetki wszystkich zakupionych emisji. Wszystkie kwoty są brutto; po zakończeniu emisji jej odsetki pozostają w sumie w końcowej kwocie, bez dalszego wzrostu i bez pomniejszenia o podatek.

Użytkownik wpisuje datę zakupu, nazwę emisji, liczbę obligacji, oprocentowanie pierwszego roku i marżę dodawaną do inflacji w kolejnych latach. Jedna obligacja ma wartość 100 PLN zgodnie z ustaleniem użytkownika. Dane inflacji mają obejmować każdy miesiąc z kilkunastu ostatnich lat i być cyklicznie pobierane ze wskazanego przez użytkownika linku. Źródłem wskazanym przez użytkownika jest tabela GUS "Miesięczne wskaźniki cen towarów i usług konsumpcyjnych od 1982 roku", sekcja "Analogiczny miesiąc poprzedniego roku = 100". Obsługiwane zakupy zaczynają się 2014-11-15; zakres rośnie z czasem. Algorytm ma odwzorowywać zasady właściwych listów emisyjnych ROS, EDO i ROD, w tym wybór miesiąca inflacji, kapitalizację, deflację, liczenie dni i zaokrąglenia. Zatwierdzone szczegóły są zapisane poniżej; zgodność dla obsługiwanych emisji i przypadki graniczne wymagają weryfikacji przed implementacją. MVP zakłada utrzymanie obligacji do planowanego wykupu. Gdy brakuje danych do wyliczenia, zakup można zapisać, jego odsetki są niedostępne, a suma odsetek jest oznaczona jako niepełna.

Podsumowanie i odsetki na liście są zawsze na początek dzisiejszego dnia w strefie Europe/Warsaw. Zakup z dzisiaj ma zero odsetek. Zatwierdzone reguły szczegółowe są zapisane w sekcji Calculation rules. Użytkownik dopuszcza aktualizację raz dziennie. Dodanie lub zapis edycji zakupu musi od razu dawać aktualne odsetki i podsumowanie.

### Calculation rules, confirmed 2026-11-15

Badanie oficjalnych źródeł dotyczyło przykładowych emisji ROS0628, EDO0632 i ROD0634. Nie oznacza sprawdzenia wszystkich emisji historycznych.

1. Pierwszy rok: oprocentowanie wpisane przez użytkownika. Następne lata: marża wpisana przez użytkownika plus nieujemna inflacja roczna wskazana przez właściwy list emisyjny. Stawka obowiązuje cały roczny okres.
2. Inflacja: wskaźnik roczny ogłoszony przez GUS w miesiącu poprzedzającym początek okresu. Należy odróżnić miesiąc publikacji od miesiąca danych. Zwykle dane dotyczą dwóch miesięcy przed początkiem okresu; ta relacja wymaga potwierdzenia dla obsługiwanych emisji. Nie należy brać automatycznie danych za poprzedni miesiąc. Indeks GUS przeliczamy na inflację jako indeks minus 100 punktów.
3. Kapitalizacja roczna. Pełne okresy mnożą kapitał przez kolejne czynniki 1 + stopa. Nie przyjmujemy codziennej kapitalizacji.
4. Zatwierdzona wycena brutto w trakcie okresu: nominał jednej obligacji razy iloczyn czynników pełnych lat razy (1 + stopa bieżącego okresu razy liczba upłyniętych dni / faktyczna liczba dni okresu). To adaptacja części odsetkowej wzoru z załącznika o wcześniejszym wykupie, bez potrącenia opłaty, a nie wyliczanie kwoty wcześniejszego wykupu. Sprawdzenie zgodności z oficjalnymi tabelami i PKO pozostaje wymagane.
5. Dni: rzeczywiste dni między datami, z włączeniem początku okresu i wyłączeniem daty wyceny. Mianownik to długość danego rocznego okresu, zwykle 365 lub 366, a nie stałe 365. Zatwierdzone znaczenie "na dziś": stan na początek dzisiejszego dnia w Europe/Warsaw. Zakup z dzisiaj ma wtedy zero odsetek. Daty graniczne, w tym 29 lutego, wymagają sprawdzenia w obsługiwanych emisjach.
6. Zaokrąglenia: listy podają wynik dla jednej obligacji z dokładnością do dwóch miejsc. Zatwierdzono zachowanie dokładności pośredniej: zaokrąglić końcową wartość jednej obligacji do groszy i dopiero pomnożyć przez liczbę obligacji. Kierunek rozstrzygnięcia dokładnie połowy grosza i zgodność dziennego wyniku trzeba potwierdzić tabelą odsetkową lub PKO; nie uznano tego za rozstrzygnięte przez listy.

Po planowanym końcu naliczanie zatrzymuje się na wartości końcowej brutto, zgodnie z wcześniej potwierdzoną regułą użytkownika. Wcześniejszy wykup i podatek nie wchodzą do MVP.

Źródła oficjalne:
- [ROS0628, załączniki](https://www.obligacjeskarbowe.pl/listy-emisyjne/?id=ROS0628).
- [EDO0632, list 68/2022](https://www.obligacjeskarbowe.pl/media_files/389becff-04e0-4ba9-bd20-094f2c6a946a.pdf), zasady kapitalizacji i stałości stopy; załączniki 1–3.
- [ROD0634, list 70/2022](https://www.obligacjeskarbowe.pl/media_files/534f45c8-4812-43ed-bfeb-55ba29966be6.pdf), reguły naliczania i zaokrąglenie wartości jednej obligacji; załączniki 1–3.
- [GUS, kalendarium sierpnia 2022](https://stat.gov.pl/kalendarium/08-2022.html?contrast=default), przykład publikacji danych za lipiec w sierpniu.

Status: użytkownik zatwierdził wszystkie sześć zasad, w tym stan na początek dnia w Europe/Warsaw. Weryfikacja zgodności dla obsługiwanych emisji oraz wskazane przypadki graniczne pozostają zadaniami przed implementacją, a nie dowolnością w wyborze reguł.

## Access Control

Logowanie przez konto Google. Jeden rodzaj użytkownika. Każdy użytkownik widzi i obsługuje wyłącznie własny portfel, dostępny na różnych urządzeniach. Brak współdzielenia portfela w pierwszej wersji. Aplikacja jest dostępna publicznie w przeglądarce; logowanie jest obowiązkowe przed dostępem do danych portfela.

## Forward: technical-roadmap

Użytkownik dopuszcza zbiorcze obliczanie i zapisywanie odsetek raz dziennie dla wszystkich emisji oraz prezentowanie zapisanych wyników. Przy dodaniu i zapisaniu nowej emisji odsetki mają być obliczone od razu i zapisane. Po zapisaniu edycji zakupu odsetki i podsumowanie muszą być od razu aktualne. Użytkownik chce własnej funkcji liczącej odsetki zamiast odpytywania API o gotowe wyniki. Parametry oprocentowania wpisuje użytkownik. Historia miesięcznej inflacji z kilkunastu ostatnich lat ma być przechowywana w bazie i aktualizowana cyklicznie z linku użytkownika. Użytkownik podał link do tabeli GUS; sprawdzenie nowych danych raz dziennie, z akceptowanym opóźnieniem do 24 godzin po publikacji. Dokładny sposób realizacji pozostaje do ustalenia po wyborze technologii.

## Non-Goals

- Wybór historycznej daty wyceny i wykres zmian. MVP pokazuje stan na dziś.
- Import zakupów z arkusza. W MVP wystarcza ręczne dodawanie.
- Prognozy przyszłych wartości. MVP nie przyjmuje założeń przyszłej inflacji.
- Sprawdzanie aktualnej oferty i rekomendacje zamian. To docelowe rozszerzenia poza pierwszą wersją.
- Obligacje 4-letnie. Użytkownik wyłączył je ze względu na potrzebę uwzględniania corocznych wypłat.
- Wcześniejszy wykup. MVP zakłada utrzymanie obligacji do planowanego terminu.
- Historia zmian danych zakupu. Wystarcza edycja umożliwiająca poprawienie błędów.
- Współdzielenie portfeli i dodatkowe role. Użytkownik obsługuje wyłącznie własny portfel.

## Timeline acknowledgment

Twardy termin: 2026-12-20. Praca częściowo w ramach pracy zawodowej, częściowo po godzinach.

Acknowledged on 2026-11-14: 5-week MVP requires sustained dedication; user accepted.

## Open Questions

1. Dokładny początek danych inflacji ma pokrywać okresy wymagane do obliczeń zakupów z ostatnich 12 lat, zgodnie z zatwierdzoną regułą wyboru wskaźnika. Stała granica zakupów to 2014-11-15. Konkretny najwcześniejszy potrzebny odczyt należy wyznaczyć zgodnie z regułami okresów przed implementacją. Właściciel: osoba implementująca. Źródło GUS i sekcja ustalone; sprawdzanie raz dziennie z opóźnieniem do 24 godzin po publikacji.
2. Weryfikacja przed implementacją: potwierdzić zatwierdzone zasady dla obsługiwanych emisji, w tym daty graniczne takie jak 29 lutego, dokładnie pół grosza oraz zgodność dziennej wyceny z oficjalnymi tabelami lub PKO. Podstawowe reguły są zatwierdzone w sekcji Calculation rules. Właściciel: osoba implementująca; przed wdrożeniem obliczeń.

## Source: inflation

Źródło wskazane przez użytkownika: [GUS, miesięczne wskaźniki cen towarów i usług konsumpcyjnych od 1982 roku](https://stat.gov.pl/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-pot-inflacja-/miesieczne-wskazniki-cen-towarow-i-uslug-konsumpcyjnych-od-1982-roku/).

Sekcja: "Analogiczny miesiąc poprzedniego roku = 100". Nie stosujemy zamiennie wskaźnika miesiąc do miesiąca. Bezpośrednie otwarcie strony przez narzędzie przeglądania zakończyło się timeoutem, ale oficjalny wynik wyszukiwania GUS potwierdził sekcję w publikacji. Wskaźnik z bazą 100 wymaga przeliczenia na zmianę procentową, np. indeks 105 oznacza wzrost 5%, nie 105%. Szczegółowe reguły obliczeń zostały zatwierdzone w sekcji Business Logic.

## Quality cross-check

Zakończono 2026-11-15. Użytkownik zatwierdził zakończenie shaping.

- Access Control: present.
- Business Logic: present, jednozdaniowa reguła i zatwierdzone zasady obliczeń.
- Project artifacts: present, pełny checkpoint.
- Timeline-cost acknowledgment: present, pięć tygodni świadomie zaakceptowane; termin 2026-12-20.
- Non-Goals: present.
- Preserved behavior: n/a, greenfield.

Brak brakujących lub słabych elementów kontrolowanych przez tę bramkę. Status: accepted. Dwie czynności weryfikacyjne przed implementacją pozostają w Open Questions. Nie są potwierdzeniem, że wszystkie emisje i przypadki graniczne zostały już sprawdzone.
