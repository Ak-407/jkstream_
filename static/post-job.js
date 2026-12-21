(() => {
  const form = document.querySelector('.publish');
  const panels = [...form.querySelectorAll('fieldset')];
  const steps = document.querySelectorAll('.post-guide li');
  const next = form.querySelector('#continue');
  const back = form.querySelector('#previous');
  const publish = form.querySelector('#publish');
  const submitText = publish.textContent.trim();
  const review = form.querySelector('#review');
  const region = form.elements.region;
  const town = form.elements.job_location;
  const towns = document.querySelector('#towns');
  const names = [...towns.options].map(o => o.value);
  let step = 0;
  function locations() {
    town.maxLength = Math.min(60, 98 - region.value.length);
    towns.replaceChildren(...names.filter(name =>
      region.value === (['Kargil','Leh'].includes(name) ? 'Ladakh' : 'Jammu & Kashmir')
    ).map(name => new Option(name,name)));
  }
  function preview() {
    const value = name => form.elements[name].value.trim();
    document.querySelector('#live-title').textContent = value('title') || 'Your job title';
    document.querySelector('#live-place').textContent = [value('job_location'),region.value].filter(Boolean).join(', ');
    document.querySelector('#live-type').textContent = value('job_type');
    document.querySelector('#live-pay').textContent = value('salary') || 'Monthly salary';
  }
  function show(index, focus = true) {
    step = index;
    panels.forEach((panel,i) => {
      panel.hidden = i !== step;
      if (step === i) steps[i].setAttribute('aria-current','step');
      else steps[i].removeAttribute('aria-current');
      steps[i].classList.toggle('done',i < step);
    });
    back.hidden = step === 0;
    next.hidden = step === 2;
    publish.hidden = step !== 2;
    if (step === 2) {
      review.replaceChildren();
      for (const label of form.querySelectorAll('.job-fields label')) {
        const title = document.createElement('dt');
        const data = document.createElement('dd');
        title.textContent = label.textContent;
        data.textContent = label.control.value.trim();
        review.append(title,data);
      }
    }
    if (focus) {
      panels[step].querySelector('legend').focus({preventScroll:true});
      form.scrollIntoView({block:'start'});
    }
  }
  function advance() {
    for (const field of panels[step].querySelectorAll('input,select,textarea')) {
      if (!field.value.trim()) field.setCustomValidity('Enter a value to continue.');
      if (!field.reportValidity()) return;
    }
    show(step+1);
  }
  form.addEventListener('input', event => { event.target.setCustomValidity(''); preview(); });
  region.onchange = () => { town.value = ''; locations(); preview(); };
  back.onclick = () => show(step-1);
  next.onclick = advance;
  form.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing && event.target.matches('input') && step < 2) {
      event.preventDefault();
      advance();
    }
  });
  form.addEventListener('invalid',event => {
    const index = panels.indexOf(event.target.closest('fieldset'));
    if (index >= 0 && step !== index) show(index);
  },true);
  form.onsubmit = event => {
    if (step !== 2) { event.preventDefault(); advance(); return; }
    publish.disabled = true;
    publish.textContent = 'Saving…';
  };
  window.addEventListener('pageshow', () => {
    publish.disabled = false;
    if (publish.textContent === 'Saving…') publish.textContent = submitText;
    preview();
  });
  locations();
  preview();
  show(0,false);
})();
