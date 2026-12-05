# Brand files

Put the official Comcast logo files here, taken from the Comcast brand portal (not redrawn or traced):

| File | Used on |
| --- | --- |
| `comcast-logo.svg` | Light backgrounds: the header in the light theme and the sign-in card |
| `comcast-logo-white.svg` | Dark backgrounds: the sign-in artwork and the header in the dark theme |

The paths are set in `src/config.js` (`brand.logoUrl`, `brand.logoOnDarkUrl`). PNG files work too; change the
names there. While a file is missing the portal shows a plain "COMCAST" wordmark in its place, so nothing looks
broken in the meantime. Logos are shown 24–26 px tall; a file with little padding around the artwork looks best.
