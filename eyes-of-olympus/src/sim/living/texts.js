// LIVING WORLD — every line the mortals (and the chronicler) speak in this module. All original.
// Placeholders: {city} the player's city · {god} the god's name · {name} a mortal · {n} a number · {rival} a rival town.
import { GOD_BY_ID } from '../data/gods.js';

export function vars(sim) {
  const st = sim.state, g = GOD_BY_ID[st.god.id];
  return { city: st.civ.name || 'the city', god: g ? g.name : 'the god' };
}

export const FESTIVAL = [
  '{city} holds a festival of thanksgiving. Garlands on every door, and your name in every song.',
  'Drums and pipes in {city}: the people feast in honour of {god}.',
  'A day of games and wine in {city}. They pour the first cup on the ground for you.',
  'The whole of {city} dances the ring-dance round the altar until the stars come out.',
];
export const OFFERING = [
  'A white goat is led to the altar in {city}. The smoke rises straight: a good sign, they say.',
  'First-fruits are laid at the shrine in {city}, with a child’s clay horse on top.',
  'An old woman of {city} leaves honey-cakes on the altar stone and tells no one.',
  'The potters of {city} dedicate their best jar to {god} and break it, so no one else may use it.',
  'The fishermen of {city} hang the largest catch of the season at the shrine. It is beginning to smell of devotion.',
  'Barley, oil and a lock of hair on the altar: someone in {city} is keeping a promise to you.',
];
export const PLACATE = [
  'In terror the people of {city} drag a new stone upright to appease you.',
  'A hasty altar is going up at the edge of {city}. They hope it will be enough.',
  'The elders of {city} order another shrine built. "Whatever we did," they say, "let this pay for it."',
];
export const EXODUS = [
  'Half-mad with dread, {n} of the people flee {city} with what they can carry. They will not speak your name again.',
  'Panic in {city}: {n} souls take the coast road and do not look back.',
  '{n} of your people have had enough of gods. They abandon {city} for anywhere else.',
];
export const MOCK = [
  '{name} tells the agora that the rain falls by its own nature and asks no one’s leave.',
  'A comedy in {city} has an actor playing {god} as a drunk who has mislaid the thunder. People laugh.',
  'Children in {city} play at "priests" and are not scolded for it.',
  '{name} has measured the sun’s path and found no chariot. The lecture was well attended.',
  'The shrine lamps in {city} went unlit last night. Nobody noticed until noon.',
  '"We built these walls," says {name}. "Show me the god who carried one stone."',
];
export const MOCK_BOLD = [
  '{name} proposes the temple treasury be spent on something useful. The motion is cheered.',
  'Someone has chalked a beard on your statue in {city}. No one has washed it off.',
  '{name} stands on the altar steps and dares {god} to strike. Nothing happens. The crowd grows.',
  'The assembly of {city} votes that the harvest festival shall henceforth honour "the City and its People".',
  '"The gods need us more than we need them," {name} writes, and half of {city} copies it out.',
];
export const GODLESS = [
  '{city} declares that it owes heaven nothing. The priests are told to find honest work.',
  'The altars of {city} are cold. They have decided they are their own gods now.',
];
export const HUMBLED = [
  'The laughter stops in {city}. Old prayers are remembered very quickly.',
  'No one in {city} is making speeches about the nature of rain today.',
  'The proud of {city} are on their knees in the dust with everyone else.',
];
export const PRIEST_DRIFT = [
  '{name} has put off the priest’s fillet and taken up geometry instead.',
  '{name} leaves the shrine untended: "There is more to learn from numbers than from smoke."',
  'The priest {name} has not come to the altar for days. They say the market pays better.',
];
export const EPIPHANY_ADORE = [
  '{god} stands above {city}, vast as a mountain. The people fall to their knees, weeping and singing.',
  'They can see you. All {city} is looking up, and every hand is raised.',
];
export const EPIPHANY_TREMBLE = [
  '{god} towers over {city}. Those who doubted cannot stop shaking.',
  'They can see you. {city} had almost stopped believing, and now it hides its face.',
];

// ── prayers: what they ask, in their own words ──────────────────────────────────────────────────
export const PRAYERS = {
  rain: [
    'The barley is curling in the ear. {god}, send rain before it is straw.',
    'Three wells are mud. We ask only for clouds.',
    'My father says the sky has forgotten us. Prove him wrong.',
    'The river is a path of stones. Rain, {god}, rain.',
    'I have nothing to offer but a dry field. Take it, and wet it.',
    'The goats lick the dew off the rocks. Let it rain.',
  ],
  rain_fire: [
    'Fire in the thatch! {god}, open the sky!',
    'The granary is burning. Rain, now, or we lose the winter.',
    'Smoke over the roofs and the buckets are not enough. Help us!',
    'My house is burning with everything in it. Send water!',
  ],
  heal: [
    'My daughter burns with fever and does not know me. Please.',
    'The sickness is in our street. Pass over this door, or cure what is behind it.',
    'Take the fever from my husband and I will sweep your shrine all my days.',
    'The healer has no more herbs. There is only you.',
    'So many are coughing. {god}, lay your hand on {city}.',
    'He is all I have. Let him wake.',
  ],
  food: [
    'The storehouse echoes. Fill it, {god}, or tell us how to live on prayers.',
    'My children have stopped asking for bread. That frightens me more.',
    'One good harvest. One shoal in the nets. Anything.',
    'We have eaten the seed-corn. There is nothing after this.',
    'I gave my share to the little ones again. I cannot do it much longer.',
    'Send deer to the hunters or fish to the weirs. We are very hungry.',
  ],
  protect: [
    'Strangers with spears on the road. Stand between us and them.',
    'They are coming, and our wall is a fence. {god}, be our wall.',
    'I can hear them from here. Shield {city}!',
    'Something huge moves in the hills at night. Keep it from our doors.',
    'The wolves have grown bold. Guard the folds, and the children.',
    'Turn them back, {god}. We have never done them harm.',
  ],
  fire: [
    'The frost is in the house with us. Send warmth.',
    'Snow to the lintel and the woodpile gone. A little fire, {god}.',
    'The old ones will not see spring unless the cold breaks.',
    'Our breath freezes on the blankets. Warm your people.',
    'Give us one mild day. Only one.',
  ],
  sign: [
    'Are you there? I would settle for anything. A bird. A wind.',
    'They say the gods are stories for children. Show me they are wrong.',
    'I have prayed all my life to a silent sky. Speak once.',
    'Give us a sign, {god}, that we are not alone under the stars.',
    'My son asks me if you are real. I do not know what to tell him.',
  ],
  mercy: [
    'Whatever we did, we are sorry. Stay your hand.',
    'Enough, {god}. There are children here.',
    'We have understood. Please, no more.',
    'Take me, if someone must pay. Spare the rest.',
    'We will build you a temple twice the size. Only stop.',
  ],
  victory: [
    'Steady my spear arm today, {god}.',
    'If I fall, let it be facing them. But let me not fall.',
    'Give us the day, and the trophy is yours.',
    'Ride with us into this fight.',
    'My brother is beside me in the line. Bring us both home.',
  ],
  child: [
    'Our house is too quiet. Send us a child.',
    'Three years married and the cradle I carved is empty.',
    'There are more old than young in {city} now. Bless our hearths.',
    'Let there be children’s voices in this street again.',
    'I ask for a daughter. Or a son. I am not particular.',
  ],
  calm: [
    'No one sleeps. No one works. Lift this dread from us.',
    'My hands will not stop shaking. Give us peace.',
    'The whole city flinches at every sound. Calm your people, {god}.',
    'We are so afraid. Tell us it is over.',
    'Let me close my eyes without seeing it again.',
  ],
};
export const PRAYER_ANSWERED = [
  '{name}’s prayer is answered. The story is all over {city} by nightfall.',
  '{god} has heard {name}. People touch the hem of their cloak for luck.',
  'An answered prayer: {name} is at the shrine, laughing and crying at once.',
  'Word spreads through {city}: {god} listens.',
];
/** A prayer answered after the one who prayed has died ({name}: the petitioner's name, kept on the prayer). */
export const PRAYER_ANSWERED_LATE = [
  '{name} did not live to see it, but the prayer is answered, and {city} remembers who asked.',
  'The answer comes too late for {name}. The family keeps the sign, and tells it at every feast.',
  '{god} has answered {name}’s prayer. {name} is beyond hearing it; the rest of {city} is not.',
];
/** A prayer for a sign 'answered' by a deed of wrath: the god is real, and that is the trouble. */
export const SIGN_DREAD = [
  '{name} asked for a sign, and got one. No one in {city} will ask again soon.',
  'The sign {name} prayed for has come, and it is terrible. {city} is very quiet tonight.',
  '"Show me you are real," {name} prayed. {god} has answered, in ruin and grief.',
  'No one in {city} doubts {god} now. {name}, who asked for proof, cannot stop shaking.',
];
export const PRAYER_IGNORED = [
  '{name} waited for an answer that did not come.',
  'A prayer goes unanswered in {city}. People notice these things.',
  '{name} has stopped looking at the sky.',
  '"I asked," says {name}. "No one was listening."',
  'The offering on the altar in {city} goes untouched another day.',
  '{name} takes the little clay figure down from the shrine and does not put it back.',
  'In {city} they are saying the sky has stopped listening. Some of them sound relieved.',
];

// ── threats: omens before, reports during ───────────────────────────────────────────────────────
export const OMENS = {
  winter: ['The cranes flew south early this year. The old women say a wolf-winter is coming.', 'Thick husks on the corn and the squirrels are hoarding. A hard winter is on its way.', 'Ice on the water-jars already. The cold has come early to {city}.'],
  famine: ['Rust-spots on the barley leaves. The farmers of {city} are not sleeping well.', 'A black mildew is creeping through the fields round {city}.', 'Mice in the granary and blight on the bean rows: the harvest looks thin.'],
  drought: ['A brass sky for days. The springs above {city} are running thin.', 'Dust-devils on the threshing floor. The summer will be a dry one.', 'The frogs have gone silent in the reed beds. No rain is coming.'],
  storm: ['The swallows are flying low and the sea has gone the colour of slate.', 'An ache in every old wound in {city}: a great storm is coming.'],
  plague: ['Dead rats by the wells of {city}. The healers are whispering.', 'A trader coughed blood in the market and was gone by morning. Now others are coughing.', 'The air hangs foul over the low quarter of {city}.'],
  wildfire: ['The woods beyond {city} are dry as tinder and the wind is rising.', 'A smell of smoke on the wind from the hill forest.', 'Heat-lightning over the pines. One spark is all it would take.'],
  beasts: ['Wolves were heard on the ridge three nights running.', 'Something has been at the sheep. The tracks are large.', 'The dogs of {city} will not leave the gates after dark.'],
  quake: ['The dogs of {city} howl at nothing and the wells have gone cloudy.', 'Snakes are leaving their holes in midwinter. The ground is uneasy.', 'A low growl under the earth, felt more than heard.'],
  raid: ['Strange campfires on the far hills.', 'Unknown sails have been seen watching the coast.', 'A shepherd came back without his flock and will not say what he saw.'],
  strife: ['Angry voices in the agora of {city}. The council sits behind closed doors.', 'Stones were thrown at the storehouse guards last night.', 'Two factions in {city} no longer greet each other in the street.'],
  monster: ['Shepherds found hoofprints the size of shields in the high pasture.', 'Fishermen swear something vast passed under their boats.', 'The birds have left the hills above {city}. All of them.', 'A sound like a bull, but far too deep, came down from the mountain at dusk.'],
};
export const STRIKES = {
  winter: ['Winter closes its fist on {city}. Snow to the eaves and the fields iron-hard.', 'The wolf-winter is here. {city} huddles round its hearths and counts its stores.'],
  famine: ['The harvest has failed round {city}. Blackened ears, empty threshing floors.', 'Blight takes the fields of {city}. What is in the stores is all there is.'],
  drought: ['Drought. The fields of {city} crack open and the wells give mud.'],
  storm: ['A great storm breaks over the land.', 'A great storm breaks over {city}: roofs fly, the streets run like rivers.'],
  plague: ['Plague in {city}. {n} are down with the fever and it is spreading.', 'The sickness has come to {city}: {n} households marked with ash.'],
  wildfire: ['Wildfire! The forest near {city} is burning and the wind is toward the roofs.', 'Fire in the dry woods beyond {city}.'],
  beasts: ['A hungry pack has come down on the folds of {city}.', 'Beasts from the hills are among the outlying houses of {city}.'],
  quake: ['The earth shakes under {city}. Roof-tiles rain into the streets.', 'An earthquake strikes {city}.'],
  strife: ['Riot in {city}! The crowd is in the streets with torches.', '{city} turns on itself: a mob storms the storehouses.'],
  usurp: ['{name} is dragged from the high seat of {city}. A new strongman rules by the spear.', 'The council of {city} is overthrown. {name} did not survive the night.'],
  monster: ['{A:monster} has come down from the wilds and is making for {city}!', 'Terror in the fields: {a:monster} is loose near {city}.'],
};

/** A crisis the director brought, ended early because the god changed the sky. */
export const RELIEF = {
  drought: ['The drought over {city} is broken. They stand in the rain with their mouths open.', 'Rain on the cracked fields of {city}. The wells are filling.'],
  winter: ['The hard winter lets go of {city}: meltwater in the lanes, doors standing open.', 'The snow-sky over {city} has been torn away. People come out blinking.'],
};

/** The losing faction of a civil quarrel walks out. */
/** A monster the director loosed has had its fill and goes back to the wilds. Vars: {monster}, {city}. */
export const MONSTER_GONE = [
  'Gorged and weary of spears, the {monster} turns away from {city} and goes back to the wilds.',
  'The {monster} has had its fill of {city}. It is seen at dusk heading for the high country.',
  'Shepherds watch the {monster} leave the fields of {city} for the mountains. No one follows it.',
];

export const SECESSION = [
  'The losing party of {city} takes its household gods and goes: {n} people on the coast road, not looking back.',
  '{n} citizens of {city} are driven out by their neighbours. They leave cursing the council.',
  'A faction of {n} quits {city} rather than live under its rivals.',
];
