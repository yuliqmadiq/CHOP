# CHOP

A Tiến Lên (Thirteen) card game for your phone.

**Play:** https://yuliqmadiq.github.io/CHOP/

- Single player against Easy, Medium, Hard or Extra Hard computer players, with 2–4 players at the table
- Tournament cups, a money system with stakes up to $1,000,000, and saves on your device
- Other Games: Roulette, Blackjack, Lucky Slots, Higher or Lower and Baccarat, each unlocked by your bankroll
- Works as a phone app: open the link, then use Share → Add to Home Screen (iPhone) or Install app (Android) for a full-screen icon that also opens offline
- Pass-and-play on one phone, or **online**: one phone hosts and gets a 4-digit code, and friends join from their own phones with no account needed
- Game modes: Classic, Sudden Death, Chop Frenzy, Quick Deal, Pure Play, No Mercy, Card Count and Open Hands, plus an optional shot clock
- A look-ahead Hint button and seven table styles

Online play links phones through a free public MQTT broker over secure WebSockets. Each player's hand is end-to-end encrypted to their own phone.

`index.html` is the built game. `src/TienLen.jsx` is its React source.
