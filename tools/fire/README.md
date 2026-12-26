# tools/fire

Makes a recorded explosion: a burst of fuel in air is simulated once, filmed, and packed into sheets that `src/render/fx/recorded-fire.ts` plays. The result is in `src/app/fire/film/`, and `npm run fire` shows it in a cargo hold.

```sh
cd tools/fire && mkdir -p /tmp/vol /tmp/film
g++ -O3 -march=native -ffast-math -fopenmp -o /tmp/sim sim.cpp
g++ -O3 -march=native -ffast-math -fopenmp -o /tmp/shoot film.cpp
/tmp/sim 192 /tmp/vol                    # 5 to 8 minutes on 4 cores, 1 GB. 96 takes 15 s and is enough to tune by
/tmp/shoot /tmp/vol /tmp/film 512 0 63   # about a minute
python3 pack.py /tmp/film ../../src/app/fire/film
```

- **`sim.cpp`**: how it burns, grows, cools and swirls. `SEED` gives another explosion. More cells give finer billows, and also a somewhat larger and hotter fire.
- **`film.cpp`**: camera, soot and glow. The camera is fixed, so a card of this film should be seen from within about 25° of the front.
- **`pack.py`**: 64 frames, 24 a second. `fire.jpg` is light, `smoke.jpg` how solid it is and how lit, `flow.png` where each part moves, which keeps slow motion smooth.

On the graphics card the two large sheets take about 180 MB with their smaller copies, since JPEGs are unpacked there. For the game, store them as compressed textures (KTX2), about a quarter of that.
