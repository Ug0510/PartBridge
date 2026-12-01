(() => {
  const hero = document.querySelector('.hero');
  const studio = hero.querySelector('.studio');
  const plane = hero.querySelector('.studio-plane');
  const macro = plane.querySelector('.macro');
  const assembly = plane.querySelector('.assembly');
  const controls = Array.from(hero.querySelectorAll('[data-view]'));
  const hotspot = hero.querySelector('.hotspot');
  function setView(detail, fromHotspot = false) {
    if (fromHotspot) controls[1].focus({preventScroll:true});
    studio.classList.toggle('is-detail', detail);
    macro.hidden = !detail;
    assembly.setAttribute('aria-hidden', String(detail));
    controls.forEach(control => control.setAttribute('aria-pressed', String((control.dataset.view === 'detail') === detail)));
  }
  controls.forEach(control => control.addEventListener('click', () => setView(control.dataset.view === 'detail')));
  hotspot.addEventListener('click', () => setView(true, true));
  const motion = matchMedia('(prefers-reduced-motion: no-preference) and (min-width: 731px)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  hero.addEventListener('pointermove', event => {
    if (!motion.matches || !fine.matches) return;
    const rect = hero.getBoundingClientRect();
    plane.style.setProperty('--mx', ((event.clientX - rect.left) / rect.width * 14 - 7) + 'px');
    plane.style.setProperty('--my', ((event.clientY - rect.top) / rect.height * 9 - 4.5) + 'px');
  });
  hero.addEventListener('pointerleave', () => {
    plane.style.removeProperty('--mx');
    plane.style.removeProperty('--my');
  });
  let frame = 0;
  window.addEventListener('scroll', () => {
    if (!motion.matches || frame || window.scrollY > hero.offsetHeight + 120) return;
    frame = requestAnimationFrame(() => {
      plane.style.setProperty('--sy', Math.max(0, Math.min(window.scrollY / hero.offsetHeight, 1)) * 28 + 'px');
      frame = 0;
    });
  }, {passive:true});
})();

(() => {
  document.querySelector('[data-start-example]').addEventListener('click', () => {
    document.getElementById('pb-use-example').click();
  });

  const stage = document.querySelector('.studio');
  const lens = stage.querySelector('.inspection-lens');
  const detail = document.querySelector('.pb-detail-canvas');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  const pointer = matchMedia('(hover: hover) and (pointer: fine) and (min-width:731px)');
  stage.addEventListener('pointermove', event => {
    if (!motion.matches || !pointer.matches || event.target.closest('button')) {
      lens.classList.remove('active');
      return;
    }
    const image = stage.querySelector(stage.classList.contains('is-detail') ? '.macro' : '.assembly');
    if (!image.naturalWidth) return;
    const box = stage.getBoundingClientRect();
    const rendered = image.getBoundingClientRect();
    const zoom = 1.8;
    const scale = Math.max(rendered.width / image.naturalWidth, rendered.height / image.naturalHeight);
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    const px = event.clientX - rendered.left - (rendered.width - w) * .54;
    const py = event.clientY - rendered.top - (rendered.height - h) * .52;
    const radius = lens.offsetWidth / 2;
    lens.style.transform = 'translate3d(' + (event.clientX - box.left - radius) + 'px,' + (event.clientY - box.top - radius) + 'px,0)';
    lens.style.backgroundImage = 'url("' + image.currentSrc + '")';
    lens.style.backgroundSize = (w * zoom) + 'px ' + (h * zoom) + 'px';
    lens.style.backgroundPosition = (radius - px * zoom) + 'px ' + (radius - py * zoom) + 'px';
    lens.classList.add('active');
  });
  stage.addEventListener('pointerleave', () => lens.classList.remove('active'));

  let scheduled = false;
  function updateDetail() {
    scheduled = false;
    if (!motion.matches) return;
    const bounds = detail.getBoundingClientRect();
    const progress = Math.max(0, Math.min(1, (innerHeight - bounds.top) / (innerHeight * .72 + bounds.height * .18)));
    detail.style.setProperty('--detail-scale', (1.065 - .065 * progress).toFixed(3));
    detail.style.setProperty('--detail-ring', (.8 * progress).toFixed(3));
    detail.style.setProperty('--ring-scale', (1.45 - .45 * progress).toFixed(3));
  }
  function scheduleDetail() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(updateDetail);
  }
  window.addEventListener('scroll', scheduleDetail, {passive:true});
  window.addEventListener('resize', scheduleDetail);
  motion.addEventListener('change', scheduleDetail);
  updateDetail();
})();
