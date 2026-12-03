/* Paper Pilot: procedural Web Audio sound effects and light music. No audio files.
 *
 * PP.audio = { init(), play(name, opts), setSound(on), setMusic(on), music(trackName) }
 * Extras: setVolume(0..1), stop(name), stopAll(), isReady(), sound, musicOn, volume
 *
 * One-shot names:  'launch' {power 0..1}, 'star' {streak int, optional: auto-counted},
 *                  'bird', 'splash', 'land' {speed 0..1}, 'buy', 'click', 'ending'
 * Looping names:   'stretch', 'wind', 'thermal', 'rain', 'motor'  with {level 0..1}.
 *   Call play(name, {level}) every frame (or often). A loop fades out by itself when it has not been
 *   refreshed for 0.25 s, so callers never need to stop it. play(name, {level:0}) or stop(name) ends it now.
 * Music tracks:    'shop' (also used for title), 'flight', 'title', or null / 'none' to stop.
 * Audio starts only after the first user gesture (pointerdown / keydown / touchstart).
 */
(function () {
  'use strict';
  var PP = window.PP = window.PP || {};

  var ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
  var unlocked = false, listening = false;
  var settings = { sound: true, music: true, volume: 0.8 };
  var wantTrack = null, curTrack = null;
  var loops = {};          // name -> voice
  var loopTimer = null;
  var lastStarT = -10, starStreak = 0;

  var LOOP_NAMES = { stretch: 1, wind: 1, thermal: 1, rain: 1, motor: 1 };
  var LOOP_TIMEOUT = 0.25;

  function now() { return ctx ? ctx.currentTime : 0; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  // ---------- context and unlock ----------
  function makeContext() {
    if (ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { ctx = null; return false; }
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4;
    comp.attack.value = 0.004; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = settings.volume;
    sfxBus = ctx.createGain(); sfxBus.gain.value = settings.sound ? 1 : 0;
    musicBus = ctx.createGain(); musicBus.gain.value = settings.music ? 0.32 : 0;
    sfxBus.connect(master); musicBus.connect(master); master.connect(comp); comp.connect(ctx.destination);
    // 2 s of white noise shared by every noisy sound
    var len = Math.floor(ctx.sampleRate * 2);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  function onGesture() {
    if (!makeContext()) return;
    if (ctx.state === 'suspended' && ctx.resume) { try { ctx.resume(); } catch (e) {} }
    unlocked = true;
    window.removeEventListener('pointerdown', onGesture, true);
    window.removeEventListener('keydown', onGesture, true);
    window.removeEventListener('touchstart', onGesture, true);
    listening = false;
    if (wantTrack && settings.music) startMusic(wantTrack);
  }

  function init() {
    if (unlocked || listening) return;
    listening = true;
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
    window.addEventListener('touchstart', onGesture, true);
  }

  function ready() { return unlocked && ctx && ctx.state !== 'closed'; }

  // ---------- small building blocks ----------
  function env(g, t, a, peak, dec, sustainTo) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustainTo || 0.0001), t + a + dec);
  }

  function tone(type, freq, t, dur, peak, out, opts) {
    opts = opts || {};
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + (opts.glide || dur));
    if (opts.detune) o.detune.value = opts.detune;
    env(g, t, opts.attack || 0.005, peak, dur);
    o.connect(g); g.connect(out || sfxBus);
    o.start(t); o.stop(t + (opts.attack || 0.005) + dur + 0.05);
    return o;
  }

  function noise(t, dur, peak, filterType, f0, f1, q, out) {
    var s = ctx.createBufferSource(); s.buffer = noiseBuf;
    var f = ctx.createBiquadFilter(); f.type = filterType; f.Q.value = q || 1;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    var g = ctx.createGain(); env(g, t, 0.006, peak, dur);
    s.connect(f); f.connect(g); g.connect(out || sfxBus);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }

  // ---------- one-shot sounds ----------
  var SHOTS = {
    launch: function (o) {
      var p = clamp(o.power == null ? 0.7 : o.power, 0, 1), t = now();
      // rubber band twang: a plucked low string that bends down, with a fast wobble
      var osc = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
      var lfo = ctx.createOscillator(), lg = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150 + p * 120, t);
      osc.frequency.exponentialRampToValueAtTime(70 + p * 20, t + 0.35);
      lfo.frequency.value = 22; lg.gain.setValueAtTime(18 + p * 20, t);
      lg.gain.exponentialRampToValueAtTime(0.5, t + 0.4);
      lfo.connect(lg); lg.connect(osc.frequency);
      lp.type = 'lowpass'; lp.Q.value = 6;
      lp.frequency.setValueAtTime(2400, t); lp.frequency.exponentialRampToValueAtTime(300, t + 0.35);
      env(g, t, 0.003, 0.32 + p * 0.15, 0.45);
      osc.connect(lp); lp.connect(g); g.connect(sfxBus);
      osc.start(t); lfo.start(t); osc.stop(t + 0.55); lfo.stop(t + 0.55);
      // whoosh of the plane leaving
      noise(t + 0.02, 0.35 + p * 0.25, 0.12 + p * 0.12, 'bandpass', 600, 3500, 1.2);
    },
    star: function (o) {
      var t = now(), n;
      if (o.streak != null) n = o.streak | 0;
      else { n = (t - lastStarT < 1.2) ? starStreak + 1 : 0; }
      lastStarT = t; starStreak = n;
      var steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
      var m = 79 + steps[Math.min(n, steps.length - 1)];
      var f = mtof(m);
      tone('sine', f, t, 0.35, 0.18, null);
      tone('sine', f * 2, t, 0.18, 0.06, null);
      tone('triangle', mtof(m + 7), t + 0.06, 0.3, 0.08, null);
      noise(t, 0.08, 0.04, 'highpass', 7000, 0, 0.7);
    },
    bird: function () {
      var t = now();
      for (var i = 0; i < 2; i++) {
        var s = t + i * 0.13;
        var o = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(700, s);
        o.frequency.linearRampToValueAtTime(1500 - i * 200, s + 0.04);
        o.frequency.exponentialRampToValueAtTime(600, s + 0.11);
        bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 2.5;
        env(g, s, 0.006, 0.28, 0.12);
        o.connect(bp); bp.connect(g); g.connect(sfxBus);
        o.start(s); o.stop(s + 0.16);
      }
      noise(t, 0.25, 0.08, 'bandpass', 2500, 1200, 2); // flap
    },
    splash: function () {
      var t = now();
      noise(t, 0.6, 0.4, 'lowpass', 4000, 250, 0.8);
      noise(t + 0.05, 0.3, 0.15, 'highpass', 3000, 0, 0.7);
      for (var i = 0; i < 5; i++) {
        var s = t + 0.15 + Math.random() * 0.4, f = 300 + Math.random() * 500;
        tone('sine', f, s, 0.06, 0.06, null, { to: f * 1.8, glide: 0.05 });
      }
    },
    land: function (o) {
      var t = now(), v = clamp(o.speed == null ? 0.5 : o.speed, 0, 1);
      tone('sine', 150, t, 0.18, 0.25 + v * 0.2, null, { to: 55, glide: 0.15 });
      noise(t, 0.12, 0.12 + v * 0.1, 'lowpass', 900, 200, 0.8);
      noise(t + 0.06, 0.3, 0.05, 'bandpass', 3000, 1500, 0.8); // paper rustle settling
    },
    buy: function () {
      var t = now();
      tone('square', mtof(83), t, 0.09, 0.07, null);
      tone('square', mtof(88), t + 0.08, 0.35, 0.07, null);
      tone('sine', mtof(100), t + 0.08, 0.4, 0.05, null);
      noise(t, 0.06, 0.05, 'highpass', 5000, 0, 0.7);
    },
    click: function () {
      var t = now();
      tone('sine', 1300, t, 0.035, 0.12, null, { to: 700, glide: 0.03 });
    },
    ending: function () {
      var t = now() + 0.02;
      // short original fanfare: rising arpeggio, a turn, then a held chord
      var notes = [[0, 60, 0.15], [0.15, 64, 0.15], [0.3, 67, 0.15], [0.45, 72, 0.3],
                   [0.8, 69, 0.12], [0.92, 71, 0.12], [1.04, 72, 0.9]];
      for (var i = 0; i < notes.length; i++) {
        var n = notes[i];
        tone('square', mtof(n[1]), t + n[0], n[2] + 0.1, 0.06, null, { attack: 0.01 });
        tone('triangle', mtof(n[1]), t + n[0], n[2] + 0.2, 0.12, null, { attack: 0.01 });
      }
      var chord = [48, 55, 64, 67, 72];
      for (var j = 0; j < chord.length; j++)
        tone('triangle', mtof(chord[j]), t + 1.04, 1.4, 0.07, null, { attack: 0.03 });
      noise(t + 1.04, 0.8, 0.08, 'highpass', 6000, 0, 0.6); // cymbal
    }
  };

  // ---------- looping sounds ----------
  function noiseSource() {
    var s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    s.start(now(), Math.random() * 1.5); return s;
  }

  var LOOPS = {
    stretch: {
      make: function (v) {
        var o = ctx.createOscillator(), f = ctx.createBiquadFilter(), lfo = ctx.createOscillator(), lg = ctx.createGain();
        o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 3;
        lfo.frequency.value = 9; lg.gain.value = 4;
        lfo.connect(lg); lg.connect(o.frequency);
        o.connect(f); f.connect(v.out); o.start(); lfo.start();
        v.nodes = [o, lfo]; v.o = o; v.f = f;
      },
      set: function (v, L, t) {
        v.o.frequency.setTargetAtTime(90 + L * 380, t, 0.05);
        v.f.frequency.setTargetAtTime(500 + L * 1800, t, 0.05);
        return 0.04 + L * 0.08;
      }
    },
    wind: {
      make: function (v) {
        var s = noiseSource(), f = ctx.createBiquadFilter();
        f.type = 'bandpass'; f.Q.value = 0.9; s.connect(f); f.connect(v.out);
        v.nodes = [s]; v.f = f;
      },
      set: function (v, L, t) {
        var gust = 1 + 0.25 * Math.sin(t * 1.3) * Math.sin(t * 0.37);
        v.f.frequency.setTargetAtTime((250 + L * 1600) * gust, t, 0.15);
        return (0.03 + L * 0.22) * gust;
      }
    },
    thermal: {
      make: function (v) {
        var a = ctx.createOscillator(), b = ctx.createOscillator(), c = ctx.createOscillator();
        var trem = ctx.createOscillator(), tg = ctx.createGain(), sum = ctx.createGain();
        a.type = 'sine'; b.type = 'sine'; c.type = 'triangle';
        a.frequency.value = mtof(76); b.frequency.value = mtof(76) + 3.5; c.frequency.value = mtof(83);
        trem.frequency.value = 6; tg.gain.value = 0.35; sum.gain.value = 0.6;
        trem.connect(tg); tg.connect(sum.gain);
        a.connect(sum); b.connect(sum); c.connect(sum); sum.connect(v.out);
        a.start(); b.start(); c.start(); trem.start();
        v.nodes = [a, b, c, trem]; v.a = a; v.b = b; v.c = c;
      },
      set: function (v, L, t) {
        var lift = L * 4; // gentle upward glide while lifting
        v.a.frequency.setTargetAtTime(mtof(76 + lift), t, 0.3);
        v.b.frequency.setTargetAtTime(mtof(76 + lift) + 3.5, t, 0.3);
        v.c.frequency.setTargetAtTime(mtof(83 + lift), t, 0.3);
        return 0.015 + L * 0.05;
      }
    },
    rain: {
      make: function (v) {
        var s = noiseSource(), f = ctx.createBiquadFilter();
        f.type = 'highpass'; f.frequency.value = 2500; s.connect(f); f.connect(v.out);
        v.nodes = [s]; v.nextDrop = 0;
      },
      set: function (v, L, t) {
        // patter: little drops tapping on paper, more when it rains harder
        if (t > v.nextDrop) {
          var n = 1 + Math.floor(L * 3);
          for (var i = 0; i < n; i++) {
            var s = t + Math.random() * 0.08;
            noise(s, 0.025, 0.05 + L * 0.08, 'bandpass', 1200 + Math.random() * 3000, 0, 4, v.out2);
          }
          v.nextDrop = t + 0.1 - L * 0.06;
        }
        return 0.02 + L * 0.09;
      }
    },
    motor: {
      make: function (v) {
        var o = ctx.createOscillator(), f = ctx.createBiquadFilter(), am = ctx.createOscillator(), ag = ctx.createGain(), vca = ctx.createGain();
        o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 1100; f.Q.value = 1.5;
        am.type = 'square'; am.frequency.value = 28; ag.gain.value = 0.3; vca.gain.value = 0.7;
        am.connect(ag); ag.connect(vca.gain);
        o.connect(f); f.connect(vca); vca.connect(v.out); o.start(); am.start();
        v.nodes = [o, am]; v.o = o; v.am = am;
      },
      set: function (v, L, t) {
        v.o.frequency.setTargetAtTime(85 + L * 70, t, 0.08);
        v.am.frequency.setTargetAtTime(22 + L * 18, t, 0.08);
        return 0.03 + L * 0.07;
      }
    }
  };

  function loopPlay(name, level) {
    var v = loops[name], t = now();
    if (level <= 0) { if (v) loopStop(name); return; }
    if (!v) {
      v = { name: name, out: ctx.createGain(), out2: sfxBus, level: 0, seen: t };
      v.out.gain.value = 0.0001; v.out.connect(sfxBus);
      LOOPS[name].make(v);
      loops[name] = v;
      if (!loopTimer) loopTimer = setInterval(loopTick, 60);
    }
    v.level = clamp(level, 0, 1); v.seen = t;
    v.out.gain.setTargetAtTime(LOOPS[name].set(v, v.level, t), t, 0.06);
  }

  function loopStop(name) {
    var v = loops[name]; if (!v) return;
    delete loops[name];
    var t = now();
    v.out.gain.cancelScheduledValues(t);
    v.out.gain.setTargetAtTime(0.0001, t, 0.08);
    for (var i = 0; i < v.nodes.length; i++) { try { v.nodes[i].stop(t + 0.5); } catch (e) {} }
    setTimeout(function () { try { v.out.disconnect(); } catch (e) {} }, 700);
  }

  function loopTick() {
    var t = now(), any = false;
    for (var k in loops) {
      if (!loops.hasOwnProperty(k)) continue;
      var v = loops[k];
      if (t - v.seen > LOOP_TIMEOUT) { loopStop(k); continue; }
      any = true;
      v.out.gain.setTargetAtTime(LOOPS[k].set(v, v.level, t), t, 0.06); // keeps gusts and patter moving
    }
    if (!any) { clearInterval(loopTimer); loopTimer = null; }
  }

  function stopAll() { for (var k in loops) if (loops.hasOwnProperty(k)) loopStop(k); }

  // ---------- music ----------
  // Melodies are MIDI notes per eighth-note step, 0 = rest, -1 = hold. Original tunes written for Paper Pilot.
  var TRACKS = {
    flight: {
      bpm: 132, lead: 'square', leadVol: 0.055, swing: 0,
      chords: [[67, 71, 74], [62, 66, 69], [64, 67, 71], [60, 64, 67]],   // G D Em C
      bass:   [43, 38, 40, 36],
      melody: [
        74, 0, 71, 74, 76, -1, 74, 0,   69, 0, 66, 69, 71, -1, 69, 0,
        67, 0, 71, 74, 79, -1, 76, 74,  72, -1, 71, 69, 67, -1, 0, 0,
        74, 76, 79, -1, 76, 74, 71, 0,  69, 71, 74, -1, 71, 69, 66, 0,
        67, 0, 64, 67, 71, -1, 74, 76,  72, 71, 69, 71, 67, -1, -1, 0
      ]
    },
    shop: {
      bpm: 100, lead: 'triangle', leadVol: 0.11, swing: 0.18,
      chords: [[65, 69, 72], [62, 65, 69], [58, 62, 65], [60, 64, 67]],   // F Dm Bb C
      bass:   [41, 38, 46, 36],
      melody: [
        72, -1, 69, 0, 72, 74, 72, 0,   69, -1, 65, 0, 69, 72, 69, 0,
        70, -1, 74, 0, 72, 70, 69, 0,   67, -1, 69, 70, 72, -1, 0, 0,
        77, -1, 76, 74, 72, -1, 69, 0,  74, -1, 72, 69, 65, -1, 0, 0,
        70, 74, 77, -1, 74, 72, 70, 0,  72, -1, 67, -1, 65, -1, -1, 0
      ]
    }
  };
  TRACKS.title = TRACKS.shop;

  var mus = null; // {track, step, nextT, timer}

  function startMusic(name) {
    stopMusic();
    var tr = TRACKS[name]; if (!tr || !ready()) return;
    curTrack = name;
    musicBus.gain.cancelScheduledValues(now());
    musicBus.gain.setTargetAtTime(settings.music ? 0.32 : 0, now(), 0.3);
    mus = { tr: tr, step: 0, nextT: now() + 0.1, timer: setInterval(musicTick, 50) };
    musicTick();
  }

  function stopMusic() {
    if (mus) { clearInterval(mus.timer); mus = null; }
    curTrack = null;
  }

  function musicTick() {
    if (!mus || !ctx) return;
    var tr = mus.tr, stepDur = 60 / tr.bpm / 2;
    var ahead = (document.hidden ? 1.5 : 0.25);
    if (mus.nextT < now() - 0.5) mus.nextT = now() + 0.05; // after a stall, do not burst-play missed notes
    while (mus.nextT < now() + ahead) {
      var s = mus.step, t = mus.nextT;
      if (tr.swing && (s & 1)) t += stepDur * tr.swing;
      playStep(tr, s, t, stepDur);
      mus.step = (s + 1) % tr.melody.length;
      mus.nextT += stepDur;
    }
  }

  function playStep(tr, s, t, sd) {
    var bar = Math.floor(s / 8) % tr.chords.length, inBar = s % 8;
    // lead: count how many steps this note is held
    var m = tr.melody[s];
    if (m > 0) {
      var len = 1;
      while (tr.melody[(s + len) % tr.melody.length] === -1 && len < 8) len++;
      tone(tr.lead, mtof(m), t, sd * len * 0.9, tr.leadVol, musicBus, { attack: 0.01 });
    }
    // bass on beats 1 and 3, a passing octave on the and of 4
    if (inBar === 0 || inBar === 4) tone('triangle', mtof(tr.bass[bar]), t, sd * 1.8, 0.16, musicBus, { attack: 0.01 });
    if (inBar === 7) tone('triangle', mtof(tr.bass[bar] + 12), t, sd * 0.8, 0.09, musicBus);
    // soft chord stabs on the off-beats
    if (inBar === 2 || inBar === 6) {
      var c = tr.chords[bar];
      for (var i = 0; i < c.length; i++) tone('sine', mtof(c[i]), t, sd * 1.2, 0.025, musicBus, { attack: 0.01 });
    }
    // light shaker
    if (tr === TRACKS.flight || inBar % 2 === 1) noise(t, 0.03, inBar % 2 ? 0.035 : 0.018, 'highpass', 8000, 0, 0.7, musicBus);
  }

  // ---------- public API ----------
  function play(name, opts) {
    if (!settings.sound || !ready()) return;
    opts = opts || {};
    try {
      if (LOOP_NAMES[name]) loopPlay(name, opts.level == null ? 1 : opts.level);
      else if (SHOTS[name]) SHOTS[name](opts);
    } catch (e) { /* audio must never break the game */ }
  }

  function setSound(on) {
    settings.sound = !!on;
    if (!settings.sound) stopAll();
    if (sfxBus) sfxBus.gain.setTargetAtTime(settings.sound ? 1 : 0, now(), 0.05);
  }

  function setMusic(on) {
    settings.music = !!on;
    if (!settings.music) { stopMusic(); if (musicBus) musicBus.gain.setTargetAtTime(0, now(), 0.1); }
    else if (wantTrack && ready()) startMusic(wantTrack);
  }

  function music(name) {
    if (name === 'none') name = null;
    if (name && !TRACKS[name]) name = null;
    var same = name && TRACKS[name] === TRACKS[wantTrack] && mus;
    wantTrack = name;
    if (same) return;            // title -> shop keeps playing without a restart
    if (!name) { stopMusic(); return; }
    if (settings.music && ready()) startMusic(name);
  }

  function setVolume(v) {
    settings.volume = clamp(+v || 0, 0, 1);
    if (master) master.gain.setTargetAtTime(settings.volume, now(), 0.05);
  }

  PP.audio = {
    init: init, play: play, setSound: setSound, setMusic: setMusic, music: music,
    setVolume: setVolume, stop: function (n) { if (ctx) loopStop(n); }, stopAll: function () { if (ctx) stopAll(); },
    isReady: ready,
    get sound() { return settings.sound; }, get musicOn() { return settings.music; }, get volume() { return settings.volume; },
    get track() { return curTrack; }
  };
})();
