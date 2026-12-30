// Gold calculator on /sona-chandi/: (rate per gram × weight) + making charge + 3% GST. Rates come from the page itself.
(() => {
  const f = document.getElementById('gold-calc'); if (!f) return;
  const rate = { g24: +f.dataset.g24, g22: +f.dataset.g22, sv: +f.dataset.sv }, gst = +f.dataset.gst;
  const rs = n => '₹' + Math.round(n).toLocaleString('en-IN');
  const run = () => {
    const g = parseFloat(f.grams.value), mk = Math.max(0, parseFloat(f.making.value) || 0), r = rate[f.metal.value];
    if (!(g > 0) || !(r > 0)) { f.out.textContent = 'वज़न ग्राम में लिखें।'; return; }
    const metal = r * g, making = metal * mk / 100, tax = (metal + making) * gst;
    f.out.textContent = '';
    const rows = [['धातु का दाम', metal], [`मेकिंग चार्ज (${mk}%)`, making], ['GST (3%)', tax]];
    for (const [l, v] of rows) { const p = document.createElement('span'); p.textContent = `${l}: ${rs(v)}`; f.out.append(p); }
    const t = document.createElement('b'); t.textContent = `कुल अनुमानित दाम: ${rs(metal + making + tax)}`; f.out.append(t);
  };
  f.addEventListener('input', run); f.addEventListener('submit', e => e.preventDefault()); run();
})();
