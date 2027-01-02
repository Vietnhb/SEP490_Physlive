/** Isolated renderer transport. No layout, physical inference or scene templates. */
// sampleTimeline is injected by the host. The generated lifecycle owns all stage objects.
export const PIXI_WORKER = String.raw`
(() => {
let app, surface, lifecycle, data, playing = true, loop = false, speed = 1, t = 0, last = performance.now(), nextAsset = 0;
let sharper = false, paceFrames = 0, paceMs = 0;
let frames = 0, lastSent = -1, dirty = true, disposed = false, mountScene = null, sceneApi = null, dropPictures = null;
const assets = new Map(), textureIds = new WeakMap(), pictures = new Set();
const QUIET_KEYS = new Set(['toJSON', 'then', 'asymmetricMatch', 'nodeType', '$$typeof']);
const send = (type, extra = {}) => postMessage({type, ...extra,
  ...(data?.resolveFrame && ['tick', 'ready', 'ended'].includes(type) ? {sample: data.resolveFrame(data.timeline, t)} : {})});
function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function ranges(timeline) {
  const result = {};
  for (const frame of timeline.frames) for (const [name, value] of Object.entries(frame.values)) {
    const item = result[name] || (result[name] = {min: value, max: value});
    item.min = Math.min(item.min, value); item.max = Math.max(item.max, value);
  }
  return freeze(result);
}
// A drawing scales itself by these ranges. They span the run it was first drawn for as well, so that a larger value is
// seen larger after a slider moved, instead of every run filling the same scale.
// Sizes that stand for a magnitude (a force, a current, an energy) keep room above that first run for a slider to grow into;
// places, lengths, angles, times and temperatures are drawn where they are.
const PLACED = new Set(['', '1', '%', 'm', 'km', 'dm', 'cm', 'mm', 'um', 'µm', 'nm', 'pm', 'm2', 'm3', 'L', 'l', 'rad', 'deg', 'độ', '°', 's', 'ms', 'min', 'h', 'K', '°C', 'C°', 'degC']);
const ROOM = 1.8;
function widened(now, reference, meta) {
  const result = {};
  for (const [name, item] of Object.entries(now)) {
    const first = reference && reference[name] || item;
    const range = {min: Math.min(item.min, first.min), max: Math.max(item.max, first.max)};
    const unit = meta && meta[name] && meta[name].unit;
    if (typeof unit === 'string' && !PLACED.has(unit.trim())) {
      if (first.max > 0) range.max = Math.max(range.max, first.max * ROOM);
      if (first.min < 0) range.min = Math.min(range.min, first.min * ROOM);
    }
    result[name] = range;
  }
  return result;
}
function setData(message) {
  data = {...data, ...message};
  data.timeline = freeze(data.timeline);
  data.parameters = freeze(data.parameters || {});
  data.fieldMeta = freeze(data.fieldMeta || {});
  data.models = freeze(data.models || []);
  data.observables = freeze(data.observables || []);
  data.parameterInfo = freeze(data.parameterInfo || []);
  if (data.presentation) {
    if (data.presentation.version !== 1 || typeof data.presentation.frameResolver !== 'string') throw Error('Unsupported teacher presentation contract.');
    data.resolveFrame = new Function('return (' + data.presentation.frameResolver + '\n);')();
    data.ranges = freeze(widened(data.presentation.fieldRanges, data.referenceRanges, data.fieldMeta));
  } else {data.resolveFrame = null; data.ranges = freeze(widened(ranges(data.timeline), data.referenceRanges, data.fieldMeta));}
}
function strictFields(values) {
  return new Proxy(Object.freeze(values), {get(target, key) {
    if (typeof key === 'string' && !(key in target) && !QUIET_KEYS.has(key))
      throw Error('Unknown solver field "' + key + '". frame.fields keys are: ' + Object.keys(target).join(', '));
    return target[key];
  }});
}
function frame(dt = 0) {
  // the drawing moves between the backend's instants; only the readings (sample in send) stay on them
  return Object.freeze({t, dt, fields: strictFields(sampleTimeline(data.timeline, t)), parameters: data.parameters,
    width: app.screen.width, height: app.screen.height, theme: data.theme, verificationStatus: data.verificationStatus});
}
function render(dt = 0) { lifecycle.update(frame(dt)); app.render(); }
// Drawing finer than the screen is worth it only while the motion stays smooth: a slow machine gets fewer pixels.
function keepPace(ms) {
  if (ms > 250) return; // the page was asleep, not slow
  paceFrames++; paceMs += ms;
  if (paceFrames < 45) return;
  if (paceMs / paceFrames > 40) {
    sharper = false;
    app.renderer.resize(app.screen.width, app.screen.height, Math.max(1.5, data.screenDpr || 1)); dirty = true; // below that, edges would show steps
  }
  paceFrames = paceMs = 0;
}
function fail(error) { disposed = true; send('error', {message: String(error && error.message || error)}); close(); }
function textureFrom(bitmap, resolution) {
  if (resolution > 1 && PIXI.ImageSource) return new PIXI.Texture({source: new PIXI.ImageSource({resource: bitmap, resolution})});
  return PIXI.Texture.from(bitmap);
}
function checkVisible() {
  if (typeof app.stage.getBounds !== 'function') return;
  const b = app.stage.getBounds(), w = app.screen.width, h = app.screen.height;
  if ([b.minX, b.minY, b.maxX, b.maxY].some(value => !Number.isFinite(value)) && (b.width || b.height))
    throw Error('Generated scene has non-finite coordinates (NaN/Infinity).');
  if (!(b.width > 0 && b.height > 0) || b.maxX < 0 || b.maxY < 0 || b.minX > w || b.minY > h)
    throw Error('Generated scene draws nothing visible inside the viewport. Update the generated layout for the current width and height.');
}
async function start(message) {
  setData(message);
  app = new PIXI.Application(); surface = message.canvas; sharper = (message.dpr || 1) > Math.max(1.5, message.screenDpr || 1);
  await app.init({canvas: message.canvas, width: message.width, height: message.height, resolution: message.dpr || 1,
    // at twice the CSS pixels edges are already smooth; multisampling there only costs phones frame time
    backgroundAlpha: 0, antialias: (message.dpr || 1) < 2, preference: 'webgl', autoStart: false});
  const svgTexture = (svg, options = {}) => {
    if (typeof svg !== 'string' || !svg.trim()) return Promise.reject(Error('api.svgTexture(svg) expects SVG markup.'));
    const id = ++nextAsset;
    return new Promise((resolve, reject) => {
      assets.set(id, {resolve: texture => {textureIds.set(texture, id); pictures.add(texture); resolve(texture);}, reject});
      send('svg', {id, svg, screen: Boolean(options.screen), width: Number(options.width) || 0, height: Number(options.height) || 0});
    });
  };
  const releaseTexture = texture => {
    const id = texture && textureIds.get(texture);
    if (id) {textureIds.delete(texture); pictures.delete(texture); send('release', {id});}
    try {texture?.destroy(true);} catch {}
  };
  const api = Object.freeze({
    get width() {return app.screen.width;}, get height() {return app.screen.height;},
    get theme() {return data.theme;}, get parameters() {return data.parameters;},
    get fieldMeta() {return data.fieldMeta;}, get models() {return data.models;},
    get observables() {return data.observables;}, get parameterInfo() {return data.parameterInfo;},
    get timeline() {return data.timeline;},
    getFrame: () => frame(), getFieldRanges: () => data.ranges,
    sample: time => strictFields(sampleTimeline(data.timeline, time)),
    svgTexture, releaseTexture,
  });
  const AsyncFunction = Object.getPrototypeOf(async function() {}).constructor;
  const mount = await new AsyncFunction('"use strict"; return (' + message.code + '\n);')();
  if (typeof mount !== 'function') throw Error('PixiJS code must be a mount function.');
  mountScene = mount; sceneApi = api; dropPictures = () => {for (const texture of [...pictures]) releaseTexture(texture);};
  lifecycle = await mount(PIXI, app, api);
  if (!lifecycle || typeof lifecycle.update !== 'function') throw Error('PixiJS code must return update(frame).');
  render(); checkVisible();
  last = performance.now();
  const renderFrame = () => {
    if (disposed) return;
    try {
      const now = performance.now(), before = last, dt = Math.min(0.1, (now - last) / 1000) * speed; last = now;
      // between two mounts there is no scene: the old one is gone, and time waits for the new one
      if (!lifecycle || !playing && !dirty && frames >= 2) return;
      dirty = false;
      const duration = data.timeline.durationSeconds;
      if (playing) {
        t += dt;
        if (t >= duration) {
          if (loop) t = 0; else {t = duration; playing = false; send('ended', {t});}
        }
      }
      render(dt); frames++;
      if (sharper && playing) keepPace(now - before);
      if (frames === 2) send('ready', {t});
      if (t !== lastSent && (frames % 6 === 0 || !playing)) {lastSent = t; send('tick', {t});}
      else if (frames % 30 === 0) send('tick', {t});
    } catch (error) {fail(error);}
  };
  if (typeof requestAnimationFrame === 'function') {
    // A worker's animation frames can stop arriving (Android WebView inside an app view), so a timer draws the next
    // frame when one is late; whichever comes first runs, the other does nothing.
    const schedule = () => {
      let done = false;
      const next = () => {if (done || disposed) return; done = true; renderFrame(); schedule();};
      requestAnimationFrame(next); setTimeout(next, 20);
    };
    schedule();
    setInterval(() => send('tick', {t}), 1000);
  } else setInterval(renderFrame, 1000 / 60);
}
// A new run of the same program (new parameters): a scene that rebuilds itself from api values (setData) gets the new
// data; any other scene is mounted again in this worker, exactly as on start, without reloading the page or PixiJS.
async function replace(message) {
  setData(message); t = 0;
  if (typeof lifecycle?.setData === 'function') {
    await lifecycle.setData(); await lifecycle?.resize?.(app.screen.width, app.screen.height);
  } else if (mountScene) {
    const gone = lifecycle; lifecycle = null;
    try {await gone?.destroy?.();} catch {}
    for (const child of app.stage.removeChildren()) child.destroy({children: true});
    dropPictures(); // the scene mounted next makes its own; kept, they would use up the texture budget after some moves
    lifecycle = await mountScene(PIXI, app, sceneApi);
    if (!lifecycle || typeof lifecycle.update !== 'function') throw Error('PixiJS code must return update(frame).');
  }
  if (lifecycle) {render(); checkVisible();}
}
if (typeof addEventListener === 'function') addEventListener('unhandledrejection', event => fail(event.reason));
// One message at a time: a scene that is still loading its pictures is not replaced or resized halfway. Its pictures
// come as messages too, so those pass at once. Of several runs that wait, only the newest is worth mounting.
let turn = Promise.resolve(), newest = 0;
onmessage = ({data: message}) => {
  if (message.type === 'asset') {handle(message); return;}
  const run = message.type === 'replace' ? ++newest : 0;
  turn = turn.then(() => disposed || run && run !== newest ? undefined : handle(message));
};
async function handle(message) {
  dirty = true;
  try {
    switch (message.type) {
      case 'start': await start(message); break;
      case 'data':
        setData(message); t = Math.min(t, data.timeline.durationSeconds);
        await lifecycle?.setData?.(); await lifecycle?.resize?.(app.screen.width, app.screen.height);
        if (lifecycle) render(); break;
      case 'replace': await replace(message); break;
      case 'theme': data.theme = message.theme; await lifecycle?.setData?.(); if (lifecycle) render(); break;
      case 'play': if (message.playing && t >= data.timeline.durationSeconds) t = 0; playing = message.playing; break;
      case 'speed': speed = Math.max(1e-30, Math.min(1e30, Number(message.speed) || 1)); break;
      case 'loop': loop = Boolean(message.loop); break;
      case 'seek': t = Math.max(0, Math.min(data.timeline.durationSeconds, message.t)); break;
      case 'resize': app.renderer.resize(message.width, message.height); await lifecycle?.resize?.(message.width, message.height); break;
      case 'pointer': lifecycle?.pointer?.(message.event); break;
      case 'still': {
        // the picture has to be taken in the same task as the drawing: a frame later the surface is empty
        render(); const picture = surface.convertToBlob({type: 'image/webp', quality: .86}); send('still', {blob: await picture}); break;
      }
      case 'dispose': disposed = true; await lifecycle?.destroy?.(); close(); break;
      case 'asset': {
        const pending = assets.get(message.id); assets.delete(message.id);
        if (pending) {if (message.error) pending.reject(Error(message.error)); else pending.resolve(textureFrom(message.bitmap, message.resolution));}
        break;
      }
    }
  } catch (error) {fail(error);}
}
})();
`;

export const PIXI_BRIDGE = String.raw`
const canvas = document.querySelector('canvas');
const SVG_NS = 'http://www.w3.org/2000/svg';
let worker, lastHeartbeat = Date.now(), stopped = false, limits, density = 1, texturePixels = 0;
const assetPixels = new Map();
const send = (type, extra = {}) => parent.postMessage({channel: 'pixi-runtime', type, ...extra}, '*');
function stop(message) { stopped = true; worker?.terminate(); send('error', {message}); }
// Validate the authored document. Reject unsupported content with diagnostics; never remove it.
function svgRoot(source) {
  const document = new DOMParser().parseFromString(source, 'image/svg+xml');
  if (document.querySelector('parsererror')) throw Error('SVG_CONTRACT: invalid XML; original SVG was not modified.');
  const root = document.documentElement;
  if (document.doctype) throw Error('SVG_CONTRACT: DOCTYPE is unsupported; original SVG was not modified.');
  if ([...(document.childNodes || [])].some(node => node.nodeType === 7))
    throw Error('SVG_CONTRACT: processing instructions are unsupported; original SVG was not modified.');
  if (!root || root.localName !== 'svg' || root.namespaceURI !== SVG_NS)
    throw Error('SVG_CONTRACT: expected a complete SVG document with its namespace.');
  const forbidden = new Set(['script','foreignObject','image','a','style','animate','animateTransform','set']);
  for (const node of [root, ...root.querySelectorAll('*')]) {
    if (node.namespaceURI !== SVG_NS || forbidden.has(node.localName))
      throw Error('SVG_CONTRACT: unsupported element <' + node.localName + '>; original SVG was not modified.');
    for (const attr of [...node.attributes]) {
      if (/^on/i.test(attr.localName)) throw Error('SVG_CONTRACT: event attribute ' + attr.name + ' is unsupported.');
      if (attr.localName === 'href' && !/^#[\w.-]+$/.test(attr.value))
        throw Error('SVG_CONTRACT: external reference in ' + attr.name + ' is unsupported.');
      const localUrls = /url\s*\(\s*(['"]?)#[\w.-]+\1\s*\)/gi;
      if (/url\s*\(/i.test(attr.value.replace(localUrls, '')))
        throw Error('SVG_CONTRACT: external SVG resources forbidden in ' + attr.name + '.');
      if (attr.localName === 'style' && /@import|expression\s*\(|javascript\s*:|\\/i.test(attr.value))
        throw Error('SVG_CONTRACT: unsupported inline style.');
    }
  }
  const box = (root.getAttribute('viewBox') || '').trim().split(/[ ,]+/).map(Number);
  const hasBox = box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0;
  const numeric = name => /^[\d.]+(?:px)?$/.test(root.getAttribute(name) || '') ? parseFloat(root.getAttribute(name)) : NaN;
  if (!hasBox && !(numeric('width') > 0 && numeric('height') > 0))
    throw Error('SVG asset needs an explicit viewBox or positive width and height.');
  return root;
}
async function svgBitmap(source, screen, fitWidth, fitHeight) {
  if (typeof source !== 'string' || source.length > limits.maxCode) throw Error('SVG resource budget exceeded.');
  const root = svgRoot(source);
  // Raster dimensions are changed only when the authored code explicitly requests them.
  if (fitWidth > 0 && fitHeight > 0) {
    if (!root.getAttribute('viewBox')) {
      const w = parseFloat(root.getAttribute('width')), h = parseFloat(root.getAttribute('height'));
      if (w > 0 && h > 0) root.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    }
    root.setAttribute('width', String(Math.round(fitWidth))); root.setAttribute('height', String(Math.round(fitHeight)));
  }
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], {type: 'image/svg+xml'}));
  try {
    const image = new Image(); image.src = url; await image.decode();
    const box = (root.getAttribute('viewBox') || '').trim().split(/[ ,]+/).map(Number);
    const size = (name, index, native) => {
      const attr = root.getAttribute(name) || '';
      return /^[\d.]+(?:px)?$/.test(attr) ? parseFloat(attr)
        : box.length === 4 && box.every(Number.isFinite) ? box[index] : native;
    };
    const width = size('width', 2, image.naturalWidth), height = size('height', 3, image.naturalHeight);
    if (!(width > 0 && height > 0 && width <= limits.maxTextureSide && height <= limits.maxTextureSide))
      throw Error('SVG texture exceeds the resource budget.');
    // Rasterise above the display density so sprites stay crisp when scaled.
    // Sprites: at least ~640 px on the long side so small viewBoxes stay sharp when enlarged.
    // Viewport art (backdrop): exactly the density the stage is drawn at.
    const longest = Math.max(width, height), cap = limits.maxTextureSide / longest;
    const wanted = screen ? Math.max(0.5, Math.min(density, cap))
      : Math.max(1, Math.min(Math.max(density * 1.5, 2, 640 / longest), cap));
    // A picture takes at most a quarter of the memory still free: a scene with many pictures gets softer, it does not fail.
    const resolution = Math.min(wanted, Math.sqrt(Math.max(0, limits.maxTexturePixels - texturePixels) / 4 / (width * height)));
    if (!(resolution > 0.2)) throw Error('SVG texture memory budget exceeded.');
    const surface = document.createElement('canvas');
    surface.width = Math.ceil(width * resolution); surface.height = Math.ceil(height * resolution);
    texturePixels += surface.width * surface.height;
    surface.getContext('2d').drawImage(image, 0, 0, surface.width, surface.height);
    return {bitmap: await createImageBitmap(surface), resolution: surface.width / width, pixels: surface.width * surface.height};
  } finally { URL.revokeObjectURL(url); }
}
addEventListener('message', ({source, data}) => {
  if (source !== parent || data?.channel !== 'pixi-host' || stopped) return;
  if (data.type === 'start') {
    if (worker) return;
    limits = data.limits;
    // the host may ask for more than an ordinary screen shows: drawn finer and scaled down, text and edges stay sharp
    density = Math.min(2, Math.max(devicePixelRatio || 1, data.density || 1));
    const url = URL.createObjectURL(new Blob([data.bundle, '\n', data.runtime], {type: 'text/javascript'}));
    worker = new Worker(url); URL.revokeObjectURL(url);
    worker.onmessage = async ({data: result}) => {
      if (stopped) return;
      if (result.type === 'svg') {
        try {
          const {bitmap, resolution, pixels} = await svgBitmap(result.svg, result.screen, result.width, result.height);
          assetPixels.set(result.id, pixels);
          if (stopped) { bitmap.close(); return; }
          worker.postMessage({type: 'asset', id: result.id, bitmap, resolution}, [bitmap]);
        } catch (error) { worker.postMessage({type: 'asset', id: result.id, error: String(error.message)}); }
      } else if (result.type === 'release') {
        texturePixels = Math.max(0, texturePixels - (assetPixels.get(result.id) || 0)); assetPixels.delete(result.id);
      } else if (['tick','ready','ended','still'].includes(result.type)) {
        lastHeartbeat = Date.now(); send(result.type, result);
      } else if (result.type === 'error') stop(String(result.message));
    };
    worker.onerror = event => stop(event.message || 'PixiJS worker failed.');
    lastHeartbeat = Date.now();
    const offscreen = canvas.transferControlToOffscreen();
    worker.postMessage({...data, canvas: offscreen, width: data.size?.width || innerWidth, height: data.size?.height || innerHeight, dpr: density, screenDpr: Math.min(2, devicePixelRatio || 1),
      bundle: undefined, runtime: undefined}, [offscreen]);
  } else worker?.postMessage(data);
});
addEventListener('resize', () => worker?.postMessage({type:'resize',width:innerWidth,height:innerHeight}));
for (const type of ['pointerdown','pointermove','pointerup','pointercancel']) canvas.addEventListener(type, event => {
  if (type === 'pointerdown') canvas.setPointerCapture(event.pointerId);
  worker?.postMessage({type:'pointer',event:{type,x:event.offsetX,y:event.offsetY,buttons:event.buttons}});
});
setInterval(() => {
  if (worker && !stopped && Date.now() - lastHeartbeat > limits.timeoutMs) stop('Generated rendering code exceeded its runtime budget.');
},1000);
addEventListener('pagehide', () => worker?.terminate());
`;
