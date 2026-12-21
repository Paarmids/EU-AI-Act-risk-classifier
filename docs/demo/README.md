# Demo video

`demo.mp4` (and `demo.gif`, shown in the README) walk through the workspace with the bank credit scoring example: classification, documents, the FRIA preview, issuing it, marking the system reviewed, and what happens when answers change.

To record it again after a change to the UI:

```bash
npm run build
```

```bash
node docs/demo/record.cjs
```

```bash
cd docs/demo && ffmpeg -y -i demo.webm -c:v libx264 -pix_fmt yuv420p -crf 26 -preset slow -movflags +faststart demo.mp4
```

```bash
cd docs/demo && ffmpeg -y -i demo.webm -vf "fps=5,scale=720:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" demo.gif
```

The recording needs Playwright with Chromium, and the conversion needs ffmpeg. `demo.webm` is not committed.
