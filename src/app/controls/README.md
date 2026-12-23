# controls

Keys and controllers for a ship that flies in three dimensions. It turns what the hands do into the input of a flight and knows nothing about any game: a game brings its own commands ("fly again", "next course") as a `Commands` list.

| File          | Holds                                                                                                                |
| ------------- | -------------------------------------------------------------------------------------------------------------------- |
| `input.ts`    | `Controls`, the one object a page needs. `aim` turns what is held into the flight's input                            |
| `bindings.ts` | which keys and buttons do what, changing them, the controller presets, and the names printed on Xbox and PlayStation |
| `pad.ts`      | reads one controller out of those that the browser shows                                                             |
| `taps.ts`     | gives every key press a step of its own, so that none is lost between two frames                                     |

Use: make one `new Controls(commands)`. Call `step()` and then `read(held)` before each step of the flight, or `settle()` in a frame without one, and `commands()` once a frame.

The files here import only each other. `controls.test.ts` checks that.
