# React Bits: FadeContent

Source: https://reactbits.dev/r/FadeContent-TS-CSS.json
Author: David Haz. Retrieved 2026-12-31.
License: LICENSE.react-bits.txt (MIT + Commons Clause).

Adaptations for this Next.js project:

- Keep server-rendered content visible so the portrait remains available with JavaScript disabled.
- Clear animation effects when reduced motion is enabled during the session.
- Update callback refs in a layout effect, satisfying the project's React lint rules.

Only the portrait uses the effect: a 650 ms fade from 45% opacity, once on mount. All reading content is static. The component registry remains available for later components; the license is retained beside this source.
