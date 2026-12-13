/* The narrator's scripts. Edit the words here; nothing else needs to change.

   Each game has:
     lines:  what the narrator says, in order, on the TV before the game starts.
             id     names the line. A recording for it goes in audio/narration/<game id>/<line id>.mp3
                    (.m4a, .wav and .ogg work too). Keep an id once you have recorded it.
             say    the words. {name} fills in a value from the game's current settings, so the
                    scoring always matches the Lineup tab. {name|ticket} also writes the word,
                    plural when needed: "two tickets", "one ticket". Numbers come out as words.
             show   optional panel on the TV while the line plays: 'title', 'steps' or 'score'.
             scene  optional animated picture on the TV for the line, from narration/scenes.js.
                    A game with scenes uses them instead of the show panels.
             if     optional. Skip the line when that value is 0 or off.
     phone:  the short version shown on phones during the intro. One sentence per step.

   The values each game offers are listed above it. Lines with {values} change when the
   settings change. If you record one of those and then change the setting, record it again.
   Open narrator.html to read every line with the current numbers and hear it played back. */
(function () {
  var N = {};

  /* Values: rounds, cards, memorizeSec, pickSec, high, pair, twoPair, trips, straight, flush,
     fullHouse, quads, straightFlush, first (bonus for the best hand in the round),
     perfect (bonus for the best possible pick), noPick */
  N['memory-poker'] = {
    lines: [
      { id: 'open', say: 'Players. Your next game is... Memory Poker.', show: 'title' },
      { id: 'premise', say: 'In this game, there is no luck. Only memory. And the cost of forgetting.', scene: 'premise' },
      { id: 'cards', say: '{cards|card} will appear on the screen, face up. You have {memorizeSec|second} to remember every one.', scene: 'deal', show: 'steps' },
      { id: 'hidden', say: 'Then the cards turn face down. Each one hides behind a letter. Three shared cards remain in the open.', scene: 'hidden', show: 'steps' },
      { id: 'pick', say: 'From memory alone, choose the two letters that complete your strongest poker hand. You have {pickSec|second}.', scene: 'pick', show: 'steps' },
      { id: 'hands', say: 'The stronger your hand, the more you earn. A pair pays {pair|ticket}. A flush, {flush|ticket}. A straight flush, {straightFlush|ticket}.', scene: 'hands', show: 'score' },
      { id: 'first', say: 'The best hand of the round earns {first|ticket} more.', scene: 'first', show: 'score', if: 'first' },
      { id: 'perfect', say: 'Find the strongest hand the cards allowed, and the House adds {perfect|ticket}.', scene: 'perfect', show: 'score', if: 'perfect' },
      { id: 'rounds', say: 'There will be {rounds|round}. Remember carefully. The House does not forget.', scene: 'rounds' },
      { id: 'begin', say: 'Let the game... begin.', scene: 'begin' }
    ],
    phone: [
      'Memorize the cards on the TV.',
      'They flip face down, each behind a letter.',
      'Pick the two letters that finish your best poker hand with the three shared cards.'
    ]
  };

  /* Values: rounds, spies (a number), spiesText ("one spy", "two spies"), drawSec, discussSec,
     voteSec, voteSpy, escape, guessBonus, participation */
  N['house-spy'] = {
    lines: [
      { id: 'open', say: 'Players. Your next game is... House Spy.', show: 'title' },
      { id: 'premise', say: 'There are spies among you. They sit beside you. They smile like you. But they do not know the word.' },
      { id: 'word', say: 'Each round, every player receives a secret word on their phone. Every player... except {spiesText}.', show: 'steps' },
      { id: 'draw', say: 'The spies see only the category. Everyone has {drawSec|second} to draw the word.', show: 'steps' },
      { id: 'talk', say: 'Then every drawing goes up on the screen. You have {discussSec|second} to talk. And to accuse.', show: 'steps' },
      { id: 'vote', say: 'Then you vote, in {voteSec|second}, for the player you believe is a spy.', show: 'steps' },
      { id: 'loyal', say: 'Vote for a real spy, and you earn {voteSpy|ticket}. Every loyal player earns {participation|ticket} for the round.', show: 'score' },
      { id: 'spies', say: 'A spy who escapes the vote earns {escape|ticket}. A spy who is caught may still name the secret word, for {guessBonus|ticket}.', show: 'score' },
      { id: 'rounds', say: 'There will be {rounds|round}. Draw well enough to prove your innocence. But not so well that the spies learn the word.' },
      { id: 'begin', say: 'Trust no one. Let the game... begin.' }
    ],
    phone: [
      'Everyone gets a secret word. The spies only get the category.',
      'Draw the word. Then look at every drawing and talk.',
      'Vote for who you think is a spy.'
    ]
  };

  /* Values: rounds, chainSize, drawSec, guessSec, participation, favorite, match */
  N['sketch-relay'] = {
    lines: [
      { id: 'open', say: 'Players. Your next game is... Sketch Relay.', show: 'title' },
      { id: 'premise', say: 'A message passed from hand to hand never arrives as it left. Tonight, you will watch it fall apart.' },
      { id: 'chains', say: 'You will be split into chains of about {chainSize}. Each of you receives a secret prompt. You have {drawSec|second} to draw it.', show: 'steps' },
      { id: 'pass', say: 'Your drawing passes to the next player, who must guess what it is, in {guessSec|second}. That guess passes on, to be drawn again.', show: 'steps' },
      { id: 'cycle', say: 'Draw. Guess. Draw. Guess. Until the chain is complete.', show: 'steps' },
      { id: 'reveal', say: 'Then every chain is revealed on the screen, step by step. From prompt... to ruin.', show: 'steps' },
      { id: 'favorite', say: 'Every player who takes part earns {participation|ticket}. Then choose your favorite step in each chain. The most loved step earns its maker {favorite|ticket}.', show: 'score' },
      { id: 'match', say: 'And if a chain somehow ends where it began, every player in that chain earns {match|ticket}.', show: 'score', if: 'match' },
      { id: 'begin', say: 'There will be {rounds|round}. Let the game... begin.' }
    ],
    phone: [
      'Draw your secret prompt.',
      'Then guess the drawing you are handed, or draw the guess you are handed.',
      'At the end, heart your favorite step in each chain.'
    ]
  };

  /* Values: rounds, writeSec, voteSec, shown, truth, fooled, laugh */
  N['birthday-bluff'] = {
    lines: [
      { id: 'open', say: 'Players. Your next game is... Birthday Bluff.', show: 'title' },
      { id: 'premise', say: 'You came to celebrate the birthday pair. But how well do you really know them?' },
      { id: 'question', say: 'A question about the birthday pair appears on the screen. Only they know the true answer.', show: 'steps' },
      { id: 'write', say: 'You have {writeSec|second} to write a false answer. Make it believable. Make it a lie worth believing.', show: 'steps' },
      { id: 'vote', say: 'Then the truth hides among up to {shown} of your lies. You have {voteSec|second} to find it.', show: 'steps' },
      { id: 'truth', say: 'Find the real answer, and you earn {truth|ticket}. For every player your lie deceives, you earn {fooled|ticket}.', show: 'score' },
      { id: 'laugh', say: 'And the lie that makes the host laugh the hardest earns {laugh|ticket} more.', show: 'score', if: 'laugh' },
      { id: 'begin', say: 'There will be {rounds|question}. Lie well. Let the game... begin.' }
    ],
    phone: [
      'Read the question about the birthday pair.',
      'Write a fake answer that sounds true.',
      'Then pick the real answer from the list.'
    ]
  };

  /* Values: questions, memorizeSec, answerSec, teamSize, fragmentSec, fragmentRooms,
     firstPlace, secondPlace (tickets per member by team place), participation */
  N['fragments'] = {
    lines: [
      { id: 'open', say: 'Players. Your next game is... Fragments.', show: 'title' },
      { id: 'premise', say: 'Memory is fragile. Alone, you will forget. Together... perhaps you will remember.' },
      { id: 'teams', say: 'You will be divided into teams of about {teamSize}.', show: 'steps' },
      { id: 'scene', say: 'A party will appear on the screen for {memorizeSec|second}. Every guest. Every color. Every detail. Study it together.', show: 'steps' },
      { id: 'questions', say: 'Then it vanishes. {questions|question} will follow. For each one, your team has {answerSec|second} to answer.', show: 'steps' },
      { id: 'captain', say: 'For each question, one of you is captain. The captain\'s answer is the team\'s answer. Discuss quickly. Choose wisely.', show: 'steps' },
      { id: 'fragment', say: 'Halfway through, the House will show you {fragmentRooms|room} of the scene once more. For {fragmentSec|second} only. Fragments.', show: 'steps', if: 'fragmentSec' },
      { id: 'score', say: 'Teams are ranked by correct answers. Every member of the first place team earns {firstPlace|ticket}. Second place, {secondPlace|ticket}.', show: 'score' },
      { id: 'begin', say: 'Look closely. Let the game... begin.' }
    ],
    phone: [
      'Find your team. Study the party scene on the TV together.',
      'It disappears. Answer questions about it from memory.',
      'Each question has a captain. The captain\'s pick is the team\'s answer.'
    ]
  };

  if (typeof window !== 'undefined') window.HOB_NARRATION = N;
  if (typeof module !== 'undefined') module.exports = N;
})();
