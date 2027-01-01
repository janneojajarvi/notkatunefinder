// Copyright: Janne Ojajärvi
// www.janneojajarvi.com
//
// NotkaTune Finder
// Käyttöliittymä ja toiminnot on mallinnettu harptune-työkalusta
// (HarpTune Finder), mutta huuliharppuvalinnan sijaan kappaleet
// transponoidaan automaattisesti Notka-haitarin säveliin mahdollisimman
// sopivaksi. Pisteytys noudattaa pitkistool-työkalun Hae 5 -haun
// periaatteita: vain melodiarivit parsitaan, pitkät, tahdin alussa olevat
// ja fraasin päättävät sävelet painavat enemmän, ja erilaisista
// ongelmasävelistä tulee lisäpisteitä. Transponointi (sävelaskel ja
// oktaavi yhdessä) valitaan samalla pisteytyksellä.

'use strict';

/* ------------------------------------------------------------------ */
/* Notka-haitarin sävelet                                              */
/* ------------------------------------------------------------------ */

// Gb3 Ab3 Bb3 Cb4 Db4 D4 Eb4 F4 Gb4 Ab4 Bb4 Cb5 Db5 Eb5 F5 Gb5 Ab5 Bb5 Cb6
var NOTKA_NOTES = [
    { midi: 54, name: 'Gb3' }, { midi: 56, name: 'Ab3' },
    { midi: 58, name: 'Bb3' }, { midi: 59, name: 'Cb4' },
    { midi: 61, name: 'Db4' }, { midi: 62, name: 'D4' },
    { midi: 63, name: 'Eb4' }, { midi: 65, name: 'F4' },
    { midi: 66, name: 'Gb4' }, { midi: 68, name: 'Ab4' },
    { midi: 70, name: 'Bb4' }, { midi: 71, name: 'Cb5' },
    { midi: 73, name: 'Db5' }, { midi: 75, name: 'Eb5' },
    { midi: 77, name: 'F5' },  { midi: 78, name: 'Gb5' },
    { midi: 80, name: 'Ab5' }, { midi: 82, name: 'Bb5' },
    { midi: 83, name: 'Cb6' }
];
var NOTKA_MIDI_SET = {};
NOTKA_NOTES.forEach(function (n) { NOTKA_MIDI_SET[n.midi] = n.name; });
var NOTKA_MIN = NOTKA_NOTES[0].midi;
var NOTKA_MAX = NOTKA_NOTES[NOTKA_NOTES.length - 1].midi;
var NOTKA_CENTER = (NOTKA_MIN + NOTKA_MAX) / 2;

// Alennusmerkintöjä suosiva sävelnimistö (Notka on Gb-soitin).
var FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

function midiName(midi) {
    if (NOTKA_MIDI_SET[midi]) return NOTKA_MIDI_SET[midi];
    var pc = ((midi % 12) + 12) % 12;
    return FLAT_NAMES[pc] + (Math.floor(midi / 12) - 1);
}

/* ------------------------------------------------------------------ */
/* ABC:n melodian parsinta (pitkistoolin Hae 5 -parsijan pohjalta)     */
/* ------------------------------------------------------------------ */

var SEMITONES = {
    'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5,
    'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10,
    'Bb': 10, 'B': 11, 'Cb': 11, 'Fb': 4, 'E#': 5, 'B#': 0
};

// Sävellajin etumerkit juuren ja moodin perusteella.
function keyAccidentals(root, mode) {
    var val = SEMITONES[root];
    if (val === undefined) return {};
    mode = (mode || '').toLowerCase();
    if (mode.indexOf('min') !== -1 || mode === 'm') val += 3;
    else if (mode.indexOf('dor') !== -1) val -= 2;
    else if (mode.indexOf('mix') !== -1) val -= 7;
    else if (mode.indexOf('lyd') !== -1) val -= 5;
    else if (mode.indexOf('phr') !== -1) val -= 4;
    else if (mode.indexOf('loc') !== -1) val -= 1;
    // Suhteellinen duuri valitaan vähäetumerkkisempänä enharmonisena
    // vastineena (esim. Eb-doorisen suhteellinen duuri on Db, ei C#),
    // muuten etumerkit osuvat vääriin sävelkirjaimiin.
    var rel = FLAT_NAMES[((val % 12) + 12) % 12];
    var sharpsOrder = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
    var flatsOrder = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
    var sharpCounts = { 'G': 1, 'D': 2, 'A': 3, 'E': 4, 'B': 5, 'F#': 6, 'C#': 7 };
    var flatCounts = { 'F': 1, 'Bb': 2, 'Eb': 3, 'Ab': 4, 'Db': 5, 'Gb': 6, 'Cb': 7 };
    var acc = {};
    var i;
    if (sharpCounts[rel]) {
        for (i = 0; i < sharpCounts[rel]; i++) acc[sharpsOrder[i]] = 1;
    } else if (flatCounts[rel]) {
        for (i = 0; i < flatCounts[rel]; i++) acc[flatsOrder[i]] = -1;
    }
    return acc;
}

// Poimii K:-rivin juuren ja moodin. Pieni kirjain (K:g) tulkitaan molliksi,
// H tulkitaan B:ksi. Palauttaa null, jos sävellajia ei tunnisteta.
function parseKey(abc) {
    if (!abc) return null;
    var m = abc.match(/^K:[ \t]*([A-Ha-h][#b]?)[ \t]*([A-Za-z]*)/m);
    if (!m) return null;
    var root = m[1];
    var mode = (m[2] || '').toLowerCase();
    if (root === root.toLowerCase() && !mode) mode = 'm';
    root = root.charAt(0).toUpperCase() + root.slice(1);
    if (root.charAt(0) === 'H') root = 'B' + root.slice(1);
    if (SEMITONES[root] === undefined) return null;
    return { root: root, mode: mode, label: root + mode };
}

function modeSuffix(mode) {
    mode = (mode || '').toLowerCase();
    if (mode.indexOf('dor') !== -1) return 'dor';
    if (mode.indexOf('mix') !== -1) return 'mix';
    if (mode.indexOf('lyd') !== -1) return 'lyd';
    if (mode.indexOf('phr') !== -1) return 'phr';
    if (mode.indexOf('loc') !== -1) return 'loc';
    if (mode.indexOf('min') !== -1 || mode === 'm') return 'm';
    return '';
}

// Transponoidun sävellajin nimi alennusmerkinnöillä (esim. G -1 -> Gb).
function transposedKeyLabel(key, shift) {
    if (!key) return '-';
    var pc = (((SEMITONES[key.root] + shift) % 12) + 12) % 12;
    return FLAT_NAMES[pc] + modeSuffix(key.mode);
}

// Erottaa melodiastemman rivit: V:1, tai ensimmäinen nimetty stemma,
// jos V:1-stemmaa ei ole. Otsikoiden, sanoitusten ja huomautusten
// kirjaimia ei lasketa nuoteiksi.
function melodyBodyLines(abc) {
    if (!abc) return [];
    abc = abc.replace(/\\\\n/g, '\n').replace(/\\n/g, '\n').replace(/\\\//g, '/');
    var voiceIds = [];
    var voiceRe = /(?:^|\[)V:\s*([^\s\]]+)/gm;
    var vm0;
    while ((vm0 = voiceRe.exec(abc)) !== null) {
        if (voiceIds.indexOf(vm0[1]) === -1) voiceIds.push(vm0[1]);
    }
    var melodyVoice = voiceIds.indexOf('1') !== -1 ? '1' : (voiceIds[0] || '1');
    var lines = [];
    var inMusic = false;
    var currentVoice = melodyVoice;
    abc.split('\n').forEach(function (line) {
        if (/^K:/.test(line)) { inMusic = true; return; }
        if (!inMusic) return;
        if (line.indexOf('%%') === 0) return;
        var voiceHeader = line.match(/^V:\s*(\S+)/);
        if (voiceHeader) { currentVoice = voiceHeader[1]; return; }
        if (/^[A-Za-z]:/.test(line)) return; // w:/W: sanoitukset ym.
        var parts = line.split(/(\[V:[^\]]*\])/);
        var kept = '';
        parts.forEach(function (part) {
            var vm = part.match(/^\[V:\s*([^\s\]]+)/);
            if (vm) { currentVoice = vm[1]; return; }
            if (currentVoice === melodyVoice) kept += part;
        });
        if (!kept.trim()) return;
        kept = kept.replace(/%\d+/g, '');   // vanhan aineiston tahtinumerot
        kept = kept.replace(/%.*$/, '');    // kommentit
        if (kept.trim()) lines.push(kept);
    });
    return lines;
}

function parseDuration(str, unit) {
    if (!str) return unit;
    if (str.indexOf('/') !== -1) {
        var parts = str.split('/');
        var num = parts[0] ? parseInt(parts[0], 10) : 1;
        var den = parts[1] ? parseInt(parts[1], 10) : 2;
        return unit * num / den;
    }
    return unit * parseInt(str, 10);
}

// Parsii ABC:stä melodian: MIDI-sävelkorkeudet (C4 = 60), kestot
// neljäsosina, sijainti tahdissa ja fraasinpäätökset.
// Palauttaa null, jos K:-rivi puuttuu tai melodiaa ei löydy.
function parseMelody(abc) {
    if (!abc) return null;
    var key = parseKey(abc);
    if (!key) return null;
    var kacc = keyAccidentals(key.root, key.mode);
    var lMatch = abc.match(/^L:\s*1\/(\d+)/m);
    var unit = lMatch ? 4 / parseInt(lMatch[1], 10) : 0.5;
    var meterMatch = abc.match(/^M:\s*(.*)$/m);
    var meter = meterMatch ? meterMatch[1].trim() : '4/4';
    var beat = 1.0;
    if (meter === '6/8' || meter === '9/8' || meter === '12/8' || meter === '3/8') {
        beat = 1.5;
    } else {
        var mm = meter.match(/^(\d+)\/(\d+)/);
        if (mm) beat = 4 / parseInt(mm[2], 10);
    }

    var s = melodyBodyLines(abc).join('\n')
        .replace(/"[^"]*"/g, '')            // sointumerkit ja huomiot
        .replace(/![^!]*!/g, '')            // koristeet
        .replace(/\[(?![Kk]:)[A-Za-z]:[^\]]*\]/g, ''); // muut rivinsisäiset kentät

    var BASE = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71 };
    var notes = [];
    var barAcc = {};
    var bar = 0, pos = 0.0;
    var pendingFactor = 1.0;
    var tupletLeft = 0, tupletFactor = 1.0;
    var grace = false;

    function pitchOf(noteStr) {
        var m = noteStr.match(/^(\^\^|__|[\^_=])?([A-Ga-g])([,']*)/);
        var acc = m[1], letter = m[2], octs = m[3];
        var v = BASE[letter.toUpperCase()] + (letter === letter.toLowerCase() ? 12 : 0);
        for (var i = 0; i < octs.length; i++) v += (octs[i] === "'") ? 12 : -12;
        var accKey = letter.toUpperCase() + '_' + Math.floor(v / 12);
        if (acc) {
            var delta = { '^': 1, '^^': 2, '_': -1, '__': -2, '=': 0 }[acc];
            barAcc[accKey] = delta;
            v += delta;
        } else if (barAcc[accKey] !== undefined) {
            v += barAcc[accKey];
        } else if (kacc[letter.toUpperCase()]) {
            v += kacc[letter.toUpperCase()];
        }
        return v;
    }

    function addNote(pitch, dur, isGrace) {
        var d = dur * pendingFactor;
        if (tupletLeft > 0) { d *= tupletFactor; tupletLeft--; }
        pendingFactor = 1.0;
        if (d <= 0) return null; // nollakestoiset = toinen ääni, ei melodiaa
        if (isGrace) d = Math.min(d, unit * 0.25);
        var prev = notes[notes.length - 1];
        if (prev && prev.tieNext && prev.pitch === pitch && !isGrace) {
            prev.dur += d;
            prev.tieNext = false;
            pos += d;
            return prev;
        }
        var n = { pitch: pitch, dur: d, pos: pos, bar: bar, grace: !!isGrace, tieNext: false, phraseEnd: false };
        notes.push(n);
        pos += d;
        return n;
    }

    var tokenRe = /(\[K:[^\]]*\])|(\|\||:\||\|:|::|\||\[\d|\])|(\(\d+(?::\d+){0,2})|(>+|<+)|([{}])|(\[[^\]]+\](?:\d+(?:\/\d*)?|\/\d*)?-?)|((?:\^\^|__|[\^_=])?[A-Ga-g][,']*(?:\d+(?:\/\d*)?|\/\d*)?-?)|([zxZX](?:\d+(?:\/\d*)?|\/\d*)?)|(.)/g;
    var m;
    while ((m = tokenRe.exec(s)) !== null) {
        if (m[1]) { // sävellajin vaihdos
            var km = m[1].match(/^\[K:\s*([A-Ga-g][b#]?)[ \t]*([A-Za-z]*)/);
            if (km) {
                var kRoot = km[1].charAt(0).toUpperCase() + km[1].slice(1);
                kacc = keyAccidentals(kRoot, (km[2] || '').toLowerCase());
                barAcc = {};
            }
        } else if (m[2]) { // tahtiviiva
            if (m[2] === ']') continue;
            if (notes.length && (m[2] === '||' || m[2] === ':|' || m[2] === '::' || m[2][0] === '[')) {
                notes[notes.length - 1].phraseEnd = true;
            }
            bar++; pos = 0.0; barAcc = {};
        } else if (m[3]) { // trioli ym.
            var num = parseInt(m[3].substring(1).split(':')[0], 10);
            tupletLeft = num;
            tupletFactor = { 2: 1.5, 3: 2 / 3, 4: 0.75, 5: 0.8, 6: 2 / 3, 7: 6 / 7, 8: 0.75, 9: 2 / 3 }[num] || 1.0;
        } else if (m[4]) { // pisteellinen rytmi > <
            var k = m[4].length;
            var prevN = notes[notes.length - 1];
            if (m[4][0] === '>') {
                if (prevN) { var extra = prevN.dur * (1 - Math.pow(0.5, k)); prevN.dur += extra; pos += extra; }
                pendingFactor = Math.pow(0.5, k);
            } else {
                if (prevN) { var cut = prevN.dur * (1 - Math.pow(0.5, k)); prevN.dur -= cut; pos -= cut; }
                pendingFactor = 2 - Math.pow(0.5, k);
            }
        } else if (m[5]) { // korusävelet { }
            grace = (m[5] === '{');
        } else if (m[6]) { // sointu: melodia = ylin sävel
            var inner = m[6];
            var chordTie = inner.charAt(inner.length - 1) === '-';
            var durM = inner.match(/\](\d+(?:\/\d*)?|\/\d*)?-?$/);
            var chordDur = parseDuration(durM ? durM[1] : '', unit);
            var pitches = (inner.substring(1, inner.indexOf(']'))
                .match(/(?:\^\^|__|[\^_=])?[A-Ga-g][,']*/g) || []).map(pitchOf);
            if (pitches.length) {
                var addedChord = addNote(Math.max.apply(null, pitches), chordDur, grace);
                if (addedChord && chordTie) addedChord.tieNext = true;
            }
        } else if (m[7]) { // nuotti
            var ns = m[7];
            var tie = ns.charAt(ns.length - 1) === '-';
            var core = tie ? ns.substring(0, ns.length - 1) : ns;
            var ndurM = core.match(/[,']*(\d+(?:\/\d*)?|\/\d*)?$/);
            var ndur = parseDuration(ndurM ? ndurM[1] : '', unit);
            var added = addNote(pitchOf(core), ndur, grace);
            if (added && tie) added.tieNext = true;
        } else if (m[8]) { // tauko
            var rdurM = m[8].match(/(\d+(?:\/\d*)?|\/\d*)?$/);
            pos += parseDuration(rdurM ? rdurM[1] : '', unit) * pendingFactor;
            pendingFactor = 1.0;
        }
        // muut merkit ohitetaan
    }
    if (!notes.length) return null;
    notes[notes.length - 1].phraseEnd = true;
    return { key: key, meter: meter, beat: beat, notes: notes, bars: bar };
}

/* ------------------------------------------------------------------ */
/* Sopivuuspisteytys ja paras transponointi                            */
/* ------------------------------------------------------------------ */

// Pisteyttää yhden transponoinnin (shift puolisävelaskelina).
// Pienempi pistemäärä on parempi; 0 = kaikki sävelet sopivat Notkalle.
function scoreShift(parsed, shift) {
    var notes = parsed.notes;
    var num = 0.0, den = 0.0;
    var fitCount = 0, fitDur = 0.0, totalDur = 0.0;
    var problems = {};       // midi -> lukumäärä
    var problemClasses = {}; // sävelluokka -> true
    var minMidi = Infinity, maxMidi = -Infinity;

    notes.forEach(function (n) {
        var midi = n.pitch + shift;
        if (midi < minMidi) minMidi = midi;
        if (midi > maxMidi) maxMidi = midi;
        totalDur += n.dur;

        var w = Math.sqrt(Math.max(n.dur, 0.01));
        if (n.grace) w *= 0.25;
        if (Math.abs(n.pos) < 1e-6) w *= 1.4;
        else if (Math.abs(n.pos / parsed.beat - Math.round(n.pos / parsed.beat)) < 1e-6) w *= 1.15;
        if (n.phraseEnd) w *= 2.0;

        var c;
        if (NOTKA_MIDI_SET[midi]) {
            c = 0;
            fitCount++;
            fitDur += n.dur;
        } else {
            var dist = Math.min.apply(null, NOTKA_NOTES.map(function (nn) {
                return Math.abs(midi - nn.midi);
            }));
            c = 1.0 + 0.35 * (dist - 1);
            if (midi < NOTKA_MIN || midi > NOTKA_MAX) c += 0.75; // alueen ulkopuolella
            problems[midi] = (problems[midi] || 0) + 1;
            problemClasses[((midi % 12) + 12) % 12] = true;
        }
        num += w * c;
        den += w;
    });

    var base = den ? 100 * num / den : 999;
    var distinct = Object.keys(problemClasses).length;
    // Pieni suositus pienelle transponoinnille, soitinalueen keskelle ja
    // vähäetumerkkiselle sävellajille, jotta tasatilanteessa valinta on
    // luonnollinen: jo valmiiksi sopivaa kappaletta ei siirretä turhaan,
    // eikä äärirekisteriä valita ilman syytä.
    var centerDist = Math.abs((minMidi + maxMidi) / 2 - NOTKA_CENTER);
    var keyPenalty = 0;
    if (parsed.key) {
        var relPc = ((SEMITONES[parsed.key.root] + shift) % 12 + 12) % 12;
        var mode = parsed.key.mode || '';
        if (mode.indexOf('min') !== -1 || mode === 'm') relPc = (relPc + 3) % 12;
        else if (mode.indexOf('dor') !== -1) relPc = (relPc + 10) % 12;
        else if (mode.indexOf('mix') !== -1) relPc = (relPc + 5) % 12;
        else if (mode.indexOf('lyd') !== -1) relPc = (relPc + 7) % 12;
        else if (mode.indexOf('phr') !== -1) relPc = (relPc + 8) % 12;
        else if (mode.indexOf('loc') !== -1) relPc = (relPc + 1) % 12;
        // Etumerkkien määrä suhteellisessa duurissa (C=0 ... Gb/F#=6)
        var accidentalCounts = [0, 5, 2, 3, 4, 1, 6, 1, 4, 3, 2, 5];
        keyPenalty = 0.015 * accidentalCounts[relPc];
    }
    // Hyvin lyhyet tai lähes tyhjät nuotit (esim. yksi sävel ja taukoja)
    // eivät saa nousta hakutulosten kärkeen pelkällä 100 %:n sopivuudella.
    var shortPenalty = notes.length < 16 ? (16 - notes.length) * 0.5 : 0;
    var score = base + 0.4 * distinct + 0.02 * Math.abs(shift) +
        0.01 * centerDist + keyPenalty + shortPenalty;

    return {
        shift: shift,
        score: score,
        exact: fitCount === notes.length,
        fitPct: Math.round(100 * fitCount / notes.length),
        fitDurPct: totalDur ? Math.round(100 * fitDur / totalDur) : 0,
        fitCount: fitCount,
        noteCount: notes.length,
        problems: problems,
        minMidi: minMidi,
        maxMidi: maxMidi
    };
}

// Etsii parhaan transponoinnin välillä -24...+24 puolisävelaskelta.
function bestTranspose(parsed) {
    if (!parsed) return null;
    var best = null;
    for (var shift = -24; shift <= 24; shift++) {
        var sc = scoreShift(parsed, shift);
        if (!best || sc.score < best.score - 1e-9 ||
            (Math.abs(sc.score - best.score) <= 1e-9 &&
             Math.abs(sc.shift) < Math.abs(best.shift))) {
            best = sc;
        }
    }
    return best;
}

// Koko analyysi ABC-tekstille: paras transponointi ja sen tiedot.
function analyzeAbc(abc) {
    var parsed = parseMelody(abc);
    if (!parsed) return null;
    var best = bestTranspose(parsed);
    return { parsed: parsed, best: best };
}

function problemText(problems) {
    return Object.keys(problems)
        .map(Number)
        .sort(function (a, b) { return a - b; })
        .map(function (midi) { return midiName(midi) + '×' + problems[midi]; })
        .join(', ');
}

function countMeasures(abc) {
    var parsed = parseMelody(abc);
    return parsed ? parsed.bars : 0;
}

// Node-testausta varten; selaimessa tätä ei käytetä.
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        NOTKA_NOTES: NOTKA_NOTES,
        parseKey: parseKey,
        parseMelody: parseMelody,
        scoreShift: scoreShift,
        bestTranspose: bestTranspose,
        analyzeAbc: analyzeAbc,
        transposedKeyLabel: transposedKeyLabel,
        midiName: midiName,
        problemText: problemText
    };
}

/* ------------------------------------------------------------------ */
/* Käyttöliittymä (harptune-työkalun mallin mukaan)                    */
/* ------------------------------------------------------------------ */

if (typeof document !== 'undefined') {

var DATA_URLS = [
    'sessionSet01.js', 'esavelmat_kansantanssit.js', 'esavelmat_kansantanssit2.js',
    'esavelmat_kjs.js', 'chinese1.js', 'sessionSet05.js', 'sessionSet06.js',
    'sessionSet07.js', 'sessionSet08.js', 'sessionSet09.js', 'sessionSet10.js',
    'sessionSet11.js', 'sessionSet12.js', 'sessionSet13.js', 'sessionSet14.js',
    'sessionSet15.js', 'sessionSet16.js', 'sessionSet17.js', 'sessionSet18.js',
    'extrasetti5.js', 'esavelmat_ls1.js', 'esavelmat_ls2.js', 'esavelmat_ls3.js',
    'esavelmat_ls4.js', 'esavelmat_rs1.js', 'esavelmat_rs2.js',
    'esavelmat_rs2_laaja.js', 'suomitest3.js', 'richardrobinsonbook.js',
    'sekalaista01.js', 'FinnishTunes.js', 'FinnishTunes2.js',
    'fsfolkdiktning01.js', 'fsfolkdiktning02.js', 'swedish2.js', 'norway1.js',
    'dansk1.js', 'dansk2.js', 'dansk3.js', 'abctransposer1.js',
    'hardanger.js', 'nordbeck.js', 'esavelmat_hs1.js', 'bluesjazz.js',
    'folkwikiExtra.js', 'folkwikiSet1.js', 'folkwikiSet2.js', 'folkwikiSet3.js'
];

var translations = {
    fi: {
        settings: 'Säädöt & Toiminnot',
        filter: 'Suodatus:',
        filterExact: 'Vain täysin Notkalle sopivat (✅)',
        filterAll: 'Kaikki kappaleet (parhaat ensin)',
        searchPlaceholder: 'Hae biisiä...',
        play: '▶ Soita',
        favPlaceholder: '-- Omat suosikit ❤️ --',
        modalTitle: 'NotkaTune Finder – ohje',
        modalFooter: 'Pisteytys painottaa pitkiä, tahdin alussa olevia ja fraasin päättäviä säveliä, kuten pitkistool-työkalun Hae 5 -haku.',
        instr: [
            '<strong>Automaattinen transponointi:</strong> kappale siirretään sävellajiin ja oktaaviin, jossa mahdollisimman moni sävel osuu Notka-haitarin säveliin.',
            '<strong>Notkan sävelet:</strong> Gb3 Ab3 Bb3 Cb4 Db4 D4 Eb4 F4 Gb4 Ab4 Bb4 Cb5 Db5 Eb5 F5 Gb5 Ab5 Bb5 Cb6.',
            '<strong>Sopivuus %</strong> kertoo, kuinka moni melodian sävelistä löytyy Notkasta valitulla transponoinnilla. ✅ tarkoittaa, että kaikki sävelet sopivat.',
            '<strong>Suodatus:</strong> ”Vain täysin sopivat” näyttää vain ✅-kappaleet. ”Kaikki” järjestää tulokset parhaasta sopivuudesta alkaen.',
            '<strong>♭ −1 / ♯ +1 ja O− / O+</strong> muuttavat transponointia käsin. ✨ Auto palauttaa parhaan automaattisen valinnan.',
            '<strong>Lataa ABC</strong> tallentaa kappaleen transponoituna Notkan sävellajiin.',
            '<strong>🖨</strong> lataa nuottikuvan PDF-tiedostona tulostusta varten.'
        ],
        msgSearching: 'Haetaan...',
        msgLoadingLibrary: 'Kirjasto latautuu vielä, haku suoritetaan heti kun se on valmis...',
        msgRandomizing: 'Arvotaan sopivaa kappaletta...',
        msgNotFound: 'Ei löytynyt sopivaa biisiä, kokeile uudestaan.',
        msgNotFoundSrch: 'Ei löytynyt sopivia kappaleita.',
        msgSearchDone: 'Haku valmis!',
        msgFound: 'löytyi',
        msgTunes: 'kappaletta',
        msgDeleteConfirm: 'Poistetaanko',
        msgNoDownload: 'Ei ladattavaa sisältöä!',
        lib: 'Kirjasto & Haku',
        sources: 'Lähteet: TheSession, FolkWiki, eSävelmät ym.',
        search: 'Etsi',
        random: '🎲 Arvo',
        instrument: 'Soitin',
        tempo: 'Tempo (BPM)',
        delete: 'Poista',
        info: 'ℹ️ Ohje',
        placeholder: 'Kirjoita tai liitä ABC-koodi tähän...',
        statusKey: 'Sävellaji',
        statusTranspose: 'Transponointi',
        statusFit: 'Notka-sopivuus',
        statusProblems: 'Ongelmasävelet',
        shareBtn: '🔗 Jaa',
        downloadBtn: '📥 Lataa ABC',
        shareTitle: 'NotkaTune Finder',
        shareText: 'Löysin kätevän työkalun Notka-haitarikappaleiden etsintään automaattisella transponoinnilla!',
        shareCopy: 'Linkki kopioitu leikepöydälle!',
        loading: 'Ladataan nuotteja..',
        ready: 'Valmis!'
    },
    en: {
        settings: 'Settings & Functions',
        filter: 'Filter:',
        filterExact: 'Only tunes that fully fit the Notka (✅)',
        filterAll: 'All tunes (best fit first)',
        searchPlaceholder: 'Search tune...',
        play: '▶ Play',
        favPlaceholder: '-- My Saved Tunes 💟 --',
        modalTitle: 'NotkaTune Finder – Info',
        modalFooter: 'The scoring weights long notes, bar-initial notes and phrase endings, like the Hae 5 search in the pitkistool tool.',
        instr: [
            '<strong>Automatic transposition:</strong> the tune is moved to the key and octave where as many notes as possible fall on the Notka accordion notes.',
            '<strong>Notka notes:</strong> Gb3 Ab3 Bb3 Cb4 Db4 D4 Eb4 F4 Gb4 Ab4 Bb4 Cb5 Db5 Eb5 F5 Gb5 Ab5 Bb5 Cb6.',
            '<strong>Fit %</strong> tells how many melody notes are found on the Notka with the chosen transposition. ✅ means every note fits.',
            '<strong>Filter:</strong> “Only fully fitting” shows only ✅ tunes. “All” sorts the results by best fit first.',
            '<strong>♭ −1 / ♯ +1 and O− / O+</strong> change the transposition manually. ✨ Auto restores the best automatic choice.',
            '<strong>Download ABC</strong> saves the tune transposed to the Notka key.',
            '<strong>🖨</strong> downloads the notation as a PDF file for printing.'
        ],
        msgSearching: 'Searching...',
        msgLoadingLibrary: 'Library is still loading, the search will run as soon as it is ready...',
        msgRandomizing: 'Picking a random song...',
        msgNotFound: 'No suitable song found, try again.',
        msgNotFoundSrch: 'No matching songs found.',
        msgSearchDone: 'Search done!',
        msgFound: 'found',
        msgTunes: 'tunes',
        msgDeleteConfirm: 'Delete',
        msgNoDownload: 'Nothing to download!',
        lib: 'Library & Search',
        sources: 'Sources: TheSession, FolkWiki, eSävelmät etc.',
        search: 'Search',
        random: '🎲 Random',
        instrument: 'Instrument',
        tempo: 'Tempo (BPM)',
        delete: 'Delete',
        info: 'ℹ️ Info',
        placeholder: 'Type or paste ABC code here...',
        statusKey: 'Key',
        statusTranspose: 'Transposition',
        statusFit: 'Notka fit',
        statusProblems: 'Problem notes',
        shareBtn: '🔗 Share',
        downloadBtn: '📥 Download ABC',
        shareTitle: 'NotkaTune Finder',
        shareText: 'Check out this handy tool for finding Notka accordion tunes with automatic transposition!',
        shareCopy: 'Link copied to clipboard!',
        loading: 'Loading tunes..',
        ready: 'Ready!'
    }
};

function currentLang() {
    var lang = null;
    try { lang = localStorage.getItem('prefLang'); } catch (e) { /* ei tallennusta */ }
    return translations[lang] ? lang : 'fi';
}
function t() { return translations[currentLang()]; }

function escapeHtml(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
function signed(n) { return (n > 0 ? '+' : '') + n; }

var library = [];
var libraryReady = false;
var pendingAction = null;
var currentShift = 0;
var manualOverride = false;
var synthControl = null;
var lastVisualObj = null;
var lastRenderedAbc = '';
var lastTransposedAbc = null; // varmistettu transponoitu ABC tai null
var lastMidiTranspose = 0;    // äänen transponointi renderöinnin lisäksi
var searchToken = 0;

var els = {};
['abcInput', 'status-display', 'tempoRange', 'tempoDisplay', 'playBtn', 'stopBtn',
 'favoritesSelect', 'randomBtn', 'searchInput', 'searchBtn', 'searchResults',
 'filterSelect', 'transposeDisplay', 'octaveDisplay', 'tuneTitleDisplay',
 'loader-container', 'loader-bar', 'loader-percent', 'loader-text'
].forEach(function (id) { els[id] = document.getElementById(id); });

function setStatusText(text) {
    els['status-display'].textContent = text;
}

/* ---------------- Kirjaston lataus ---------------- */

async function loadLibrary() {
    var loaderContainer = els['loader-container'];
    var loaderBar = els['loader-bar'];
    var loaderPercent = els['loader-percent'];
    loaderContainer.style.display = 'block';
    els['loader-text'].textContent = t().loading + ' / Loading tunes...';

    var loaded = 0;
    var total = DATA_URLS.length;
    var allData = [];

    var promises = DATA_URLS.map(function (url) {
        return fetch(url)
            .then(function (res) {
                if (!res.ok) throw new Error(url + ': ' + res.status);
                return res.text();
            })
            .then(function (text) {
                var startIdx = text.indexOf('[');
                var endIdx = text.lastIndexOf(']');
                if (startIdx !== -1 && endIdx !== -1) {
                    // Tietokantatiedostot ovat muotoa: var nimi = [ {name, abc}, ... ];
                    var data = eval(text.substring(startIdx, endIdx + 1));
                    if (Array.isArray(data)) {
                        data.forEach(function (item) {
                            if (item && typeof item.abc === 'string') {
                                allData.push({
                                    name: item.name || tuneTitle(item.abc) || 'Nimetön',
                                    abc: item.abc,
                                    sourceFile: url
                                });
                            }
                        });
                    }
                }
            })
            .catch(function (err) {
                console.error('Virhe ladattaessa:', url, err);
            })
            .then(function () {
                loaded++;
                var percent = Math.round((loaded / total) * 100);
                loaderBar.style.width = percent + '%';
                loaderPercent.textContent = percent + '%';
            });
    });

    await Promise.all(promises);

    // Poistetaan täsmälleen samat kappaleet (sama nimi ja ABC).
    var seen = {};
    library = allData.filter(function (tune) {
        var key = tune.name + '\n' + tune.abc;
        if (seen[key]) return false;
        seen[key] = true;
        return true;
    });

    loaderPercent.textContent = t().ready + ' / Ready!';
    setTimeout(function () { loaderContainer.style.display = 'none'; }, 800);
    console.log('KAIKKI LADATTU:', library.length);

    libraryReady = true;
    if (pendingAction) {
        var action = pendingAction;
        pendingAction = null;
        action();
    } else if (!els.abcInput.value) {
        pickRandomTune();
    }
}

function tuneTitle(abc) {
    var m = (abc || '').match(/^T:\s*(.*)/m);
    return m ? m[1].trim() : '';
}

function tuneAnalysis(tune) {
    if (tune._analysis === undefined) {
        tune._analysis = (tune.abc && tune.abc.length <= 60000)
            ? analyzeAbc(tune.abc) : null;
    }
    return tune._analysis;
}

/* ---------------- Kappaleen näyttö ---------------- */

// Siistii ABC:n renderöintiä varten: poistetaan sivunmuotoiludirektiivit
// ja vanhat Q:-rivit, lisätään valittu tempo K:-rivin jälkeen.
function prepareAbc(abc, tempo) {
    var lines = abc.replace(/\\\\n/g, '\n').replace(/\\n/g, '\n').split('\n')
        .filter(function (line) {
            return line.indexOf('%%') !== 0 && !/^Q:/.test(line);
        });
    var out = [];
    var tempoAdded = false;
    lines.forEach(function (line) {
        out.push(line);
        if (!tempoAdded && /^K:/.test(line)) {
            out.push('Q:1/4=' + tempo);
            tempoAdded = true;
        }
    });
    return '%%abc-2.1\n%%pagewidth 21cm\n%%leftmargin 1cm\n%%rightmargin 1cm\n' +
        '%%barsperstaff 4\n%%stretchlast 1\n' + out.join('\n');
}

function processAbc() {
    var abc = els.abcInput.value;
    if (!abc.trim()) {
        document.getElementById('paper').innerHTML = '';
        els.tuneTitleDisplay.textContent = '';
        return null;
    }

    var title = tuneTitle(abc);
    els.tuneTitleDisplay.textContent = title;
    document.title = title ? title.replace(/[\/\\:\*\?"<>\|]/g, '_') : 'NotkaTune Finder';

    var analysis = analyzeAbc(abc);
    if (analysis && !manualOverride) {
        currentShift = analysis.best.shift;
    }

    // Tilarivi: sävellaji, transponointi ja sopivuus
    if (analysis) {
        var fit = scoreShift(analysis.parsed, currentShift);
        var problems = problemText(fit.problems);
        els['status-display'].innerHTML =
            '<span>' + escapeHtml(t().statusKey) + ': ' +
                escapeHtml(analysis.parsed.key.label) + ' → ' +
                escapeHtml(transposedKeyLabel(analysis.parsed.key, currentShift)) + '</span>' +
            '<span>' + escapeHtml(t().statusTranspose) + ': ' + signed(currentShift) + '</span>' +
            '<span>' + escapeHtml(t().statusFit) + ': ' +
                (fit.exact ? '✅ ' : '') + fit.fitPct + ' %</span>' +
            (problems
                ? '<span title="' + escapeHtml(t().statusProblems) + '">⚠️ ' +
                  escapeHtml(problems) + '</span>'
                : '');
    } else {
        setStatusText('-');
    }

    els.transposeDisplay.textContent = signed(currentShift);
    els.octaveDisplay.textContent = Math.trunc(currentShift / 12);
    els.tempoDisplay.textContent = els.tempoRange.value;

    lastRenderedAbc = prepareAbc(abc, els.tempoRange.value);
    if (typeof ABCJS === 'undefined') {
        document.getElementById('paper').innerHTML =
            '<p style="color:red; padding:15px;">ABCJS-kirjastoa ei voitu ladata. ' +
            'Tarkista verkkoyhteys ja lataa sivu uudelleen.</p>';
        lastVisualObj = null;
        lastTransposedAbc = null;
        return null;
    }

    // Renderöidään mieluiten transponoitu ABC-teksti: silloin nuotit
    // kirjoitetaan Notkan b-sävelnimillä (Gb, Ab, Bb, Cb...) eikä
    // enharmonisilla ylennysnimillä (F#, G#, A#...), jotka ABCJS:n
    // visualTranspose valitsisi. Transponoinnin tulos varmistetaan
    // vertaamalla melodian säveliä odotettuihin; jos ne eivät täsmää
    // (harvinaiset ABC-erikoisuudet), palataan visualTransposeen.
    var abcToRender = lastRenderedAbc;
    var visualTranspose = currentShift;
    lastTransposedAbc = null;
    lastMidiTranspose = currentShift;
    if (currentShift !== 0 && analysis && ABCJS.strTranspose && ABCJS.parseOnly) {
        try {
            var transposed = ABCJS.strTranspose(
                lastRenderedAbc, ABCJS.parseOnly(lastRenderedAbc), currentShift);
            var check = analyzeAbc(transposed);
            var expected = analysis.parsed.notes.map(function (n) {
                return n.pitch + currentShift;
            });
            var actual = check ? check.parsed.notes.map(function (n) {
                return n.pitch;
            }) : [];
            var pitchesMatch = expected.length === actual.length &&
                expected.every(function (p, i) { return p === actual[i]; });
            if (pitchesMatch) {
                abcToRender = transposed;
                visualTranspose = 0;
                lastTransposedAbc = transposed;
                lastMidiTranspose = 0;
            }
        } catch (e) {
            console.error('ABC-transponointi epäonnistui, käytetään visualTransposea:', e);
        }
    } else if (currentShift === 0) {
        lastTransposedAbc = lastRenderedAbc;
        lastMidiTranspose = 0;
    }

    var visualObj = ABCJS.renderAbc('paper', abcToRender, {
        responsive: 'resize',
        staffwidth: 740,
        wrap: { preferredMeasuresPerLine: 4, minSpacing: 1.3, maxSpacing: 2.5 },
        justified: true,
        visualTranspose: visualTranspose,
        add_classes: true,
        paddingtop: 35,
        paddingbottom: 30
    });
    lastVisualObj = visualObj && visualObj[0] ? visualObj[0] : null;
    return lastVisualObj;
}

function selectTune(abc, shift) {
    els.abcInput.value = abc;
    manualOverride = false;
    if (typeof shift === 'number') {
        // Analyysin valitsema transponointi säilytetään sellaisenaan.
        currentShift = shift;
        manualOverride = true;
        processAbc();
        manualOverride = false;
    } else {
        processAbc();
    }
}

/* ---------------- Haku ---------------- */

function extraInfo(tune) {
    var abc = tune.abc || '';
    var nameUpper = (tune.name || '').toUpperCase();
    function getField(field) {
        var m = abc.match(new RegExp('^' + field + ':\\s*(.*)', 'm'));
        return m ? m[1].trim() : '';
    }
    if (nameUpper.indexOf('KT1') === 0 || nameUpper.indexOf('RS1') === 0 ||
        nameUpper.indexOf('RS2') === 0) {
        return [getField('M'), getField('O')].filter(Boolean).join(', ');
    }
    if (nameUpper.indexOf('HS1') === 0) {
        return [getField('N'), getField('O')].filter(Boolean).join(', ');
    }
    if (/^(LS1|LS2|LS3|LS4)/i.test(nameUpper)) {
        var o = getField('O');
        return 'laulusävelmä' + (o ? ', ' + o : '');
    }
    if (nameUpper.indexOf('VIA') === 0) {
        return [getField('R'), getField('S')].filter(Boolean).join(', ');
    }
    return '';
}

function makeResultRow(tune, analysis, icon) {
    var best = analysis.best;
    var info = extraInfo(tune);
    var row = document.createElement('div');
    row.className = 'search-item';

    var nameSpan = document.createElement('span');
    nameSpan.className = 'search-item-name';
    nameSpan.innerHTML = icon + ' <b>' + escapeHtml(tune.name) + '</b>' +
        (info ? ' (' + escapeHtml(info) + ')' : '');
    row.appendChild(nameSpan);

    var badge = document.createElement('span');
    badge.className = 'fit-badge' + (best.exact ? ' fit-exact' : '');
    badge.textContent = (best.exact ? '✅ ' : '') + best.fitPct + ' % · ' + signed(best.shift);
    badge.title = transposedKeyLabel(analysis.parsed.key, best.shift);
    row.appendChild(badge);

    row.onclick = function () {
        selectTune(tune.abc, best.shift);
        els.favoritesSelect.value = '';
        els.searchResults.style.display = 'none';
    };
    return row;
}

// Analysoi osumat erissä, ettei selain jäädy isolla tulosjoukolla.
function analyzeMatches(matches, filterMode, token, done, requireFullTune) {
    var rows = [];
    var index = 0;
    function batch() {
        if (token !== searchToken) return; // uudempi haku keskeyttää
        var end = Math.min(index + 500, matches.length);
        for (; index < end; index++) {
            var tune = matches[index];
            var analysis = tuneAnalysis(tune);
            if (!analysis) continue;
            if (requireFullTune && (analysis.parsed.bars < 4 ||
                analysis.parsed.notes.length < 16)) continue;
            if (filterMode === 'exact' && !analysis.best.exact) continue;
            rows.push({ tune: tune, analysis: analysis });
        }
        if (index < matches.length) {
            setStatusText(t().msgSearching + ' ' +
                Math.round(100 * index / matches.length) + ' %');
            setTimeout(batch, 0);
            return;
        }
        rows.sort(function (a, b) { return a.analysis.best.score - b.analysis.best.score; });
        done(rows);
    }
    batch();
}

function renderRows(rows, icon) {
    var resDiv = els.searchResults;
    resDiv.innerHTML = '';
    resDiv.style.display = 'block';
    if (!rows.length) {
        resDiv.innerHTML = '<div style="padding:10px;">' +
            escapeHtml(t().msgNotFoundSrch) + '</div>';
        setStatusText(t().msgNotFoundSrch);
        return;
    }
    rows.slice(0, 200).forEach(function (r) {
        resDiv.appendChild(makeResultRow(r.tune, r.analysis, icon));
    });
    setStatusText(t().msgSearchDone + ' ' + rows.length + ' ' + t().msgTunes +
        ' ' + t().msgFound + (rows.length > 200 ? ' (200)' : ''));
}

function searchTunes() {
    var q = els.searchInput.value.toLowerCase().trim();
    if (!q) return;
    if (!libraryReady) {
        pendingAction = searchTunes;
        setStatusText(t().msgLoadingLibrary);
        return;
    }
    var filterMode = els.filterSelect.value;
    var token = ++searchToken;
    els.searchResults.innerHTML = '';
    els.searchResults.style.display = 'block';
    setStatusText(t().msgSearching);

    var cleanQ = q.replace(/-/g, '');
    function cleanText(text) { return (text || '').toLowerCase().replace(/-/g, ''); }
    var matches = library.filter(function (tune) {
        var abc = tune.abc || '';
        function field(f) {
            var m = abc.match(new RegExp('^' + f + ':\\s*(.*)', 'm'));
            return m ? m[1] : '';
        }
        return cleanText(tune.name).indexOf(cleanQ) !== -1 ||
            cleanText(field('O')).indexOf(cleanQ) !== -1 ||
            cleanText(field('R')).indexOf(cleanQ) !== -1 ||
            cleanText(field('S')).indexOf(cleanQ) !== -1 ||
            cleanText(field('B')).indexOf(cleanQ) !== -1 ||
            cleanText(field('D')).indexOf(cleanQ) !== -1;
    });

    analyzeMatches(matches, filterMode, token, function (rows) {
        renderRows(rows, '🏠');
        fetchFromTheSession(q, filterMode, token);
    });
}

// TheSession.org-haku: jokaisen kappaleen versioista (settings) valitaan
// Notkalle parhaiten sopiva.
async function fetchFromTheSession(query, filterMode, token) {
    try {
        var r = await fetch('https://thesession.org/tunes/search?q=' +
            encodeURIComponent(query) + '&format=json');
        var d = await r.json();
        if (!d || !d.tunes || token !== searchToken) return;
        for (var i = 0; i < Math.min(d.tunes.length, 10); i++) {
            if (token !== searchToken) return;
            var tuneItem = d.tunes[i];
            var tr = await fetch('https://thesession.org/tunes/' + tuneItem.id + '?format=json');
            var td = await tr.json();
            if (!td.settings || !td.settings.length) continue;
            var bestTune = null, bestAnalysis = null;
            td.settings.slice(0, 5).forEach(function (setting) {
                var abc = 'X:' + td.id + '\nT:' + td.name + '\nR:' + td.type +
                    '\nS:https://thesession.org/tunes/' + td.id +
                    '\nM:' + setting.meter + '\nK:' + setting.key + '\n' +
                    setting.abc.replace(/!/g, '\n');
                var analysis = analyzeAbc(abc);
                if (analysis && (!bestAnalysis ||
                    analysis.best.score < bestAnalysis.best.score)) {
                    bestTune = { name: td.name, abc: abc };
                    bestAnalysis = analysis;
                }
            });
            if (!bestAnalysis) continue;
            if (filterMode === 'exact' && !bestAnalysis.best.exact) continue;
            var resDiv = els.searchResults;
            if (resDiv.innerHTML.indexOf(t().msgNotFoundSrch) !== -1) {
                resDiv.innerHTML = '';
            }
            resDiv.style.display = 'block';
            resDiv.appendChild(makeResultRow(bestTune, bestAnalysis, '🌐'));
        }
    } catch (e) {
        console.error('Virhe TheSession-haussa:', e);
    }
}

function genreSearch(genre) {
    if (!libraryReady) {
        pendingAction = function () { genreSearch(genre); };
        setStatusText(t().msgLoadingLibrary);
        return;
    }
    var filterMode = els.filterSelect.value;
    var token = ++searchToken;
    els.searchResults.innerHTML = '';
    els.searchResults.style.display = 'block';
    setStatusText(t().msgSearching);

    var matches = library.filter(function (tune) {
        var content = (tune.name + ' ' + tune.abc).toLowerCase();
        if (genre === 'Waltz') {
            return content.indexOf('waltz') !== -1 || content.indexOf('vals') !== -1;
        }
        return content.indexOf(genre.toLowerCase()) !== -1;
    });

    analyzeMatches(matches, filterMode, token, function (rows) {
        renderRows(rows, '🎻');
        els.searchResults.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, true);
}

function pickRandomTune() {
    if (!libraryReady) {
        pendingAction = pickRandomTune;
        setStatusText(t().msgLoadingLibrary);
        return;
    }
    var filterMode = els.filterSelect.value;
    if (!library.length) return;
    setStatusText(t().msgRandomizing);
    for (var attempt = 0; attempt < 400; attempt++) {
        var tune = library[Math.floor(Math.random() * library.length)];
        var analysis = tuneAnalysis(tune);
        if (!analysis) continue;
        if (analysis.parsed.bars < 4 || analysis.parsed.notes.length < 16) continue;
        if (filterMode === 'exact' && !analysis.best.exact) continue;
        selectTune(tune.abc, analysis.best.shift);
        els.favoritesSelect.value = '';
        return;
    }
    setStatusText(t().msgNotFound);
}

/* ---------------- Suosikit ---------------- */

function readFavorites() {
    try {
        var parsed = JSON.parse(localStorage.getItem('notkaFavorites') || '{}');
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch (e) { /* rikkinäinen tallennus ohitetaan */ }
    return {};
}

function loadFavorites() {
    var select = els.favoritesSelect;
    select.innerHTML = '';
    var defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = t().favPlaceholder;
    select.appendChild(defaultOpt);
    Object.keys(readFavorites()).sort().forEach(function (name) {
        if (!name) return;
        var opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        select.appendChild(opt);
    });
}

/* ---------------- Kieli ja teema ---------------- */

function updateLanguage(lang) {
    try { localStorage.setItem('prefLang', lang); } catch (e) { /* ei tallennusta */ }
    var tr = translations[lang];
    function setText(id, text) {
        var el = document.getElementById(id);
        if (el) el.textContent = text;
    }
    setText('labelSettings', tr.settings);
    setText('playBtn', tr.play);
    setText('labelLibrary', tr.lib);
    setText('labelSources', tr.sources);
    setText('searchBtn', tr.search);
    setText('randomBtn', tr.random);
    setText('labelInstrument', tr.instrument);
    setText('labelTempo', tr.tempo);
    setText('deleteFavBtn', tr.delete);
    setText('infoBtn', tr.info);
    setText('shareAppBtn', tr.shareBtn);
    setText('downloadAbcBtn', tr.downloadBtn);
    setText('modalTitle', tr.modalTitle);
    setText('modalFooter', tr.modalFooter);
    var labelFilter = document.getElementById('labelFilter');
    if (labelFilter) labelFilter.innerHTML = '<strong>' + escapeHtml(tr.filter) + '</strong>';
    els.searchInput.placeholder = tr.searchPlaceholder;
    els.abcInput.placeholder = tr.placeholder;
    if (els.filterSelect.options.length >= 2) {
        els.filterSelect.options[0].text = tr.filterExact;
        els.filterSelect.options[1].text = tr.filterAll;
    }
    var list = document.getElementById('instructionsList');
    if (list) {
        list.innerHTML = tr.instr.map(function (item) {
            return '<li>' + item + '</li>';
        }).join('');
    }
    loadFavorites();
    if (els.abcInput.value) processAbc();
}

/* ---------------- Alustus ja tapahtumat ---------------- */


/* ------------------------------------------------------------------ */
/* Nuottikuvan PDF-lataus                                              */
/* ------------------------------------------------------------------ */

function downloadNotationPdf(svg) {
    var PAGE_W = 1654, PAGE_H = 2339; // A4, 200 dpi
    var MARGIN = 110, FOOTER_H = 90;
    var contentW = PAGE_W - 2 * MARGIN;
    var contentH = PAGE_H - MARGIN - FOOTER_H;

    var viewBox = svg.viewBox && svg.viewBox.baseVal;
    var svgW = (viewBox && viewBox.width) || svg.getBoundingClientRect().width || 740;
    var svgH = (viewBox && viewBox.height) || svg.getBoundingClientRect().height || 400;
    var scale = contentW / svgW;
    var totalH = Math.ceil(svgH * scale);

    // Rasteroidaan SVG sisällön leveydellä; tumman tilan CSS-värit eivät
    // kulje serialisoinnin mukana, joten nuotit piirtyvät mustina.
    var clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', contentW);
    clone.setAttribute('height', totalH);
    var svgText = new XMLSerializer().serializeToString(clone);
    var svgUrl = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));

    var img = new Image();
    img.onload = function () {
        URL.revokeObjectURL(svgUrl);
        var pages = [];
        for (var y = 0; y < totalH; y += contentH) {
            var sliceH = Math.min(contentH, totalH - y);
            var canvas = document.createElement('canvas');
            canvas.width = PAGE_W;
            canvas.height = PAGE_H;
            var ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, PAGE_W, PAGE_H);
            ctx.drawImage(img, 0, y, contentW, sliceH, MARGIN, MARGIN, contentW, sliceH);
            ctx.fillStyle = '#000000';
            ctx.font = '34px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('www.janneojajarvi.com', PAGE_W / 2, PAGE_H - 45);
            pages.push(canvas.toDataURL('image/jpeg', 0.92));
        }
        var pdf = buildPdfFromJpegs(pages, PAGE_W, PAGE_H);
        var titleEl = document.getElementById('tuneTitleDisplay');
        var title = (titleEl && titleEl.textContent.trim()) || 'notka';
        var url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
        var a = document.createElement('a');
        a.href = url;
        a.download = title.replace(/[\/\\:\*\?"<>\|]/g, '_') + '-notka.pdf';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 100);
    };
    img.onerror = function () {
        URL.revokeObjectURL(svgUrl);
        window.print(); // varamenetelmä, jos rasterointi epäonnistuu
    };
    img.src = svgUrl;
}

// Rakentaa yksinkertaisen PDF:n JPEG-sivuista (yksi kuva per A4-sivu).
function buildPdfFromJpegs(dataUrls, imgW, imgH) {
    var enc = new TextEncoder();
    var chunks = [];
    var length = 0;
    function push(bytes) { chunks.push(bytes); length += bytes.length; }
    function pushText(str) { push(enc.encode(str)); }

    var pageCount = dataUrls.length;
    // Objektit: 1 Catalog, 2 Pages, sitten sivua kohti Page, Contents, Image.
    var offsets = [];
    function beginObj(num) {
        offsets[num] = length;
        pushText(num + ' 0 obj\n');
    }

    pushText('%PDF-1.4\n');
    beginObj(1);
    pushText('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    beginObj(2);
    var kids = [];
    for (var i = 0; i < pageCount; i++) kids.push((3 + i * 3) + ' 0 R');
    pushText('<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + pageCount + ' >>\nendobj\n');

    for (var p = 0; p < pageCount; p++) {
        var pageObj = 3 + p * 3, contentObj = pageObj + 1, imageObj = pageObj + 2;
        beginObj(pageObj);
        pushText('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] ' +
            '/Resources << /XObject << /Im0 ' + imageObj + ' 0 R >> >> ' +
            '/Contents ' + contentObj + ' 0 R >>\nendobj\n');
        var content = 'q 595.28 0 0 841.89 0 0 cm /Im0 Do Q\n';
        beginObj(contentObj);
        pushText('<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream\nendobj\n');
        var b64 = dataUrls[p].split(',')[1];
        var bin = atob(b64);
        var jpeg = new Uint8Array(bin.length);
        for (var j = 0; j < bin.length; j++) jpeg[j] = bin.charCodeAt(j);
        beginObj(imageObj);
        pushText('<< /Type /XObject /Subtype /Image /Width ' + imgW + ' /Height ' + imgH +
            ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
            jpeg.length + ' >>\nstream\n');
        push(jpeg);
        pushText('\nendstream\nendobj\n');
    }

    var xrefPos = length;
    var total = 3 + pageCount * 3;
    pushText('xref\n0 ' + total + '\n0000000000 65535 f \n');
    for (var n = 1; n < total; n++) {
        pushText(('0000000000' + offsets[n]).slice(-10) + ' 00000 n \n');
    }
    pushText('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n');

    var out = new Uint8Array(length);
    var pos = 0;
    chunks.forEach(function (c) { out.set(c, pos); pos += c.length; });
    return out;
}

function init() {
    updateLanguage(currentLang());

    // Tumma tila
    var darkModeBtn = document.getElementById('darkModeToggle');
    try {
        if (localStorage.getItem('theme') === 'dark') {
            document.body.classList.add('dark-mode');
            darkModeBtn.textContent = '☀️';
        }
    } catch (e) { /* ei tallennusta */ }
    darkModeBtn.onclick = function () {
        document.body.classList.toggle('dark-mode');
        var isDark = document.body.classList.contains('dark-mode');
        try { localStorage.setItem('theme', isDark ? 'dark' : 'light'); } catch (e) { /* ei tallennusta */ }
        darkModeBtn.textContent = isDark ? '☀️' : '🌙';
        processAbc();
    };

    document.getElementById('langFi').onclick = function () { updateLanguage('fi'); };
    document.getElementById('langEn').onclick = function () { updateLanguage('en'); };

    // Ohje-ikkuna
    var modal = document.getElementById('infoModal');
    document.getElementById('infoBtn').onclick = function () { modal.style.display = 'block'; };
    modal.querySelector('.close').onclick = function () { modal.style.display = 'none'; };
    window.addEventListener('click', function (event) {
        if (event.target === modal) modal.style.display = 'none';
    });

    // Jako
    document.getElementById('shareAppBtn').onclick = async function () {
        var shareData = { title: t().shareTitle, text: t().shareText, url: location.href };
        if (navigator.share) {
            try { await navigator.share(shareData); } catch (e) { /* jako peruutettiin */ }
        } else {
            try {
                await navigator.clipboard.writeText(shareData.url);
                alert(t().shareCopy);
            } catch (e) {
                alert(shareData.url);
            }
        }
    };

    // ABC-lataus transponoituna Notkan sävellajiin
    document.getElementById('downloadAbcBtn').onclick = function () {
        if (!els.abcInput.value.trim()) {
            alert(t().msgNoDownload);
            return;
        }
        // lastTransposedAbc on renderöinnin yhteydessä varmistettu
        // transponoitu ABC. Jos varmistus ei mennyt läpi, ladataan
        // alkuperäinen ABC ja transponointi kerrotaan kommentissa.
        var content = null;
        if (lastTransposedAbc) {
            content = lastTransposedAbc.split('\n').filter(function (line) {
                return line.indexOf('%%') !== 0;
            }).join('\n');
        }
        if (!content) content = els.abcInput.value;
        content = '% Transponoitu Notka-haitarille (' + signed(currentShift) +
            ' puolisävelaskelta) – NotkaTune Finder\n' + content;

        var title = tuneTitle(els.abcInput.value) || 'nuotti';
        var blob = new Blob([content], { type: 'text/plain' });
        var url = window.URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = title.replace(/[\/\\:\*\?"<>\|]/g, '_') + '-notka.abc';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
        }, 100);
    };

    // Tulostus / PDF: nuottikuva muutetaan selaimessa A4-PDF:ksi ja
    // ladataan tiedostona. window.print() ei toimi kaikissa puhelimen
    // selaimissa (mm. sovellusten sisäisissä näkymissä), joten PDF
    // tehdään itse: SVG -> canvas -> JPEG-sivut -> PDF.
    document.getElementById('printBtn').onclick = function () {
        var svg = document.querySelector('#paper svg');
        if (!svg) {
            alert(t().msgNoDownload);
            return;
        }
        downloadNotationPdf(svg);
    };

    // Transponointi käsin ja automaattisesti
    document.getElementById('transposeUp').onclick = function () {
        manualOverride = true; currentShift++; processAbc();
    };
    document.getElementById('transposeDown').onclick = function () {
        manualOverride = true; currentShift--; processAbc();
    };
    document.getElementById('octaveUp').onclick = function () {
        manualOverride = true; currentShift += 12; processAbc();
    };
    document.getElementById('octaveDown').onclick = function () {
        manualOverride = true; currentShift -= 12; processAbc();
    };
    document.getElementById('autoTransposeBtn').onclick = function () {
        manualOverride = false; processAbc();
    };

    var tempoTimer = null;
    els.tempoRange.oninput = function () {
        els.tempoDisplay.textContent = els.tempoRange.value;
        clearTimeout(tempoTimer);
        tempoTimer = setTimeout(processAbc, 150);
    };

    var abcTimer = null;
    els.abcInput.addEventListener('input', function () {
        clearTimeout(abcTimer);
        abcTimer = setTimeout(processAbc, 500);
    });

    // Haku, genre ja arvonta
    els.searchBtn.onclick = searchTunes;
    els.searchInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') searchTunes();
    });
    document.querySelectorAll('.genre-btn').forEach(function (btn) {
        btn.onclick = function () { genreSearch(btn.getAttribute('data-genre')); };
    });
    els.randomBtn.onclick = pickRandomTune;

    // Toisto (ääni transponoidaan nuottien mukana, haitarisoundi)
    els.playBtn.onclick = async function () {
        var visualObj = processAbc();
        if (!visualObj) return;
        document.getElementById('audio-interface').style.display = 'block';
        if (synthControl) { try { await synthControl.pause(); } catch (e) { /* ei toistoa */ } }
        synthControl = new ABCJS.synth.SynthController();
        await synthControl.load('#audio-control', null, {
            displayPlay: true,
            displayProgress: true,
            displayRestart: true
        });
        await synthControl.setTune(visualObj, false, {
            midiTranspose: lastMidiTranspose,
            program: 21 // haitari
        });
        var startElem = document.querySelector('.abcjs-midi-start');
        if (startElem) startElem.click();
    };
    els.stopBtn.onclick = async function () {
        if (synthControl) {
            await synthControl.pause();
            document.getElementById('audio-interface').style.display = 'none';
        }
    };

    // Suosikit
    document.getElementById('saveFavBtn').onclick = function () {
        if (!els.abcInput.value) return;
        var name = tuneTitle(els.abcInput.value) ||
            'Song ' + new Date().toLocaleTimeString();
        var favs = readFavorites();
        favs[name] = { abc: els.abcInput.value, shift: currentShift };
        try { localStorage.setItem('notkaFavorites', JSON.stringify(favs)); } catch (e) { /* ei tallennusta */ }
        loadFavorites();
        setTimeout(function () { els.favoritesSelect.value = name; }, 10);
    };
    els.favoritesSelect.onchange = function () {
        var val = els.favoritesSelect.value;
        if (!val) return;
        var fav = readFavorites()[val];
        if (!fav) return;
        if (typeof fav === 'string') selectTune(fav);
        else selectTune(fav.abc, fav.shift);
    };
    document.getElementById('deleteFavBtn').onclick = function () {
        var val = els.favoritesSelect.value;
        if (!val || val.indexOf('--') === 0) return;
        if (!confirm(t().msgDeleteConfirm + ' "' + val + '"?')) return;
        var favs = readFavorites();
        if (Object.prototype.hasOwnProperty.call(favs, val)) {
            delete favs[val];
            try { localStorage.setItem('notkaFavorites', JSON.stringify(favs)); } catch (e) { /* ei tallennusta */ }
            loadFavorites();
        }
    };

    loadLibrary();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}

}
