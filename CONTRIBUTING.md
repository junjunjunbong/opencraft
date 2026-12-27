# Contributing

Bug reports, captures that come out wrong, and pull requests are welcome. What you contribute is released under the project's [MIT license](LICENSE).

## Reporting a picture that came out wrong

Attach the original capture, a picture of the result, the AI you used, and the real size of the building in blocks if you know it. Leave out anything private: captures can show player names, coordinates and server addresses.

## Changing the code

```bash
npm install
npm test
```

- There is no build step. The app and the server are plain JavaScript modules.
- Add a test for what you fix. Tests must not need an account, a key or the game.
- Changes to picture reading should help on more than one building. Show the numbers before and after.
- Do not add game textures, sounds or other files from Minecraft.
- English is the project's language: code, tools, issues and commit messages.
- Text on screen is written in English with Korean beside it: `t('Close', '닫기')`. If you do not know Korean, leave the English text in both places and say so.

## Scoring a model

`scripts/eval-picture.mjs` shows a model a building with a known answer and scores the result. It spends the usage of the AI you choose.

```bash
node scripts/eval-picture.mjs farmhouse grok-build out/farmhouse
```

## Refreshing game data

`data/blocks.json` comes from `scripts/catalog.mjs` and `data/items.json` from `scripts/items.mjs`. The top of each script says what it needs.
