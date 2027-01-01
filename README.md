# 2048

**Play it in your browser: https://dormeneur-2048.vercel.app**

![2048 in play](docs/screenshot.png)

Slide the tiles and match the numbers. The tray tips as you move, merges knock their neighbours around, and the felt changes colour as your highest tile grows.

## Controls

| | Keyboard | Touch or mouse |
|---|---|---|
| Move | Arrow keys or WASD | Swipe anywhere |
| Undo | Z | Undo button |
| New game | N | New game button |
| Sound | M | Sound button |

Your game and best score are saved in your browser. New game can be undone too.

## Run it locally

The web game is plain HTML, CSS and JavaScript in `web/`, with no build step.

```sh
python3 -m http.server 8000 -d web   # then open http://localhost:8000
npm test                             # rules tests, needs Node 18+
```

- `game.js`: the rules, with no DOM
- `view.js`: tiles, springs and particles
- `audio.js`: synthesised sound effects
- `main.js`: input, saving and messages

Pushes to `main` deploy to Vercel.

## Java version

The original Swing version is in `src/main`.

```sh
javac -d out src/main/*.java
java -cp out main.Game
```

## Fonts

Alfa Slab One and Zilla Slab, both under the SIL Open Font License (see `web/fonts`).
