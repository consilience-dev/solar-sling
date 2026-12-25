# A fed star

A white dwarf that is fed and has a strong field, as a ship meets it in the catch test. It has no numbers of its own on
where things are: `map.Whirlpool` says how far the gas reaches, how thick it is, where the caps are and how high they
shine. So what is drawn is what stops or charges a ship.

- `gas.ts`, `FedGas`: the thick gas, the thin gas over it, the falling lines of gas, the caps and their light on the star.
- `face.ts`, `FedFace`: the star and its glow. Its visor darkens as the ship comes close.
- The far end of the thick gas is drawn thinner than it is, from 80% of the way on, or it would end in a wall.
- The marks of the plane where the star holds a ship are not here but in `momentum/whirlpool.ts`.

Look at it with `npm run shots -- --filter fed-star`, and in the flight with `--filter momentum-bowl`.
