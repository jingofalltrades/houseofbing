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

  /* Values: rounds, chainSize, books, drawSec, guessSec, participation, favorite, match */
  N['sketch-relay'] = {
    lines: [
      { id: 'open', say: 'Players. Your next game is... Sketch Relay.', show: 'title' },
      { id: 'premise', say: 'A message passed from hand to hand never arrives as it left. Tonight, you will watch it fall apart.' },
      { id: 'chains', say: 'You will be split into chains of about {chainSize}. In each chain, {books|player} {booksVerb} a secret prompt. You have {drawSec|second} to draw it.', show: 'steps' },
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
      { id: 'laugh', say: 'And the lie that makes the birthday pair laugh the hardest earns {laugh|ticket} more.', show: 'score', if: 'laugh' },
      { id: 'begin', say: 'There will be {rounds|question}. Lie well. Let the game... begin.' }
    ],
    phone: [
      'Read the question about the birthday pair.',
      'Write a fake answer that sounds true.',
      'Then pick the real answer from the list.'
    ]
  };

  /* Values: rounds, bdayRounds, clueSec, guessSec, bull, near, close, participation */
  N['tuned-in'] = {
    lines: [
      { id: 'open', say: 'Players. Your next game is... Tuned In.', show: 'title' },
      { id: 'premise', say: 'Some minds move on the same wavelength. Tonight, we find out whose.' },
      { id: 'psychic', say: 'Each round, one of you is the psychic. Only the psychic sees where the target hides on a spectrum. Cold to hot. Overrated to underrated.', show: 'steps' },
      { id: 'clue', say: 'The psychic has {clueSec|second} to give a clue. One word, or a few. Something that sits right where the target is.', show: 'steps' },
      { id: 'guess', say: 'Everyone else turns the dial on their phone. You have {guessSec|second}.', show: 'steps' },
      { id: 'score', say: 'Land on the bullseye and earn {bull|ticket}. Close earns {near|ticket}. Nearby, {close|ticket}. Any other guess earns {participation|ticket}.', show: 'score' },
      { id: 'psychic-pay', say: 'The psychic is paid on the room\'s average guess. So give a clue the whole room can read.', show: 'score' },
      { id: 'birthday', say: 'And {bdayRounds|spectrum} will be about the birthday pair. On those, a birthday person gives the clue.', show: 'steps', if: 'bdayRounds' },
      { id: 'begin', say: 'There will be {rounds|round}. Tune in. Let the game... begin.' }
    ],
    phone: [
      'If you are the psychic, your phone shows the target. Type a clue.',
      'Everyone else drags the dial to where the clue points.',
      'Closer earns more. The psychic earns on the room\'s average.'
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

  /* Choice interludes (games/choice.js). Each dilemma has its own line, played only when the
     interlude uses that dilemma; narrator.html lists them all so each can be recorded once.
     Values: seconds, reward, double (twice the reward), cap (most a Double can win), risk (0 unless
     losses are on), threshold (percent who must share), and share, double, jackpot, pot, pair,
     lifeline (on for the dilemma in play), plus shareLoss, doubleLoss, jackpotLoss, pairLoss,
     pairSafe, lifelineLoss for the lines about losing tickets. */
  N['choice'] = {
    lines: [
      { id: 'open', say: 'Players. Before the next game, the House offers you... a choice.', show: 'title' },
      { id: 'premise', say: 'Every one of you faces the same two doors. You choose alone. In secret.' },
      { id: 'share', say: 'Share, or keep. If at least {threshold} percent of you share, everyone earns {reward|ticket}, and those who kept earn one more. If too few share, only those who kept are paid. One ticket.', show: 'score', if: 'share' },
      { id: 'share-loss', say: 'And those who shared, when too few did, lose {risk|ticket}.', show: 'score', if: 'shareLoss' },
      { id: 'double', say: 'Double, or play it safe. The House is betting on your next game. Choose double and finish in the top half, and your tickets from that game are paid again. Up to {cap} more. Choose safe and finish in the bottom half, and the House pays you {reward|ticket} for your trouble.', show: 'score', if: 'double' },
      { id: 'double-loss', say: 'But double, and finish in the bottom half, and you lose {risk|ticket}.', show: 'score', if: 'doubleLoss' },
      { id: 'jackpot', say: 'Jackpot, or split. Choose split, and you earn one ticket. Choose jackpot, and if a quarter of the room or fewer are that greedy, each of you earns {double|ticket}. Any more, and the jackpot is gone.', show: 'score', if: 'jackpot' },
      { id: 'jackpot-loss', say: 'Reach for the jackpot and miss, and you lose {risk|ticket}.', show: 'score', if: 'jackpotLoss' },
      { id: 'pot', say: 'Chip in, or pocket. Pocket, and you take one ticket now. Chip in, and you take nothing, but the House puts {reward|ticket} into the pot. When the choices are in, the pot is split evenly between all of you. Even those who pocketed.', show: 'score', if: 'pot' },
      { id: 'pair', say: 'Split, or steal. You will be paired with another player. If you both split, each of you earns {reward|ticket}. If one of you steals, the thief takes {double|ticket}, and the other takes nothing.', show: 'score', if: 'pair' },
      { id: 'pair-safe', say: 'If you both steal, neither of you earns a thing.', show: 'score', if: 'pairSafe' },
      { id: 'pair-loss', say: 'If you both steal, you each lose {risk|ticket}.', show: 'score', if: 'pairLoss' },
      { id: 'lifeline', say: 'Lifeline, or bounty. Every lifeline gives one ticket to whoever sits in last place tonight. Choose bounty, and you earn {reward|ticket}. But only if fewer than half of you are hunting it.', show: 'score', if: 'lifeline' },
      { id: 'lifeline-loss', say: 'If half of you or more hunt the bounty, every hunter loses {risk|ticket}.', show: 'score', if: 'lifelineLoss' },
      { id: 'lock', say: 'You have {seconds|second} to choose on your phone. Lock it in. Nobody sees your choice... until the reveal.', show: 'steps' },
      { id: 'begin', say: 'Choose wisely.' }
    ],
    phone: [
      'Read the two options on the TV.',
      'Tap one on your phone and lock it in. Nobody sees it.',
      'Watch the TV for the reveal.'
    ]
  };

  /* Values: rounds, sec, practiceSec, hit, miss, cake, first, second, third, topHalf, participation */
  N['sharpshooter'] = {
    lines: [
      { id: 'open', say: 'Players. Your next game is... Sharpshooter.', show: 'title' },
      { id: 'premise', say: 'Tonight, the House tests your hands. Not your memory. Not your lies. Just your aim.' },
      { id: 'targets', say: 'Targets will appear on your phone. Tap them. Each hit scores {hit|point}. Each missed tap costs {miss|point}.', show: 'steps' },
      { id: 'fair', say: 'Every player faces the same targets, in the same order. There is no luck here.', show: 'steps' },
      { id: 'drills', say: 'Each round is a new drill. Gridshot. Flick, where faster hits score more. And then... do not shoot the cake. Shooting a cake costs {cake|point}.', show: 'steps' },
      { id: 'practice', say: 'First, a practice round of {practiceSec|second}. It pays nothing. Use it.', show: 'steps', if: 'practiceSec' },
      { id: 'score', say: 'Each round lasts {sec|second}. The sharpest shooter earns {first|ticket}. Every player in the top half earns at least {topHalf|ticket}. Everyone else, {participation|ticket}.', show: 'score' },
      { id: 'begin', say: 'There will be {rounds|round}. Steady hands. Let the game... begin.' }
    ],
    phone: [
      'Hold your phone upright. Tap every target.',
      'Missed taps cost points. Faster is better.',
      'Everyone gets the same targets. In the last drill, spare the cakes.'
    ]
  };

  /* Values: draws, keep (best draws that count), practiceDraws, to, first, topHalf, participation, finalist, champion */
  N['quick-draw'] = {
    lines: [
      { id: 'open', say: 'Players. Your next game is... Quick Draw.', show: 'title' },
      { id: 'premise', say: 'In the House, hesitation is fatal. And so is impatience.' },
      { id: 'wait', say: 'Your phone will say WAIT. Then it will flash: BING. Tap the moment you see it. Your phone times you to the millisecond.', show: 'steps' },
      { id: 'fakes', say: 'But the House lies. Other words will flash. BONG. BLING. Tap on a fake, or tap too early, and that draw is a foul.', show: 'steps' },
      { id: 'heat', say: 'Everyone plays the heat together. {draws|draw}. Your best {keep} count.', show: 'steps' },
      { id: 'practice', say: 'First, {practiceDraws|draw} of practice, for nothing.', show: 'steps', if: 'practiceDraws' },
      { id: 'score', say: 'The fastest hand in the heat earns {first|ticket}. Every player in the top half, at least {topHalf|ticket}. Everyone else, {participation|ticket}.', show: 'score' },
      { id: 'final', say: 'Then the two fastest face each other, here, on the big screen. First to {to|win}. Each finalist earns {finalist|ticket}. The champion earns {champion|ticket} more.', show: 'score' },
      { id: 'begin', say: 'Hands off your screens. Let the game... begin.' }
    ],
    phone: [
      'Wait for BING! Then tap as fast as you can.',
      'Fake words flash too. Tapping on one, or tapping early, is a foul.',
      'The two fastest play a final on the TV.'
    ]
  };

  /* Values: rounds, sec, practiceSec, right, wrong, first, topHalf, participation */
  N['shape-shift'] = {
    lines: [
      { id: 'open', say: 'Players. Your next game is... Shape Shift.', show: 'title' },
      { id: 'premise', say: 'Some minds see only what is in front of them. Tonight, the House asks you to see around corners.' },
      { id: 'turned', say: 'A shape appears. Below it, four more. Only one is the same shape, turned. The others are its reflection. Find the true one.', show: 'steps' },
      { id: 'stack', say: 'Or a pile of blocks appears. Count every one. Nothing floats, so the hidden blocks count too.', show: 'steps' },
      { id: 'speed', say: 'Answer as many as you can in {sec|second}. A right answer scores {right|point}. A wrong one costs {wrong|point}, and locks you out for a moment.', show: 'steps' },
      { id: 'practice', say: 'First, {practiceSec|second} of practice, for nothing.', show: 'steps', if: 'practiceSec' },
      { id: 'score', say: 'The sharpest mind earns {first|ticket}. Every player in the top half earns at least {topHalf|ticket}. Everyone else, {participation|ticket}.', show: 'score' },
      { id: 'begin', say: 'There will be {rounds|round}. Look carefully. Let the game... begin.' }
    ],
    phone: [
      'Find the shape that is only turned, not flipped.',
      'Or count every block in the pile, hidden ones too.',
      'Right answers score. Wrong ones cost points and lock you out for a second.'
    ]
  };

  if (typeof window !== 'undefined') window.HOB_NARRATION = N;
  if (typeof module !== 'undefined') module.exports = N;
})();
