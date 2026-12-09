# Road scenery — four-layer layout

The existing 2048 × 215 transparent `road-base.png` and `road-bloom.png` are reused without modifying their pixels. Two original, editable SVG assets provide the slow-moving sky and distant low farmland. There are no mountains or new truck assets.

| Layer | Source | Speed relative to road |
|---|---|---:|
| Sky | sky.svg, transparent clouds on the scene gradient | 2% |
| Far landscape | farmland.svg, distant houses, fields, trees | 12% |
| Roadside | road-bloom.png, source rows 0–132 | 60% |
| Ground | road-base.png rows 132–178 plus narrow bloom foreground from row 178 | 100% |

The rendered road starts at 77% of scene height. The original road images share one scale (scene height / 240), so the existing wheel anchor should stay on the pavement. The foreground is deliberately narrow. The four layers use transform-only movement; mirrored pairs keep the image boundaries continuous without creating massive textures. The effective roadside strip is 4096 source pixels. ResizeObserver recalculates geometry; there are no per-frame JavaScript writes and no continuous network calls. Reduced-motion disables scrolling. Existing truck arrival, drift and departure behavior, Driver Live microphone, translations, examples and conversation code remain unchanged.

For future variety, add compatible source strips to the scenery module rather than growing one giant bitmap. The current version reuses a single varied roadside image, mirrored for the second half; it does not yet randomly select eight independently drawn segments.

Manual acceptance: verify wheels on asphalt, no empty joins for several complete loops, portrait/landscape resize, departure stays at top, and performance while using live voice. A browser visual test is still required.
