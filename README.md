# cartoon

Makes your PRs into easy to understand cartoon videos!

This is a skill for AI coding agents. Give your agent a pull request, and it helps you pick a story, animates it, adds music, and writes a post to go with it.

![Scenes from the example cartoon](docs/example.png)

## Install

You need [Node.js](https://nodejs.org) 20 or newer, Google Chrome and [ffmpeg](https://ffmpeg.org).

Clone this repository into your agent's skills folder. For Claude Code:

```bash
git clone https://github.com/fahimahmedx/cartoon ~/.claude/skills/cartoon
cd ~/.claude/skills/cartoon && npm ci
```

For other agents, use their skills folder instead.

## Use

Ask your agent:

> Make a cartoon about https://github.com/owner/repo/pull/123

It asks you to choose a metaphor and approve the storyboard before it animates anything. It never posts for you.

## Try the example

The example is about an invented pull request. Open `examples/pancakes.html` in a browser to watch it without sound, or make the video:

```bash
node scripts/render.mjs examples/pancakes.html --out pancakes.mp4
```

## What's inside

| Path | What it does |
| --- | --- |
| `SKILL.md` | The steps and rules your agent follows |
| `engine/cartoon.js` | Characters, speech bubbles, captions, props and scene changes |
| `scripts/render.mjs` | Makes stills and videos, and checks the text |
| `scripts/sound.mjs` | Makes the music and sound effects |
| `scripts/compare.mjs` | Shows what changed between two versions of a video |
| `examples/pancakes.html` | A complete 27-second story to copy from |
