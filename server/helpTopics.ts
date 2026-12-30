import fs from 'node:fs';
import path from 'node:path';

/*
 * Short help for one page or one problem. The words are here, the films in samples/help/<id>.mp4.
 * A topic without a film still shows its steps, so help never disappears.
 */

export type HelpPage = 'autopilot' | 'characters' | 'create-ad' | 'creations' | 'publish' | 'business' | 'models' | 'connections' | 'settings';

export interface HelpTopic {
  id: string;
  title: string;
  /** The question somebody has when they need this. Only for setting things up. */
  problem?: string;
  pages: HelpPage[];
  /** Where the work is done. */
  go: HelpPage;
  steps: string[];
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'film', title: 'Make a film step by step', pages: ['autopilot'], go: 'autopilot',
    steps: [
      'Characters: choose Cartoon, 3D animation, Realistic or Illustration, then pick up to three people.',
      'Story: type a few words, or press the microphone and speak. "Write my story from this" turns them into a full story.',
      'Length and look: choose the seconds, then press "Suggest the best models". Tap a suggestion, look at the cost, and press "Write the script".',
      'Script: change any line and save, or say what should be different and press Rewrite.',
      'Frames: press "Draw the frames". All of them come in one picture. Correct them here, because a picture costs far less than a video.',
      'Voice: read all lines in one recording, or let the AI voice speak them.',
      'Video: press "Make it". The price is on the button.',
      'Publish: watch it once, choose the places, and approve.',
    ],
  },
  {
    id: 'week', title: 'Plan a whole week', pages: ['autopilot'], go: 'autopilot',
    steps: [
      'Press "My whole week" and choose 3, 5 or 7 films.',
      'Press "Plan my week". Read the stories, and change or remove any of them.',
      'Press "Make all". The computer makes one film after another, about six minutes each.',
      'Watch them, tick the ones you like, and schedule them together.',
    ],
  },
  {
    id: 'characters', title: 'Make your characters', pages: ['characters'], go: 'characters',
    steps: [
      'Choose a shelf at the top: Cartoon, 3D animation, Realistic or Illustration.',
      'Under "Add a character", type or speak one sentence about the person, and press Create.',
      'Tap a character to change the name, nature, clothes and voice. Press "Hear it" to test the voice, then save.',
      'The same person can stand on several shelves. Open the character and press a style under "in another style".',
      'On the Realistic and 3D shelves, say how the person looks. "Create with picture" then makes a real picture in the same step, by the picture model you choose. It needs your OpenRouter key.',
      'Not happy with the face? Open the character, change "How they look in pictures" or the AI model, and press "Make a new picture". You can also upload a photo.',
    ],
  },
  {
    id: 'poster', title: 'Make a poster or product ad', pages: ['create-ad'], go: 'create-ad',
    steps: [
      'Choose what you need: poster, product ad, story, carousel or a wide banner.',
      'Write or speak the idea in your own words.',
      'Open the optional part to choose a design style and to add products from your catalogue.',
      'Press "Generate Advertisement". You see the concept and the cost before anything is bought.',
      'Everything you make is kept in My Creations.',
    ],
  },
  {
    id: 'creations', title: 'Find and use what you made', pages: ['creations'], go: 'creations',
    steps: [
      'Use the search box, or the buttons for posters, stories and reels.',
      'Tap a piece to see it large, download it or open it in the editor.',
      '"Repurpose" turns one piece into other sizes without any AI cost.',
      'Films from Autopilot are changed in Autopilot, under "Your pieces".',
    ],
  },
  {
    id: 'publish', title: 'Approve and post', pages: ['publish'], go: 'publish',
    steps: [
      'Choose a piece on the left and read its caption.',
      'Press "Approve Exact Version". Without your approval nothing can go out.',
      'Choose Instagram, Facebook or both.',
      'Choose "Publish Now" or "Schedule Post", then confirm. For a scheduled post, this computer and the studio must be running at that time.',
      'Not connected yet? Download the file and post it yourself, or connect the accounts under Connections.',
    ],
  },
  {
    id: 'business', title: 'Tell the studio about your shop', problem: 'Posts show a wrong phone number, address or offer', pages: ['business', 'settings'], go: 'business',
    steps: [
      'Open My Business and enter your real WhatsApp number and address.',
      'Tick "I have checked these details". Until then they are kept out of everything you publish.',
      'Write your offers, one per line. The AI may only promise what stands here.',
      'Remove an offer when it ends, then press "Save my business".',
    ],
  },
  {
    id: 'models', title: 'Choose models and quality', pages: ['models'], go: 'models',
    steps: [
      'Choose 3D animation, Realistic or Illustration. You then see only the models that can make it.',
      'Each video model shows its price per second. Tap a quality under it, such as 720p or 1080p.',
      'Reels are shown in 1080p at most, so 2K and 4K cost more without looking better.',
      'Under "Every job and its AI" you can give each job its own model: stories, scripts, characters, posters and more.',
      'The same choice stands on every page next to the work, as a button that starts with "AI that...". Tap it, search, and pick.',
    ],
  },
  {
    id: 'limits', title: 'Set your spending limits', problem: 'My paid video is stopped because of a limit', pages: ['models', 'settings'], go: 'models',
    steps: [
      'Open AI Models and go down to "Spending limits".',
      '"One scene" is the most a single picture or clip may cost. "One piece" is the most a whole film may cost.',
      'Look at the cost of your film in Autopilot, and enter a little more than that.',
      'Press "Save limits". The studio still asks before it spends anything.',
    ],
  },
  {
    id: 'openrouter', title: 'Add your OpenRouter key', problem: 'Paid models say that they need a key', pages: ['connections', 'settings'], go: 'connections',
    steps: [
      'Open openrouter.ai, sign in, and add a little credit. Start small.',
      'Open openrouter.ai/keys, create a key and copy it. It is shown only once.',
      'In the studio, open Connections, paste it next to OpenRouter and press Save.',
      'The key stays on this computer. Never send it to anybody.',
    ],
  },
  {
    id: 'vaaya', title: 'Pay in rupees with Vaaya', problem: 'I have no international card, only UPI', pages: ['connections', 'settings'], go: 'connections',
    steps: [
      'Open vaaya.ai, sign in and recharge by UPI. The smallest amount is ₹99. Start small.',
      'Open vaaya.ai/media-api/key, create a key and copy it.',
      'In the studio, open Connections, paste it next to "Vaaya" and press Save.',
      'In every list of models, choose one with "(Vaaya)" behind its name.',
      'Unspent money can be asked back within 14 days of a recharge. That is Vaaya\'s own rule, so read their refund page first.',
    ],
  },
  {
    id: 'facebook', title: 'Connect Facebook and Instagram', problem: 'I cannot post to Instagram or Facebook from here', pages: ['connections', 'publish', 'settings'], go: 'connections',
    steps: [
      'In the Instagram app, switch to a Business account and link it to your Facebook Page.',
      'At developers.facebook.com, create a Business app. Add "Facebook Login for Business" and the Instagram API.',
      'In the studio, open Connections, copy the redirect address and paste it into the login settings of that app.',
      'Copy the App ID and the App Secret from Meta into Connections, and save both.',
      'Switch the Meta app to Live, then press "Connect Facebook and Instagram" and allow your Page.',
    ],
  },
  {
    id: 'whatsapp', title: 'Send on WhatsApp', problem: 'I want to send my film on WhatsApp', pages: ['connections', 'settings'], go: 'connections',
    steps: [
      'The easy way needs no setup: open a finished piece and press the share button. On a phone it opens WhatsApp with the file and the text, also for your Status.',
      'To send to many customers at once, you need WhatsApp Business from Meta. Enter the phone number ID, the access token and the template name under Connections.',
      'Add only customers who agreed to receive messages.',
      'Allow paid messages. Meta charges for each one, and you still approve every send.',
    ],
  },
  {
    id: 'voice', title: 'Use a real voice', problem: 'The voice sounds like a computer', pages: ['settings', 'autopilot'], go: 'autopilot',
    steps: [
      'Open your film in Autopilot and go to the Voice step.',
      'Press "Record all lines" and read them one after another, with a short pause after each. Or upload a recording from your phone.',
      'Listen to every line. Record a single line again if you do not like it.',
      'Go to the Video step and make the film. The mouths follow your voice.',
    ],
  },
  {
    id: 'phone', title: 'Open the studio on your phone', problem: 'I want to use the studio away from this computer', pages: ['settings'], go: 'settings',
    steps: [
      'On this computer, open Terminal and run: ~/Api-Marketing-Studio-main/share.sh',
      'It prints a link that ends in trycloudflare.com. Open it on your phone and sign in with your password.',
      'Keep the computer switched on and connected. The link works only while it runs.',
      'The link is new every time, and it closes by itself after a day.',
    ],
  },
  {
    id: 'look', title: 'Light and dark', problem: 'The page is too dark or too bright', pages: ['settings'], go: 'settings',
    steps: [
      'Press the moon or the sun at the top right to change the look.',
      'If a phone still shows a dark page in the light look, turn off "Dark mode for sites" in the browser settings of the phone.',
    ],
  },
];

const FILMS = path.resolve(import.meta.dirname, '../samples/help');
export const helpFilm = (id: string): string | null => {
  const file = HELP_TOPICS.some((t) => t.id === id) ? path.join(FILMS, `${id}.mp4`) : '';
  return file && fs.existsSync(file) ? file : null;
};
export const listHelp = () => HELP_TOPICS.map((t) => ({ ...t, film: Boolean(helpFilm(t.id)) }));
