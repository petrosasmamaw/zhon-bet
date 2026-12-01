# Third-party licenses — OpenPlay provider

**OpenPlay** is the demo games provider on the Free Games page. It has 18 original games:
Rocket Climb, Balloon Rise, Comet Draw, Lantern Draw, Pocket Wheel 12, River Stones, Coffee Harvest, Neon Arcade, Pixel Garden, Orbit Gems, Volcano Forge, Deep Reef, Desert Caravan, Arctic Aurora, Night Market, Robot Workshop, Blue Nile Falls and Cloud Kingdom.

They use the site's demo (play-money) balance only. No real-money payments are involved.

## What is ours
- Every game name, symbol, character, poster and sound. Art is hand-written SVG, canvas or CSS; sounds are generated with WebAudio.
- All maths: paytables, reel strips and RTP (verified by `backend/scripts/openplay-rtp.ts`).
- RNG, wallet, settlement and round history. These run on the CyberBet server in `backend/src/openplay`.

## What we did NOT include
- Any image, sound, logo, character or trademark from the projects below.
- Any commercial game's name, look or maths.

The casino's own games (Lobby / All Games) are original to this project and are not covered here.

## Open-source projects used

| # | Project | Commit | License | How it is used |
|---|---------|--------|---------|----------------|
| R | [schmooky/pixi-reels](https://github.com/schmooky/pixi-reels) | e432bc9 | MIT — Copyright (c) 2026 schmooky and contributors | Installed from npm as `pixi-reels`. It is the reel engine for all nine slots. Not modified. |
| T | [JohannesL2/slot-game](https://github.com/JohannesL2/slot-game) | fe24add | Code: MIT — Copyright (c) 2026 JohannesL2. Art: CC-BY 4.0 | Reference only for the payline and spin flow. **None of its art is used.** No code copied. |
| C | [jushkar/My-casino](https://github.com/jushkar/My-casino) | 0e2c531 | MIT — Copyright (c) 2025 Maharaja Exchange Contributors | Reference for the keno board, the wheel betting board and the hold-and-respin flow. Re-implemented. |
| A | [tanh1c/stake-originals-clone](https://github.com/tanh1c/stake-originals-clone) | 7f70658 | MIT is stated in the README. **The repo has no LICENSE file.** | Crash chart and betting-panel layout (Rocket Climb, Balloon Rise). Kept from the first OpenPlay build. |
| S | [linuxnicola007/Chicken-Road-Game](https://github.com/linuxnicola007/Chicken-Road-Game) | c228aae | MIT — Copyright (c) 2026 linuxnicola007 | The step / cash-out flow idea for River Stones. **Its maths, RNG, character and ticker are not used.** |

## npm libraries added for OpenPlay

| Package | License |
|---------|---------|
| `pixi-reels` | MIT — Copyright (c) 2026 schmooky and contributors |
| `pixi.js` | MIT — Copyright (c) 2013-2023 Mathew Groves, Chad Engler |
| `gsap` | GreenSock Standard "no charge" license — https://gsap.com/standard-license |

## MIT License text

The text below applies to each MIT project above, with that project's copyright line.

```
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
