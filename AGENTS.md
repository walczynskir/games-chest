# Games Chest

## Ikony gier · standard 3

- Rysuj na kwadracie SVG 96 × 96 z pełnym, nieprzezroczystym tłem do krawędzi. Znak ma być czytelny w 32 px także w skali szarości. Nie zmieniaj go z motywem gry. Zachowuj charakterystyczny element rozgrywki, kontrast i delikatną głębię.
- W pasjansach pokaż po lewej granatowo-złoty wzorzysty rewers spod odkrytej karty. Na awersie umieść rangę, kolor i motyw konkretnego pasjansa. W grach karcianych z przeciwnikiem pokazuj wyłącznie awersy w wachlarzu z czytelnymi indeksami. W grach planszowych i logicznych pokaż fragment planszy lub piony, w kościanych rozpoznawalny układ kości.
- Używaj tego samego PNG 192 × 192 w nagłówku (zwykle 40 px), katalogu (64 px) i „Innych grach” (32–64 px). Promień 19% nadaj w CSS, bez dodatkowego marginesu. Synchronizuj wersjonowane ikony i `games.json` z modułem `catalog` w Games Chest UI oraz sprawdzaj kopię offline. Podgląd Texas Hold’em pozostaje poza katalogiem.
- Przygotuj favicon SVG i PNG 16/32 px, dla iOS pełny PNG 180 × 180 jako `apple-touch-icon`. We wszystkich manifestach językowych i instalacyjnych podaj PNG 192 i 512 px z `purpose: any` oraz oddzielny PNG 512 px z `purpose: maskable`. W tym ostatnim zachowaj kluczowe szczegóły w środkowym kole o średnicy 80% boku. Nie zaokrąglaj plików instalacyjnych. Przy zmianie rysunku zmień adresy ikon, zachowaj adresy i tożsamość manifestów. Sprawdź maski i odczyt po aktualizacji bez sieci.

## Wydania

Stosuj [wspólne zasady wersjonowania Games Chest](docs/RELEASES.md) i skrypt `scripts/release-version.mjs` przed każdą publikacją.

- Nie używaj przeglądarkowych `alert()`, `confirm()` ani `prompt()`. Potwierdzenia i pytania pokazuj w dostępnych, tłumaczonych oknach aplikacji, a krótkie komunikaty o wyniku umieszczaj przy akcji, której dotyczą. Okna obsługuj klawiaturą, w tym klawiszem Escape, i po zamknięciu przywracaj fokus do elementu, który je otworzył.

- W katalogu i krótkim nagłówku używaj nazwy „Gomoku” we wszystkich językach. Pełna nazwa w tytule karty i pomocy gry łączy „Gomoku” z lokalnym doprecyzowaniem, np. „Gomoku — Pięć w rzędzie” i „Gomoku — Five in a Row”.
