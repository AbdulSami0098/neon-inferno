import * as THREE from 'three';
import { Engine } from './engine.js';
import { look } from './camera.js';
const q = new URLSearchParams(location.search), canvas = document.querySelector('#view');
if (q.has('headless')) {
  const e = new Engine(canvas); window.__engine = e; window.THREE = THREE; window.__look = look; window.__ready = true;
} else import('./ui.js').then((m) => m.start(canvas));
