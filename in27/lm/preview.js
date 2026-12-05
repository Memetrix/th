// live fire light preview: wall brightness = sum over sources of share_i(pixel) * w_i(t), w_i = emitted flame light of that zone / its mean (flame55.json); 'gain' is a debug control, 1 = as measured
(function () {
  var W = 960, H = 540, N = ['embers', 'flameL', 'flameC', 'flameR'];
  var cv = document.getElementById('lmc'), cx = cv.getContext('2d', { willReadFrequently: true });
  var vid = document.getElementById('lmv'), gain = document.getElementById('lmg'), gv = document.getElementById('lmgv');
  var liveCb = document.getElementById('lml'), scrCb = document.getElementById('lms'), mulCb = document.getElementById('lmm'), readout = document.getElementById('lmr');
  var tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; var tx = tmp.getContext('2d', { willReadFrequently: true });
  var fl = document.createElement('canvas'); fl.width = W; fl.height = H; var fx = fl.getContext('2d');
  function img(s) { return new Promise(function (r) { var i = new Image(); i.onload = function () { r(i); }; i.src = s; }); }
  function px(i) { tx.clearRect(0, 0, W, H); tx.drawImage(i, 0, 0, W, H); return tx.getImageData(0, 0, W, H).data; }
  Promise.all([img('lm/wall.jpg')].concat(N.map(function (n) { return img('lm/lm_' + n + '.png'); }), [img('lm/maskA.png'), img('lm/maskF.png'), img('lm/screen.png'), fetch('lm/flame55.json').then(function (r) { return r.json(); })]))
  .then(function (a) {
    var base = px(a[0]), sh = [1, 2, 3, 4].map(function (q) { var p = px(a[q]), o = new Float32Array(W * H); for (var k = 0; k < W * H; k++) o[k] = p[k * 4] / 255; return o; });
    var mA = a[5], mF = a[6], scr = a[7], L = a[8], out = cx.createImageData(W, H), o = out.data;
    function masked(m) { fx.globalCompositeOperation = 'source-over'; fx.clearRect(0, 0, W, H); fx.drawImage(vid, 0, 0, W, H); fx.globalCompositeOperation = 'destination-in'; fx.drawImage(m, 0, 0, W, H); return fl; }
    function frame() {
      var G = +gain.value, f = Math.floor(vid.currentTime * 25) % L.frames, live = liveCb.checked, mul = mulCb.checked;
      var w = N.map(function (n) { return live ? 1 + G * (L.w[n][f] - 1) : 1; });
      gv.textContent = G.toFixed(1); readout.textContent = N.map(function (n, i) { return n + ' ' + w[i].toFixed(2); }).join('  ·  ');
      var s0 = sh[0], s1 = sh[1], s2 = sh[2], s3 = sh[3];
      for (var k = 0, j = 0; k < W * H; k++, j += 4) {
        var B = s0[k] * w[0] + s1[k] * w[1] + s2[k] * w[2] + s3[k] * w[3];
        if (mul) { var v = Math.max(0, Math.min(255, 128 + (B - 1) * 512)); o[j] = o[j + 1] = o[j + 2] = v; }
        else { o[j] = base[j] * B; o[j + 1] = base[j + 1] * B; o[j + 2] = base[j + 2] * B; }
        o[j + 3] = 255;
      }
      cx.putImageData(out, 0, 0);
      if (!mul) {
        cx.drawImage(masked(mA), 0, 0);                                                    // logs, grate, embers at 100%
        cx.globalCompositeOperation = 'lighten'; cx.drawImage(masked(mF), 0, 0); cx.globalCompositeOperation = 'source-over';   // flames where brighter than the wall
        if (scrCb.checked) { var rim = (w[1] + w[2] + w[3]) / 3; cx.filter = 'brightness(' + rim.toFixed(3) + ')'; cx.drawImage(scr, 0, 0, W, H); cx.filter = 'none'; }
      }
      requestAnimationFrame(frame);
    }
    vid.play().catch(function () {}); requestAnimationFrame(frame);
  });
})();
