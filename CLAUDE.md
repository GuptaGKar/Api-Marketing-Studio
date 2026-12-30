# Balaji Marketing Studio

One person runs all marketing for Balaji Provision Store (Sorana, Pilakhni, Sarsawa) from this project: ideas, characters, voices, films, posts, stories, approval, schedule. Prefer changes that save that person time.

## Rules for every film, post and message

- A phone that shows the app shows real screenshots from `films/app-screens`, never a drawn screen.
- Prices, offers and promises come only from the catalogue and "My Business" (`.studio-data/balaji-studio-db.json`). Never promise a delivery time or say "free delivery" unless it is written there.
- Do not make fun of other shops or of poor people. Do not copy real people, brands' mascots or existing films.
- Nothing is published, sent or bought without the owner's yes for that exact piece.
- Open with a hook in the first two seconds. Spoken lines are in Devanagari so the voice says them correctly; words on screen are in Hinglish.

## Ways to make a film

| Want | Use |
|---|---|
| A normal reel | The studio itself: Autopilot, 3D cartoon. Code: `server/cartoonReel.ts`, `films/auto` |
| A film where the owner decides at every step | Autopilot, Step by step: characters, story, length and look, script, frames, voice, video, publish. Code: `src/components/autopilot/StepFlow.tsx` and `KitDetail.tsx`, `server/storyboard.ts` (all frames in one picture), `server/advisor.ts` (model suggestions) |
| The video game look | The same, with `look: 'game'`. Code: `films/auto/game.js`, rules in `films/auto/game-rules.js` |
| A cartoon that explains a feature of the app | The same, with `stage.demo` on a scene: the real screens fill the picture, a finger taps, and the speaker stays in a small round window. The shopping list is ready (`parchi`, `list-open`, `list-write`, `list-found`, `list-add`, `list-again`). For another feature, put its screenshots in `films/app-screens` and add its steps to `DEMOS` in `films/auto/app-demo.js` and `server/cartoonReel.ts` |
| A new place, prop or effect for the cartoons | `films/auto/film.js`, `films/auto/market.js`, `films/engine`. Effects to borrow: `library/pixelfx` (skill `pixelfx`) |
| A cinematic 3D film | Skills `cinematic-3d-video` and `threejs-*`. Example: `films/bazaar` |
| An ad that shows the app itself | Skill `video-shotcraft` with the real screenshots. It uses Remotion, free for businesses with up to 3 employees |
| A special art style, such as watercolour or paper cut-out | Skill `lemo-opuscar`. Run its scripts with `LEMO_OPUSCAR_HOME=$PWD/library/lemo-opuscar`. A film takes 30 to 60 minutes and much of the Claude limit, and needs FFmpeg 7, so ask first |

Put a finished film in `samples/`, add it to `samples/films.json` with its caption and the prices it shows, and it appears in the studio under "Finished films".

## AI models

Every job has its own model, picked next to the button that starts it (`src/components/autopilot/ModelPick.tsx`). The jobs are listed in `MODEL_TASKS` in `server/modelCatalog.ts`; new code that calls a text model uses `choiceForTask(db, job)`. Models come from OpenRouter, or from Vaaya (`server/vaaya.ts`, paid in rupees). The owner does not want the studio to use the Claude plan: it stays off unless they switch it on under AI Models. Realistic and 3D characters are pictures: never show the studio's drawing for them, and never send it to a model (`needsPicture`, `canGuide` in `server/characters.ts`).

## Help inside the studio

Every page has "How to use" at the top. The words are in `server/helpTopics.ts`, the short films in `samples/help/<id>.mp4`. When a button is renamed, change the words there too.

## Working on the code

- `npm run lint` (types), `npm test` (all checks, a few minutes), `npm run build` (needed after any change in `src/`).
- `node films/render-job.mjs <job folder> none --stills` draws two test pictures per scene in seconds. Look at them before a full film.
- Try things on a copy of the project with its own `.studio-data`. The real one holds the owner's catalogue, films and keys.
- Draw one film at a time. This computer has 8 GB of memory.
