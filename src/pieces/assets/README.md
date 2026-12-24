# src/pieces/assets

The inventory: every asset of the game, where it is made, and what it can do. The game never downloads it. It is here so that a new ability or a new look can be carried through everything, with nothing left out.

Runs in Node, and imports what the rest of `pieces` may.

## See it

- `npm run inventory` writes the sheet of pictures to `out/inventory/index.html`.
- `npm run inventory -- --stills all` takes the pictures first, in about 20 minutes. `--stills momentum-gate` takes only those with this in their name.
- `npm run inventory -- --ask broken` prints what every thing answers.

## When you add something

`npm run test` says what is missing, by name:

- **A file** in `render`, `audio`, `ui` or `content` belongs to an asset. Add it to the `files` of the asset that it draws, write a new entry, or name it in `PLUMBING` (`shared.ts`) with its reason if nobody sees or hears it. Shaders come along with the file that imports them.
- **A body, system of bodies, map, mode or world** of a list that the game reads has an entry. Those of `CATALOGUE`, `voyage.SYSTEMS` and `MAPS` get theirs from the list. The rest is typed in the file named after it here.

## Answers

Each thing that stands in space says what it does (`DOES`) and what can happen to it (`HAPPENINGS`). An answer is a verdict and a sentence: `yes`, `part` (says what is missing), `no` (it could, and does not yet) or `never` (says why). An answer to a happening can have three parts: the rule, the look and the sound.

It also says how far it has come (`CHECKS`): seen from afar, seen from near, its card, its physics and its flight. The first two are judged from stills, 2,000 and 300 units away. The last two are said by others: **whoever made the check writes the answer**, in the pull request that brings or changes the asset, and names the place. A _yes_ or a _part_ without it does not compile:

- `yes: … (rulebook, "Turning, and which body suits which ship").` for physics, with the part of the physics rulebook.
- `yes: … (flight notes 47).` for flight, with the section of the flight lead's notes. A map and a mode answer this one too. What was judged from pictures alone is a `part`.

It tells what the game does today, never what is planned. When you change what a thing can do, change its answer.

## A new ability

1. Add its question to `HAPPENINGS` in `types.ts`.
2. `npm run typecheck` now lists every entry that has not answered. Most share their answers, so there are far fewer than assets.
3. Everything that says `no` or `part` is the work. What a body can take follows from its numbers. No rule names a kind of body.

## A new look

Begin with the `shared` assets, since one change there reaches many. The sheet counts how many, and says of every asset how many colours are fixed inside its shaders. Take the pictures before and after.

## What is worked out, and what is typed

| Worked out                                                             | Typed                       |
| ---------------------------------------------------------------------- | --------------------------- |
| bodies, worlds, maps and their names                                   | the answers                 |
| what a body does to a ship, checked against the rules                  | names and lines of the rest |
| shared parts, colours, shaders, how finished it is, energy to break it | which files belong to it    |
| who looks after it, from its list in `index.ts`                        | `owner`, where it differs   |

How finished: _listed_ is made, _flown_ has a yes for its physics and for its flight (or a `never` with the reason), and _complete_ also has no `no` or `part` left. A map or a mode is _flown_ once it is accepted in flight, and never _complete_. A sky or a sound has no step, because no answer here could tell.
