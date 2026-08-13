/* quest.js — Chapter I: "The Blight of Hollowbrook".
   Holds the objective chain, all NPC dialogue and the story triggers. */
'use strict';

const Quest = (() => {

  const STAGES = [
    { id: 0, obj: 'Speak with Elder Maera in Hollowbrook.' },
    { id: 1, obj: 'Search the Wildwood for the source of the blight.' },
    { id: 2, obj: 'Take the Barrow Key from Rask the Cutter.' },
    { id: 3, obj: 'Enter the Barrow beneath the northern hills.' },
    { id: 4, obj: 'Descend to the Deep Cell and destroy the Rotting Warden.' },
    { id: 5, obj: 'Return to Elder Maera with the Warden\'s Seal.' },
    { id: 6, obj: 'Chapter I complete.' }
  ];

  const INTRO = [
    'HOLLOWBROOK — the last harvest before the frosts.',
    'For three nights the well has run green, and the sheep in the high field have not come home.',
    'The Wildwood is full of things that were not there in spring.',
    'You are Aldric, the ferrier\'s child, and the only one in the village who still owns a sword.',
    'Elder Maera has sent word. She is waiting.'
  ];

  const OUTRO = [
    'The green light goes out of the Barrow, and does not come back.',
    'By morning the well at Hollowbrook runs clear. Two of the lost sheep wander in from the high field, thin and stupid and alive.',
    'Maera burns the Warden\'s Seal in the square. The smoke goes up straight, which she says is a good sign, and she would know.',
    'But the Barrow went down further than you walked. Something built that cell — and something sealed it.',
    'END OF CHAPTER I'
  ];

  /* Dialogue entries are functions of the game state so they can react to
     progress. Each returns { lines, then } — `then` runs when the box closes. */
  const DIALOGUE = {

    maera(G) {
      const q = G.quest;
      if (q.stage === 0) {
        return {
          lines: [
            'Aldric. Good. I was beginning to think I would have to walk down there myself.',
            'The well runs green. The Fenwick boy swears he saw a man made of sticks walking the north trail at dusk.',
            'Sticks. In my experience it is never sticks.',
            'Something in the Wildwood has soured, and it is creeping down the water to us.',
            'Go north through the gate. Follow the trail. Find me a cause I can put a name to.',
            'Take this — thirty crowns from the village chest. Buy a draught from Tilda before you go. Do not argue.'
          ],
          then: g => {
            g.quest.stage = 1;
            g.player.gold += 30;
            g.player.give('potion_hp', 1);
            g.questAdvanced('Search the Wildwood');
          }
        };
      }
      if (q.stage === 1 || q.stage === 2) {
        return { lines: [
          'North gate, Aldric. Corwin will let you through.',
          'And keep to the trail — the wood is deeper than it looks from here.'
        ] };
      }
      if (q.stage === 3 || q.stage === 4) {
        return { lines: [
          'The Barrow. Of course it is the Barrow.',
          'My grandmother said the barrow-hill was sealed for a reason, and she said it the way you say a thing you were told and never questioned.',
          'Go carefully. Come back at all.'
        ] };
      }
      if (q.stage === 5) {
        return {
          lines: [
            'You are grey as ash and you smell like a drowned church. Sit down.',
            '...',
            'This is the Warden\'s Seal? Hm. Older work than the Barrow above it.',
            'You did what I asked and more, and I do not think I will sleep better for it.',
            'The well runs clear again. That is what the village will hear, and that is enough for the village.',
            'Rest, Aldric. There is more under that hill, and it is not going anywhere.'
          ],
          then: g => {
            g.quest.stage = 6;
            g.player.gold += 300;
            g.player.addXp(400, g);
            g.endChapter();
          }
        };
      }
      return { lines: [
        'Chapter\'s done, Aldric. Go and be bored for a while — you have earned it.',
        'The Wildwood still has teeth, if you want them.'
      ] };
    },

    corwin(G) {
      const q = G.quest;
      if (q.stage === 0) {
        return { lines: [
          'Gate stays shut till Maera says otherwise. Go and see her — she\'s up past the statue.',
          'And don\'t give me that look. I have a spear and a schedule.'
        ] };
      }
      if (q.stage >= 5) {
        return { lines: [
          'Whatever you did up there, the water\'s clean. My wife made me say thank you.',
          'So. Thank you.'
        ] };
      }
      return { lines: [
        'Gate\'s open. Mind the trail forks — left goes up to the old barrow-hill, right goes to nothing good.',
        'I patrolled that wood for nine years. I would not patrol it now.'
      ] };
    },

    bram(G) {
      const lines = G.quest.stage >= 5
        ? ['That cleaver you\'re carrying — I\'d not put my mark on it, but I\'ll not argue with the edge either.',
           'Anything you need, it\'s yours at cost.']
        : ['You\'re Aldric. You\'ve got your father\'s blade and none of his sense.',
           'That thing\'s a butter knife with ambitions. I\'ve better, if you\'ve coin.',
           'Armour too. Leather won\'t stop a wolf but it\'ll make it think.'];
      return { lines, then: g => g.openShop('smith') };
    },

    tilda(G) {
      const lines = G.quest.stage === 0
        ? ['Draughts, vials, rope, lamp oil, opinions. Two of those are free.',
           'You\'re going north, aren\'t you. Everyone\'s going north.']
        : ['Back in one piece. That\'s more than the last three.',
           'Stock up. Whatever it is out there, it isn\'t getting politer.'];
      return { lines, then: g => g.openShop('general') };
    },

    nia(G) {
      const q = G.quest;
      if (q.stage >= 6) return { lines: ['You KILLED it? Was it big? Was it bigger than the mill?', 'It was bigger than the mill. I\'m telling everyone.'] };
      if (q.stage >= 3) return { lines: ['My mum says the barrow-hill eats people.', 'If it eats you can I have your house?'] };
      return { lines: [
        'The well went green and Da said a word I\'m not allowed to say.',
        'I threw a stone in and it went *plop* instead of *plink*. That\'s wrong. Stones go *plink*.'
      ] };
    },

    jorun(G) {
      const q = G.quest;
      if (q.stage <= 1) {
        return { lines: [
          'Forty years I\'ve run trap-lines in that wood. I know every deer path and every bad smell in it.',
          'There\'s men camped up the north-east fork. Not woodsmen. They\'ve got a fire going where no sensible man builds one.',
          'And the north-west — the old barrow. Someone\'s cleared the grate. Someone with a key.',
          'Put those two facts next to each other and see what you get.'
        ], then: g => { g.quest.flags.jorunTold = true; } };
      }
      if (q.stage === 2) return { lines: ['Rask, they call him. Cutter. He\'ll have the key on him — men like that don\'t delegate.'] };
      if (q.stage >= 5) return { lines: [
        'You went down into it and came back up. I\'ll drink to that and not ask questions.',
        'The wood\'s quieter today. Not quiet. Quieter.'
      ] };
      return { lines: ['Barrow\'s open, then. Watch the floor as much as the dark — that\'s where they wait.'] };
    },

    strayDog(G) {
      return { lines: ['The dog looks at you with enormous, uncomplicated confidence.', 'It follows you three steps, loses interest, and lies down in the trail.'] };
    }
  };

  const SIGNS = {
    north:  ['HOLLOWBROOK NORTH GATE', 'Beyond: the Wildwood.', 'Travellers are advised to travel elsewhere.'],
    market: ['MARKET ROW', 'Tilda — sundries & draughts.', 'Bram Ironhand — arms, mail, honest work.'],
    barrow: ['BARROW OF HOLLOWBROOK', 'SEALED BY ORDER OF THE VALE, YEAR 411', 'The seal has been cut away. Recently.']
  };

  /** Text shown when the player reaches a place for the first time. */
  const AREA_INTRO = {
    wild:   'THE WILDWOOD — the trail forks north-west to the barrow-hill, north-east to smoke.',
    crypt1: 'BARROW OF HOLLOWBROOK — UPPER VAULT. The air tastes of coins and standing water.',
    crypt2: 'THE DEEP CELL. Something down here is still breathing.'
  };

  function dialogueFor(npc, G) {
    const fn = DIALOGUE[npc.id];
    if (!fn) return { lines: ['...'] };
    const d = fn(G);
    d.speaker = npc.name;
    d.sprite = npc.sprite;
    return d;
  }

  function objective(G) {
    return (STAGES[G.quest.stage] || STAGES[6]).obj;
  }

  /** Story triggers fired by the game loop. */
  function onEnemyKilled(e, G) {
    if (e.bossTag === 'chief' && G.quest.stage <= 2) {
      G.quest.stage = 2;
      G.quest.flags.chiefDead = true;
      // the key drops as a physical pickup so the player has to grab it
      G.dropItem('key_barrow', e.x, e.y);
      G.toast('Rask drops a black iron key.');
    }
    if (e.bossTag === 'warden' && G.quest.stage <= 4) {
      G.quest.stage = 5;
      G.quest.flags.wardenDead = true;
      G.player.give('warden_seal', 1);
      G.dropItem('weapon_2', e.x - 14, e.y);
      G.dropItem('amulet_ember', e.x + 14, e.y);
      G.questAdvanced('Return to Elder Maera');
    }
  }

  function onEnterMap(id, G) {
    if (id === 'wild' && G.quest.stage < 1) G.quest.stage = 1;
    if (id === 'crypt1' && G.quest.stage < 4) {
      G.quest.stage = 4;
      G.questAdvanced('Destroy the Rotting Warden');
    }
    if (!G.quest.flags['seen_' + id] && AREA_INTRO[id]) {
      G.quest.flags['seen_' + id] = true;
      G.banner(AREA_INTRO[id]);
    }
  }

  function onPickup(itemId, G) {
    if (itemId === 'key_barrow' && G.quest.stage < 3) {
      G.quest.stage = 3;
      G.questAdvanced('Enter the Barrow');
    }
  }

  return { STAGES, INTRO, OUTRO, SIGNS, dialogueFor, objective, onEnemyKilled, onEnterMap, onPickup };
})();
