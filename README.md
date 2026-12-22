# Wypożyczalnia Hufca

Wypożyczalnia sprzętu Karkonoskiego Hufca ZHP: spis rzeczy z naklejkami QR, wypożyczenia, zwroty, usterki, wnioski drużynowych i historia każdego ruchu.

Adres: https://piotrekkwiatek.github.io/wypozyczalnia/

Kody QR na naklejkach prowadzą pod ten adres (`…/wypozyczalnia/#KOD`), więc po wydrukowaniu prawdziwych naklejek adresu nie zmieniamy.

## Jak to działa

- Strona stoi na GitHub Pages, dane i logowanie są w Firebase (projekt `inwentarz-hufca`, baza w Warszawie, europe-central2).
- Logowanie mailem i hasłem. Dostęp i rolę nadaje admin w zakładce „Użytkownicy” (lista maili):
  - **admin** – wszystko, także lista użytkowników i kategorii,
  - **biuro hufca** – wydawanie, zwroty, plany, wnioski, usterki,
  - **drużynowy / instruktor** – kafelki kategorii z tym, co jest teraz dostępne (miejsce na drugim planie), i wnioski o sprzęt; przy wypożyczonym aucie wypełnia kartę drogową (biuro ją zatwierdza).
- Na telefonie stronę można dodać do ekranu (iPhone: Safari → Udostępnij → Do ekranu początkowego; Android: Chrome → ⋮ → Zainstaluj aplikację).

## Pliki

- `index.html` – aplikacja.
- `prod.js` – role, widok drużynowego, wnioski, użytkownicy, kategorie u drużynowych, instalacja na telefonie, oszczędne wczytywanie historii.
- `auto.js` – samochody: przejazdy i karty drogowe (dane w dokumencie samochodu, pole `trips`; widzi je tylko biuro i admin).
- `fb.js` – logowanie i połączenie z bazą Firebase; `config.js` – ustawienia projektu Firebase (nie są tajne).
- `firestore.rules` – reguły dostępu do bazy; plik jest dokładnie tym, co ma być w konsoli Firebase (Firestore Database → Rules). Role nadaje wyłącznie admin.

## Bezpieczeństwo i dane osobowe (13.12)

- Hasła mają co najmniej 15 znaków. Konta ze starszym, krótszym hasłem przy następnym wejściu ustawiają nowe. To samo minimum jest ustawione w konsoli Firebase (Authentication → Settings → Password policy, tryb „Notify”).
- Aplikacja nie zbiera numerów telefonów. Dane osobowe to tylko imię i nazwisko, e-mail i to, co jest potrzebne przy wypożyczeniach.
- Klauzula o danych osobowych (wzór ZHP: współadministratorzy ZHP i Chorągiew Dolnośląska, inspektor rodo@zhp.pl) jest przy logowaniu, rejestracji, wniosku, wydaniu i w menu konta. Treść jest w `fb.js` (stała `PRIV` i funkcja `privHTML`).
- W repozytorium nie ma danych osobowych: dane są tylko w Firebase.
- `sw.js`, `manifest.webmanifest`, `icons/` – aplikacja na telefonie i praca przy słabym zasięgu.
- `vendor/` – biblioteki (Firebase, kody QR, PDF, Excel), trzymane tutaj, żeby działały bez zewnętrznych serwerów.

Wersja testowa (każdy ma własną kopię danych w przeglądarce) jest osobno: https://piotrekkwiatek.github.io/inwentarz/

## Wersja testowa

Adres z `?test` (np. `…/wypozyczalnia/?test`) to wersja do prób: te same konta i role, ale osobne dane
w kolekcjach `test_*` (test_items, test_loans…). U góry jest pomarańczowy pasek „WERSJA TESTOWA”.
Prawdziwa wersja (bez `?test`) nigdy nie czyta ani nie zapisuje danych testowych.
Reguły dla `test_*` są w `firestore.rules` (blok „WERSJA TESTOWA”).

