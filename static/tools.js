const testSearch = document.getElementById('test-search');
if (testSearch) {
  const choices = [...document.querySelectorAll('.test-grid li')];
  testSearch.addEventListener('input', () => {
    const term = testSearch.value.trim().toLowerCase();
    let count = 0;
    choices.forEach(choice => {
      choice.hidden = !choice.querySelector('h3').textContent.toLowerCase().includes(term);
      if (!choice.hidden) count++;
    });
    document.getElementById('test-count').textContent = count;
    document.getElementById('no-tests').hidden = count > 0;
  });
}
const resume = document.getElementById('resume');
if (resume) {
  resume.onchange = () => {
    document.getElementById('file-title').textContent = resume.files[0]?.name || 'Choose a file or drop it here';
  };
  document.getElementById('analysis')?.focus();
  resume.form.addEventListener('submit', () => {
    const btn = resume.form.querySelector('button');
    btn.disabled = true;
    btn.textContent = 'Analysing your resume…';
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      const btn = resume.form.querySelector('button');
      btn.disabled = false;
      btn.textContent = 'Analyse resume';
    }
  });
}
