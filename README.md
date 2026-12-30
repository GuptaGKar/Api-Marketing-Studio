# Balaji Marketing Studio

Type an idea. Get a reel, a post, a story and a WhatsApp message, made from your own business facts. Check it, approve it, and it goes to Instagram, Facebook and WhatsApp.

The studio holds the data and the prompts. **You choose the AI model for each step** (script, pictures, video, voice), and can change it at any time.

## Start

You need Node.js 22.18 or newer, Python 3.10 or newer, and FFmpeg.

```bash
npm install
npm run setup:voice     # once: free Hindi voices, about 120 MB plus tools
npm run build
npm start
```

After that, `./start.sh` is enough: it starts the studio and opens it in your browser. Run `./start.sh --icon` once to get a "Balaji Studio" icon among your apps, and click that instead.

The address is http://localhost:3000, or the port you put in a file named `.env` (for example `PORT=3100`).
The first time, you choose the owner password.

**Use it on your phone:** run `./share.sh`. It prints a temporary Cloudflare link that works while that window is open, for 24 hours at most. The link is new each time. Anyone who has it sees only the sign-in page.

**New here? Press "How to use" at the top of any page.** It explains that page only, with a short video and the steps. **Settings, Setup help** does the same for each setup problem. The videos are in `samples/help`, the words in `server/helpTopics.ts`.

## First steps in the studio

1. **My Business**: check the facts, replace the sample phone number and address, add current offers, press Save.
2. **AI Models**: choose the video and picture models, and one model for each job, such as stories, scripts, characters and posters. The same buttons stand on every page next to the work. Writing needs one key: OpenRouter (dollars) or Vaaya (rupees, by UPI). The Hindi voices and the 3D cartoons are free.
3. **Connections**: add an OpenRouter key for paid models, and connect Facebook and Instagram.
4. **Autopilot**: make a film step by step, give one idea for a quick film, or plan a whole week.

## A film, step by step

1. **Characters**: four shelves, Cartoon, 3D animation, Realistic and Illustration. The same person can stand on several.
2. **Story**: type or speak a few words. The studio can turn them into a full story, or suggest some.
3. **Length and look**: 10 to 60 seconds. "Suggest the best models" compares all models that can make your story and shows what each choice costs.
4. **Script**: written for that length. Change any line, or ask for a change.
5. **Frames**: all scenes as pictures before any video is bought. For paid films they are drawn together in one picture, so faces stay the same and you pay for one picture instead of one per scene. A single frame can be drawn again. For cartoons this is a free preview.
6. **Voice**: the AI voice, your own recording of the whole film in one go, or single lines.
7. **Video**: made from the frames you approved. The price is on the button.
8. **Publish**: watch it, choose the places, approve.

The microphone in every idea box turns speech into text with the browser's own dictation. It works in Chrome and Edge, and it needs the https link or this computer.

## One person, a whole week

In Autopilot, choose **My whole week**:

1. **Plan my week**: 3, 5 or 7 different stories, spread over the next seven days. Change any story, day or time.
2. **Make all**: the films, posts, stories and messages are made one after another, free, about 6 minutes each.
3. **Approve and schedule**: watch each one, tick it, and schedule them all together. A film you did not tick is never posted.

## Kinds of video

| Kind | Cost | How it is made |
|---|---|---|
| 3D cartoon | Free | Drawn on this computer in the style of the films in `samples/`. Your characters act and talk, the real app screen is shown, and prices come from your catalogue. A 25-second reel takes about five minutes. Scenes can play in a kitchen, at the house door, in the shop, in a courtyard, on the scooter or in a crowded market. With the **video game look**, every problem costs a heart, your app is the cheat code and home delivery is the power-up |
| 3D animation video | Paid | A picture model draws each scene and a video model brings it to life |
| Realistic video | Paid | The same, with models that are good at lifelike footage |
| Simple animation | Free | Characters talk on bright backgrounds. The quickest |
| AI pictures | Paid | One picture per scene with gentle movement |

For the paid kinds you see **only the models that can make that kind**, the recommended ones first, each with a reason, the qualities it offers (480p, 720p, 1080p, 4K...) and the price per second for each. Autopilot adds up what your reel will cost before you press Create. The rules are in `server/styleGuide.ts`: whether a model is capable is checked against OpenRouter's live list, and the recommendations are a judgement made in December 2026, so look at them again now and then. 3D and realistic videos each remember their own models.

**Your own voice:** open a piece and go to Voice. Read all lines in one recording, or replace single lines. The lips follow it.

**Finished films:** the films in `samples/films.json`, or any video from your phone, can be posted from Autopilot with a caption and the same approval step.

## How it protects quality and money

- Prices, Hindi text and product photos are placed by the studio, never drawn by an AI model.
- Any price that is not in your catalogue, and any promise you have not confirmed, stops the piece until it is fixed.
- Every prompt can be read and edited before it is sent. "Redo" adds your correction to the prompt.
- The full price and all limits are checked before the first paid request. Unchanged pictures, clips and voices are reused, not bought again.
- The voice is recorded first, so video is bought only for the seconds needed.
- Nothing is published without your approval of that exact version. Prices and stock are checked again at the moment of posting.

## Cartoon films

`films/` holds 3D films drawn by code, so they need no paid AI model. The finished ones are in `samples/`:

| File | Style | Length |
|---|---|---|
| `film-bazaar.mp4` | Cinematic 3D: a small shop grows into a glowing night bazaar. Words on screen and music, no voice | 40 s |
| `film-mehmaan.mp4` | Cartoon: guests arrive and the atta is finished | 40 s |
| `film-razai.mp4` | Cartoon: a winter morning without biscuits | 30 s |

```bash
npm run film -- razai --stills   # quick test pictures, under a minute
npm run film -- razai            # the full film, about 10 minutes
npm run film -- bazaar           # the cinematic film, about 25 minutes
```

You need Google Chrome or Chromium, and `npm run setup:voice` once. This also applies to the 3D cartoons made in the studio. To change a cartoon's dialogue, edit `lines.json` in the film's folder, run `node films/engine/make-voice.mjs razai` to record it again, then make the film. The words in the bazaar film are in the `PLAN` list at the top of `films/bazaar/film.js`. 

The phone in every film shows **real screenshots of the app**, kept in `films/app-screens`. To update one, replace the picture with a new screenshot of the same screen and make the film again. Check first that the prices and items in it are still right, and that it shows no real customer's name, number or address.

### Skills for Claude Code

`.claude/skills` holds thirteen skills from GitHub that Claude Code can use when it works in this folder: nine for three.js (geometry, materials, textures, lighting, shaders, animation, post-processing, performance and basics) one for cinematic 3D video, `pixelfx` for game effects, `video-shotcraft` for ads that show the app, and `lemo-opuscar` for 99 art styles. Their licences are in the same folders. `CLAUDE.md` tells Claude your shop's rules, so you can simply open `claude` in this folder and ask.

## Good to know

- Scheduled posts and weekly drafts need this computer and the studio to be running.
- WhatsApp has no official way to post a Status. Use the share button on your phone. Automatic messages go only to customers who agreed, through an approved template, and Meta charges for them.
- Using your own Claude plan is meant for you alone. If other people use this studio, choose an API model instead.
- Your data, keys and media are in `.studio-data`. Back up that folder and never share it.

## For developers

```bash
npm run dev     # with live reload
npm run lint    # type check
npm test        # claims, prompts, approval and publishing rules
```

| Where | What |
|---|---|
| `server/brandBrain.ts` | Business facts and learned preferences |
| `server/kitScript.ts`, `server/playbook.ts` | What the script model receives |
| `server/promptForge.ts` | Picture, video and voice prompts |
| `server/claimCheck.ts` | Finds unproven prices and promises |
| `server/readiness.ts` | Data, model, price and limit checks before spending |
| `server/modelCatalog.ts` | Live model lists and prices |
| `server/styleGuide.ts` | Which models can make which kind of video, and why |
| `server/cartoonReel.ts`, `films/auto` | Turns any script into a 3D cartoon |
| `server/ownMedia.ts` | Your own voice, finished films and uploads |
| `server/ideas.ts`, `server/week.ts` | Storyline suggestions and the whole-week plan |
| `server/autopilot.ts` | Idea to finished files |
| `server/delivery.ts`, `server/publisher.ts`, `server/whatsapp.ts` | Approval, schedule and posting |

See `docs/SETUP_AND_OPERATIONS.md` for Meta, Supabase and n8n details, and `THIRD_PARTY_NOTICES.md` for credits.
